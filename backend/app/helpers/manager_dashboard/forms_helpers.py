import os
import uuid
from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
from sqlalchemy.orm import Session
from sqlalchemy import or_
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models.shared.branch import User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import EmployeeFormMedia
from backend.app.schemas.shared.activity import FormMediaResponse, FormMediaUpdate
from backend.app.dependencies.auth import get_current_manager

def ensure_media_dir():
    os.makedirs(settings.MEDIA_DIR, exist_ok=True)


