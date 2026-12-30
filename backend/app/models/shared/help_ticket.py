from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from backend.app.core.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class EmployeeHelpRequest(Base):
    __tablename__ = "employee_help_requests"

    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("employees.id"), index=True, nullable=False)
    branch_id = Column(Integer, ForeignKey("branches.id"), index=True, nullable=False)
    employee_name = Column(String(150), nullable=False)
    employee_code = Column(String(50), nullable=False)
    target_portal = Column(String(20), default="HR", nullable=False)  # HR or DEVELOPER
    subject = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    status = Column(String(20), default="OPEN", nullable=False)  # OPEN or RESOLVED
    admin_note = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)
