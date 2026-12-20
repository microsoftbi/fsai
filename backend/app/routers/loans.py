from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_roles
from ..database import get_db
from ..models import LoanApplication, Product, User, ROLE_ENTRY, ROLE_APPROVER, ROLE_ADMIN
from ..schemas import LoanIn, ApproveIn
from ..services import next_no, ser_application, calc_monthly

router = APIRouter(prefix="/api", tags=["loans"])


@router.get("/loans")
def list_loans(status: str = "", keyword: str = "", page: int = 1, page_size: int = 20,
               db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    page = max(1, page)
    page_size = min(max(1, page_size), 100)
    q = db.query(LoanApplication)
    if status:
        q = q.filter(LoanApplication.status == status)
    if keyword.strip():
        like = f"%{keyword.strip()}%"
        q = q.filter(or_(
            LoanApplication.app_no.like(like),
            LoanApplication.customer_name.like(like),
            LoanApplication.phone.like(like),
        ))
    total = q.count()
    items = q.order_by(LoanApplication.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [ser_application(a) for a in items],
        "total": total, "page": page, "page_size": page_size,
    }


@router.get("/approval/pending")
def approval_pending(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    items = (
        db.query(LoanApplication)
        .filter(LoanApplication.status == "pending")
        .order_by(LoanApplication.submitted_at.asc())
        .limit(200)
        .all()
    )
    return {"items": [ser_application(a) for a in items], "total": len(items)}


@router.get("/approval/history")
def approval_history(status: str = "", page: int = 1, page_size: int = 20,
                     db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    page = max(1, page)
    page_size = min(max(1, page_size), 100)
    q = db.query(LoanApplication).filter(
        LoanApplication.status.in_(["approved", "rejected", "contracted"])
    )
    if status in ("approved", "rejected", "contracted"):
        q = q.filter(LoanApplication.status == status)
    total = q.count()
    items = (
        q.order_by(LoanApplication.reviewed_at.desc(), LoanApplication.id.desc())
        .offset((page - 1) * page_size).limit(page_size).all()
    )
    return {
        "items": [ser_application(a) for a in items],
        "total": total, "page": page, "page_size": page_size,
    }


@router.get("/approval/summary")
def approval_summary(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    today = date.today()
    today_start = datetime.combine(today, datetime.min.time())
    pending_count = db.query(func.count(LoanApplication.id)).filter(
        LoanApplication.status == "pending").scalar() or 0
    reviewed_total = db.query(func.count(LoanApplication.id)).filter(
        LoanApplication.status.in_(["approved", "rejected", "contracted"])).scalar() or 0
    approved_total = db.query(func.count(LoanApplication.id)).filter(
        LoanApplication.status.in_(["approved", "contracted"])).scalar() or 0
    contracted_count = db.query(func.count(LoanApplication.id)).filter(
        LoanApplication.status == "contracted").scalar() or 0
    today_reviewed = db.query(func.count(LoanApplication.id)).filter(
        LoanApplication.status.in_(["approved", "rejected", "contracted"]),
        LoanApplication.reviewed_at >= today_start,
    ).scalar() or 0
    today_approved = db.query(func.count(LoanApplication.id)).filter(
        LoanApplication.status.in_(["approved", "contracted"]),
        LoanApplication.reviewed_at >= today_start,
    ).scalar() or 0
    pass_rate = round(approved_total / reviewed_total * 1000) / 10 if reviewed_total else 0
    return {
        "pending_count": pending_count,
        "today_reviewed": today_reviewed,
        "today_approved": today_approved,
        "today_rejected": today_reviewed - today_approved,
        "pass_rate": pass_rate,
        "contracted_count": contracted_count,
    }


@router.get("/loans/{lid}")
def get_loan(lid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    a = db.get(LoanApplication, lid)
    if not a:
        raise HTTPException(status_code=404, detail="申请单不存在")
    return ser_application(a)


@router.post("/loans")
def create_loan(body: LoanIn, db: Session = Depends(get_db),
                user: User = Depends(require_roles(ROLE_ENTRY))):
    product = db.get(Product, body.product_id)
    if not product:
        raise HTTPException(status_code=400, detail="请选择有效的贷款产品")
    if product.status != "active":
        raise HTTPException(status_code=400, detail="该产品未上架，无法受理")
    if not body.customer_name.strip() or not body.phone.strip():
        raise HTTPException(status_code=400, detail="客户姓名与手机号必填")
    if len(body.id_card) != 18:
        raise HTTPException(status_code=400, detail="身份证号需为 18 位")
    if body.loan_amount <= 0 or body.loan_amount > product.car_price:
        raise HTTPException(status_code=400, detail="贷款金额需大于 0 且不超过车价")

    app = LoanApplication(
        app_no=next_no(db, LoanApplication.app_no, "LN"),
        customer_name=body.customer_name.strip(),
        id_card=body.id_card.strip(),
        phone=body.phone.strip(),
        city=body.city,
        education=body.education,
        marital_status=body.marital_status,
        has_house=body.has_house,
        has_overdue_credit=body.has_overdue_credit,
        has_children=body.has_children,
        monthly_income=body.monthly_income,
        employer=body.employer.strip(),
        occupation=body.occupation.strip(),
        product_id=product.id,
        product_name=product.name,
        car_model=product.car_model,
        car_price=product.car_price,
        annual_rate=product.annual_rate,
        term_months=product.term_months,
        store_name=body.store_name,
        loan_amount=body.loan_amount,
        down_payment_ratio=body.down_payment_ratio,
        status="pending",
        created_by=user.name,
        created_at=datetime.now(),
        submitted_at=datetime.now(),
    )
    db.add(app)
    db.commit()
    db.refresh(app)
    return ser_application(app)


@router.put("/loans/{lid}")
def update_loan(lid: int, body: LoanIn, db: Session = Depends(get_db),
                user: User = Depends(require_roles(ROLE_ENTRY))):
    """修改被拒绝的贷款申请并重新提交审批。"""
    a = db.get(LoanApplication, lid)
    if not a:
        raise HTTPException(status_code=404, detail="申请单不存在")
    if a.status != "rejected":
        raise HTTPException(status_code=400, detail="仅已拒绝的申请可以修改并重新提交")
    product = db.get(Product, body.product_id)
    if not product:
        raise HTTPException(status_code=400, detail="请选择有效的贷款产品")
    if product.status != "active":
        raise HTTPException(status_code=400, detail="该产品未上架，无法受理")
    if not body.customer_name.strip() or not body.phone.strip():
        raise HTTPException(status_code=400, detail="客户姓名与手机号必填")
    if len(body.id_card) != 18:
        raise HTTPException(status_code=400, detail="身份证号需为 18 位")
    if body.loan_amount <= 0 or body.loan_amount > product.car_price:
        raise HTTPException(status_code=400, detail="贷款金额需大于 0 且不超过车价")

    a.customer_name = body.customer_name.strip()
    a.id_card = body.id_card.strip()
    a.phone = body.phone.strip()
    a.city = body.city
    a.education = body.education
    a.marital_status = body.marital_status
    a.has_house = body.has_house
    a.has_overdue_credit = body.has_overdue_credit
    a.has_children = body.has_children
    a.monthly_income = body.monthly_income
    a.employer = body.employer.strip()
    a.occupation = body.occupation.strip()
    a.product_id = product.id
    a.product_name = product.name
    a.car_model = product.car_model
    a.car_price = product.car_price
    a.annual_rate = product.annual_rate
    a.term_months = product.term_months
    a.store_name = body.store_name
    a.loan_amount = body.loan_amount
    a.down_payment_ratio = body.down_payment_ratio
    a.status = "pending"
    a.submitted_at = datetime.now()
    a.reviewer_name = None
    a.reviewed_at = None
    a.review_comment = None
    db.commit()
    db.refresh(a)
    return ser_application(a)


@router.post("/loans/{lid}/review")
def review_loan(lid: int, body: ApproveIn, db: Session = Depends(get_db),
                user: User = Depends(require_roles(ROLE_APPROVER))):
    a = db.get(LoanApplication, lid)
    if not a:
        raise HTTPException(status_code=404, detail="申请单不存在")
    if a.status != "pending":
        raise HTTPException(status_code=400, detail="该申请已处理，不能重复审批")
    if body.action not in ("approve", "reject"):
        raise HTTPException(status_code=400, detail="无效的审批动作")
    a.reviewer_name = user.name
    a.reviewed_at = datetime.now()
    a.review_comment = body.comment.strip()
    if body.action == "reject":
        if not a.review_comment:
            raise HTTPException(status_code=400, detail="拒绝申请时必须填写审批意见")
        a.status = "rejected"
        db.commit()
        return {"application": ser_application(a)}
    # 审批通过仅标记状态，合同由合同管理模块生成
    a.status = "approved"
    db.commit()
    db.refresh(a)
    return {"application": ser_application(a)}


@router.get("/loans/{lid}/preview")
def preview_loan(lid: int, db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    a = db.get(LoanApplication, lid)
    if not a:
        raise HTTPException(status_code=404, detail="申请单不存在")
    return {"monthly_payment": calc_monthly(a.loan_amount, a.annual_rate, a.term_months)}
