"""生成 10 万条历史业务数据（时间跨度 2010-2026），追加到现有数据库。

用法：在 backend 目录下执行
    .venv/bin/python scripts/generate_history.py --count 100000
"""
import argparse
import os
import random
import sys
import time as _time
from collections import defaultdict
from datetime import date, datetime, time, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import text  # noqa: E402

from app.database import SessionLocal, engine  # noqa: E402
from app.models import (  # noqa: E402
    Contract, LoanApplication, RepaymentSchedule, ServiceTicket, Product, User,
)
from app.services import (  # noqa: E402
    add_months, build_schedule, sync_collections,
)

CITY_INFO = {
    "上海市": (0.22, "310101", "上海浦东星徽 4S 店"),
    "北京市": (0.16, "110105", "北京朝阳奥通 4S 店"),
    "广州市": (0.12, "440106", "广州天河星耀 4S 店"),
    "深圳市": (0.12, "440305", "深圳南山鹏驰 4S 店"),
    "杭州市": (0.10, "330106", "杭州西湖之江 4S 店"),
    "成都市": (0.09, "510107", "成都武侯锦程 4S 店"),
    "苏州市": (0.10, "320506", "苏州园区星悦 4S 店"),
    "南京市": (0.09, "320105", "南京建邺金陵 4S 店"),
}
CITIES = list(CITY_INFO.keys())
CITY_WEIGHTS = [CITY_INFO[c][0] for c in CITIES]

EDU = ["本科", "大专", "高中及以下", "硕士及以上"]
EDU_W = [0.45, 0.30, 0.15, 0.10]
MARITAL = ["已婚", "未婚", "离异"]
MARITAL_W = [0.62, 0.30, 0.08]
# 职业：(名称, 权重, 月收入下限, 月收入上限, 单位类型)
OCCUPATIONS = [
    ("企业职员", 0.24, 8000, 30000, "company"),
    ("个体经营者", 0.14, 10000, 60000, "self"),
    ("公务员", 0.08, 8000, 25000, "company"),
    ("事业单位职员", 0.08, 7000, 22000, "company"),
    ("教师", 0.07, 7000, 20000, "company"),
    ("医生", 0.05, 12000, 40000, "company"),
    ("工程师", 0.12, 12000, 45000, "company"),
    ("财务/会计", 0.06, 7000, 25000, "company"),
    ("销售人员", 0.09, 8000, 35000, "company"),
    ("自由职业", 0.04, 5000, 30000, "free"),
    ("其他", 0.03, 5000, 25000, "company"),
]
EMPLOYERS = [
    "上海汽车集团股份有限公司", "中国建设银行股份有限公司", "国家电网有限公司",
    "华为技术有限公司", "阿里巴巴（中国）有限公司", "腾讯科技（深圳）有限公司",
    "北京字节跳动科技有限公司", "比亚迪股份有限公司", "中国石油化工集团有限公司",
    "京东集团股份有限公司", "小米科技有限责任公司", "广州汽车集团股份有限公司",
    "中国移动通信集团有限公司", "招商银行股份有限公司", "顺丰速运有限公司",
    "美团科技有限公司", "中国建筑集团有限公司", "中国铁路工程集团有限公司",
    "苏宁易购集团股份有限公司", "上海浦东发展银行股份有限公司",
]
FAIL_REASONS = ["账户余额不足", "银行卡已冻结", "单笔限额超限", "银行卡已挂失"]
APPROVE_COMMENTS = ["资质良好，同意放款", "收入稳定，同意", "资料齐全，审批通过", "符合准入条件，同意"]
REJECT_COMMENTS = [
    "征信存在逾期记录且名下无房产，不符合准入条件",
    "收入证明不足，还款能力存疑",
    "贷款金额与所选产品不匹配，请调整后重新提交",
    "客户资料不完整，请补充后重新提交",
]
TICKET_CATEGORIES = [
    "当前还款情况咨询", "扣款失败原因咨询", "提前还款规则咨询",
    "还款计划变更申请", "合同签署进度查询", "其他",
]
TICKET_CHANNELS = ["电话", "在线", "电话", "电话", "在线"]
TICKET_DESC = [
    "客户来电询问本期应还金额与罚息",
    "咨询扣款失败后的处理方式",
    "咨询提前结清是否需要手续费",
    "申请调整还款日",
    "询问合同签署进度",
    "咨询结清证明开具流程",
    "反馈未收到还款提醒短信",
    "咨询更换扣款银行卡流程",
]
TICKET_RESULT = ["已解答并告知客户", "已处理并回访客户", "已提交相关岗位处理", "已告知客户办理流程"]

SURNAMES = list("王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤")
GIVEN = list("伟芳娜敏静丽强磊军洋勇艳杰娟涛明超秀霞平刚桂英华建国文辉玉兰俊峰欣怡子轩浩然雨桐思远嘉怡晓东志强雪梅海燕")

REGION_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 5, 8, 4, 2, 1, 6, 4]
REGION_WEIGHTS = REGION_WEIGHTS[:17]


def make_id_card(region: str, birth: date, seq: int) -> str:
    body = f"{region}{birth:%Y%m%d}{seq:03d}"
    weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
    total = sum(int(body[i]) * weights[i] for i in range(17))
    check = "10X98765432"[total % 11]
    return body + check


def make_phone(rng: random.Random) -> str:
    prefix = rng.choice(["138", "139", "137", "136", "135", "158", "159", "186", "187", "188", "189", "133", "153", "156", "185"])
    return prefix + "".join(rng.choice("0123456789") for _ in range(8))


def make_name(rng: random.Random) -> str:
    surname = rng.choice(SURNAMES)
    n = rng.choice([1, 2, 2])
    return surname + "".join(rng.choice(GIVEN) for _ in range(n))


def ensure_indexes():
    stmts = [
        "CREATE INDEX IF NOT EXISTS idx_la_created ON loan_applications(created_at)",
        "CREATE INDEX IF NOT EXISTS idx_la_status ON loan_applications(status)",
        "CREATE INDEX IF NOT EXISTS idx_la_city ON loan_applications(city)",
        "CREATE INDEX IF NOT EXISTS idx_la_model ON loan_applications(car_model)",
        "CREATE INDEX IF NOT EXISTS idx_la_phone ON loan_applications(phone)",
        "CREATE INDEX IF NOT EXISTS idx_la_idcard ON loan_applications(id_card)",
        "CREATE INDEX IF NOT EXISTS idx_ct_disbursed ON contracts(disbursed_at)",
        "CREATE INDEX IF NOT EXISTS idx_ct_status ON contracts(status)",
        "CREATE INDEX IF NOT EXISTS idx_ct_city ON contracts(city)",
        "CREATE INDEX IF NOT EXISTS idx_ct_model ON contracts(car_model)",
        "CREATE INDEX IF NOT EXISTS idx_ct_app ON contracts(application_id)",
        "CREATE INDEX IF NOT EXISTS idx_ct_phone ON contracts(phone)",
        "CREATE INDEX IF NOT EXISTS idx_ct_idcard ON contracts(id_card)",
        "CREATE INDEX IF NOT EXISTS idx_rs_contract ON repayment_schedules(contract_id)",
        "CREATE INDEX IF NOT EXISTS idx_rs_contract_status ON repayment_schedules(contract_id, status)",
        "CREATE INDEX IF NOT EXISTS idx_rs_due ON repayment_schedules(due_date)",
        "CREATE INDEX IF NOT EXISTS idx_rs_status ON repayment_schedules(status)",
        "CREATE INDEX IF NOT EXISTS idx_dl_contract ON deduction_logs(contract_id)",
        "CREATE INDEX IF NOT EXISTS idx_dl_created ON deduction_logs(created_at)",
        "CREATE INDEX IF NOT EXISTS idx_st_contract ON service_tickets(contract_id)",
        "CREATE INDEX IF NOT EXISTS idx_st_created ON service_tickets(created_at)",
        "CREATE INDEX IF NOT EXISTS idx_st_status ON service_tickets(status)",
        "CREATE INDEX IF NOT EXISTS idx_cot_contract ON collection_tasks(contract_id)",
        "CREATE INDEX IF NOT EXISTS idx_cot_status ON collection_tasks(status)",
        "CREATE INDEX IF NOT EXISTS idx_cot_created ON collection_tasks(created_at)",
    ]
    with engine.begin() as conn:
        for s in stmts:
            conn.execute(text(s))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--count", type=int, default=100000)
    ap.add_argument("--start", default="2010-01-01")
    ap.add_argument("--seed", type=int, default=20261221)
    args = ap.parse_args()

    rng = random.Random(args.seed)
    t0 = _time.time()
    db = SessionLocal()
    try:
        existing = db.query(LoanApplication).count()
        if existing > 50000:
            print(f"当前已有 {existing} 条贷款申请，已生成过历史数据，跳过。")
            return

        products = db.query(Product).filter(Product.status == "active").all()
        if not products:
            print("未找到已上架产品，请先初始化种子数据。")
            return
        user_entry = db.query(User).filter(User.role == "贷款申请录入员").first()
        user_approver = db.query(User).filter(User.role == "贷款申请审批员").first()
        entry_name = user_entry.name if user_entry else "陈晨"
        approver_name = user_approver.name if user_approver else "赵磊"

        today = date.today()
        now = datetime.now()
        start_date = date.fromisoformat(args.start)
        end_date = today - timedelta(days=2)

        ensure_indexes()

        loan_columns = [c.name for c in LoanApplication.__table__.columns]
        contract_columns = [c.name for c in Contract.__table__.columns]
        schedule_columns = [c.name for c in RepaymentSchedule.__table__.columns]
        ticket_columns = [c.name for c in ServiceTicket.__table__.columns]

        next_loan_id = (db.query(LoanApplication.id).order_by(LoanApplication.id.desc()).limit(1).scalar() or 0) + 1
        next_contract_id = (db.query(Contract.id).order_by(Contract.id.desc()).limit(1).scalar() or 0) + 1
        next_sched_id = (db.query(RepaymentSchedule.id).order_by(RepaymentSchedule.id.desc()).limit(1).scalar() or 0) + 1
        next_ticket_id = (db.query(ServiceTicket.id).order_by(ServiceTicket.id.desc()).limit(1).scalar() or 0) + 1

        app_seq = defaultdict(int)
        contract_seq = defaultdict(int)
        ticket_seq = defaultdict(int)

        loan_buf, contract_buf, sched_buf, ticket_buf = [], [], [], []
        generated_contracts = []  # (id, name, phone)
        stats = defaultdict(int)

        def flush_loans():
            if loan_buf:
                db.execute(LoanApplication.__table__.insert(), loan_buf)
                loan_buf.clear()

        def flush_contracts():
            if contract_buf:
                db.execute(Contract.__table__.insert(), contract_buf)
                contract_buf.clear()

        def flush_schedules():
            if sched_buf:
                db.execute(RepaymentSchedule.__table__.insert(), sched_buf)
                sched_buf.clear()

        def flush_tickets():
            if ticket_buf:
                db.execute(ServiceTicket.__table__.insert(), ticket_buf)
                ticket_buf.clear()

        def build_app(created: datetime, status: str):
            nonlocal next_loan_id
            city = rng.choices(CITIES, weights=CITY_WEIGHTS, k=1)[0]
            _, region, store = CITY_INFO[city]
            p = rng.choice(products)
            ratio = rng.uniform(0.55, 0.95)
            amount = min(p.car_price, max(10000, round(p.car_price * ratio / 1000) * 1000))
            down_ratio = round((1 - amount / p.car_price) * 100)
            marital = rng.choices(MARITAL, weights=MARITAL_W, k=1)[0]
            occ_meta = rng.choices(OCCUPATIONS, weights=[o[1] for o in OCCUPATIONS], k=1)[0]
            occupation = occ_meta[0]
            if occ_meta[4] == "self":
                employer = "个人经营"
            elif occ_meta[4] == "free":
                employer = "自由职业"
            else:
                employer = rng.choice(EMPLOYERS)
            monthly_income = float(round(rng.randint(occ_meta[2], occ_meta[3]) / 100) * 100)
            birth = date(rng.randint(1965, 2002), rng.randint(1, 12), rng.randint(1, 28))
            name = make_name(rng)
            phone = make_phone(rng)
            id_card = make_id_card(region, birth, rng.randint(0, 999))
            reviewed = status in ("approved", "rejected", "contracted")
            reviewed_at = created + timedelta(hours=rng.randint(2, 8)) if reviewed else None
            if reviewed_at and reviewed_at > now:
                reviewed_at = now - timedelta(minutes=rng.randint(5, 60))
            comment = None
            if status == "rejected":
                comment = rng.choice(REJECT_COMMENTS)
            elif status in ("approved", "contracted"):
                comment = rng.choice(APPROVE_COMMENTS)
            day_key = created.strftime("%Y%m%d")
            app_seq[day_key] += 1
            app_id = next_loan_id
            next_loan_id += 1
            row = {
                "id": app_id,
                "app_no": f"LN{day_key}{100 + app_seq[day_key]:03d}",
                "customer_name": name, "id_card": id_card, "phone": phone, "city": city,
                "education": rng.choices(EDU, weights=EDU_W, k=1)[0],
                "marital_status": marital,
                "has_house": rng.random() < (0.7 if marital == "已婚" else 0.35),
                "has_overdue_credit": rng.random() < 0.07,
                "has_children": rng.random() < (0.6 if marital == "已婚" else 0.1),
                "monthly_income": monthly_income, "employer": employer, "occupation": occupation,
                "product_id": p.id, "product_name": p.name, "car_model": p.car_model,
                "car_price": p.car_price, "annual_rate": p.annual_rate,
                "term_months": p.term_months, "store_name": store,
                "loan_amount": float(amount), "down_payment_ratio": float(down_ratio),
                "status": status, "created_by": entry_name,
                "created_at": created, "submitted_at": created,
                "reviewer_name": approver_name if reviewed else None,
                "reviewed_at": reviewed_at,
                "review_comment": comment,
            }
            return row, p

        def add_contract(app_row, p):
            nonlocal next_contract_id, next_sched_id
            created_d = app_row["created_at"].date()
            disbursed = min(today, created_d + timedelta(days=rng.randint(1, 3)))
            term = p.term_months
            first_due = add_months(disbursed, 1)
            maturity = add_months(first_due, term - 1)
            rows, monthly = build_schedule(app_row["loan_amount"], p.annual_rate, term, first_due)
            total_repay = round(sum(r["total"] for r in rows), 2)

            status = "settled" if maturity < today else "active"
            if status == "active" and (today - disbursed).days <= 2 and rng.random() < 0.35:
                status = "pending_sign"

            cid = next_contract_id
            next_contract_id += 1
            day_key = disbursed.strftime("%Y%m%d")
            contract_seq[day_key] += 1
            signed = status != "pending_sign"
            c_row = {
                "id": cid,
                "contract_no": f"CT{day_key}{100 + contract_seq[day_key]:03d}",
                "application_id": app_row["id"],
                "customer_name": app_row["customer_name"],
                "id_card": app_row["id_card"], "phone": app_row["phone"],
                "city": app_row["city"], "product_name": p.name, "car_model": p.car_model,
                "loan_amount": app_row["loan_amount"], "annual_rate": p.annual_rate,
                "term_months": term, "monthly_payment": monthly,
                "total_interest": round(total_repay - app_row["loan_amount"], 2),
                "total_repay": total_repay,
                "first_due_date": first_due, "disbursed_at": disbursed,
                "status": status,
                "signed_at": datetime.combine(disbursed, time(15, 0)) if signed else None,
                "created_at": datetime.combine(disbursed, time(11, 0)),
            }
            failed_period = None
            if status in ("active", "overdue") and rng.random() < 0.022:
                past = [r["period_no"] for r in rows if r["due_date"] < today]
                if past:
                    failed_period = max(past)
                    c_row["status"] = "overdue"
                    stats["overdue_contracts"] += 1
            contract_buf.append(c_row)
            generated_contracts.append((cid, app_row["customer_name"], app_row["phone"]))
            stats[f"contract_{status}"] += 1

            # 已结清的历史合同不存储逐期计划（查询时按合同参数还原），减少数据体积
            if status == "settled":
                return

            for r in rows:
                sch = {
                    "id": next_sched_id, "contract_id": cid, "period_no": r["period_no"],
                    "due_date": r["due_date"], "principal": r["principal"],
                    "interest": r["interest"], "total": r["total"],
                    "paid_amount": 0.0, "paid_at": None, "status": "pending",
                    "fail_reason": None, "attempts": 0,
                }
                next_sched_id += 1
                if r["period_no"] == failed_period:
                    sch["status"] = "overdue"
                    sch["fail_reason"] = rng.choice(FAIL_REASONS)
                    sch["attempts"] = 1
                elif r["due_date"] < today:
                    sch["status"] = "paid"
                    sch["paid_amount"] = r["total"]
                    sch["paid_at"] = datetime.combine(r["due_date"], time(8, 0))
                    sch["attempts"] = 1
                sched_buf.append(sch)

        total_recent = 36
        historical = args.count - total_recent
        span_days = (end_date - start_date).days + 1

        for i in range(historical):
            d = start_date + timedelta(days=rng.randrange(span_days))
            created = datetime.combine(d, time(rng.randint(8, 19), rng.randint(0, 59)))
            status = "contracted" if rng.random() < 0.8 else "rejected"
            app_row, p = build_app(created, status)
            stats["applications"] += 1
            loan_buf.append(app_row)
            if status == "contracted":
                add_contract(app_row, p)
            if len(loan_buf) >= 4000:
                flush_loans()
            if len(contract_buf) >= 2000:
                flush_contracts()
            if len(sched_buf) >= 20000:
                flush_schedules()

        # 近期流程数据：待审批 / 待生成合同 / 刚拒绝
        for i in range(24):
            created = now - timedelta(hours=rng.randint(1, 40))
            app_row, _ = build_app(created, "pending")
            loan_buf.append(app_row)
            stats["applications"] += 1
        for i in range(6):
            created = now - timedelta(hours=rng.randint(6, 48))
            app_row, _ = build_app(created, "approved")
            loan_buf.append(app_row)
            stats["applications"] += 1
        for i in range(6):
            created = now - timedelta(hours=rng.randint(6, 48))
            app_row, _ = build_app(created, "rejected")
            loan_buf.append(app_row)
            stats["applications"] += 1

        flush_loans()
        flush_contracts()
        flush_schedules()
        db.commit()
        print(f"申请 / 合同 / 还款计划已写入，耗时 {_time.time() - t0:.1f}s")

        # ---------- 服务工单（800 条） ----------
        ticket_count = 800
        t_start = start_date
        t_span = (today - t_start).days + 1
        for i in range(ticket_count):
            d = t_start + timedelta(days=rng.randrange(t_span))
            created = datetime.combine(d, time(rng.randint(9, 18), rng.randint(0, 59)))
            cid, cname, cphone = generated_contracts[rng.randrange(len(generated_contracts))]
            recent = (today - d).days <= 3
            status = "processing" if recent and rng.random() < 0.4 else "closed"
            day_key = d.strftime("%Y%m%d")
            ticket_seq[day_key] += 1
            t_row = {
                "id": next_ticket_id, "ticket_no": f"CS{day_key}{100 + ticket_seq[day_key]:03d}",
                "contract_id": cid, "customer_name": cname, "phone": cphone,
                "category": rng.choice(TICKET_CATEGORIES),
                "channel": rng.choice(TICKET_CHANNELS),
                "description": rng.choice(TICKET_DESC),
                "result": rng.choice(TICKET_RESULT) if status == "closed" else "",
                "status": status, "handler": rng.choice(["林雪", "周婷"]),
                "created_at": created,
                "closed_at": created + timedelta(hours=rng.randint(1, 24)) if status == "closed" else None,
            }
            next_ticket_id += 1
            ticket_buf.append(t_row)
            if len(ticket_buf) >= 500:
                flush_tickets()
        flush_tickets()
        db.commit()
        print(f"服务工单已写入 {ticket_count} 条")

        # ---------- 逾期催收任务 ----------
        sync_collections(db, today)
        db.commit()

        # ---------- 汇总 ----------
        print("---- 生成结果 ----")
        print("贷款申请:", db.query(LoanApplication).count())
        print("合同:", db.query(Contract).count())
        print("还款计划:", db.query(RepaymentSchedule).count())
        print("服务工单:", db.query(ServiceTicket).count())
        from app.models import CollectionTask
        print("催收任务:", db.query(CollectionTask).count())
        min_d = db.query(LoanApplication.created_at).order_by(LoanApplication.created_at.asc()).limit(1).scalar()
        max_d = db.query(LoanApplication.created_at).order_by(LoanApplication.created_at.desc()).limit(1).scalar()
        print("申请时间跨度:", min_d.date(), "→", max_d.date())
        print("合同状态分布:", {k: v for k, v in stats.items() if k.startswith("contract_")})
        print(f"总耗时 {_time.time() - t0:.1f}s")
    finally:
        db.close()


if __name__ == "__main__":
    main()
