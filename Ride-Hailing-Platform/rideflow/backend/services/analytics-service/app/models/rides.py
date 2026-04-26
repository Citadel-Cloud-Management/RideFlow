from sqlalchemy import Column, String, Integer, Float, DateTime, JSON, Index, Boolean, Text
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime
import uuid
from ..core.database import Base


class Ride(Base):
    """Ride data model for analytics"""

    __tablename__ = "rides"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    ride_number = Column(String(50), unique=True, index=True)

    # User and Driver
    user_id = Column(String(100), nullable=False, index=True)
    driver_id = Column(String(100), nullable=True, index=True)

    # Status and Type
    status = Column(String(50), nullable=False, index=True)  # requested, accepted, in_progress, completed, cancelled
    ride_type = Column(String(50), nullable=False, index=True)  # standard, premium, shared, luxury

    # Location Data
    pickup_address = Column(Text, nullable=True)
    pickup_lat = Column(Float, nullable=False)
    pickup_lng = Column(Float, nullable=False)
    dropoff_address = Column(Text, nullable=True)
    dropoff_lat = Column(Float, nullable=True)
    dropoff_lng = Column(Float, nullable=True)

    # Geographic Region
    pickup_region_id = Column(String(100), nullable=True, index=True)
    pickup_city = Column(String(100), nullable=True, index=True)
    dropoff_region_id = Column(String(100), nullable=True)
    dropoff_city = Column(String(100), nullable=True)

    # Timing
    requested_at = Column(DateTime, nullable=False, index=True)
    accepted_at = Column(DateTime, nullable=True)
    pickup_at = Column(DateTime, nullable=True)
    dropoff_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    cancelled_at = Column(DateTime, nullable=True)

    # Duration and Distance
    estimated_duration_minutes = Column(Integer, nullable=True)
    actual_duration_minutes = Column(Integer, nullable=True)
    estimated_distance_km = Column(Float, nullable=True)
    actual_distance_km = Column(Float, nullable=True)

    # Wait times
    wait_time_seconds = Column(Integer, nullable=True)  # Time from request to acceptance
    pickup_delay_seconds = Column(Integer, nullable=True)  # Delay in pickup vs ETA

    # Financial
    base_fare = Column(Integer, nullable=True)  # In cents/smallest currency unit
    distance_fare = Column(Integer, nullable=True)
    time_fare = Column(Integer, nullable=True)
    surge_multiplier = Column(Float, default=1.0)
    total_fare = Column(Integer, nullable=True)
    tip_amount = Column(Integer, default=0)
    service_fee = Column(Integer, default=0)
    total_amount = Column(Integer, nullable=True)

    # Platform fees
    platform_commission = Column(Integer, default=0)
    driver_earnings = Column(Integer, default=0)

    # Payment
    payment_method = Column(String(50), nullable=True)
    payment_status = Column(String(50), nullable=True)

    # Ratings
    user_rating = Column(Float, nullable=True)
    driver_rating = Column(Float, nullable=True)

    # Cancellation
    cancelled_by = Column(String(50), nullable=True)  # user, driver, system
    cancellation_reason = Column(String(200), nullable=True)
    cancellation_fee = Column(Integer, default=0)

    # Additional data
    vehicle_type = Column(String(50), nullable=True)
    notes = Column(Text, nullable=True)
    metadata = Column(JSON, nullable=True)

    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        Index("idx_rides_status_created", "status", "created_at"),
        Index("idx_rides_driver_created", "driver_id", "created_at"),
        Index("idx_rides_user_created", "user_id", "created_at"),
        Index("idx_rides_region_created", "pickup_region_id", "created_at"),
        Index("idx_rides_city_created", "pickup_city", "created_at"),
        Index("idx_rides_type_created", "ride_type", "created_at"),
    )
