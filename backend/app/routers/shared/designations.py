from typing import List
from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.core.database import get_db, commit_or_rollback
from backend.app.dependencies.auth import get_current_manager_or_hr
from backend.app.models.shared.designation import CustomDesignation

router = APIRouter(prefix="/api/v1/designations", tags=["Designations"])


@router.get("", response_model=List[str], summary="List custom designations saved in database")
def list_custom_designations(db: Session = Depends(get_db)):
    rows = db.query(CustomDesignation).order_by(CustomDesignation.name.asc()).all()
    return [r.name for r in rows]


@router.post("", response_model=dict, summary="Save a custom designation to database")
def create_custom_designation(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_manager_or_hr),
):
    name = (payload.get("name") or "").strip().upper()
    if not name or len(name) < 2:
        raise HTTPException(status_code=400, detail="Designation name must be at least 2 characters.")

    existing = db.query(CustomDesignation).filter(func.upper(CustomDesignation.name) == name).first()
    if existing:
        return {"name": existing.name, "created": False}

    category = (payload.get("category") or "EMPLOYEE").strip().upper()
    rec = CustomDesignation(name=name, category=category)
    db.add(rec)
    commit_or_rollback(db, "Failed to save designation.")
    return {"name": rec.name, "created": True}
