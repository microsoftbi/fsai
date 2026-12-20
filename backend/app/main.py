from datetime import date, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import Base, engine, SessionLocal
from .models import DeductionLog
from .seed import seed
from .services import run_daily_deduction
from .routers import auth, products, loans, contracts, service, collections, users, dashboard, analytics

app = FastAPI(title="AutoFin 汽车金融系统", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth.router, products.router, loans.router, contracts.router,
          service.router, collections.router, users.router, dashboard.router, analytics.router):
    app.include_router(r)


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed(db)
        today = date.today()
        has_run = (
            db.query(DeductionLog)
            .filter(DeductionLog.created_at >= datetime(today.year, today.month, today.day))
            .first()
        )
        if not has_run:
            run_daily_deduction(db, today)
            db.commit()
    finally:
        db.close()


@app.get("/api/health")
def health():
    return {"status": "ok"}
