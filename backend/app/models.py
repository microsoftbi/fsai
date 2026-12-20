from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, Boolean, Date, DateTime, ForeignKey, Text
)
from sqlalchemy.orm import relationship
from .database import Base

ROLE_ADMIN = "超级管理员"
ROLE_PRODUCT = "产品设计专员"
ROLE_ENTRY = "贷款申请录入员"
ROLE_APPROVER = "贷款申请审批员"
ROLE_CONTRACT = "合同管理员"
ROLE_SERVICE = "客服专员"
ROLE_COLLECTOR = "催收专员"

ROLES = [ROLE_ADMIN, ROLE_PRODUCT, ROLE_ENTRY, ROLE_APPROVER, ROLE_CONTRACT, ROLE_SERVICE, ROLE_COLLECTOR]


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    password_hash = Column(String(128), nullable=False)
    name = Column(String(50), nullable=False)
    role = Column(String(50), nullable=False)
    org = Column(String(100), default="总部")
    active = Column(Boolean, default=True)
    last_login = Column(DateTime, nullable=True)


class Product(Base):
    __tablename__ = "products"
    id = Column(Integer, primary_key=True)
    code = Column(String(30), unique=True, nullable=False)
    name = Column(String(80), nullable=False)
    car_model = Column(String(30), nullable=False)
    car_price = Column(Float, nullable=False)
    annual_rate = Column(Float, nullable=False)       # 年利率 %
    term_months = Column(Integer, nullable=False)
    status = Column(String(20), default="active")      # draft / active / offline
    created_at = Column(DateTime, default=datetime.now)


class LoanApplication(Base):
    __tablename__ = "loan_applications"
    id = Column(Integer, primary_key=True)
    app_no = Column(String(30), unique=True, nullable=False)
    customer_name = Column(String(50), nullable=False)
    id_card = Column(String(30), nullable=False, index=True)
    phone = Column(String(20), nullable=False, index=True)
    city = Column(String(50), nullable=False, index=True)
    education = Column(String(20), nullable=False)
    marital_status = Column(String(20), nullable=False)
    has_house = Column(Boolean, default=False)
    has_overdue_credit = Column(Boolean, default=False)
    has_children = Column(Boolean, default=False)
    monthly_income = Column(Float, default=0)        # 月收入（元）
    employer = Column(String(100), default="")       # 工作单位
    occupation = Column(String(50), default="")      # 职业
    product_id = Column(Integer, ForeignKey("products.id"))
    product_name = Column(String(80))
    car_model = Column(String(30), index=True)
    car_price = Column(Float, default=0)
    annual_rate = Column(Float, default=0)
    term_months = Column(Integer, default=0)
    store_name = Column(String(100), default="")
    loan_amount = Column(Float, default=0)
    down_payment_ratio = Column(Float, default=0)
    status = Column(String(20), default="pending", index=True)     # pending / approved / rejected / contracted
    created_by = Column(String(50), default="")
    created_at = Column(DateTime, default=datetime.now, index=True)
    submitted_at = Column(DateTime, default=datetime.now, index=True)
    reviewer_name = Column(String(50), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    review_comment = Column(Text, nullable=True)

    product = relationship("Product")


class Contract(Base):
    __tablename__ = "contracts"
    id = Column(Integer, primary_key=True)
    contract_no = Column(String(30), unique=True, nullable=False)
    application_id = Column(Integer, ForeignKey("loan_applications.id"), nullable=True, index=True)
    customer_name = Column(String(50), nullable=False)
    id_card = Column(String(30), default="", index=True)
    phone = Column(String(20), default="", index=True)
    city = Column(String(50), default="", index=True)
    product_name = Column(String(80), default="")
    car_model = Column(String(30), default="", index=True)
    loan_amount = Column(Float, nullable=False)
    annual_rate = Column(Float, nullable=False)
    term_months = Column(Integer, nullable=False)
    monthly_payment = Column(Float, nullable=False)
    total_interest = Column(Float, nullable=False)
    total_repay = Column(Float, nullable=False)
    first_due_date = Column(Date, nullable=False)
    disbursed_at = Column(Date, nullable=False, index=True)
    status = Column(String(20), default="pending_sign", index=True)  # pending_sign / active / overdue / settled
    signed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.now)

    schedules = relationship(
        "RepaymentSchedule",
        back_populates="contract",
        cascade="all, delete-orphan",
        order_by="RepaymentSchedule.period_no",
    )


class RepaymentSchedule(Base):
    __tablename__ = "repayment_schedules"
    id = Column(Integer, primary_key=True)
    contract_id = Column(Integer, ForeignKey("contracts.id"), nullable=False, index=True)
    period_no = Column(Integer, nullable=False)
    due_date = Column(Date, nullable=False, index=True)
    principal = Column(Float, nullable=False)
    interest = Column(Float, nullable=False)
    total = Column(Float, nullable=False)
    paid_amount = Column(Float, default=0)
    paid_at = Column(DateTime, nullable=True)
    status = Column(String(20), default="pending", index=True)  # pending / paid / failed / overdue
    fail_reason = Column(String(100), nullable=True)
    attempts = Column(Integer, default=0)

    contract = relationship("Contract", back_populates="schedules")


class DeductionLog(Base):
    __tablename__ = "deduction_logs"
    id = Column(Integer, primary_key=True)
    contract_id = Column(Integer, ForeignKey("contracts.id"), nullable=False, index=True)
    schedule_id = Column(Integer, ForeignKey("repayment_schedules.id"), nullable=False)
    amount = Column(Float, nullable=False)
    status = Column(String(20), nullable=False)  # success / failed
    fail_reason = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=datetime.now, index=True)


class ServiceTicket(Base):
    __tablename__ = "service_tickets"
    id = Column(Integer, primary_key=True)
    ticket_no = Column(String(30), unique=True, nullable=False)
    contract_id = Column(Integer, ForeignKey("contracts.id"), nullable=True, index=True)
    customer_name = Column(String(50), nullable=False)
    phone = Column(String(20), nullable=False)
    category = Column(String(50), nullable=False)
    channel = Column(String(20), default="电话")
    description = Column(Text, default="")
    result = Column(Text, default="")
    status = Column(String(20), default="processing", index=True)  # processing / closed
    handler = Column(String(50), default="")
    created_at = Column(DateTime, default=datetime.now, index=True)
    closed_at = Column(DateTime, nullable=True)

    contract = relationship("Contract")


class CollectionTask(Base):
    __tablename__ = "collection_tasks"
    id = Column(Integer, primary_key=True)
    task_no = Column(String(30), unique=True, nullable=False)
    contract_id = Column(Integer, ForeignKey("contracts.id"), nullable=False, index=True)
    customer_name = Column(String(50), nullable=False)
    phone = Column(String(20), default="")
    overdue_days = Column(Integer, default=0)
    unpaid_amount = Column(Float, default=0)
    strategy = Column(String(20), default="sms")  # sms / phone / visit
    assignee = Column(String(50), default="系统")
    status = Column(String(20), default="pending", index=True)  # pending / in_progress / done
    created_at = Column(DateTime, default=datetime.now, index=True)
    updated_at = Column(DateTime, default=datetime.now)

    records = relationship(
        "CollectionRecord",
        back_populates="task",
        cascade="all, delete-orphan",
        order_by="CollectionRecord.created_at",
    )


class CollectionRecord(Base):
    __tablename__ = "collection_records"
    id = Column(Integer, primary_key=True)
    task_id = Column(Integer, ForeignKey("collection_tasks.id"), nullable=False)
    method = Column(String(20), nullable=False)   # 短信提醒 / 电话催收 / 上门催收
    result = Column(String(50), default="")
    note = Column(Text, default="")
    operator = Column(String(50), default="")
    created_at = Column(DateTime, default=datetime.now)

    task = relationship("CollectionTask", back_populates="records")
