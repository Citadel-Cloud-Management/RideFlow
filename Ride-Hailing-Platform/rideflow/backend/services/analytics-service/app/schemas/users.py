from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, List
from .analytics import PeriodResponse


class UserGrowthDataPoint(BaseModel):
    """Single data point for user growth"""
    period_start: datetime
    period_end: datetime
    new_users: int
    total_users: int
    growth_rate: float = Field(..., description="Percentage growth vs previous period")
    churned_users: Optional[int] = None


class UserGrowthResponse(BaseModel):
    """Response model for user growth analytics"""
    period: PeriodResponse
    data_points: List[UserGrowthDataPoint]
    summary: dict = Field(
        ...,
        description="Growth summary",
        example={
            "total_users": 10000,
            "new_users_in_period": 1500,
            "average_growth_rate": 15.5,
            "projected_next_month": 11550,
        },
    )


class CohortRetentionData(BaseModel):
    """Retention data for a specific cohort"""
    cohort_period: datetime = Field(..., description="When the cohort joined")
    cohort_size: int
    retention_by_period: List[dict] = Field(
        ...,
        description="Retention percentage for each period after joining",
        example=[
            {"period": 0, "retained": 100, "percentage": 100.0},
            {"period": 1, "retained": 85, "percentage": 85.0},
            {"period": 2, "retained": 70, "percentage": 70.0},
            {"period": 3, "retained": 60, "percentage": 60.0},
        ],
    )


class UserRetentionResponse(BaseModel):
    """Response model for user retention analytics"""
    period: PeriodResponse
    cohorts: List[CohortRetentionData]
    overall_retention: dict = Field(
        ...,
        description="Overall retention metrics",
        example={
            "day_1_retention": 85.0,
            "day_7_retention": 70.0,
            "day_30_retention": 50.0,
            "day_90_retention": 35.0,
        },
    )


class UserActivitySegment(BaseModel):
    """User activity segment"""
    segment_name: str = Field(
        ..., description="Segment name (e.g., 'highly_active', 'moderate', 'low', 'inactive')"
    )
    user_count: int
    percentage: float
    average_rides_per_user: float
    average_revenue_per_user: float
    criteria: str = Field(..., description="Criteria for this segment")


class UserActivityResponse(BaseModel):
    """Response model for user activity analytics"""
    period: PeriodResponse
    total_users: int
    active_users: int = Field(..., description="Users with at least 1 ride in period")
    active_rate: float = Field(..., ge=0, le=100)
    segments: List[UserActivitySegment]
    daily_active_users: List[dict] = Field(
        ...,
        description="Daily active users over the period",
        example=[
            {"date": "2024-01-01", "active_users": 1500, "percentage": 15.0},
            {"date": "2024-01-02", "active_users": 1450, "percentage": 14.5},
        ],
    )
    weekly_active_users: Optional[int] = None
    monthly_active_users: Optional[int] = None
