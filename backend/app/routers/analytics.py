from collections import defaultdict
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import (
    CollectionTask, Contract, LoanApplication, RepaymentSchedule, ServiceTicket, User,
)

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
    if range_ not in ("7d", "30d", "90d"):
        range_ = "all"
    span = {"7d": 7, "30d": 30, "90d": 90}.get(range_)
    start = today - timedelta(days=span - 1) if span else None
    start_dt = datetime.combine(start, time.min) if start else None
    end_dt = datetime.combine(today, time.max)

    l_base = []
    if city != "全部":
        l_base.append(LoanApplication.city == city)
    if car_model != "全部":
        l_base.append(LoanApplication.car_model == car_model)
    loan_conds = list(l_base)
    if start_dt:
        loan_conds += [LoanApplication.created_at >= start_dt, LoanApplication.created_at <= end_dt]

    c_base = []
    if city != "全部":
        c_base.append(Contract.city == city)
    if car_model != "全部":
        c_base.append(Contract.car_model == car_model)
    con_conds = list(c_base)
    if start:
        con_conds += [Contract.disbursed_at >= start, Contract.disbursed_at <= today]

    # ---------- 指标卡 ----------
    status_rows = (
        db.query(LoanApplication.status, func.count(LoanApplication.id))
        .filter(*loan_conds).group_by(LoanApplication.status).all()
    )
    status_counts = {k: v for k, v in status_rows}
    applications = sum(status_counts.values())
    pending_n = status_counts.get("pending", 0)
    approved_n = status_counts.get("approved", 0) + status_counts.get("contracted", 0)
    rejected_n = status_counts.get("rejected", 0)
    reviewed_n = approved_n + rejected_n
    approval_rate = round(approved_n / reviewed_n * 100, 1) if reviewed_n else 0.0

    contracts_total = db.query(func.count(Contract.id)).filter(*con_conds).scalar() or 0
    pending_sign_n = db.query(func.count(Contract.id)).filter(
        Contract.status == "pending_sign", *con_conds).scalar() or 0
    signed_n = contracts_total - pending_sign_n
    loan_amount = db.query(func.coalesce(func.sum(Contract.loan_amount), 0)).filter(
        Contract.status != "pending_sign", *con_conds).scalar() or 0

    paid_sched = db.query(func.coalesce(func.sum(RepaymentSchedule.paid_amount), 0)).join(
        Contract, Contract.id == RepaymentSchedule.contract_id
    ).filter(
        RepaymentSchedule.status == "paid",
        Contract.status != "pending_sign",
        *con_conds,
    ).scalar() or 0
    no_sched = ~exists(select(RepaymentSchedule.id).where(
        RepaymentSchedule.contract_id == Contract.id))
    settled_repay = db.query(func.coalesce(func.sum(Contract.total_repay), 0)).filter(
        Contract.status == "settled", no_sched, *con_conds).scalar() or 0
    paid_total = float(paid_sched) + float(settled_repay)

    active_principal = db.query(func.coalesce(func.sum(Contract.loan_amount), 0)).filter(
        Contract.status.in_(["active", "overdue"]), *con_conds).scalar() or 0
    active_paid = db.query(func.coalesce(func.sum(RepaymentSchedule.paid_amount), 0)).join(
        Contract, Contract.id == RepaymentSchedule.contract_id
    ).filter(
        Contract.status.in_(["active", "overdue"]),
        RepaymentSchedule.status == "paid",
        *con_conds,
    ).scalar() or 0
    outstanding = max(float(active_principal) - float(active_paid), 0)

    overdue_rows = (
        db.query(
            RepaymentSchedule.contract_id,
            func.sum(RepaymentSchedule.total - func.coalesce(RepaymentSchedule.paid_amount, 0)),
        )
        .join(Contract, Contract.id == RepaymentSchedule.contract_id)
        .filter(
            RepaymentSchedule.status.in_(["failed", "overdue"]),
            RepaymentSchedule.due_date < today,
            *con_conds,
        )
        .group_by(RepaymentSchedule.contract_id)
        .all()
    )
    overdue_n = sum(1 for _, unpaid in overdue_rows if (unpaid or 0) > 0)
    overdue_amount = sum((unpaid or 0) for _, unpaid in overdue_rows if (unpaid or 0) > 0)
    overdue_rate = round(overdue_n / signed_n * 100, 1) if signed_n else 0.0

    t_conds = []
    if start_dt:
        t_conds += [ServiceTicket.created_at >= start_dt, ServiceTicket.created_at <= end_dt]
    if city != "全部" or car_model != "全部":
        tq = db.query(ServiceTicket).join(Contract, Contract.id == ServiceTicket.contract_id)
        if city != "全部":
            t_conds.append(Contract.city == city)
        if car_model != "全部":
            t_conds.append(Contract.car_model == car_model)
    else:
        tq = db.query(ServiceTicket)
    tickets_n = tq.filter(*t_conds).count()
    tickets_processing = tq.filter(*t_conds, ServiceTicket.status != "closed").count()

    c_conds = []
    if start_dt:
        c_conds += [CollectionTask.created_at >= start_dt, CollectionTask.created_at <= end_dt]
    if city != "全部":
        c_conds.append(Contract.city == city)
    if car_model != "全部":
        c_conds.append(Contract.car_model == car_model)
    collection_tasks = (
        db.query(func.count(CollectionTask.id))
        .join(Contract, Contract.id == CollectionTask.contract_id)
        .filter(*c_conds).scalar() or 0
    )

    kpis = {
        "applications": applications,
        "pending": pending_n,
        "approved": approved_n,
        "rejected": rejected_n,
        "approval_rate": approval_rate,
        "contracts": contracts_total,
        "pending_sign": pending_sign_n,
        "loan_amount": round(float(loan_amount), 2),
        "paid_amount": round(paid_total, 2),
        "outstanding": round(outstanding, 2),
        "overdue_contracts": overdue_n,
        "overdue_rate": overdue_rate,
        "overdue_amount": round(float(overdue_amount), 2),
        "tickets": tickets_n,
        "tickets_processing": tickets_processing,
        "collection_tasks": collection_tasks,
    }

    # ---------- 趋势（折线图） ----------
    keys, labels = [], []
    if range_ == "all":
        e1 = db.query(func.min(LoanApplication.created_at)).filter(*l_base).scalar()
        e2 = db.query(func.min(Contract.disbursed_at)).filter(*c_base).scalar()
        candidates = []
        if e1:
            candidates.append(e1.date() if isinstance(e1, datetime) else e1)
        if e2:
            candidates.append(e2)
        start_d = min(candidates) if candidates else today
        y, m = start_d.year, start_d.month
        while (y, m) <= (today.year, today.month):
            key = f"{y}-{m:02d}"
            keys.append(key)
            labels.append(key)
            m += 1
            if m > 12:
                y, m = y + 1, 1
        app_rows = (
            db.query(func.strftime("%Y-%m", LoanApplication.created_at), func.count(LoanApplication.id))
            .filter(*loan_conds)
            .group_by(func.strftime("%Y-%m", LoanApplication.created_at)).all()
        )
        con_rows = (
            db.query(
                func.strftime("%Y-%m", Contract.disbursed_at),
                func.count(Contract.id),
                func.coalesce(func.sum(Contract.loan_amount), 0),
            )
            .filter(Contract.status != "pending_sign", *con_conds)
            .group_by(func.strftime("%Y-%m", Contract.disbursed_at)).all()
        )
    else:
        for i in range(span):
            d = start + timedelta(days=i)
            keys.append(d.isoformat())
            labels.append(d.strftime("%m-%d"))
        app_rows = (
            db.query(func.date(LoanApplication.created_at), func.count(LoanApplication.id))
            .filter(*loan_conds)
            .group_by(func.date(LoanApplication.created_at)).all()
        )
        con_rows = (
            db.query(
                func.date(Contract.disbursed_at),
                func.count(Contract.id),
                func.coalesce(func.sum(Contract.loan_amount), 0),
            )
            .filter(Contract.status != "pending_sign", *con_conds)
            .group_by(func.date(Contract.disbursed_at)).all()
        )

    app_map = {k: v for k, v in app_rows}
    con_map = {k: v for k, v, _ in con_rows}
    amt_map = {k: v for k, _, v in con_rows}
    trend = [
        {
            "label": label,
            "applications": app_map.get(k, 0),
            "contracts": con_map.get(k, 0),
            "loan_amount": round(float(amt_map.get(k, 0) or 0), 2),
        }
        for k, label in zip(keys, labels)
    ]

    # ---------- 申请状态分布（饼图） ----------
    status_pie = [
        {"name": label, "value": status_counts.get(k, 0)}
        for k, label in STATUS_LABELS
        if status_counts.get(k, 0) > 0
    ]

    # ---------- 车型业务量（柱状图） ----------
    all_models = [m for (m,) in db.query(LoanApplication.car_model).distinct().all() if m]
    models = [m for m in CAR_MODELS if m in all_models] + sorted(
        m for m in all_models if m not in CAR_MODELS)
    app_by_model = dict(
        db.query(LoanApplication.car_model, func.count(LoanApplication.id))
        .filter(*loan_conds).group_by(LoanApplication.car_model).all()
    )
    con_by_model = dict(
        db.query(Contract.car_model, func.count(Contract.id))
        .filter(*con_conds).group_by(Contract.car_model).all()
    )
    model_bar = [
        {
            "name": m,
            "applications": app_by_model.get(m, 0),
            "contracts": con_by_model.get(m, 0),
        }
        for m in models
    ]

    # ---------- 城市放款分布（地图） ----------
    city_apps = dict(
        db.query(LoanApplication.city, func.count(LoanApplication.id))
        .filter(*loan_conds).group_by(LoanApplication.city).all()
    )
    city_amt = dict(
        db.query(Contract.city, func.coalesce(func.sum(Contract.loan_amount), 0))
        .filter(Contract.status != "pending_sign", *con_conds)
        .group_by(Contract.city).all()
    )
    map_cities = []
    prov_amt = defaultdict(float)
    for name in sorted(set(city_apps) | set(city_amt)):
        coord = CITY_COORDS.get(name)
        if not coord:
            continue
        lng, lat, prov = coord
        amount = float(city_amt.get(name, 0) or 0)
        map_cities.append({
            "name": name, "lng": lng, "lat": lat,
            "value": round(amount, 2), "applications": int(city_apps.get(name, 0)),
        })
        prov_amt[prov] += amount
    map_provinces = [
        {"name": p, "value": round(v, 2)} for p, v in prov_amt.items()
    ]

    cities = sorted(c for (c,) in db.query(LoanApplication.city).distinct().all() if c)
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
