from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, String, Text, func
from backend.app.core.database import Base


class TelecallerCallRecord(Base):
    __tablename__ = "telecaller_call_records"

    id = Column(Integer, primary_key=True, index=True)
    activity_id = Column(Integer, ForeignKey("customer_activities.id", ondelete="SET NULL"), nullable=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id", ondelete="SET NULL"), nullable=True, index=True)
    branch_name = Column(String(120), nullable=True)

    customer_name = Column(String(150), nullable=False)
    phone_number = Column(String(30), nullable=True)
    whatsapp_number = Column(String(30), nullable=True)
    visit_source = Column(String(80), nullable=True)
    customer_status = Column(String(60), nullable=True)
    staff_name = Column(String(150), nullable=True)
    activity_date = Column(Date, nullable=True)

    call_status = Column(String(30), default="DRAFT", nullable=False, index=True)  # DRAFT, PENDING, ATTENDED
    notes = Column(Text, nullable=True)
    reminder_at = Column(DateTime(timezone=True), nullable=True, index=True)
    reminder_done = Column(Boolean, default=False, nullable=False)
    attended_at = Column(DateTime(timezone=True), nullable=True)
    telecaller_username = Column(String(100), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
