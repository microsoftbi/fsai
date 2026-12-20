from datetime import date, datetime, time as dtime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_roles
from ..database import get_db
from ..models import (
    Contract, DeductionLog, RepaymentSchedule, LoanApplication, User, ROLE_CONTRACT,
)
from ..services import (
    run_daily_deduction, ser_contract, ser_schedule, ser_application, sign_contract,
    sync_collections, create_contract_for_application, virtual_schedule_rows,
)

router = APIRouter(prefix="/api", tags=["contracts"])


@router.get("/contract-applications")
def pending_contract_applications(db: Session = Depends(get_db),
                                  user: User = Depends(get_current_user)):
    """审批通过、待生成合同的贷款申请。"""
    items = (
        db.query(LoanApplication)
        .filter(LoanApplication.status == "approved")
        .order_by(LoanApplication.reviewed_at.desc())
        .limit(200)
        .all()
    )
    return [ser_application(a) for a in items]


@router.post("/contract-applications/{aid}/generate")
def generate_contract(aid: int, db: Session = Depends(get_db),
                      user: User = Depends(require_roles(ROLE_CONTRACT))):
    app = db.get(LoanApplication, aid)
    if not app:
        raise HTTPException(status_code=404, detail="申请单不存在")
    if app.status != "approved":
        raise HTTPException(status_code=400, detail="仅审批通过的申请可生成合同")
    contract = create_contract_for_application(db, app)
    db.commit()
    db.refresh(contract)
    return ser_contract(contract)


@router.get("/contracts")
def list_contracts(keyword: str = "", filter: str = "all", page: int = 1,
                   page_size: int = 20, db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    today = date.today()
    page = max(1, page)
    page_size = min(max(1, page_size), 100)

    q = db.query(Contract)
    if keyword.strip():
        like = f"%{keyword.strip()}%"
        q = q.filter(or_(
            Contract.contract_no.like(like),
            Contract.customer_name.like(like),
            Contract.phone.like(like),
        ))

    due_sub = select(RepaymentSchedule.contract_id).where(RepaymentSchedule.due_date == today)
    paid_sub = select(RepaymentSchedule.contract_id).where(
        RepaymentSchedule.due_date == today, RepaymentSchedule.status == "paid")
    overdue_sub = select(RepaymentSchedule.contract_id).where(
        RepaymentSchedule.status.in_(["failed", "overdue"]))
    if filter == "active":
        q = q.filter(Contract.status.in_(["active", "overdue"]))
    elif filter == "due":
        q = q.filter(Contract.id.in_(due_sub))
    elif filter == "paid":
        q = q.filter(Contract.id.in_(paid_sub))
    elif filter == "overdue":
        q = q.filter(Contract.id.in_(overdue_sub))

    total = q.count()
    items = q.order_by(Contract.id.desc()).offset((page - 1) * page_size).limit(page_size).all()

    # 卡片统计（不受关键词 / 筛选影响）
    all_count = db.query(func.count(Contract.id)).scalar() or 0
    active_count = db.query(func.count(Contract.id)).filter(
        Contract.status.in_(["active", "overdue"])).scalar() or 0
    paid_by_contract = (
        db.query(
            RepaymentSchedule.contract_id.label("cid"),
            func.coalesce(func.sum(RepaymentSchedule.paid_amount), 0).label("paid"),
        )
        .filter(RepaymentSchedule.status == "paid")
        .group_by(RepaymentSchedule.contract_id)
        .subquery()
    )
    balance = db.query(func.coalesce(func.sum(
        Contract.loan_amount - func.coalesce(paid_by_contract.c.paid, 0)
    ), 0)).outerjoin(
        paid_by_contract, paid_by_contract.c.cid == Contract.id
    ).filter(Contract.status.in_(["active", "overdue"])).scalar() or 0

    due_count, due_amount = db.query(
        func.count(func.distinct(RepaymentSchedule.contract_id)),
        func.coalesce(func.sum(RepaymentSchedule.total), 0),
    ).filter(RepaymentSchedule.due_date == today).first()
    paid_count = db.query(func.count(func.distinct(RepaymentSchedule.contract_id))).filter(
        RepaymentSchedule.due_date == today, RepaymentSchedule.status == "paid").scalar() or 0
    failed_today = db.query(func.count(func.distinct(RepaymentSchedule.contract_id))).filter(
        RepaymentSchedule.due_date == today,
        RepaymentSchedule.status.in_(["failed", "overdue"])).scalar() or 0

    overdue_rows = (
        db.query(
            RepaymentSchedule.contract_id,
            func.sum(RepaymentSchedule.total - func.coalesce(RepaymentSchedule.paid_amount, 0)).label("unpaid"),
        )
        .filter(RepaymentSchedule.status.in_(["failed", "overdue"]))
        .group_by(RepaymentSchedule.contract_id)
        .all()
    )
    overdue_count = sum(1 for r in overdue_rows if (r.unpaid or 0) > 0)
    overdue_amount = sum((r.unpaid or 0) for r in overdue_rows if (r.unpaid or 0) > 0)

    stats = {
        "all": all_count,
        "active": active_count,
        "balance": round(balance, 2),
        "due": due_count or 0,
        "due_amount": round(due_amount or 0, 2),
        "paid": paid_count,
        "failed_today": failed_today,
        "overdue": overdue_count,
        "overdue_amount": round(overdue_amount, 2),
    }
    return {
        "items": [ser_contract(c) for c in items],
        "total": total,
        "page": page,
        "page_size": page_size,
        "stats": stats,
    }


@router.get("/contracts/{cid}")
def get_contract(cid: int, db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    c = db.get(Contract, cid)
    if not c:
        raise HTTPException(status_code=404, detail="合同不存在")
    data = ser_contract(c)
    if not c.schedules and c.status == "settled":
        data["schedules"] = list(virtual_schedule_rows(c))
    else:
        data["schedules"] = [ser_schedule(s) for s in c.schedules]
    return data


@router.post("/contracts/{cid}/sign")
def sign(cid: int, db: Session = Depends(get_db),
         user: User = Depends(require_roles(ROLE_CONTRACT))):
    c = db.get(Contract, cid)
    if not c:
        raise HTTPException(status_code=404, detail="合同不存在")
    if c.status != "pending_sign":
        raise HTTPException(status_code=400, detail="当前合同状态不可签署")
    sign_contract(db, c)
    db.commit()
    db.refresh(c)
    return ser_contract(c)


@router.post("/jobs/daily-deduction")
def daily_deduction(db: Session = Depends(get_db),
                    user: User = Depends(require_roles(ROLE_CONTRACT))):
    result = run_daily_deduction(db, date.today())
    db.commit()
    return result


@router.get("/deductions/today")
def today_deductions(db: Session = Depends(get_db),
                     user: User = Depends(get_current_user)):
    today = date.today()
    rows = (
        db.query(
            DeductionLog,
            Contract.contract_no,
            Contract.customer_name,
            RepaymentSchedule.period_no,
        )
        .outerjoin(Contract, Contract.id == DeductionLog.contract_id)
        .outerjoin(RepaymentSchedule, RepaymentSchedule.id == DeductionLog.schedule_id)
        .filter(DeductionLog.created_at >= datetime.combine(today, dtime.min))
        .order_by(DeductionLog.id.desc())
        .limit(2000)
        .all()
    )
    return [
        {
            "id": log.id,
            "contract_no": contract_no or "",
            "customer_name": customer_name or "",
            "period_no": period_no or 0,
            "amount": log.amount,
            "status": log.status,
            "fail_reason": log.fail_reason,
            "time": log.created_at.strftime("%Y-%m-%d %H:%M"),
        }
        for log, contract_no, customer_name, period_no in rows
    ]


@router.post("/collections/refresh")
def refresh_collections(db: Session = Depends(get_db),
                        user: User = Depends(require_roles(ROLE_CONTRACT))):
    sync_collections(db, date.today())
    db.commit()
    return {"ok": True}
