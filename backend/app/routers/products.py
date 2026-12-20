from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_roles
from ..database import get_db
from ..models import Product, User, ROLE_PRODUCT
from ..schemas import ProductIn
from ..services import ser_product

router = APIRouter(prefix="/api/products", tags=["products"])

CAR_PRICES = {"A200": 200000, "B200": 150000, "C200": 300000, "E200": 400000, "S200": 800000}


@router.get("")
def list_products(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    items = db.query(Product).order_by(Product.id.desc()).all()
    return [ser_product(p) for p in items]


@router.post("")
def create_product(body: ProductIn, db: Session = Depends(get_db),
                   user: User = Depends(require_roles(ROLE_PRODUCT))):
    if body.car_model not in CAR_PRICES:
        raise HTTPException(status_code=400, detail="车型不在产品库中")
    if body.annual_rate not in (3, 5, 8, 12):
        raise HTTPException(status_code=400, detail="年利率仅支持 3%、5%、8%、12%")
    if body.term_months not in (12, 24, 36, 48, 60):
        raise HTTPException(status_code=400, detail="期限仅支持 12、24、36、48、60 个月")
    count = db.query(Product).count()
    p = Product(
        code=f"PD{datetime.now().year}{count + 1:03d}",
        name=body.name.strip(),
        car_model=body.car_model,
        car_price=CAR_PRICES[body.car_model],
        annual_rate=body.annual_rate,
        term_months=body.term_months,
        status=body.status if body.status in ("draft", "active") else "active",
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return ser_product(p)


@router.put("/{pid}")
def update_product(pid: int, body: ProductIn, db: Session = Depends(get_db),
                   user: User = Depends(require_roles(ROLE_PRODUCT))):
    p = db.get(Product, pid)
    if not p:
        raise HTTPException(status_code=404, detail="产品不存在")
    p.name = body.name.strip()
    p.car_model = body.car_model
    p.car_price = CAR_PRICES.get(body.car_model, p.car_price)
    p.annual_rate = body.annual_rate
    p.term_months = body.term_months
    p.status = body.status
    db.commit()
    db.refresh(p)
    return ser_product(p)


@router.post("/{pid}/status")
def toggle_status(pid: int, db: Session = Depends(get_db),
                  user: User = Depends(require_roles(ROLE_PRODUCT))):
    p = db.get(Product, pid)
    if not p:
        raise HTTPException(status_code=404, detail="产品不存在")
    p.status = "offline" if p.status == "active" else "active"
    db.commit()
    db.refresh(p)
    return ser_product(p)
