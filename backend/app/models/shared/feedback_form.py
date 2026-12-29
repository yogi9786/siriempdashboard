from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, func
from sqlalchemy.orm import relationship
from backend.app.core.database import Base


class CustomerFeedbackFormLink(Base):
    __tablename__ = "customer_feedback_form_links"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String(64), unique=True, nullable=False, index=True)
    activity_id = Column(Integer, ForeignKey("customer_activities.id", ondelete="SET NULL"), nullable=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id", ondelete="SET NULL"), nullable=True, index=True)
    employee_id = Column(Integer, ForeignKey("employees.id", ondelete="SET NULL"), nullable=True, index=True)
    customer_index = Column(Integer, default=0, nullable=False)

    customer_name = Column(String(150), nullable=False)
    phone_number = Column(String(30), nullable=True)
    whatsapp_number = Column(String(30), nullable=True)
    staff_name = Column(String(150), nullable=True)
    branch_name = Column(String(150), nullable=True)
    visit_source = Column(String(80), nullable=True)

    initial_whatsapp_sent_at = Column(DateTime(timezone=True), nullable=True)
    scheduled_send_at = Column(DateTime(timezone=True), nullable=True, index=True)
    feedback_whatsapp_status = Column(String(30), default="PENDING", nullable=False, index=True)  # PENDING, SENT, FAILED, SKIPPED
    feedback_whatsapp_sent_at = Column(DateTime(timezone=True), nullable=True)
    feedback_whatsapp_error = Column(Text, nullable=True)

    is_submitted = Column(Boolean, default=False, nullable=False, index=True)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    response = relationship("CustomerFeedbackFormResponse", back_populates="form_link", uselist=False, cascade="all, delete-orphan")


class CustomerFeedbackFormResponse(Base):
    __tablename__ = "customer_feedback_form_responses"

    id = Column(Integer, primary_key=True, index=True)
    form_link_id = Column(Integer, ForeignKey("customer_feedback_form_links.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    activity_id = Column(Integer, ForeignKey("customer_activities.id", ondelete="SET NULL"), nullable=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id", ondelete="SET NULL"), nullable=True, index=True)
    employee_id = Column(Integer, ForeignKey("employees.id", ondelete="SET NULL"), nullable=True, index=True)

    customer_name = Column(String(150), nullable=False)
    phone_number = Column(String(30), nullable=True)
    whatsapp_number = Column(String(30), nullable=True)
    branch_name = Column(String(150), nullable=True)

    # 7 Requested Form Fields
    staff_name = Column(String(150), nullable=False)
    staff_supported = Column(String(10), nullable=False)  # Yes / No
    product_explained = Column(String(10), nullable=False)  # Yes / No
    how_did_you_know = Column(String(100), nullable=False)
    overall_rating = Column(Integer, nullable=False)  # 1 to 5
    will_recommend = Column(String(10), nullable=False)  # Yes / No
    suggestions = Column(Text, nullable=True)

    submitted_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    form_link = relationship("CustomerFeedbackFormLink", back_populates="response")
