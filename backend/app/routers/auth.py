from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth import create_token, get_current_user, perms_for_role, verify_password
from ..database import get_db
from ..models import User
from ..schemas import LoginIn
from ..services import ser_user

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == body.username).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=400, detail="用户名或密码错误")
    if not user.active:
        raise HTTPException(status_code=400, detail="账号已被禁用，请联系管理员")
    user.last_login = datetime.now()
    db.commit()
    return {
        "token": create_token(user.username),
        "user": ser_user(user),
        "perms": perms_for_role(user.role),
    }


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"user": ser_user(user), "perms": perms_for_role(user.role)}
