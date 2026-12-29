import time

from fastapi import Request

from backend.app.core.logging import logger


async def log_and_secure_requests(request: Request, call_next):
    """Log HTTP request latency/status and attach standard security headers."""
    start_time = time.time()
    response = await call_next(request)
    duration_ms = round((time.time() - start_time) * 1000, 1)

    path = request.url.path
    if not path.startswith("/media") and not path.startswith("/uploads") and path != "/favicon.ico":
        logger.info(f"[HTTP] {request.method} {path} -> {response.status_code} ({duration_ms}ms)")

    # SAMEORIGIN allows PDF iframe previews on the dashboard
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
    return response
