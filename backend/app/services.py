import calendar
import hashlib
from datetime import date, datetime, timedelta
from typing import List

from sqlalchemy.orm import Session, selectinload

from .models import (
    Contract, RepaymentSchedule, DeductionLog, CollectionTask, CollectionRecord,
    LoanApplication, Product,
)

FAIL_REASONS = ["账户余额不足", "银行卡已冻结", "单笔限额超限", "银行卡已挂失"]
STRATEGY_METHOD = {"sms": "短信提醒", "phone": "电话催收", "visit": "上门催收"}


def add_months(d: date, months: int) -> date:
    y = d.year + (d.month - 1 + months) // 12
    m = (d.month - 1 + months) % 12 + 1
    day = min(d.day, calendar.monthrange(y, m)[1])
    return date(y, m, day)


def calc_monthly(principal: float, annual_rate: float, term: int) -> float:
    r = annual_rate / 100.0 / 12
    if r == 0:
        return round(principal / term, 2)
    factor = (1 + r) ** term
    return round(principal * r * factor / (factor - 1), 2)


def build_schedule(principal: float, annual_rate: float, term: int, first_due: date):
    """等额本息还款计划，末期做尾差调整。"""
    r = annual_rate / 100.0 / 12
    monthly = calc_monthly(principal, annual_rate, term)
    rows = []
    remaining = principal
    for i in range(1, term + 1):
        interest = round(remaining * r, 2)
        if i == term:
            pay_principal = round(remaining, 2)
        else:
            pay_principal = round(monthly - interest, 2)
        total = round(pay_principal + interest, 2)
        remaining = round(remaining - pay_principal, 2)
        rows.append({
            "period_no": i,
            "due_date": add_months(first_due, i - 1),
            "principal": pay_principal,
            "interest": interest,
            "total": total,
        })
    return rows, monthly


def next_no(db: Session, column, prefix: str) -> str:
    day = datetime.now().strftime("%Y%m%d")
    full_prefix = f"{prefix}{day}"
    row = (
        db.query(column)
        .filter(column >= full_prefix, column < full_prefix + "\uffff")
        .order_by(column.desc())
        .limit(1)
        .first()
    )
    max_seq = 0
    if row:
        try:
            max_seq = int(str(row[0])[len(full_prefix):])
        except ValueError:
            max_seq = 0
    return f"{full_prefix}{max_seq + 1:03d}"


def create_contract_for_application(db: Session, app: LoanApplication, today: date = None) -> Contract:
    today = today or date.today()
    term = app.term_months
    first_due = add_months(today, 1)
    rows, monthly = build_schedule(app.loan_amount, app.annual_rate, term, first_due)
    total_repay = round(sum(x["total"] for x in rows), 2)
    contract = Contract(
        contract_no=next_no(db, Contract.contract_no, "CT"),
        application_id=app.id,
        customer_name=app.customer_name,
        id_card=app.id_card,
        phone=app.phone,
        city=app.city,
        product_name=app.product_name,
        car_model=app.car_model,
        loan_amount=app.loan_amount,
        annual_rate=app.annual_rate,
        term_months=term,
        monthly_payment=monthly,
        total_interest=round(total_repay - app.loan_amount, 2),
        total_repay=total_repay,
        first_due_date=first_due,
        disbursed_at=today,
        status="pending_sign",
    )
    db.add(contract)
    db.flush()
    for row in rows:
        db.add(RepaymentSchedule(contract_id=contract.id, **row))
    app.status = "contracted"
    return contract


def sign_contract(db: Session, contract: Contract):
    contract.status = "active"
    contract.signed_at = datetime.now()


def _simulate_deduct(contract_no: str, period_no: int):
    """演示用扣款模拟：确定性伪随机，约 1/12 概率失败。"""
    h = int(hashlib.md5(f"{contract_no}-{period_no}".encode()).hexdigest(), 16)
    if h % 12 == 0:
        return False, FAIL_REASONS[(h // 12) % len(FAIL_REASONS)]
    return True, None


def run_daily_deduction(db: Session, today: date = None) -> dict:
    """每日扣款巡检：对到期（含逾期未还）的还款计划执行扣款，并回写结果。"""
    today = today or date.today()
    items = (
        db.query(RepaymentSchedule)
        .join(Contract)
        .filter(
            RepaymentSchedule.due_date == today,
            RepaymentSchedule.status == "pending",
            Contract.status.in_(["active", "overdue"]),
        )
        .all()
    )
    success = failed = 0
    total_amount = 0.0
    contract_ids = list({sch.contract_id for sch in items})
    contracts = {
        c.id: c for c in db.query(Contract).filter(Contract.id.in_(contract_ids)).all()
    } if contract_ids else {}
    for sch in items:
        contract = contracts.get(sch.contract_id) or db.get(Contract, sch.contract_id)
        total_amount += sch.total
        sch.attempts = (sch.attempts or 0) + 1
        ok, reason = _simulate_deduct(contract.contract_no, sch.period_no)
        if ok:
            sch.paid_amount = sch.total
            sch.paid_at = datetime.now()
            sch.status = "paid"
            sch.fail_reason = None
            db.add(DeductionLog(
                contract_id=contract.id, schedule_id=sch.id, amount=sch.total,
                status="success",
            ))
            success += 1
        else:
            sch.status = "failed"
            sch.fail_reason = reason
            db.add(DeductionLog(
                contract_id=contract.id, schedule_id=sch.id, amount=sch.total,
                status="failed", fail_reason=reason,
            ))
            failed += 1
    db.flush()
    refresh_contract_status(db, contract_ids)
    sync_collections(db, today)
    return {
        "date": today.isoformat(),
        "total_count": len(items),
        "total_amount": round(total_amount, 2),
        "success_count": success,
        "failed_count": failed,
    }


def refresh_contract_status(db: Session, contract_ids=None):
    today = date.today()
    q = db.query(Contract)
    if contract_ids is not None:
        if not contract_ids:
            return
        q = q.filter(Contract.id.in_(list(contract_ids)))
    contracts = q.options(selectinload(Contract.schedules)).all()
    for c in contracts:
        schs = c.schedules
        if not schs:
            continue
        if all(s.status == "paid" for s in schs):
            c.status = "settled"
            continue
        has_overdue = any(
            s.status in ("failed", "overdue") and s.due_date < today for s in schs
        ) or any(s.status == "failed" for s in schs)
        if c.status in ("active", "overdue"):
            c.status = "overdue" if has_overdue else "active"


def contract_overdue_info(contract: Contract, today: date = None):
    today = today or date.today()
    overdue = [
        s for s in contract.schedules
        if s.status in ("failed", "overdue")
    ]
    if not overdue:
        return 0, 0.0
    days = max((today - s.due_date).days for s in overdue)
    days = max(days, 0)
    unpaid = round(sum(s.total - (s.paid_amount or 0) for s in overdue), 2)
    return days, unpaid


def strategy_for_days(days: int) -> str:
    if days <= 2:
        return "sms"
    if days <= 5:
        return "phone"
    return "visit"


def sync_collections(db: Session, today: date = None):
    """根据合同逾期情况自动创建 / 更新 / 关闭催收任务（仅处理存在逾期或未关闭任务的合同）。"""
    today = today or date.today()
    candidate_ids = {
        cid for (cid,) in db.query(RepaymentSchedule.contract_id)
        .filter(RepaymentSchedule.status.in_(["failed", "overdue"]))
        .distinct().all()
    }
    candidate_ids |= {
        cid for (cid,) in db.query(CollectionTask.contract_id)
        .filter(CollectionTask.status != "done")
        .distinct().all()
    }
    if not candidate_ids:
        return
    contracts = (
        db.query(Contract)
        .filter(Contract.id.in_(list(candidate_ids)))
        .options(selectinload(Contract.schedules))
        .all()
    )
    for c in contracts:
        days, unpaid = contract_overdue_info(c, today)
        task = (
            db.query(CollectionTask)
            .filter(CollectionTask.contract_id == c.id, CollectionTask.status != "done")
            .first()
        )
        if days <= 0 or unpaid <= 0:
            if task:
                task.status = "done"
                task.updated_at = datetime.now()
            continue
        strategy = strategy_for_days(days)
        if not task:
            task = CollectionTask(
                task_no=next_no(db, CollectionTask.task_no, "CL"),
                contract_id=c.id,
                customer_name=c.customer_name,
                phone=c.phone,
                overdue_days=days,
                unpaid_amount=unpaid,
                strategy=strategy,
                assignee="系统" if strategy == "sms" else "刘刚",
                status="pending",
            )
            db.add(task)
            db.flush()
            if strategy == "sms":
                db.add(CollectionRecord(
                    task_id=task.id, method="短信提醒", result="已发送",
                    note="系统自动发送还款提醒短信", operator="系统",
                ))
                task.status = "in_progress"
        else:
            task.overdue_days = days
            task.unpaid_amount = unpaid
            task.strategy = strategy
            task.updated_at = datetime.now()
    db.flush()


def product_monthly(p: Product) -> float:
    return calc_monthly(p.car_price, p.annual_rate, p.term_months)


# ---------------- 序列化 ----------------
def ser_user(u):
    return {
        "id": u.id, "username": u.username, "name": u.name, "role": u.role,
        "org": u.org, "active": u.active,
        "last_login": u.last_login.strftime("%Y-%m-%d %H:%M") if u.last_login else None,
    }


def ser_product(p: Product):
    return {
        "id": p.id, "code": p.code, "name": p.name, "car_model": p.car_model,
        "car_price": p.car_price, "annual_rate": p.annual_rate,
        "term_months": p.term_months, "monthly_payment": product_monthly(p),
        "status": p.status,
        "created_at": p.created_at.strftime("%Y-%m-%d") if p.created_at else None,
    }


def ser_application(a: LoanApplication):
    return {
        "id": a.id, "app_no": a.app_no, "customer_name": a.customer_name,
        "id_card": a.id_card, "phone": a.phone, "city": a.city,
        "education": a.education, "marital_status": a.marital_status,
        "has_house": a.has_house, "has_overdue_credit": a.has_overdue_credit,
        "has_children": a.has_children,
        "monthly_income": a.monthly_income or 0,
        "employer": a.employer or "", "occupation": a.occupation or "",
        "product_id": a.product_id, "product_name": a.product_name,
        "car_model": a.car_model, "car_price": a.car_price,
        "annual_rate": a.annual_rate, "term_months": a.term_months,
        "store_name": a.store_name, "loan_amount": a.loan_amount,
        "down_payment_ratio": a.down_payment_ratio,
        "status": a.status, "created_by": a.created_by,
        "created_at": a.created_at.strftime("%Y-%m-%d %H:%M") if a.created_at else None,
        "submitted_at": a.submitted_at.strftime("%Y-%m-%d %H:%M") if a.submitted_at else None,
        "reviewer_name": a.reviewer_name,
        "reviewed_at": a.reviewed_at.strftime("%Y-%m-%d %H:%M") if a.reviewed_at else None,
        "review_comment": a.review_comment,
        "monthly_payment": calc_monthly(a.loan_amount, a.annual_rate, a.term_months)
        if a.loan_amount and a.term_months else 0,
    }


def ser_schedule(s: RepaymentSchedule):
    return {
        "id": s.id, "contract_id": s.contract_id, "period_no": s.period_no,
        "due_date": s.due_date.isoformat(), "principal": s.principal,
        "interest": s.interest, "total": s.total, "paid_amount": s.paid_amount,
        "paid_at": s.paid_at.strftime("%Y-%m-%d %H:%M") if s.paid_at else None,
        "status": s.status, "fail_reason": s.fail_reason, "attempts": s.attempts,
    }


def virtual_schedule_rows(c: Contract):
    """已结清的历史合同未存储逐期计划时，按合同参数还原还款计划。"""
    rows, _ = build_schedule(c.loan_amount, c.annual_rate, c.term_months, c.first_due_date)
    for r in rows:
        yield {
            "id": -r["period_no"], "contract_id": c.id, "period_no": r["period_no"],
            "due_date": r["due_date"].isoformat(), "principal": r["principal"],
            "interest": r["interest"], "total": r["total"], "paid_amount": r["total"],
            "paid_at": datetime.combine(r["due_date"], datetime.min.time()).replace(hour=8).strftime("%Y-%m-%d %H:%M"),
            "status": "paid", "fail_reason": None, "attempts": 1,
        }


def ser_contract(c: Contract, today: date = None):
    today = today or date.today()
    schs = c.schedules
    if not schs and c.status == "settled":
        return {
            "due_today": False, "today_paid": False, "today_failed": False,
            "id": c.id, "contract_no": c.contract_no, "application_id": c.application_id,
            "customer_name": c.customer_name, "id_card": c.id_card, "phone": c.phone,
            "city": c.city, "product_name": c.product_name, "car_model": c.car_model,
            "loan_amount": c.loan_amount, "annual_rate": c.annual_rate,
            "term_months": c.term_months, "monthly_payment": c.monthly_payment,
            "total_interest": c.total_interest, "total_repay": c.total_repay,
            "first_due_date": c.first_due_date.isoformat(),
            "disbursed_at": c.disbursed_at.isoformat(),
            "status": c.status,
            "signed_at": c.signed_at.strftime("%Y-%m-%d %H:%M") if c.signed_at else None,
            "paid_periods": c.term_months, "paid_amount": round(c.total_repay, 2),
            "unpaid_amount": 0.0, "overdue_days": 0, "next_due": None,
        }
    paid = [s for s in schs if s.status == "paid"]
    days, unpaid = contract_overdue_info(c, today)
    due_today = [s for s in schs if s.due_date == today]
    return {
        "due_today": len(due_today) > 0,
        "today_paid": any(s.status == "paid" for s in due_today),
        "today_failed": any(s.status in ("failed", "overdue") for s in due_today),
        "id": c.id, "contract_no": c.contract_no, "application_id": c.application_id,
        "customer_name": c.customer_name, "id_card": c.id_card, "phone": c.phone,
        "city": c.city, "product_name": c.product_name, "car_model": c.car_model,
        "loan_amount": c.loan_amount, "annual_rate": c.annual_rate,
        "term_months": c.term_months, "monthly_payment": c.monthly_payment,
        "total_interest": c.total_interest, "total_repay": c.total_repay,
        "first_due_date": c.first_due_date.isoformat(),
        "disbursed_at": c.disbursed_at.isoformat(),
        "status": c.status,
        "signed_at": c.signed_at.strftime("%Y-%m-%d %H:%M") if c.signed_at else None,
        "paid_periods": len(paid), "paid_amount": round(sum(s.paid_amount or 0 for s in paid), 2),
        "unpaid_amount": unpaid, "overdue_days": days,
        "next_due": next((s.due_date.isoformat() for s in schs if s.status != "paid"), None),
    }


def ser_ticket(t):
    return {
        "id": t.id, "ticket_no": t.ticket_no,
        "contract_id": t.contract_id,
        "contract_no": t.contract.contract_no if t.contract else None,
        "customer_name": t.customer_name,
        "phone": t.phone, "category": t.category, "channel": t.channel,
        "description": t.description, "result": t.result, "status": t.status,
        "handler": t.handler,
        "created_at": t.created_at.strftime("%Y-%m-%d %H:%M") if t.created_at else None,
        "closed_at": t.closed_at.strftime("%Y-%m-%d %H:%M") if t.closed_at else None,
    }


def ser_collection(t: CollectionTask):
    return {
        "id": t.id, "task_no": t.task_no, "contract_id": t.contract_id,
        "customer_name": t.customer_name, "phone": t.phone,
        "overdue_days": t.overdue_days, "unpaid_amount": t.unpaid_amount,
        "strategy": t.strategy, "assignee": t.assignee, "status": t.status,
        "created_at": t.created_at.strftime("%Y-%m-%d %H:%M") if t.created_at else None,
        "records": [
            {
                "id": r.id, "method": r.method, "result": r.result, "note": r.note,
                "operator": r.operator,
                "created_at": r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else None,
            }
            for r in t.records
        ],
    }
