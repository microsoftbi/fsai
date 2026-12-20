from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import (
    Contract, LoanApplication, RepaymentSchedule, CollectionTask,
    DeductionLog, User,
)

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("")
def dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    today = date.today()
    month_start = date(today.year, today.month, 1)

    month_amount = db.query(func.coalesce(func.sum(Contract.loan_amount), 0)).filter(
        Contract.disbursed_at >= month_start,
        Contract.disbursed_at <= today,
        Contract.status != "pending_sign",
    ).scalar() or 0

    pending_q = db.query(LoanApplication).filter(LoanApplication.status == "pending")
    pending_count = pending_q.count()
    pending_apps = pending_q.order_by(LoanApplication.submitted_at.asc()).limit(5).all()

    due_row = db.query(
        func.count(RepaymentSchedule.id),
        func.coalesce(func.sum(RepaymentSchedule.total), 0),
        func.coalesce(func.sum(case((RepaymentSchedule.status == "paid", 1), else_=0)), 0),
        func.coalesce(func.sum(case(
            (RepaymentSchedule.status.in_(["failed", "overdue"]), 1), else_=0)), 0),
    ).filter(RepaymentSchedule.due_date == today).first()
    today_due_count = due_row[0] or 0
    today_amount = due_row[1] or 0
    today_paid = due_row[2] or 0
    today_failed = due_row[3] or 0

    overdue_rows = (
        db.query(
            RepaymentSchedule.contract_id,
            func.sum(RepaymentSchedule.total - func.coalesce(RepaymentSchedule.paid_amount, 0)),
        )
        .filter(
            RepaymentSchedule.status.in_(["failed", "overdue"]),
            RepaymentSchedule.due_date < today,
        )
        .group_by(RepaymentSchedule.contract_id)
        .all()
    )
    overdue_count = sum(1 for _, unpaid in overdue_rows if (unpaid or 0) > 0)
    overdue_amount = sum((unpaid or 0) for _, unpaid in overdue_rows if (unpaid or 0) > 0)

    # 近 7 日放款趋势
    start7 = today - timedelta(days=6)
    trend_rows = (
        db.query(func.date(Contract.disbursed_at), func.coalesce(func.sum(Contract.loan_amount), 0))
        .filter(
            Contract.disbursed_at >= start7,
            Contract.disbursed_at <= today,
            Contract.status != "pending_sign",
        )
        .group_by(func.date(Contract.disbursed_at))
        .all()
    )
    amount_by_date = {d: amount for d, amount in trend_rows}
    trend = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        amount = float(amount_by_date.get(d.isoformat(), 0) or 0)
        trend.append({"date": d.strftime("%m-%d"), "amount": round(amount, 2)})

    # 今日扣款日志
    today_success_logs = db.query(func.count(DeductionLog.id)).filter(
        DeductionLog.created_at >= datetime.combine(today, datetime.min.time()),
        DeductionLog.status == "success",
    ).scalar() or 0

    pending_tasks = (
        db.query(CollectionTask)
        .filter(CollectionTask.status != "done", CollectionTask.overdue_days >= 10)
        .order_by(CollectionTask.overdue_days.desc())
        .limit(3)
        .all()
    )
    unsigned_contracts = (
        db.query(Contract)
        .filter(Contract.status == "pending_sign")
        .order_by(Contract.id.desc())
        .limit(3)
        .all()
    )

    now = datetime.now()
    return {
        "date": today.isoformat(),
        "month_disbursed": round(float(month_amount), 2),
        "pending_approval": pending_count,
        "pending_approval_items": [
            {
                "id": a.id, "app_no": a.app_no, "customer_name": a.customer_name,
                "loan_amount": a.loan_amount, "product_name": a.product_name,
                "submitted_at": a.submitted_at.strftime("%Y-%m-%d %H:%M") if a.submitted_at else None,
                "wait_hours": round((now - a.submitted_at).total_seconds() / 3600, 1)
                if a.submitted_at else 0,
            }
            for a in pending_apps
        ],
        "today_due_count": today_due_count,
        "today_due_amount": round(float(today_amount), 2),
        "today_paid_count": int(today_paid),
        "today_failed_count": int(today_failed),
        "today_success_logs": int(today_success_logs),
        "overdue_count": overdue_count,
        "overdue_amount": round(float(overdue_amount), 2),
        "trend": trend,
        "unsigned_contracts": [
            {"id": c.id, "contract_no": c.contract_no, "customer_name": c.customer_name}
            for c in unsigned_contracts
        ],
        "visit_tasks": [
            {"id": t.id, "customer_name": t.customer_name, "contract_id": t.contract_id, "overdue_days": t.overdue_days}
            for t in pending_tasks
        ],
    }
