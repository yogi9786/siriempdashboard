from typing import List, Optional
from pydantic import BaseModel


class EmployeeDashboardSummary(BaseModel):
    employee_id: int
    employee_code: str
    employee_name: str
    designation: str
    department: str
    branch_id: int
    branch_name: str
    branch_code: str
    total_customer_activities: int
    pending_customer_activities: int
    approved_customer_activities: int
    rejected_customer_activities: int
    total_calls: int
    completed_calls: int
    pending_calls: int
    total_points: int = 0
    google_review_points: int = 0
    video_review_points: int = 0
    feedback_points: int = 0
    scheme_points: int = 0
    conversion_points: int = 0
    approved_google_reviews: int = 0
    approved_video_reviews: int = 0
    approved_feedbacks: int = 0
    pending_reviews_count: int = 0
    pending_google_reviews: int = 0
    pending_video_reviews: int = 0
    pending_feedbacks: int = 0
    total_outdoor_duties: int = 0
    total_outdoor_customers: int = 0
    pending_outdoor_duties: int = 0


class EmployeeNotificationItem(BaseModel):
    id: str
    category: str  # attire, google_review, video_review, customer_activity
    title: str
    status: str
    message: str
    date: str
    created_at: Optional[str] = None
    badge_color: str  # green, amber, red, blue
    activity_id: Optional[int] = None


class EmployeeNotificationResponse(BaseModel):
    unread_count: int
    notifications: List[EmployeeNotificationItem]
