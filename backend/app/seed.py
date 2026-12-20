import random
from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from .auth import hash_password
from .models import (
    User, Product, LoanApplication, Contract, RepaymentSchedule, DeductionLog,
    ServiceTicket, ROLE_ADMIN, ROLE_PRODUCT, ROLE_ENTRY, ROLE_APPROVER,
    ROLE_CONTRACT, ROLE_SERVICE, ROLE_COLLECTOR,
)
from .services import build_schedule, add_months, refresh_contract_status, sync_collections


def seed(db: Session):
    if db.query(User).count() > 0:
        return

    today = date.today()

    # ---------- 用户 ----------
    users = [
        ("admin", "王超", ROLE_ADMIN, "总部"),
        ("sunqian", "孙倩", ROLE_PRODUCT, "总部产品部"),
        ("chenchen", "陈晨", ROLE_ENTRY, "上海浦东星徽 4S 店"),
        ("zhaolei", "赵磊", ROLE_APPROVER, "总部风控部"),
        ("wudi", "吴迪", ROLE_CONTRACT, "总部合同部"),
        ("linxue", "林雪", ROLE_SERVICE, "客服中心"),
        ("liugang", "刘刚", ROLE_COLLECTOR, "贷后管理部"),
    ]
    for username, name, role, org in users:
        db.add(User(
            username=username, password_hash=hash_password("123456"),
            name=name, role=role, org=org, active=True,
        ))

    # ---------- 产品 ----------
    products_data = [
        ("PD2026001", "轻松贷 A200", "A200", 200000, 5, 36, "active"),
        ("PD2026002", "尊享贷 B200", "B200", 150000, 3, 24, "active"),
        ("PD2026003", "标准贷 C200", "C200", 300000, 8, 48, "active"),
        ("PD2026004", "旗舰贷 S200", "S200", 800000, 12, 60, "active"),
        ("PD2026005", "优选贷 E200", "E200", 400000, 5, 48, "active"),
        ("PD2026006", "长租贷 A200", "A200", 200000, 8, 60, "active"),
        ("PD2026007", "极速贷 B200", "B200", 150000, 5, 12, "draft"),
        ("PD2026008", "商务贷 E200", "E200", 400000, 8, 36, "active"),
    ]
    products = {}
    for code, name, model, price, rate, term, status in products_data:
        p = Product(code=code, name=name, car_model=model, car_price=price,
                    annual_rate=rate, term_months=term, status=status)
        db.add(p)
        products[code] = p
    db.flush()

    # ---------- 贷款申请 ----------
    def add_app(no, name, phone, city, edu, marital, house, overdue, children,
                product_code, amount, status, created_days_ago, reviewer=None, comment=None,
                income=15000, employer="上海汽车集团股份有限公司", occupation="企业职员"):
        p = products[product_code]
        created = datetime.combine(today - timedelta(days=created_days_ago), time(10, 30))
        a = LoanApplication(
            app_no=no, customer_name=name,
            id_card="3101011990" + phone[-8:], phone=phone, city=city,
            education=edu, marital_status=marital, has_house=house,
            has_overdue_credit=overdue, has_children=children,
            monthly_income=income, employer=employer, occupation=occupation,
            product_id=p.id, product_name=p.name, car_model=p.car_model,
            car_price=p.car_price, annual_rate=p.annual_rate, term_months=p.term_months,
            store_name="上海浦东星徽 4S 店", loan_amount=amount,
            down_payment_ratio=0, status=status, created_by="陈晨",
            created_at=created, submitted_at=created,
            reviewer_name=reviewer,
            reviewed_at=created + timedelta(hours=4) if reviewer else None,
            review_comment=comment,
        )
        db.add(a)
        return a

    add_app("LN20261220001", "张伟", "13900002201", "上海市", "本科", "已婚", True, False, True, "PD2026001", 200000, "pending", 0, income=22000, employer="上海汽车集团股份有限公司", occupation="工程师")
    add_app("LN20261219008", "李娜", "13600000987", "广州市", "大专", "未婚", False, True, False, "PD2026003", 300000, "pending", 1, income=12000, employer="广州天河城商业有限公司", occupation="企业职员")
    add_app("LN20261220003", "吴磊", "13500003341", "成都市", "本科", "已婚", True, False, False, "PD2026002", 150000, "pending", 0, income=15000, employer="成都天府软件有限公司", occupation="工程师")
    add_app("LN20261219007", "孙浩", "13500004420", "深圳市", "高中及以下", "未婚", False, True, False, "PD2026004", 800000, "rejected", 1, "赵磊", "征信存在逾期记录且名下无房产，不符合准入条件", income=9000, employer="个人经营", occupation="个体经营者")
    add_app("LN20261218015", "周敏", "13800007731", "杭州市", "硕士及以上", "已婚", True, False, True, "PD2026005", 400000, "contracted", 2, "赵磊", "资质良好，同意放款", income=32000, employer="阿里巴巴（中国）有限公司", occupation="企业职员")
    add_app("LN20261215009", "王强", "13700001212", "上海市", "本科", "已婚", True, False, True, "PD2026001", 200000, "contracted", 5, "赵磊", "同意", income=18000, employer="上海浦东发展银行股份有限公司", occupation="财务/会计")
    add_app("LN20261214012", "钱芳", "13800005604", "苏州市", "大专", "已婚", False, False, True, "PD2026002", 150000, "contracted", 6, "赵磊", "同意", income=13000, employer="苏州工业园区外企服务有限公司", occupation="企业职员")
    add_app("LN20261202003", "赵敏", "13800005604", "上海市", "本科", "已婚", True, False, True, "PD2026003", 300000, "contracted", 18, "赵磊", "同意", income=16000, employer="上海市第一人民医院", occupation="医生")
    add_app("LN20261201002", "孙浩", "13500004420", "深圳市", "高中及以下", "未婚", False, True, False, "PD2026004", 800000, "contracted", 19, "赵磊", "追加房产担保后同意", income=9000, employer="个人经营", occupation="个体经营者")
    add_app("LN20261128005", "郑凯", "13600008811", "南京市", "本科", "未婚", False, False, False, "PD2026001", 200000, "contracted", 22, "赵磊", "同意", income=20000, employer="苏宁易购集团股份有限公司", occupation="销售人员")
    add_app("LN20261125004", "冯丽", "13900006622", "杭州市", "大专", "已婚", True, False, True, "PD2026002", 150000, "contracted", 25, "赵磊", "同意", income=11000, employer="杭州市西湖区教育局", occupation="教师")
    add_app("LN20261120002", "陈静", "13800003344", "上海市", "本科", "已婚", True, False, True, "PD2026001", 200000, "contracted", 30, "赵磊", "同意", income=14000, employer="中国建设银行股份有限公司", occupation="财务/会计")
    add_app("LN20261118001", "黄伟", "13700005566", "北京市", "硕士及以上", "已婚", True, False, False, "PD2026005", 400000, "contracted", 32, "赵磊", "同意", income=35000, employer="北京字节跳动科技有限公司", occupation="工程师")
    db.flush()

    # ---------- 合同与还款计划 ----------
    seq = [0]

    def add_contract(name, phone, city, product_code, amount, disbursed, first_due,
                     paid_periods=0, failed=None, sign=True, status=None):
        failed = failed or {}
        p = products[product_code]
        rows, monthly = build_schedule(amount, p.annual_rate, p.term_months, first_due)
        total_repay = round(sum(r["total"] for r in rows), 2)
        seq[0] += 1
        c = Contract(
            contract_no=f"CT{disbursed.strftime('%Y%m%d')}{seq[0]:03d}",
            customer_name=name, id_card="3101011990" + phone[-8:], phone=phone,
            city=city, product_name=p.name, car_model=p.car_model,
            loan_amount=amount, annual_rate=p.annual_rate, term_months=p.term_months,
            monthly_payment=monthly,
            total_interest=round(total_repay - amount, 2), total_repay=total_repay,
            first_due_date=first_due, disbursed_at=disbursed,
            status=status or ("active" if sign else "pending_sign"),
            signed_at=datetime.combine(disbursed, time(15, 0)) if sign else None,
            created_at=datetime.combine(disbursed, time(11, 0)),
        )
        db.add(c)
        db.flush()
        for r in rows:
            sch = RepaymentSchedule(contract_id=c.id, **r)
            if r["period_no"] <= paid_periods:
                sch.status = "paid"
                sch.paid_amount = r["total"]
                sch.paid_at = datetime.combine(r["due_date"], time(8, 0))
            elif r["period_no"] in failed:
                sch.status = "overdue" if r["due_date"] < today else "failed"
                sch.fail_reason = failed[r["period_no"]]
                sch.attempts = 1
            db.add(sch)
        db.flush()
        for sch in c.schedules:
            if sch.status == "paid":
                db.add(DeductionLog(
                    contract_id=c.id, schedule_id=sch.id, amount=sch.total,
                    status="success", created_at=sch.paid_at,
                ))
            elif sch.status in ("overdue", "failed"):
                db.add(DeductionLog(
                    contract_id=c.id, schedule_id=sch.id, amount=sch.total,
                    status="failed", fail_reason=sch.fail_reason,
                    created_at=datetime.combine(sch.due_date, time(8, 0)),
                ))
        return c

    # 已还 1 期、第 2 期逾期 11 天 → 上门催收
    add_contract("赵敏", "13800005604", "上海市", "PD2026003", 300000,
                 add_months(today, -2) + timedelta(days=5),
                 add_months(today - timedelta(days=11), -1),
                 paid_periods=1, failed={2: "账户余额不足"})
    # 已还 1 期、第 2 期逾期 5 天 → 电话催收
    add_contract("孙浩", "13500004420", "深圳市", "PD2026004", 800000,
                 add_months(today, -2) + timedelta(days=8),
                 add_months(today - timedelta(days=5), -1),
                 paid_periods=1, failed={2: "银行卡已冻结"})
    # 第 1 期逾期 2 天 → 短信提醒
    add_contract("郑凯", "13600008811", "南京市", "PD2026001", 200000,
                 add_months(today, -1), today - timedelta(days=2),
                 failed={1: "单笔限额超限"})
    # 第 1 期逾期 1 天 → 短信提醒
    add_contract("冯丽", "13900006622", "杭州市", "PD2026002", 150000,
                 add_months(today, -1), today - timedelta(days=1),
                 failed={1: "账户余额不足"})
    # 今日到期，待扣款
    add_contract("王强", "13700001212", "上海市", "PD2026001", 200000,
                 add_months(today, -1) + timedelta(days=1), today)
    add_contract("钱芳", "13800005604", "苏州市", "PD2026002", 150000,
                 add_months(today, -1) + timedelta(days=2), today)
    add_contract("陈静", "13800003344", "上海市", "PD2026001", 200000,
                 add_months(today, -2), today, paid_periods=1)
    add_contract("黄伟", "13700005566", "北京市", "PD2026005", 400000,
                 add_months(today, -2) + timedelta(days=1), today, paid_periods=1)
    # 待签署
    add_contract("周敏", "13800007731", "杭州市", "PD2026005", 400000,
                 today, add_months(today, 1), sign=False)
    # 今日新放款
    add_contract("林涛", "13900001122", "上海市", "PD2026006", 200000,
                 today, add_months(today, 1))
    add_contract("何静", "13600003355", "北京市", "PD2026003", 300000,
                 today, add_months(today, 1))
    db.flush()

    # ---------- 服务工单 ----------
    tickets = [
        ("CS20261220003", "赵敏", "13800005604", "当前还款情况咨询", "电话", "客户来电询问本期应还金额与罚息", "processing", "林雪", 0),
        ("CS20261220002", "王强", "13700001212", "提前还款规则咨询", "电话", "咨询提前结清是否需要手续费", "closed", "林雪", 0),
        ("CS20261220001", "钱芳", "13800005604", "扣款失败原因咨询", "在线", "咨询扣款失败后的处理方式", "closed", "周婷", 0),
        ("CS20261219012", "孙浩", "13500004420", "还款计划变更申请", "电话", "申请调整还款日", "processing", "周婷", 1),
        ("CS20261219009", "周敏", "13800007731", "合同签署进度查询", "在线", "询问合同签署进度", "closed", "林雪", 1),
    ]
    all_contracts = db.query(Contract).all()
    picked = random.sample(all_contracts, len(tickets))
    for (no, _name, _phone, cat, channel, desc, status, handler, days_ago), contract in zip(tickets, picked):
        created = datetime.combine(today - timedelta(days=days_ago), time(10, 15))
        # 测试数据：随机关联合同，客户信息以合同为准
        db.add(ServiceTicket(
            ticket_no=no, contract_id=contract.id,
            customer_name=contract.customer_name, phone=contract.phone,
            category=cat, channel=channel, description=desc,
            result="已解答并告知客户" if status == "closed" else "",
            status=status, handler=handler, created_at=created,
            closed_at=created + timedelta(hours=1) if status == "closed" else None,
        ))

    db.flush()
    refresh_contract_status(db)
    sync_collections(db, today)
    db.commit()
