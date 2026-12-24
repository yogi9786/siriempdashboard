import sys
import os
import asyncio
from pathlib import Path

_current_dir = Path(__file__).resolve().parent  
_backend_dir = _current_dir.parent  
_root_dir = _backend_dir.parent  

for _p in [str(_root_dir), str(_backend_dir)]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

if sys.platform == "win32":
    os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import SQLAlchemyError

from backend.app.core.config import settings
from backend.app.core.logging import setup_logging, logger
from backend.app.core.database import engine, Base, auto_migrate_db_schema
from backend.app.seed.seed_data import seed_database
from backend.app.routers.admin_dashboard import admin, audit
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
from backend.app.routers.employee_dashboard import employee_portal
from backend.app.routers.hr_dashboard import hr
from backend.app.routers.telecaller_dashboard import telecaller
from backend.app.routers.developer_dashboard import developer
from backend.app.routers.shared import auth, feedback, feedback_forms, products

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
        from backend.app.core.database import SessionLocal
        from backend.app.services.auth_service import sync_managers_from_env
        from backend.app.services.stock_service import StockService
        with SessionLocal() as db_session:
            sync_managers_from_env(db_session)
            StockService.load_stock_excel_if_needed(db_session)
    except Exception as e:
        logger.warning(f"Manager / Stock sync note: {e}")

    async def _feedback_scheduler_loop():
        import time as _time
        from datetime import datetime as _dt
        from backend.app.core.database import SessionLocal
        from backend.app.services.feedback_form_service import process_due_feedback_links
        from backend.app.services.backup_service import has_todays_backup, run_database_backup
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
                    now_ts = _time.monotonic()
                    if (
                        _dt.now().hour >= target_hour
                        and not has_todays_backup()
                        and (now_ts - last_failed_backup_ts) >= 3600
                    ):
                        res = await asyncio.to_thread(run_database_backup)
                        if not (isinstance(res, dict) and res.get("success")):
                            last_failed_backup_ts = _time.monotonic()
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

# Configure Robust CORS (Supports dynamic ports and production domains)
_configured_origins = [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:5175",
    "http://localhost:5176",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "http://127.0.0.1:5175",
    "http://127.0.0.1:5176",
    "http://127.0.0.1:3000",
    "https://ssgpdashboard.in",
    "http://ssgpdashboard.in",
    "https://www.ssgpdashboard.in",
    "http://www.ssgpdashboard.in",
    "https://sirisamruddhigold.com",
    "http://sirisamruddhigold.com",
    "https://www.sirisamruddhigold.com",
    "http://www.sirisamruddhigold.com",
]
if isinstance(settings.CORS_ORIGINS, list):
    for o in settings.CORS_ORIGINS:
        if o not in _configured_origins:
            _configured_origins.append(o)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_configured_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|(.*\.)?ssgpdashboard\.in|(.*\.)?sirisamruddhigold\.com)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount canonical media directory & fallback routes for static image/PDF uploads
from backend.app.routers.shared.media import media_router
from backend.app.utils.media_storage import get_canonical_media_dir

if not os.path.isabs(settings.MEDIA_DIR or ""):
    settings.MEDIA_DIR = get_canonical_media_dir()
os.makedirs(settings.MEDIA_DIR, exist_ok=True)
app.include_router(media_router)


import time

# HTTP Request Logging & Security Headers Middleware
@app.middleware("http")
async def log_and_secure_requests(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    duration_ms = round((time.time() - start_time) * 1000, 1)

    # Log incoming API requests with status codes
    path = request.url.path
    if not path.startswith("/media") and not path.startswith("/uploads") and path != "/favicon.ico":
        status_code = response.status_code
        logger.info(f"[HTTP] {request.method} {path} -> {status_code} ({duration_ms}ms)")

    # Enforce Security Headers (SAMEORIGIN allows PDF iframe previews on the dashboard)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
    return response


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

