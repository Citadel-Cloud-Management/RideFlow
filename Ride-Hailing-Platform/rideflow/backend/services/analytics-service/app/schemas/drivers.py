from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, List
from .analytics import PeriodResponse


class DriverPerformanceMetric(BaseModel):
    """Performance metrics for a single driver"""
    driver_id: str
    driver_name: Optional[str] = None
    total_rides: int
    completed_rides: int
    cancelled_rides: int
    acceptance_rate: float = Field(..., ge=0, le=100)
    cancellation_rate: float = Field(..., ge=0, le=100)
    average_rating: float = Field(..., ge=0, le=5)
    total_rating_count: int
    average_response_time_seconds: float
    online_hours: float
    total_earnings: float
    earnings_per_hour: float


class DriverPerformanceResponse(BaseModel):
    """Response model for driver performance analytics"""
    period: PeriodResponse
    drivers: List[DriverPerformanceMetric]
    total_drivers: int
    summary: dict = Field(
        ...,
        description="Summary statistics including averages",
        example={
            "average_acceptance_rate": 85.5,
            "average_rating": 4.7,
            "average_earnings_per_hour": 25.50,
            "total_active_drivers": 150,
        },
    )


class EarningsDistributionBucket(BaseModel):
    """Earnings distribution bucket"""
    range_min: float
    range_max: float
    driver_count: int
    percentage: float
    average_earnings: float


class DriverEarningsResponse(BaseModel):
    """Response model for driver earnings analytics"""
    period: PeriodResponse
    distribution: List[EarningsDistributionBucket]
    summary: dict = Field(
        ...,
        description="Earnings summary statistics",
        example={
            "total_earnings": 125000.00,
            "average_earnings": 833.33,
            "median_earnings": 750.00,
            "top_10_percent_threshold": 1500.00,
            "bottom_10_percent_threshold": 300.00,
        },
    )
    top_earners: List[DriverPerformanceMetric] = Field(
        ..., description="Top 10 earning drivers"
    )


class DriverUtilizationMetric(BaseModel):
    """Utilization metrics for drivers"""
    driver_id: str
    driver_name: Optional[str] = None
    total_online_hours: float
    total_ride_hours: float
    utilization_rate: float = Field(..., ge=0, le=100, description="Percentage of online time spent on rides")
    idle_hours: float
    total_rides: int
    rides_per_hour: float
    earnings_per_online_hour: float


class DriverUtilizationResponse(BaseModel):
    """Response model for driver utilization analytics"""
    period: PeriodResponse
    drivers: List[DriverUtilizationMetric]
    summary: dict = Field(
        ...,
        description="Utilization summary",
        example={
            "average_utilization_rate": 65.5,
            "total_online_hours": 5000.0,
            "total_ride_hours": 3275.0,
            "average_rides_per_hour": 1.2,
        },
    )
    utilization_distribution: List[dict] = Field(
        ...,
        description="Distribution of utilization rates",
        example=[
            {"range": "0-20%", "count": 10, "percentage": 6.67},
            {"range": "20-40%", "count": 25, "percentage": 16.67},
            {"range": "40-60%", "count": 50, "percentage": 33.33},
            {"range": "60-80%", "count": 45, "percentage": 30.00},
            {"range": "80-100%", "count": 20, "percentage": 13.33},
        ],
    )
