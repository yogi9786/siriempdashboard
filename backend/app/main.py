import asyncio
import os
import sys
import time
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

_current_dir = Path(__file__).resolve().parent
_backend_dir = _current_dir.parent
_root_dir = _backend_dir.parent

for _p in [str(_root_dir), str(_backend_dir)]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

if sys.platform == "win32":
    os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from backend.app.core.config import settings
from backend.app.core.database import Base, SessionLocal, auto_migrate_db_schema, engine
from backend.app.core.logging import logger, setup_logging
from backend.app.middleware import configure_cors, log_and_secure_requests
from backend.app.routers.admin_dashboard import admin, audit
from backend.app.routers.developer_dashboard import developer
from backend.app.routers.employee_dashboard import employee_portal
from backend.app.routers.hr_dashboard import hr
from backend.app.routers.manager_dashboard import (
    attendance,
    attire,
    customers,
    dashboard,
    employees,
    forms,
    google_reviews,
    outdoor_marketing,
    schemes,
    video_reviews,
    whatsapp,
)
from backend.app.routers.shared import auth, designations, email_auth, feedback, feedback_forms, help_requests, products
from backend.app.routers.shared.media import media_router
from backend.app.routers.telecaller_dashboard import telecaller
from backend.app.seed.seed_data import seed_database
from backend.app.services.shared.auth_service import sync_managers_from_env
from backend.app.services.shared.backup_service import has_todays_backup, run_database_backup
from backend.app.services.shared.feedback_form_service import process_due_feedback_links
from backend.app.services.shared.stock_service import StockService
from backend.app.utils.media_storage import get_canonical_media_dir

setup_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"Starting {settings.APP_NAME} in {settings.ENVIRONMENT} mode...")
    os.makedirs(settings.MEDIA_DIR, exist_ok=True)
    try:
        auto_migrate_db_schema()
    except Exception as e:
        logger.warning(f"Auto-migration note: {e}")
    try:
        seed_database()
    except Exception as e:
        logger.error(f"Seeding failed: {e}")
    try:
        with SessionLocal() as db_session:
            sync_managers_from_env(db_session)
    except Exception as e:
        logger.warning(f"Manager sync note: {e}")

    def _load_stock_bg():
        try:
            with SessionLocal() as db_session:
                StockService.load_stock_excel_if_needed(db_session)
        except Exception as exc:
            logger.warning(f"Background stock sync note: {exc}")

    asyncio.create_task(asyncio.to_thread(_load_stock_bg))

    async def _feedback_scheduler_loop():
        last_failed_backup_ts = 0.0
        while True:
            try:
                await asyncio.sleep(60)
                with SessionLocal() as db_session:
                    dispatched = process_due_feedback_links(db_session)
                    if dispatched > 0:
                        logger.info(f"[Feedback Scheduler] Dispatched {dispatched} 12h delayed feedback form link(s).")
                if getattr(settings, "BACKUP_ENABLED", True):
                    target_hour = int(getattr(settings, "BACKUP_HOUR_LOCAL", 2) or 2)
                    now_ts = time.monotonic()
                    if (
                        datetime.now().hour >= target_hour
                        and not has_todays_backup()
                        and (now_ts - last_failed_backup_ts) >= 3600
                    ):
                        res = await asyncio.to_thread(run_database_backup)
                        if not (isinstance(res, dict) and res.get("success")):
                            last_failed_backup_ts = time.monotonic()
            except asyncio.CancelledError:
                break
            except Exception as sched_err:
                logger.warning(f"[Feedback Scheduler] Loop error: {sched_err}")

    scheduler_task = asyncio.create_task(_feedback_scheduler_loop())
    try:
        yield
    finally:
        scheduler_task.cancel()
        try:
            await scheduler_task
        except asyncio.CancelledError:
            pass
    logger.info(f"Shutting down {settings.APP_NAME}...")


app = FastAPI(
    title=settings.APP_NAME,
    description="Production-grade internal employee & activity management dashboard for Siri Samruddhi Gold Palace (Yelahanka Showroom).",
    version="2.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

# Configure Middleware (CORS + HTTP Request Logging & Security Headers)
configure_cors(app)
app.middleware("http")(log_and_secure_requests)

# Mount canonical media directory & fallback routes for static image/PDF uploads
if not os.path.isabs(settings.MEDIA_DIR or ""):
    settings.MEDIA_DIR = get_canonical_media_dir()
os.makedirs(settings.MEDIA_DIR, exist_ok=True)
app.include_router(media_router)


# Global Exception Handlers
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    error_details = []
    for err in exc.errors():
        field_loc = " -> ".join([str(loc) for loc in err["loc"] if loc != "body"])
        error_details.append(f"{field_loc}: {err['msg']}")

    msg = "Validation failed: " + "; ".join(error_details) if error_details else "Invalid request data."
    logger.warning(f"Validation error on {request.url.path}: {msg}")
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": msg, "errors": jsonable_encoder(exc.errors())},
    )


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
    logger.error(f"Database error on {request.url.path}: {str(exc)}", exc_info=True)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "A database error occurred. Please try again or contact support."},
    )


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled server error on {request.url.path}: {str(exc)}", exc_info=True)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected error occurred. Please try again later."},
    )


# Health check endpoints
@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
@app.get("/api/v1/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "app": settings.APP_NAME,
        "environment": settings.ENVIRONMENT,
        "branch": "Yelahanka",
        "role": "MANAGER",
    }


# Include all modular API routers
app.include_router(admin.router)
app.include_router(auth.router)
app.include_router(email_auth.router)
app.include_router(help_requests.router)
app.include_router(dashboard.router)
app.include_router(employees.router)
app.include_router(customers.router)
app.include_router(schemes.router)
app.include_router(forms.router)
app.include_router(google_reviews.router)
app.include_router(video_reviews.router)
app.include_router(attire.router)
app.include_router(outdoor_marketing.router)
app.include_router(audit.router)
app.include_router(attendance.router)
app.include_router(feedback.router)
app.include_router(employee_portal.router)
app.include_router(whatsapp.router)
app.include_router(hr.router)
app.include_router(products.router)
app.include_router(feedback_forms.router)
app.include_router(telecaller.router)
app.include_router(developer.router)
app.include_router(designations.router)
