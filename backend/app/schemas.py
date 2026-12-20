from typing import Optional
from pydantic import BaseModel, Field


class LoginIn(BaseModel):
    username: str
    password: str


class ProductIn(BaseModel):
    name: str
    car_model: str
    car_price: float
    annual_rate: float
    term_months: int
    status: str = "active"


class LoanIn(BaseModel):
    customer_name: str
    id_card: str
    phone: str
    city: str
    education: str
    marital_status: str
    has_house: bool
    has_overdue_credit: bool
    has_children: bool
    monthly_income: float = 0
    employer: str = ""
    occupation: str = ""
    product_id: int
    store_name: str = ""
    loan_amount: float
    down_payment_ratio: float = 0


class ApproveIn(BaseModel):
    action: str  # approve / reject
    comment: str = ""


class TicketIn(BaseModel):
    customer_name: str
    phone: str
    category: str
    channel: str = "电话"
    description: str = ""
    handler: str = ""
    contract_id: Optional[int] = None


class TicketUpdateIn(BaseModel):
    status: Optional[str] = None
    result: Optional[str] = None


class CollectionRecordIn(BaseModel):
    method: str
    result: str = ""
    note: str = ""


class CollectionAssignIn(BaseModel):
    assignee: str
    status: Optional[str] = None


class UserIn(BaseModel):
    username: str
    password: str
    name: str
    role: str
    org: str = "总部"


class UserUpdateIn(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    org: Optional[str] = None
    active: Optional[bool] = None
    password: Optional[str] = None
