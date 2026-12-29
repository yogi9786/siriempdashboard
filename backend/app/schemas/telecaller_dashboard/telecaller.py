from datetime import date, datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class TelecallerLoginRequest(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)
    remember_me: bool = False


class TelecallerCallCreateItem(BaseModel):
    activity_id: Optional[int] = None
    branch_id: Optional[int] = None
    branch_name: Optional[str] = None
    customer_name: str = Field(..., min_length=1, max_length=150)
    phone_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    visit_source: Optional[str] = None
    customer_status: Optional[str] = None
    staff_name: Optional[str] = None
    activity_date: Optional[date] = None
    call_status: str = Field("DRAFT", pattern="^(DRAFT|PENDING|ATTENDED)$")
    notes: Optional[str] = None
    reminder_at: Optional[datetime] = None


class TelecallerBatchCallCreate(BaseModel):
    items: List[TelecallerCallCreateItem] = Field(..., min_length=1)


class TelecallerCallUpdate(BaseModel):
    call_status: Optional[str] = Field(None, pattern="^(DRAFT|PENDING|ATTENDED)$")
    notes: Optional[str] = None
    reminder_at: Optional[datetime] = None
    reminder_done: Optional[bool] = None


class TelecallerCallResponse(BaseModel):
    id: int
    activity_id: Optional[int] = None
    branch_id: Optional[int] = None
    branch_name: Optional[str] = None
    customer_name: str
    phone_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    visit_source: Optional[str] = None
    customer_status: Optional[str] = None
    staff_name: Optional[str] = None
    activity_date: Optional[str] = None
    call_status: str
    notes: Optional[str] = None
    reminder_at: Optional[datetime] = None
    reminder_done: bool = False
    attended_at: Optional[datetime] = None
    telecaller_username: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class TelecallerCustomerSyncItem(BaseModel):
    uid: str
    activity_id: int
    branch_id: int
    branch_name: str
    employee_id: int
    staff_name: str
    customer_name: str
    phone_number: Optional[str] = None
    whatsapp_number: Optional[str] = None
    visit_source: Optional[str] = None
    visit_source_note: Optional[str] = None
    status: str
    product_value: float = 0.0
    activity_date: str
    approval_status: str
    notes: Optional[str] = None
    existing_call_id: Optional[int] = None
    existing_call_status: Optional[str] = None
