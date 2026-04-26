from sqlalchemy import Column, String, Integer, Float, DateTime, JSON, Index, Boolean
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime
import uuid
from ..core.database import Base


class Payment(Base):
    """Payment transactions for revenue analytics"""

    __tablename__ = "payments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    payment_id = Column(String(100), unique=True, nullable=False, index=True)

    # Related entities
    ride_id = Column(String(100), nullable=False, index=True)
    user_id = Column(String(100), nullable=False, index=True)
    driver_id = Column(String(100), nullable=True, index=True)

    # Payment details
    payment_type = Column(String(50), nullable=False)  # ride_fare, tip, cancellation_fee, refund
    payment_method = Column(String(50), nullable=False)  # card, cash, wallet
    status = Column(String(50), nullable=False, index=True)  # pending, completed, failed, refunded

    # Amounts (in cents)
    amount = Column(Integer, nullable=False)
    platform_fee = Column(Integer, default=0)
    driver_amount = Column(Integer, default=0)
    tax_amount = Column(Integer, default=0)
    tip_amount = Column(Integer, default=0)

    # Service type
    service_type = Column(String(50), nullable=True, index=True)  # standard, premium, shared

    # Processing
    processor = Column(String(50), nullable=True)  # stripe, paypal, etc.
    transaction_id = Column(String(200), nullable=True)
    processor_fee = Column(Integer, default=0)

    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    completed_at = Column(DateTime, nullable=True)
    refunded_at = Column(DateTime, nullable=True)

    # Additional data
    metadata = Column(JSON, nullable=True)

    __table_args__ = (
        Index("idx_payment_status_created", "status", "created_at"),
        Index("idx_payment_type_created", "payment_type", "created_at"),
        Index("idx_payment_service_created", "service_type", "created_at"),
    )


class DriverPayout(Base):
    """Driver payout records"""

    __tablename__ = "driver_payouts"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    payout_id = Column(String(100), unique=True, nullable=False, index=True)

    driver_id = Column(String(100), nullable=False, index=True)

    # Payout period
    period_start = Column(DateTime, nullable=False, index=True)
    period_end = Column(DateTime, nullable=False)

    # Amounts (in cents)
    gross_earnings = Column(Integer, nullable=False)  # Total before deductions
    total_rides_fare = Column(Integer, nullable=False)
    total_tips = Column(Integer, default=0)
    bonuses = Column(Integer, default=0)  # Incentives, promotions
    adjustments = Column(Integer, default=0)  # Can be negative

    # Deductions
    platform_commission = Column(Integer, nullable=False)
    other_deductions = Column(Integer, default=0)

    # Net payout
    net_payout = Column(Integer, nullable=False)

    # Metrics
    total_rides = Column(Integer, default=0)
    total_online_hours = Column(Float, default=0.0)

    # Status
    status = Column(String(50), nullable=False, index=True)  # pending, processing, paid, failed
    payout_method = Column(String(50), nullable=True)  # bank_transfer, paypal, etc.
    transaction_reference = Column(String(200), nullable=True)

    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    processed_at = Column(DateTime, nullable=True)
    paid_at = Column(DateTime, nullable=True, index=True)

    # Additional data
    metadata = Column(JSON, nullable=True)

    __table_args__ = (
        Index("idx_payout_driver_period", "driver_id", "period_start"),
        Index("idx_payout_status_created", "status", "created_at"),
    )
