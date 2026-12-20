from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_roles
from ..database import get_db
from ..models import (
    Contract, DeductionLog, RepaymentSchedule, LoanApplication, User, ROLE_CONTRACT,
)
from ..services import (
    run_daily_deduction, ser_contract, ser_schedule, ser_application, sign_contract,
    sync_collections, create_contract_for_application,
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
def list_contracts(keyword: str = "", db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    q = db.query(Contract)
    if keyword:
        like = f"%{keyword}%"
        q = q.filter(or_(
            Contract.contract_no.like(like),
            Contract.customer_name.like(like),
            Contract.phone.like(like),
        ))
    items = q.order_by(Contract.id.desc()).all()
    return [ser_contract(c) for c in items]


@router.get("/contracts/{cid}")
def get_contract(cid: int, db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    c = db.get(Contract, cid)
    if not c:
        raise HTTPException(status_code=404, detail="合同不存在")
    data = ser_contract(c)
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
    logs = (
        db.query(DeductionLog)
        .filter(DeductionLog.created_at >= datetime(today.year, today.month, today.day))
        .order_by(DeductionLog.id.desc())
        .all()
    )
    rows = []
    for log in logs:
        sch = db.get(RepaymentSchedule, log.schedule_id)
        contract = db.get(Contract, log.contract_id)
        rows.append({
            "id": log.id,
            "contract_no": contract.contract_no if contract else "",
            "customer_name": contract.customer_name if contract else "",
            "period_no": sch.period_no if sch else 0,
            "amount": log.amount,
            "status": log.status,
            "fail_reason": log.fail_reason,
            "time": log.created_at.strftime("%Y-%m-%d %H:%M"),
        })
    return rows


@router.post("/collections/refresh")
def refresh_collections(db: Session = Depends(get_db),
                        user: User = Depends(require_roles(ROLE_CONTRACT))):
    sync_collections(db, date.today())
    db.commit()
    return {"ok": True}
