from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, Dict, List
from .analytics import PeriodResponse, MetricValue


class RideSummaryResponse(BaseModel):
    """Response model for ride summary endpoint"""
    period: PeriodResponse
    total_rides: int
    completed_rides: int
    cancelled_rides: int
    in_progress_rides: int
    completion_rate: float = Field(..., description="Percentage of completed rides")
    cancellation_rate: float = Field(..., description="Percentage of cancelled rides")
    total_revenue: float = Field(..., description="Total revenue in currency units")
    average_fare: float
    average_duration_minutes: float
    average_distance_km: float
    total_distance_km: float


class RideByPeriodItem(BaseModel):
    """Single period item for rides by period"""
    period_start: datetime
    period_end: datetime
    total_rides: int
    completed_rides: int
    cancelled_rides: int
    revenue: float
    average_fare: float


class RideByPeriodResponse(BaseModel):
    """Response model for rides grouped by period"""
    period_type: str = Field(..., description="hour, day, week, or month")
    data: List[RideByPeriodItem]
    summary: RideSummaryResponse


class RegionRideData(BaseModel):
    """Ride data for a specific region"""
    region_id: str
    region_name: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    total_rides: int
    completed_rides: int
    cancelled_rides: int
    revenue: float
    average_fare: float
    market_share_percentage: float


class RideByRegionResponse(BaseModel):
    """Response model for rides by region"""
    period: PeriodResponse
    regions: List[RegionRideData]
    total_regions: int


class PeakHourData(BaseModel):
    """Peak hour analysis data"""
    hour: int = Field(..., ge=0, le=23, description="Hour of day (0-23)")
    day_of_week: Optional[int] = Field(None, ge=0, le=6, description="Day of week (0=Monday)")
    total_rides: int
    average_rides: float
    peak_demand_multiplier: float = Field(..., description="Multiplier vs average demand")
    average_wait_time_seconds: float
    surge_frequency_percentage: float


class PeakHoursResponse(BaseModel):
    """Response model for peak hours analysis"""
    period: PeriodResponse
    hourly_breakdown: List[PeakHourData]
    peak_hours: List[int] = Field(..., description="List of peak hours (0-23)")
    lowest_demand_hours: List[int] = Field(..., description="List of lowest demand hours")
    weekly_pattern: Optional[List[PeakHourData]] = None
