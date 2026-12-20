from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import (
    Contract, LoanApplication, RepaymentSchedule, CollectionTask,
    DeductionLog, User,
)
from ..services import contract_overdue_info

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("")
def dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    today = date.today()
    month_start = date(today.year, today.month, 1)

    contracts = db.query(Contract).all()
    month_amount = sum(
        c.loan_amount for c in contracts
        if month_start <= c.disbursed_at <= today and c.status != "pending_sign"
    )

    pending_apps = (
        db.query(LoanApplication)
        .filter(LoanApplication.status == "pending")
        .order_by(LoanApplication.submitted_at)
        .all()
    )

    today_schedules = (
        db.query(RepaymentSchedule)
        .filter(RepaymentSchedule.due_date == today)
        .all()
    )
    today_amount = sum(s.total for s in today_schedules)
    today_paid = sum(1 for s in today_schedules if s.status == "paid")
    today_failed = sum(1 for s in today_schedules if s.status in ("failed", "overdue"))

    overdue_count = 0
    overdue_amount = 0.0
    for c in contracts:
        days, unpaid = contract_overdue_info(c, today)
        if days > 0 and unpaid > 0:
            overdue_count += 1
            overdue_amount += unpaid

    # 近 7 日放款趋势
    trend = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        amount = sum(c.loan_amount for c in contracts if c.disbursed_at == d and c.status != "pending_sign")
        trend.append({"date": d.strftime("%m-%d"), "amount": round(amount, 2)})

    # 今日扣款日志
    logs = (
        db.query(DeductionLog)
        .filter(DeductionLog.created_at >= date(today.year, today.month, today.day))
        .all()
    )
    today_success_logs = sum(1 for x in logs if x.status == "success")

    pending_tasks = (
        db.query(CollectionTask)
        .filter(CollectionTask.status != "done", CollectionTask.overdue_days >= 10)
        .all()
    )
    unsigned_contracts = [c for c in contracts if c.status == "pending_sign"]

    return {
        "date": today.isoformat(),
        "month_disbursed": round(month_amount, 2),
        "pending_approval": len(pending_apps),
        "pending_approval_items": [
            {
                "id": a.id, "app_no": a.app_no, "customer_name": a.customer_name,
                "loan_amount": a.loan_amount, "product_name": a.product_name,
                "submitted_at": a.submitted_at.strftime("%Y-%m-%d %H:%M") if a.submitted_at else None,
                "wait_hours": round((__import__("datetime").datetime.now() - a.submitted_at).total_seconds() / 3600, 1)
                if a.submitted_at else 0,
            }
            for a in pending_apps[:5]
        ],
        "today_due_count": len(today_schedules),
        "today_due_amount": round(today_amount, 2),
        "today_paid_count": today_paid,
        "today_failed_count": today_failed,
        "today_success_logs": today_success_logs,
        "overdue_count": overdue_count,
        "overdue_amount": round(overdue_amount, 2),
        "trend": trend,
        "unsigned_contracts": [
            {"id": c.id, "contract_no": c.contract_no, "customer_name": c.customer_name}
            for c in unsigned_contracts[:3]
        ],
        "visit_tasks": [
            {"id": t.id, "customer_name": t.customer_name, "contract_id": t.contract_id, "overdue_days": t.overdue_days}
            for t in pending_tasks[:3]
        ],
    }
