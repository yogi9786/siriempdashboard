from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, field_validator


class PublicFeedbackFormInfo(BaseModel):
    token: str
    customer_name: str
    staff_name: str
    branch_name: str
    visit_source: Optional[str] = None
    is_submitted: bool = False
    submitted_at: Optional[datetime] = None


class PublicFeedbackFormSubmit(BaseModel):
    staff_name: str = Field(..., min_length=1, max_length=150)
    staff_supported: str
    product_explained: str
    how_did_you_know: str = Field(..., min_length=1, max_length=100)
    overall_rating: int = Field(..., ge=1, le=5)
    will_recommend: str
    suggestions: Optional[str] = Field(None, max_length=2000)

    @field_validator("staff_supported", "product_explained", "will_recommend")
    @classmethod
    def validate_yes_no(cls, v: str) -> str:
        clean = (v or "").strip().capitalize()
        if clean not in ("Yes", "No"):
            raise ValueError("Value must be 'Yes' or 'No'")
        return clean


class FeedbackFormResponseItem(BaseModel):
    id: int
    form_link_id: int
    token: Optional[str] = None
    activity_id: Optional[int] = None
    branch_id: Optional[int] = None
    branch_name: Optional[str] = None
    employee_id: Optional[int] = None
    customer_name: str
    phone_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    staff_name: str
    staff_supported: str
    product_explained: str
    how_did_you_know: str
    overall_rating: int
    will_recommend: str
    suggestions: Optional[str] = None
    submitted_at: datetime


class FeedbackFormLinkItem(BaseModel):
    id: int
    token: str
    feedback_url: str
    activity_id: Optional[int] = None
    branch_id: Optional[int] = None
    branch_name: Optional[str] = None
    employee_id: Optional[int] = None
    staff_name: Optional[str] = None
    customer_name: str
    phone_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    visit_source: Optional[str] = None
    initial_whatsapp_sent_at: Optional[datetime] = None
    scheduled_send_at: Optional[datetime] = None
    feedback_whatsapp_status: str
    feedback_whatsapp_sent_at: Optional[datetime] = None
    feedback_whatsapp_error: Optional[str] = None
    is_submitted: bool
    submitted_at: Optional[datetime] = None
    created_at: Optional[datetime] = None


class FeedbackFormStatsResponse(BaseModel):
    total_responses: int = 0
    average_rating: float = 0.0
    staff_supported_yes_pct: float = 0.0
    product_explained_yes_pct: float = 0.0
    will_recommend_yes_pct: float = 0.0
    pending_scheduled_links: int = 0
    sent_links: int = 0
