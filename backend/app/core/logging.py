import logging
import os
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path
from backend.app.core.config import settings


def setup_logging():
    """Configure structured logging with rotating file handler for the application."""
    log_level = getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO)

    log_format = (
        "%(asctime)s | %(levelname)-8s | %(name)s:%(funcName)s:%(lineno)d - %(message)s"
    )

    handlers: list[logging.Handler] = [logging.StreamHandler(sys.stdout)]
    try:
        log_dir = Path(__file__).resolve().parent.parent.parent / "logs"
        os.makedirs(log_dir, exist_ok=True)
        file_handler = RotatingFileHandler(
            log_dir / "app.log",
            maxBytes=10 * 1024 * 1024,  # 10 MB per file
            backupCount=5,
            encoding="utf-8",
        )
        handlers.append(file_handler)
    except Exception:
        pass

    logging.basicConfig(
        level=log_level,
        format=log_format,
        handlers=handlers,
    )

    # Ensure uvicorn access logs are visible
    logging.getLogger("uvicorn.access").setLevel(logging.INFO)
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)


logger = logging.getLogger("siri_palace_dashboard")
