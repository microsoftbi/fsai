from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import CollectionRecord, CollectionTask, User
from ..schemas import CollectionAssignIn, CollectionRecordIn
from ..services import ser_collection, sync_collections

router = APIRouter(prefix="/api/collections", tags=["collections"])

METHOD_TO_STRATEGY = {"短信提醒": "sms", "电话催收": "phone", "上门催收": "visit"}


@router.get("")
def list_tasks(include_done: bool = False, db: Session = Depends(get_db),
               user: User = Depends(get_current_user)):
    sync_collections(db, date.today())
    db.commit()
    q = db.query(CollectionTask)
    if not include_done:
        q = q.filter(CollectionTask.status != "done")
    items = q.order_by(CollectionTask.overdue_days.desc()).all()
    return [ser_collection(t) for t in items]


@router.post("/{tid}/records")
def add_record(tid: int, body: CollectionRecordIn, db: Session = Depends(get_db),
               user: User = Depends(get_current_user)):
    task = db.get(CollectionTask, tid)
    if not task:
        raise HTTPException(status_code=404, detail="催收任务不存在")
    db.add(CollectionRecord(
        task_id=task.id, method=body.method, result=body.result,
        note=body.note.strip(), operator=user.name,
    ))
    task.status = "done" if body.result == "已还款" else "in_progress"
    task.assignee = user.name if task.assignee == "系统" else task.assignee
    task.updated_at = datetime.now()
    db.commit()
    db.refresh(task)
    return ser_collection(task)


@router.post("/{tid}/assign")
def assign_task(tid: int, body: CollectionAssignIn, db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    task = db.get(CollectionTask, tid)
    if not task:
        raise HTTPException(status_code=404, detail="催收任务不存在")
    task.assignee = body.assignee
    if body.status in ("pending", "in_progress", "done"):
        task.status = body.status
    task.updated_at = datetime.now()
    db.commit()
    db.refresh(task)
    return ser_collection(task)
