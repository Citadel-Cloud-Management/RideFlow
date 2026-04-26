from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, List, Dict
from .analytics import PeriodResponse


class RevenueSummaryResponse(BaseModel):
    """Response model for revenue summary"""
    period: PeriodResponse
    total_revenue: float
    gross_revenue: float
    net_revenue: float
    total_fares: float
    total_tips: float
    total_fees: float
    total_refunds: float
    driver_payouts: float
    platform_commission: float
    average_transaction_value: float
    total_transactions: int
    revenue_by_day: List[dict] = Field(
        ...,
        description="Daily revenue breakdown",
        example=[
            {"date": "2024-01-01", "revenue": 15000.00, "transactions": 500},
            {"date": "2024-01-02", "revenue": 16500.00, "transactions": 550},
        ],
    )


class ServiceTypeRevenue(BaseModel):
    """Revenue breakdown by service/ride type"""
    service_type: str = Field(..., description="Type of ride (e.g., 'standard', 'premium', 'shared')")
    total_revenue: float
    total_rides: int
    average_fare: float
    percentage_of_total: float
    growth_rate: Optional[float] = None


class RevenueByServiceResponse(BaseModel):
    """Response model for revenue by service type"""
    period: PeriodResponse
    service_types: List[ServiceTypeRevenue]
    total_revenue: float
    summary: dict = Field(
        ...,
        description="Summary statistics",
        example={
            "highest_revenue_service": "premium",
            "highest_volume_service": "standard",
            "fastest_growing_service": "shared",
        },
    )


class PayoutDetails(BaseModel):
    """Payout details for a driver or time period"""
    driver_id: Optional[str] = None
    driver_name: Optional[str] = None
    period_start: datetime
    period_end: datetime
    gross_earnings: float
    platform_commission: float
    net_payout: float
    total_rides: int
    total_tips: float
    bonus_earnings: float
    adjustments: float
    status: str = Field(..., description="pending, processed, or paid")


class PayoutSummaryResponse(BaseModel):
    """Response model for payout analytics"""
    period: PeriodResponse
    total_gross_earnings: float
    total_platform_commission: float
    total_net_payouts: float
    total_tips: float
    total_bonuses: float
    average_payout_per_driver: float
    total_drivers_paid: int
    payouts: List[PayoutDetails] = Field(..., description="Individual payout records")
    payout_distribution: List[dict] = Field(
        ...,
        description="Distribution of payouts",
        example=[
            {"range": "$0-$500", "count": 20, "percentage": 13.33, "total_amount": 8000.00},
            {"range": "$500-$1000", "count": 50, "percentage": 33.33, "total_amount": 37500.00},
            {"range": "$1000-$2000", "count": 60, "percentage": 40.00, "total_amount": 90000.00},
            {"range": "$2000+", "count": 20, "percentage": 13.33, "total_amount": 50000.00},
        ],
    )
    pending_payouts: float = Field(..., description="Total amount pending for payout")
    processed_payouts: float = Field(..., description="Total amount processed")


class RevenueProjection(BaseModel):
    """Revenue projection model"""
    projected_date: datetime
    projected_revenue: float
    confidence_interval_lower: float
    confidence_interval_upper: float
    baseline_revenue: float
