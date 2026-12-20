from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Contract, LoanApplication, ServiceTicket, User
from ..schemas import TicketIn, TicketUpdateIn
from ..services import next_no, ser_contract, ser_ticket

router = APIRouter(prefix="/api/service", tags=["service"])


@router.get("/tickets")
def list_tickets(status: str = "", contract_id: int = 0, page: int = 1, page_size: int = 20,
                 db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    page = max(1, page)
    page_size = min(max(1, page_size), 200)
    q = db.query(ServiceTicket)
    if contract_id:
        q = q.filter(ServiceTicket.contract_id == contract_id)
    if status in ("processing", "closed"):
        q = q.filter(ServiceTicket.status == status)
    total = q.count()
    items = q.order_by(ServiceTicket.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    total_all = db.query(func.count(ServiceTicket.id)).scalar() or 0
    processing = db.query(func.count(ServiceTicket.id)).filter(
        ServiceTicket.status == "processing").scalar() or 0
    return {
        "items": [ser_ticket(t) for t in items],
        "total": total, "total_all": total_all, "processing": processing,
        "page": page, "page_size": page_size,
    }


@router.post("/tickets")
def create_ticket(body: TicketIn, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    if not body.customer_name.strip() or not body.phone.strip():
        raise HTTPException(status_code=400, detail="客户姓名与手机号必填")
    if body.contract_id is not None and not db.get(Contract, body.contract_id):
        raise HTTPException(status_code=400, detail="关联的合同不存在")
    t = ServiceTicket(
        ticket_no=next_no(db, ServiceTicket.ticket_no, "CS"),
        contract_id=body.contract_id,
        customer_name=body.customer_name.strip(),
        phone=body.phone.strip(),
        category=body.category,
        channel=body.channel,
        description=body.description.strip(),
        handler=body.handler or user.name,
        status="processing",
        created_at=datetime.now(),
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return ser_ticket(t)


@router.put("/tickets/{tid}")
def update_ticket(tid: int, body: TicketUpdateIn, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    t = db.get(ServiceTicket, tid)
    if not t:
        raise HTTPException(status_code=404, detail="工单不存在")
    if body.result is not None:
        t.result = body.result
    if body.status == "closed":
        t.status = "closed"
        t.closed_at = datetime.now()
    db.commit()
    db.refresh(t)
    return ser_ticket(t)


@router.get("/customer")
def lookup_customer(q: str = "", db: Session = Depends(get_db),
                    user: User = Depends(get_current_user)):
    """按手机号 / 身份证号 / 合同号查询客户还款情况。"""
    q = q.strip()
    if not q:
        return {"contracts": [], "application": None}
    like = f"%{q}%"
    contracts = (
        db.query(Contract)
        .filter(or_(
            Contract.phone.like(like),
            Contract.id_card.like(like),
            Contract.contract_no.like(like),
            Contract.customer_name.like(like),
        ))
        .order_by(Contract.id.desc())
        .limit(50)
        .all()
    )
    app = (
        db.query(LoanApplication)
        .filter(or_(
            LoanApplication.phone.like(like),
            LoanApplication.id_card.like(like),
            LoanApplication.app_no.like(like),
            LoanApplication.customer_name.like(like),
        ))
        .order_by(LoanApplication.id.desc())
        .first()
    )
    result = {"contracts": [ser_contract(c) for c in contracts], "application": None}
    if app:
        result["application"] = {
            "app_no": app.app_no, "customer_name": app.customer_name,
            "status": app.status, "product_name": app.product_name,
            "loan_amount": app.loan_amount,
        }
    return result
