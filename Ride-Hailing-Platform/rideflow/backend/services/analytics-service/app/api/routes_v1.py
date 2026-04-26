"""
Analytics API Routes v1
Comprehensive analytics endpoints for RideFlow platform
"""
from fastapi import APIRouter, Depends, Query, HTTPException
from datetime import datetime, timedelta
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database import get_session
from ..core.redis import get_redis, CacheService
from ..services.ride_analytics_service import RideAnalyticsService
from ..services.driver_analytics_service import DriverAnalyticsService
from ..services.user_analytics_service import UserAnalyticsService
from ..services.financial_analytics_service import FinancialAnalyticsService

from ..schemas.rides import (
    RideSummaryResponse,
    RideByPeriodResponse,
    RideByRegionResponse,
    PeakHoursResponse,
)
from ..schemas.drivers import (
    DriverPerformanceResponse,
    DriverEarningsResponse,
    DriverUtilizationResponse,
)
from ..schemas.users import (
    UserGrowthResponse,
    UserRetentionResponse,
    UserActivityResponse,
)
from ..schemas.financial import (
    RevenueSummaryResponse,
    RevenueByServiceResponse,
    PayoutSummaryResponse,
)

router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics v1"])


# ===========================================
# DEPENDENCY INJECTION
# ===========================================
async def get_ride_analytics_service(
    db: AsyncSession = Depends(get_session),
) -> RideAnalyticsService:
    """Get ride analytics service instance"""
    redis = await get_redis()
    cache = CacheService(redis)
    return RideAnalyticsService(db, cache)


async def get_driver_analytics_service(
    db: AsyncSession = Depends(get_session),
) -> DriverAnalyticsService:
    """Get driver analytics service instance"""
    redis = await get_redis()
    cache = CacheService(redis)
    return DriverAnalyticsService(db, cache)


async def get_user_analytics_service(
    db: AsyncSession = Depends(get_session),
) -> UserAnalyticsService:
    """Get user analytics service instance"""
    redis = await get_redis()
    cache = CacheService(redis)
    return UserAnalyticsService(db, cache)


async def get_financial_analytics_service(
    db: AsyncSession = Depends(get_session),
) -> FinancialAnalyticsService:
    """Get financial analytics service instance"""
    redis = await get_redis()
    cache = CacheService(redis)
    return FinancialAnalyticsService(db, cache)


def get_date_range(
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    default_days: int = 30,
) -> tuple[datetime, datetime]:
    """Helper to get date range with defaults"""
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=default_days)
    return start_date, end_date


# ===========================================
# RIDE ANALYTICS ENDPOINTS
# ===========================================
@router.get(
    "/rides/summary",
    response_model=RideSummaryResponse,
    summary="Get ride summary",
    description="Get comprehensive summary of rides including counts, revenue, and averages",
)
async def get_ride_summary(
    start_date: Optional[datetime] = Query(
        None, description="Start date (defaults to 30 days ago)"
    ),
    end_date: Optional[datetime] = Query(
        None, description="End date (defaults to now)"
    ),
    service: RideAnalyticsService = Depends(get_ride_analytics_service),
):
    """Get ride summary analytics"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_ride_summary(start_date, end_date)


@router.get(
    "/rides/by-period",
    response_model=RideByPeriodResponse,
    summary="Get rides by time period",
    description="Get rides grouped by hour, day, week, or month",
)
async def get_rides_by_period(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    period_type: str = Query(
        "day",
        regex="^(hour|day|week|month)$",
        description="Grouping period: hour, day, week, or month",
    ),
    service: RideAnalyticsService = Depends(get_ride_analytics_service),
):
    """Get rides grouped by time period"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_rides_by_period(start_date, end_date, period_type)


@router.get(
    "/rides/by-region",
    response_model=RideByRegionResponse,
    summary="Get rides by geographic region",
    description="Get ride statistics grouped by geographic regions/cities",
)
async def get_rides_by_region(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    service: RideAnalyticsService = Depends(get_ride_analytics_service),
):
    """Get rides by geographic region"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_rides_by_region(start_date, end_date)


@router.get(
    "/rides/peak-hours",
    response_model=PeakHoursResponse,
    summary="Get peak hours analysis",
    description="Analyze peak usage hours and demand patterns",
)
async def get_peak_hours(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    service: RideAnalyticsService = Depends(get_ride_analytics_service),
):
    """Get peak hours analysis"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_peak_hours(start_date, end_date)


# ===========================================
# DRIVER ANALYTICS ENDPOINTS
# ===========================================
@router.get(
    "/drivers/performance",
    response_model=DriverPerformanceResponse,
    summary="Get driver performance metrics",
    description="Get detailed performance metrics for drivers including ratings, acceptance rates, and earnings",
)
async def get_driver_performance(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    limit: int = Query(100, ge=1, le=1000, description="Max drivers to return"),
    min_rides: int = Query(1, ge=1, description="Minimum rides required"),
    service: DriverAnalyticsService = Depends(get_driver_analytics_service),
):
    """Get driver performance analytics"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_driver_performance(start_date, end_date, limit, min_rides)


@router.get(
    "/drivers/earnings",
    response_model=DriverEarningsResponse,
    summary="Get driver earnings distribution",
    description="Get earnings distribution and top earners",
)
async def get_driver_earnings(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    service: DriverAnalyticsService = Depends(get_driver_analytics_service),
):
    """Get driver earnings analytics"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_driver_earnings(start_date, end_date)


@router.get(
    "/drivers/utilization",
    response_model=DriverUtilizationResponse,
    summary="Get driver utilization rates",
    description="Get driver utilization metrics showing online time vs active ride time",
)
async def get_driver_utilization(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    limit: int = Query(100, ge=1, le=1000, description="Max drivers to return"),
    service: DriverAnalyticsService = Depends(get_driver_analytics_service),
):
    """Get driver utilization analytics"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_driver_utilization(start_date, end_date, limit)


# ===========================================
# USER ANALYTICS ENDPOINTS
# ===========================================
@router.get(
    "/users/growth",
    response_model=UserGrowthResponse,
    summary="Get user growth metrics",
    description="Get user growth over time with new user counts and growth rates",
)
async def get_user_growth(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    period_type: str = Query(
        "day",
        regex="^(day|week|month)$",
        description="Grouping period: day, week, or month",
    ),
    service: UserAnalyticsService = Depends(get_user_analytics_service),
):
    """Get user growth analytics"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_user_growth(start_date, end_date, period_type)


@router.get(
    "/users/retention",
    response_model=UserRetentionResponse,
    summary="Get user retention metrics",
    description="Get cohort-based retention analysis",
)
async def get_user_retention(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    cohort_period: str = Query(
        "month",
        regex="^(week|month)$",
        description="Cohort grouping: week or month",
    ),
    retention_periods: int = Query(
        6, ge=1, le=12, description="Number of periods to analyze"
    ),
    service: UserAnalyticsService = Depends(get_user_analytics_service),
):
    """Get user retention analytics"""
    start_date, end_date = get_date_range(start_date, end_date, default_days=90)
    return await service.get_user_retention(
        start_date, end_date, cohort_period, retention_periods
    )


@router.get(
    "/users/activity",
    response_model=UserActivityResponse,
    summary="Get user activity metrics",
    description="Get active users segmented by activity level",
)
async def get_user_activity(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    service: UserAnalyticsService = Depends(get_user_analytics_service),
):
    """Get user activity analytics"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_user_activity(start_date, end_date)


# ===========================================
# FINANCIAL ANALYTICS ENDPOINTS
# ===========================================
@router.get(
    "/revenue/summary",
    response_model=RevenueSummaryResponse,
    summary="Get revenue summary",
    description="Get comprehensive revenue summary including fares, tips, fees, and payouts",
)
async def get_revenue_summary(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    service: FinancialAnalyticsService = Depends(get_financial_analytics_service),
):
    """Get revenue summary"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_revenue_summary(start_date, end_date)


@router.get(
    "/revenue/by-service",
    response_model=RevenueByServiceResponse,
    summary="Get revenue by service type",
    description="Get revenue breakdown by ride type (standard, premium, shared, etc.)",
)
async def get_revenue_by_service(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    service: FinancialAnalyticsService = Depends(get_financial_analytics_service),
):
    """Get revenue by service type"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_revenue_by_service(start_date, end_date)


@router.get(
    "/payouts/summary",
    response_model=PayoutSummaryResponse,
    summary="Get driver payout summary",
    description="Get driver payout analytics including distribution and pending payouts",
)
async def get_payout_summary(
    start_date: Optional[datetime] = Query(None, description="Start date"),
    end_date: Optional[datetime] = Query(None, description="End date"),
    limit: int = Query(100, ge=1, le=1000, description="Max payout records to return"),
    service: FinancialAnalyticsService = Depends(get_financial_analytics_service),
):
    """Get payout summary"""
    start_date, end_date = get_date_range(start_date, end_date)
    return await service.get_payout_summary(start_date, end_date, limit)
