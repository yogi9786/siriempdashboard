from datetime import datetime, date, timezone
from sqlalchemy import Column, Integer, String, Boolean, Date, DateTime, Text, ForeignKey
from sqlalchemy.orm import relationship
from backend.app.core.database import Base

def utcnow():
    return datetime.now(timezone.utc)


class Employee(Base):
    __tablename__ = "employees"

    id = Column(Integer, primary_key=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), index=True, nullable=False)
    manager_id = Column(Integer, index=True, nullable=True)  # Manager user id (no FK constraint - avoids cross-schema conflicts)
    employee_code = Column(String(50), index=True, nullable=False)  # e.g., EMP-YEL-001
    full_name = Column(String(150), nullable=False)
    phone = Column(String(20), nullable=True, default="")
    email = Column(String(100), nullable=True)
    email_verified = Column(Boolean, default=False, nullable=False)
    hashed_password = Column(String(255), nullable=True)
    designation = Column(String(100), nullable=True, default="Sales Executive")
    department = Column(String(100), nullable=True, default="Sales & Showroom Operations")
    date_of_joining = Column(Date, default=date.today, nullable=True)
    status = Column(String(20), default="active", nullable=False)  # active, inactive
    profile_photo_url = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)
    is_outdoor_marketing_employee = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    # Relationships
    branch = relationship("Branch", back_populates="employees")
    customer_activities = relationship("CustomerActivity", back_populates="employee", cascade="all, delete-orphan")
    schemes = relationship("SchemeRecord", back_populates="employee", cascade="all, delete-orphan")
    form_media = relationship("EmployeeFormMedia", back_populates="employee", cascade="all, delete-orphan")
    attire_records = relationship("AttireRecord", back_populates="employee", cascade="all, delete-orphan")
    outdoor_activities = relationship("OutdoorMarketingActivity", back_populates="employee", cascade="all, delete-orphan")
    outdoor_schemes = relationship("OutdoorMarketingScheme", back_populates="employee", cascade="all, delete-orphan")
    outdoor_duties = relationship("OutdoorMarketingDuty", back_populates="employee", cascade="all, delete-orphan")
    call_logs = relationship("EmployeeCallLog", back_populates="employee", cascade="all, delete-orphan")
    google_reviews = relationship("GoogleReview", back_populates="employee", cascade="all, delete-orphan")
    video_reviews = relationship("VideoReview", back_populates="employee", cascade="all, delete-orphan")
    customer_feedbacks = relationship("CustomerFeedback", back_populates="employee", cascade="all, delete-orphan")

    @property
    def google_review_points(self) -> int:
        cached = getattr(self, "_google_review_points", None)
        return cached if cached is not None else 0

    @google_review_points.setter
    def google_review_points(self, value: int):
        self._google_review_points = value

    @property
    def video_review_points(self) -> int:
        cached = getattr(self, "_video_review_points", None)
        return cached if cached is not None else 0

    @video_review_points.setter
    def video_review_points(self, value: int):
        self._video_review_points = value

    @property
    def feedback_points(self) -> int:
        cached = getattr(self, "_feedback_points", None)
        return cached if cached is not None else 0

    @feedback_points.setter
    def feedback_points(self, value: int):
        self._feedback_points = value

    @property
    def scheme_points(self) -> int:
        cached = getattr(self, "_scheme_points", None)
        return cached if cached is not None else 0

    @scheme_points.setter
    def scheme_points(self, value: int):
        self._scheme_points = value

    @property
    def conversion_points(self) -> int:
        cached = getattr(self, "_conversion_points", None)
        return cached if cached is not None else 0

    @conversion_points.setter
    def conversion_points(self, value: int):
        self._conversion_points = value

    @property
    def total_points(self) -> int:
        cached = getattr(self, "_total_points", None)
        if cached is not None:
            return cached
        return self.scheme_points + self.conversion_points

    @total_points.setter
    def total_points(self, value: int):
        self._total_points = value



