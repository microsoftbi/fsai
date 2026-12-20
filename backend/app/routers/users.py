from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth import ROLE_PERMS, get_current_user, hash_password, require_roles
from ..database import get_db
from ..models import User, ROLES, ROLE_ADMIN
from ..schemas import UserIn, UserUpdateIn
from ..services import ser_user

router = APIRouter(prefix="/api/users", tags=["users"])

MODULE_LABELS = {
    "dashboard": "工作台", "analytics": "仪表板", "products": "产品设计", "loans": "贷款录入",
    "approval": "贷款审批", "contracts": "合同管理", "service": "客户服务",
    "collections": "催收管理", "users": "用户与权限",
}


@router.get("/permissions")
def permissions():
    matrix = []
    for role in ROLES:
        row = {"role": role}
        for mod in MODULE_LABELS:
            if role == ROLE_ADMIN:
                row[mod] = True
            else:
                row[mod] = role in ROLE_PERMS[mod]
        matrix.append(row)
    return {"roles": ROLES, "modules": MODULE_LABELS, "matrix": matrix}


@router.get("")
def list_users(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return [ser_user(u) for u in db.query(User).order_by(User.id).all()]


@router.post("")
def create_user(body: UserIn, db: Session = Depends(get_db),
                user: User = Depends(require_roles(ROLE_ADMIN))):
    if db.query(User).filter(User.username == body.username).first():
        raise HTTPException(status_code=400, detail="账号已存在")
    if body.role not in ROLES:
        raise HTTPException(status_code=400, detail="无效的角色")
    u = User(
        username=body.username.strip(),
        password_hash=hash_password(body.password),
        name=body.name.strip(),
        role=body.role,
        org=body.org.strip() or "总部",
        active=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return ser_user(u)


@router.put("/{uid}")
def update_user(uid: int, body: UserUpdateIn, db: Session = Depends(get_db),
                user: User = Depends(require_roles(ROLE_ADMIN))):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(status_code=404, detail="用户不存在")
    if body.name is not None:
        u.name = body.name.strip()
    if body.role is not None:
        if body.role not in ROLES:
            raise HTTPException(status_code=400, detail="无效的角色")
        u.role = body.role
    if body.org is not None:
        u.org = body.org.strip()
    if body.active is not None:
        if u.id == user.id and not body.active:
            raise HTTPException(status_code=400, detail="不能禁用当前登录账号")
        u.active = body.active
    if body.password:
        u.password_hash = hash_password(body.password)
    db.commit()
    db.refresh(u)
    return ser_user(u)
