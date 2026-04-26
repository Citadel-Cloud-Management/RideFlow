from sqlalchemy import Column, String, Integer, Float, DateTime, JSON, Index, Boolean
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime
import uuid
from ..core.database import Base


class User(Base):
    """User data model for analytics"""

    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(100), unique=True, nullable=False, index=True)

    # Personal info
    name = Column(String(200), nullable=True)
    email = Column(String(200), nullable=True)
    phone = Column(String(50), nullable=True)

    # Status
    status = Column(String(50), nullable=False, index=True)  # active, inactive, suspended
    is_verified = Column(Boolean, default=False)

    # Activity metrics
    total_rides = Column(Integer, default=0)
    completed_rides = Column(Integer, default=0)
    cancelled_rides = Column(Integer, default=0)

    # Financial
    total_spent = Column(Integer, default=0)  # In cents
    average_fare = Column(Float, default=0.0)

    # Ratings
    average_rating = Column(Float, default=0.0)
    total_ratings_given = Column(Integer, default=0)

    # Preferred settings
    preferred_payment_method = Column(String(50), nullable=True)
    home_address = Column(String(500), nullable=True)
    home_lat = Column(Float, nullable=True)
    home_lng = Column(Float, nullable=True)
    work_address = Column(String(500), nullable=True)
    work_lat = Column(Float, nullable=True)
    work_lng = Column(Float, nullable=True)

    # Timestamps
    joined_at = Column(DateTime, nullable=False, index=True)
    last_ride_at = Column(DateTime, nullable=True, index=True)
    last_active_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        Index("idx_user_status_joined", "status", "joined_at"),
        Index("idx_user_last_ride", "last_ride_at"),
    )


class UserActivity(Base):
    """User activity tracking for retention analysis"""

    __tablename__ = "user_activity"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(100), nullable=False, index=True)
    activity_date = Column(DateTime, nullable=False, index=True)
    activity_type = Column(String(50), nullable=False)  # ride, login, payment, etc.

    # Metrics for the day
    rides_count = Column(Integer, default=0)
    total_spent = Column(Integer, default=0)  # In cents

    # Additional data
    metadata = Column(JSON, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        Index("idx_activity_user_date", "user_id", "activity_date"),
    )
