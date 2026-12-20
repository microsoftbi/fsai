import base64
import hashlib
import hmac
import json
import time
from typing import Optional

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from .database import get_db
from .models import (
    User, ROLE_ADMIN, ROLE_PRODUCT, ROLE_ENTRY, ROLE_APPROVER,
    ROLE_CONTRACT, ROLE_SERVICE, ROLE_COLLECTOR,
)

SECRET = "autofin-prototype-secret-key"
TOKEN_TTL = 60 * 60 * 24 * 7

# 模块 -> 可访问角色（超级管理员始终拥有全部权限）
ROLE_PERMS = {
    "dashboard": [ROLE_ADMIN],
    "analytics": [ROLE_ADMIN, ROLE_PRODUCT, ROLE_ENTRY, ROLE_APPROVER, ROLE_CONTRACT, ROLE_SERVICE, ROLE_COLLECTOR],
    "products": [ROLE_ADMIN, ROLE_PRODUCT],
    "loans": [ROLE_ADMIN, ROLE_ENTRY, ROLE_APPROVER],
    "approval": [ROLE_ADMIN, ROLE_APPROVER],
    "contracts": [ROLE_ADMIN, ROLE_CONTRACT],
    "service": [ROLE_ADMIN, ROLE_SERVICE],
    "collections": [ROLE_ADMIN, ROLE_COLLECTOR],
    "users": [ROLE_ADMIN],
}

# 角色 -> 可访问模块
def perms_for_role(role: str):
    if role == ROLE_ADMIN:
        return list(ROLE_PERMS.keys())
    return [m for m, roles in ROLE_PERMS.items() if role in roles]


def hash_password(password: str) -> str:
    return hashlib.sha256(("autofin$" + password).encode()).hexdigest()


def verify_password(password: str, password_hash: str) -> bool:
    return hmac.compare_digest(hash_password(password), password_hash)


def create_token(username: str) -> str:
    payload = json.dumps({"u": username, "exp": int(time.time()) + TOKEN_TTL}).encode()
    body = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    sig = hmac.new(SECRET.encode(), body.encode(), hashlib.sha256).hexdigest()
    return body + "." + sig


def decode_token(token: str) -> Optional[str]:
    try:
        body, sig = token.split(".")
        expect = hmac.new(SECRET.encode(), body.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expect):
            return None
        padded = body + "=" * (-len(body) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded))
        if data["exp"] < time.time():
            return None
        return data["u"]
    except Exception:
        return None


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="未登录或登录已过期")
    username = decode_token(authorization[7:])
    if not username:
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    user = db.query(User).filter(User.username == username).first()
    if not user or not user.active:
        raise HTTPException(status_code=401, detail="账号不存在或已禁用")
    return user


def require_roles(*roles):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role == ROLE_ADMIN or user.role in roles:
            return user
        raise HTTPException(status_code=403, detail="当前角色无权执行该操作")
    return checker
