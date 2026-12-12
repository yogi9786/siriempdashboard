"""Unified media & upload file serving router with fallback across upload directories."""

import mimetypes
from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse
from backend.app.utils.media_storage import resolve_media_file_path
from backend.app.helpers.shared.media_helpers import (
    _serve_resolved_media,
)

media_router = APIRouter(tags=["Media"])


@media_router.get("/uploads/{file_path:path}", include_in_schema=False)
def get_uploads_file(file_path: str, response: Response):
    return _serve_resolved_media(file_path, response)


@media_router.get("/media/{file_path:path}", include_in_schema=False)
def get_media_file(file_path: str, response: Response):
    return _serve_resolved_media(file_path, response)


@media_router.get("/api/v1/uploads/{file_path:path}", include_in_schema=False)
def get_api_uploads_file(file_path: str, response: Response):
    return _serve_resolved_media(file_path, response)


@media_router.get("/api/v1/media/{file_path:path}", include_in_schema=False)
def get_api_media_file(file_path: str, response: Response):
    return _serve_resolved_media(file_path, response)
