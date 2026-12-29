from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.core.config import settings

DEFAULT_CORS_ORIGINS = [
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


def configure_cors(app: FastAPI) -> None:
    """Attach CORS middleware supporting local dev ports and production domains."""
    origins = list(DEFAULT_CORS_ORIGINS)
    if isinstance(settings.CORS_ORIGINS, list):
        for origin in settings.CORS_ORIGINS:
            if origin not in origins:
                origins.append(origin)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|(.*\.)?ssgpdashboard\.in|(.*\.)?sirisamruddhigold\.com)(:\d+)?$",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
