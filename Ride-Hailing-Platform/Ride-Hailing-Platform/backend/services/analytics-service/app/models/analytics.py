from sqlalchemy import Column, String, Integer, Float, DateTime, JSON, Index, BigInteger
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime
import uuid
from ..core.database import Base


class AnalyticsEvent(Base):
    """Raw analytics events table"""

    __tablename__ = "analytics_events"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_type = Column(String(50), nullable=False, index=True)
    event_source = Column(String(50), nullable=False)  # ride, payment, driver, user
    user_id = Column(String(100), nullable=True, index=True)
    driver_id = Column(String(100), nullable=True, index=True)
    ride_id = Column(String(100), nullable=True, index=True)
    properties = Column(JSON, nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)

    __table_args__ = (
        Index("idx_events_type_timestamp", "event_type", "timestamp"),
        Index("idx_events_source_timestamp", "event_source", "timestamp"),
    )


class DailyMetrics(Base):
    """Aggregated daily metrics table"""

    __tablename__ = "daily_metrics"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    date = Column(DateTime, nullable=False, index=True)
    metric_type = Column(String(50), nullable=False, index=True)

    # Ride metrics
    total_rides = Column(Integer, default=0)
    completed_rides = Column(Integer, default=0)
    cancelled_rides = Column(Integer, default=0)
    average_ride_duration = Column(Float, default=0)
    average_ride_distance = Column(Float, default=0)
    total_ride_distance = Column(Float, default=0)

    # Financial metrics
    total_revenue = Column(BigInteger, default=0)  # In smallest currency unit
    total_fares = Column(BigInteger, default=0)
    total_tips = Column(BigInteger, default=0)
    total_refunds = Column(BigInteger, default=0)
    average_fare = Column(Float, default=0)

    # User metrics
    new_users = Column(Integer, default=0)
    active_users = Column(Integer, default=0)
    new_drivers = Column(Integer, default=0)
    active_drivers = Column(Integer, default=0)

    # Driver metrics
    average_driver_rating = Column(Float, default=0)
    average_acceptance_rate = Column(Float, default=0)

    # Performance metrics
    average_wait_time = Column(Float, default=0)  # seconds
    average_eta_accuracy = Column(Float, default=0)  # percentage

    # Geographic breakdown (JSON)
    by_city = Column(JSON, nullable=True)
    by_vehicle_type = Column(JSON, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (Index("idx_daily_date_type", "date", "metric_type"),)


class HourlyMetrics(Base):
    """Aggregated hourly metrics for real-time dashboards"""

    __tablename__ = "hourly_metrics"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    hour = Column(DateTime, nullable=False, index=True)
    metric_type = Column(String(50), nullable=False, index=True)

    # Ride counts
    ride_requests = Column(Integer, default=0)
    completed_rides = Column(Integer, default=0)
    cancelled_rides = Column(Integer, default=0)

    # Financial
    revenue = Column(BigInteger, default=0)
    average_fare = Column(Float, default=0)

    # Supply & demand
    active_drivers = Column(Integer, default=0)
    active_riders = Column(Integer, default=0)
    surge_multiplier = Column(Float, default=1.0)

    # Performance
    average_wait_time = Column(Float, default=0)
    average_match_time = Column(Float, default=0)

    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (Index("idx_hourly_hour_type", "hour", "metric_type"),)
