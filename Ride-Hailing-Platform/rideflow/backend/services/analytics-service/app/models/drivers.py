from sqlalchemy import Column, String, Integer, Float, DateTime, JSON, Index, Boolean
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime
import uuid
from ..core.database import Base


class Driver(Base):
    """Driver data model for analytics"""

    __tablename__ = "drivers"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    driver_id = Column(String(100), unique=True, nullable=False, index=True)

    # Personal info
    name = Column(String(200), nullable=True)
    email = Column(String(200), nullable=True)
    phone = Column(String(50), nullable=True)

    # Status
    status = Column(String(50), nullable=False, index=True)  # active, inactive, suspended
    is_online = Column(Boolean, default=False, index=True)

    # Vehicle info
    vehicle_type = Column(String(50), nullable=True)
    vehicle_make = Column(String(100), nullable=True)
    vehicle_model = Column(String(100), nullable=True)
    vehicle_year = Column(Integer, nullable=True)
    license_plate = Column(String(50), nullable=True)

    # Ratings
    average_rating = Column(Float, default=0.0, index=True)
    total_ratings = Column(Integer, default=0)

    # Performance metrics
    total_rides = Column(Integer, default=0)
    completed_rides = Column(Integer, default=0)
    cancelled_rides = Column(Integer, default=0)
    acceptance_rate = Column(Float, default=0.0)

    # Earnings
    total_earnings = Column(Integer, default=0)  # In cents
    total_tips = Column(Integer, default=0)

    # Location
    current_lat = Column(Float, nullable=True)
    current_lng = Column(Float, nullable=True)
    home_region = Column(String(100), nullable=True, index=True)

    # Timestamps
    joined_at = Column(DateTime, nullable=False, index=True)
    last_active_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        Index("idx_driver_status_rating", "status", "average_rating"),
    )


class DriverSession(Base):
    """Driver online sessions for tracking working hours"""

    __tablename__ = "driver_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    driver_id = Column(String(100), nullable=False, index=True)

    # Session timing
    session_start = Column(DateTime, nullable=False, index=True)
    session_end = Column(DateTime, nullable=True)
    duration_hours = Column(Float, nullable=True)

    # Activity during session
    rides_completed = Column(Integer, default=0)
    active_ride_hours = Column(Float, default=0.0)  # Time actually on rides
    idle_hours = Column(Float, default=0.0)  # Time online but no rides

    # Earnings during session
    earnings = Column(Integer, default=0)  # In cents
    tips = Column(Integer, default=0)

    # Location info
    start_lat = Column(Float, nullable=True)
    start_lng = Column(Float, nullable=True)
    end_lat = Column(Float, nullable=True)
    end_lng = Column(Float, nullable=True)
    region = Column(String(100), nullable=True, index=True)

    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        Index("idx_session_driver_start", "driver_id", "session_start"),
    )
