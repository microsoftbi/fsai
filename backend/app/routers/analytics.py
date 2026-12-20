from collections import Counter, defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import (
    CollectionTask, Contract, LoanApplication, ServiceTicket, User,
)
from ..services import contract_overdue_info

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

CAR_MODELS = ["A200", "B200", "C200", "E200", "S200"]

# 城市 -> (经度, 纬度, 所属省级行政区)
CITY_COORDS = {
    "上海市": (121.47, 31.23, "上海市"),
    "北京市": (116.40, 39.90, "北京市"),
    "广州市": (113.26, 23.13, "广东省"),
    "深圳市": (114.06, 22.54, "广东省"),
    "杭州市": (120.15, 30.28, "浙江省"),
    "成都市": (104.07, 30.57, "四川省"),
    "苏州市": (120.58, 31.30, "江苏省"),
    "南京市": (118.80, 32.06, "江苏省"),
}

STATUS_LABELS = [
    ("pending", "待审批"),
    ("approved", "审批通过"),
    ("rejected", "已拒绝"),
    ("contracted", "已转合同"),
]


@router.get("")
def analytics(
    range_: str = Query("90d", alias="range"),
    city: str = Query("全部"),
    car_model: str = Query("全部"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    today = date.today()
    span = {"7d": 7, "30d": 30, "90d": 90}.get(range_)
    start = today - timedelta(days=span - 1) if span else None

    loans = db.query(LoanApplication).all()
    contracts = db.query(Contract).all()
    tickets = db.query(ServiceTicket).all()
    tasks = db.query(CollectionTask).all()

    cities = sorted({a.city for a in loans if a.city})
    models = [m for m in CAR_MODELS if any(a.car_model == m for a in loans)]
    models += sorted({a.car_model for a in loans if a.car_model and a.car_model not in CAR_MODELS})

    def in_range(d: date) -> bool:
        return start is None or (start <= d <= today)

    f_loans = [
        a for a in loans
        if (city == "全部" or a.city == city)
        and (car_model == "全部" or a.car_model == car_model)
        and in_range(a.created_at.date())
    ]
    f_contracts = [
        c for c in contracts
        if (city == "全部" or c.city == city)
        and (car_model == "全部" or c.car_model == car_model)
        and in_range(c.disbursed_at)
    ]

    contract_by_id = {c.id: c for c in contracts}

    def related_contract_ok(cid) -> bool:
        if city == "全部" and car_model == "全部":
            return True
        c = contract_by_id.get(cid)
        if not c:
            return False
        if city != "全部" and c.city != city:
            return False
        if car_model != "全部" and c.car_model != car_model:
            return False
        return True

    f_tickets = [
        t for t in tickets
        if in_range(t.created_at.date()) and related_contract_ok(t.contract_id)
    ]
    f_tasks = [
        t for t in tasks
        if in_range(t.created_at.date()) and related_contract_ok(t.contract_id)
    ]

    # ---------- 指标卡 ----------
    pending_n = sum(1 for a in f_loans if a.status == "pending")
    approved_n = sum(1 for a in f_loans if a.status in ("approved", "contracted"))
    rejected_n = sum(1 for a in f_loans if a.status == "rejected")
    reviewed_n = approved_n + rejected_n
    approval_rate = round(approved_n / reviewed_n * 100, 1) if reviewed_n else 0.0

    signed = [c for c in f_contracts if c.status != "pending_sign"]
    pending_sign_n = len(f_contracts) - len(signed)
    loan_amount = sum(c.loan_amount for c in signed)
    paid_total = 0.0
    outstanding = 0.0
    for c in signed:
        paid = sum((s.paid_amount or 0) for s in c.schedules if s.status == "paid")
        paid_total += paid
        if c.status in ("active", "overdue"):
            outstanding += max(c.loan_amount - paid, 0)

    overdue_n = 0
    overdue_amount = 0.0
    for c in f_contracts:
        days, unpaid = contract_overdue_info(c, today)
        if days > 0 and unpaid > 0:
            overdue_n += 1
            overdue_amount += unpaid
    overdue_rate = round(overdue_n / len(signed) * 100, 1) if signed else 0.0

    kpis = {
        "applications": len(f_loans),
        "pending": pending_n,
        "approved": approved_n,
        "rejected": rejected_n,
        "approval_rate": approval_rate,
        "contracts": len(f_contracts),
        "pending_sign": pending_sign_n,
        "loan_amount": round(loan_amount, 2),
        "paid_amount": round(paid_total, 2),
        "outstanding": round(outstanding, 2),
        "overdue_contracts": overdue_n,
        "overdue_rate": overdue_rate,
        "overdue_amount": round(overdue_amount, 2),
        "tickets": len(f_tickets),
        "tickets_processing": sum(1 for t in f_tickets if t.status != "closed"),
        "collection_tasks": len(f_tasks),
    }

    # ---------- 趋势（折线图） ----------
    keys, labels = [], []
    if range_ == "all":
        dates = [
            a.created_at.date() for a in loans
            if (city == "全部" or a.city == city) and (car_model == "全部" or a.car_model == car_model)
        ] + [
            c.disbursed_at for c in contracts
            if (city == "全部" or c.city == city) and (car_model == "全部" or c.car_model == car_model)
        ]
        start_d = min(dates) if dates else today
        y, m = start_d.year, start_d.month
        while (y, m) <= (today.year, today.month):
            keys.append(f"{y}-{m:02d}")
            labels.append(f"{y}-{m:02d}")
            m += 1
            if m > 12:
                y, m = y + 1, 1

        def key_of(d: date) -> str:
            return f"{d.year}-{d.month:02d}"
    else:
        for i in range(span):
            d = start + timedelta(days=i)
            keys.append(d)
            labels.append(d.strftime("%m-%d"))

        def key_of(d: date) -> date:
            return d

    app_map = Counter(key_of(a.created_at.date()) for a in f_loans)
    con_map = Counter(key_of(c.disbursed_at) for c in signed)
    amt_map = defaultdict(float)
    for c in signed:
        amt_map[key_of(c.disbursed_at)] += c.loan_amount
    trend = [
        {
            "label": label,
            "applications": app_map.get(k, 0),
            "contracts": con_map.get(k, 0),
            "loan_amount": round(amt_map.get(k, 0.0), 2),
        }
        for k, label in zip(keys, labels)
    ]

    # ---------- 申请状态分布（饼图） ----------
    status_counts = Counter(a.status for a in f_loans)
    status_pie = [
        {"name": label, "value": status_counts.get(k, 0)}
        for k, label in STATUS_LABELS
        if status_counts.get(k, 0) > 0
    ]

    # ---------- 车型业务量（柱状图） ----------
    model_bar = [
        {
            "name": m,
            "applications": sum(1 for a in f_loans if a.car_model == m),
            "contracts": sum(1 for c in f_contracts if c.car_model == m),
        }
        for m in models
    ]

    # ---------- 城市放款分布（地图） ----------
    city_apps = Counter(a.city for a in f_loans)
    city_amt = defaultdict(float)
    for c in signed:
        city_amt[c.city] += c.loan_amount

    map_cities = []
    prov_amt = defaultdict(float)
    for name in sorted(set(city_apps) | set(city_amt)):
        coord = CITY_COORDS.get(name)
        if not coord:
            continue
        lng, lat, prov = coord
        amount = round(city_amt.get(name, 0.0), 2)
        map_cities.append({
            "name": name, "lng": lng, "lat": lat,
            "value": amount, "applications": city_apps.get(name, 0),
        })
        prov_amt[prov] += amount
    map_provinces = [
        {"name": p, "value": round(v, 2)} for p, v in prov_amt.items()
    ]

    return {
        "filters": {"range": range_, "city": city, "car_model": car_model},
        "options": {"cities": cities, "car_models": models},
        "kpis": kpis,
        "trend": trend,
        "status_pie": status_pie,
        "model_bar": model_bar,
        "map_cities": map_cities,
        "map_provinces": map_provinces,
    }
