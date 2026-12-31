from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime
from backend.app.core.database import Base


class CustomDesignation(Base):
    __tablename__ = "custom_designations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), unique=True, nullable=False, index=True)
    category = Column(String(32), default="EMPLOYEE", nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
