from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.core.database import commit_or_rollback
from backend.app.dependencies.auth import (
    DeveloperIdentity,
    get_current_developer,
    get_current_employee,
    get_current_hr,
)
from backend.app.dependencies.database import get_db
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.help_ticket import EmployeeHelpRequest

router = APIRouter(tags=["Employee Help Requests"])


class HelpRequestCreate(BaseModel):
    employee_name: Optional[str] = None
    employee_code: Optional[str] = None
    target_portal: str = Field(default="BOTH", pattern="^(HR|DEVELOPER|BOTH)$")
    subject: str = Field(..., min_length=2, max_length=200)
    message: str = Field(..., min_length=3, max_length=2000)


class HelpRequestResolve(BaseModel):
    admin_note: Optional[str] = Field(default=None, max_length=1000)


def _serialize_ticket(ticket: EmployeeHelpRequest, branch_name: str = "Showroom") -> dict:
    return {
        "id": ticket.id,
        "employee_id": ticket.employee_id,
        "branch_id": ticket.branch_id,
        "branch_name": branch_name,
        "employee_name": ticket.employee_name,
        "employee_code": ticket.employee_code,
        "target_portal": ticket.target_portal,
        "subject": ticket.subject,
        "message": ticket.message,
        "status": ticket.status,
        "admin_note": ticket.admin_note or "",
        "created_at": ticket.created_at.isoformat() if ticket.created_at else None,
        "updated_at": ticket.updated_at.isoformat() if ticket.updated_at else None,
    }


def _list_tickets(db: Session, target_portal: str, status_filter: Optional[str]) -> list[dict]:
    q = db.query(EmployeeHelpRequest).filter(
        EmployeeHelpRequest.target_portal.in_(["BOTH", target_portal])
    )
    if status_filter and status_filter.upper() in ("OPEN", "RESOLVED"):
        q = q.filter(EmployeeHelpRequest.status == status_filter.upper())
    rows = q.order_by(EmployeeHelpRequest.created_at.desc()).all()
    branch_map = {b.id: b.name for b in db.query(Branch).all()}
    return [_serialize_ticket(r, branch_map.get(r.branch_id, "Showroom")) for r in rows]


def _resolve_ticket(db: Session, ticket_id: int, target_portal: str, body: HelpRequestResolve) -> dict:
    ticket = (
        db.query(EmployeeHelpRequest)
        .filter(
            EmployeeHelpRequest.id == ticket_id,
            EmployeeHelpRequest.target_portal.in_(["BOTH", target_portal]),
        )
        .first()
    )
    if not ticket:
        raise HTTPException(status_code=404, detail="Help request not found.")
    ticket.status = "RESOLVED"
    if body.admin_note is not None:
        ticket.admin_note = body.admin_note.strip() or None
    commit_or_rollback(db, "Failed to resolve help request.")
    db.refresh(ticket)
    branch = db.query(Branch).filter(Branch.id == ticket.branch_id).first()
    return _serialize_ticket(ticket, branch.name if branch else "Showroom")


@router.post("/api/v1/employee/help-requests", summary="Submit a help request to HR or Developer")
def create_employee_help_request(
    body: HelpRequestCreate,
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    ticket = EmployeeHelpRequest(
        employee_id=current_emp.id,
        branch_id=current_emp.branch_id,
        employee_name=(body.employee_name or current_emp.full_name).strip()[:150],
        employee_code=(body.employee_code or current_emp.employee_code).strip().upper()[:50],
        target_portal="BOTH",
        subject=body.subject.strip(),
        message=body.message.strip(),
        status="OPEN",
    )
    db.add(ticket)
    commit_or_rollback(db, "Failed to submit help request.")
    db.refresh(ticket)
    branch = db.query(Branch).filter(Branch.id == current_emp.branch_id).first()
    return _serialize_ticket(ticket, branch.name if branch else "Showroom")


@router.get("/api/v1/employee/help-requests", summary="List logged-in employee's help requests")
def list_own_help_requests(
    current_emp: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(EmployeeHelpRequest)
        .filter(EmployeeHelpRequest.employee_id == current_emp.id)
        .order_by(EmployeeHelpRequest.created_at.desc())
        .all()
    )
    branch = db.query(Branch).filter(Branch.id == current_emp.branch_id).first()
    b_name = branch.name if branch else "Showroom"
    return [_serialize_ticket(r, b_name) for r in rows]


@router.get("/api/v1/hr/help-requests", summary="List employee help requests sent to HR")
def list_hr_help_requests(
    status: Optional[str] = Query(default=None),
    _: User = Depends(get_current_hr),
    db: Session = Depends(get_db),
):
    return _list_tickets(db, "HR", status)


@router.patch("/api/v1/hr/help-requests/{ticket_id}/resolve", summary="Mark an HR help request resolved")
def resolve_hr_help_request(
    ticket_id: int,
    body: HelpRequestResolve,
    _: User = Depends(get_current_hr),
    db: Session = Depends(get_db),
):
    return _resolve_ticket(db, ticket_id, "HR", body)


@router.get("/api/v1/developer/help-requests", summary="List employee help requests sent to Developer")
def list_developer_help_requests(
    status: Optional[str] = Query(default=None),
    _: DeveloperIdentity = Depends(get_current_developer),
    db: Session = Depends(get_db),
):
    return _list_tickets(db, "DEVELOPER", status)


@router.patch("/api/v1/developer/help-requests/{ticket_id}/resolve", summary="Mark a Developer help request resolved")
def resolve_developer_help_request(
    ticket_id: int,
    body: HelpRequestResolve,
    _: DeveloperIdentity = Depends(get_current_developer),
    db: Session = Depends(get_db),
):
    return _resolve_ticket(db, ticket_id, "DEVELOPER", body)
