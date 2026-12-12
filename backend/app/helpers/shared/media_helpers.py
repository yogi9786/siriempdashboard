import mimetypes
from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse
from backend.app.utils.media_storage import resolve_media_file_path

def _serve_resolved_media(file_path: str, response: Response) -> FileResponse:
    resolved = resolve_media_file_path(file_path)
    if not resolved:
        raise HTTPException(status_code=404, detail="Media file not found")
    media_type, _ = mimetypes.guess_type(resolved)
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Cache-Control"] = "public, max-age=3600"
    return FileResponse(
        resolved,
        media_type=media_type or "application/octet-stream",
        headers={
            "X-Frame-Options": "SAMEORIGIN",
            "Cache-Control": "public, max-age=3600",
        },
    )


