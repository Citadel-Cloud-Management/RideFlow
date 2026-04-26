from fastapi import APIRouter, Depends, Query, HTTPException
from datetime import datetime, timedelta
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from ..core.database import get_session
from ..core.redis import get_redis, CacheService
from ..services.analytics_service import AnalyticsService
from ..services.prediction_service import PredictionService
from ..services.cohort_service import CohortService

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


async def get_analytics_service(
    db: AsyncSession = Depends(get_session),
) -> AnalyticsService:
    """Dependency for getting analytics service"""
    redis = await get_redis()
    cache = CacheService(redis)
    return AnalyticsService(db, cache)


# ===========================================
# DASHBOARD ENDPOINTS
# ===========================================
@router.get("/dashboard")
async def get_dashboard(
    start_date: Optional[datetime] = Query(
        None, description="Start date (defaults to 30 days ago)"
    ),
    end_date: Optional[datetime] = Query(
        None, description="End date (defaults to today)"
    ),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """Get dashboard overview metrics"""
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    return await service.get_dashboard_metrics(start_date, end_date)


@router.get("/realtime")
async def get_realtime(
    service: AnalyticsService = Depends(get_analytics_service),
):
    """Get real-time metrics for the current hour"""
    return await service.get_realtime_metrics()


# ===========================================
# RIDE ANALYTICS
# ===========================================
@router.get("/rides")
async def get_ride_analytics(
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    group_by: str = Query("day", regex="^(hour|day|week|month)$"),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """Get ride analytics with time series data"""
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    return await service.get_ride_analytics(start_date, end_date, group_by)


# ===========================================
# REVENUE ANALYTICS
# ===========================================
@router.get("/revenue")
async def get_revenue_analytics(
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """Get revenue analytics"""
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    return await service.get_revenue_analytics(start_date, end_date)


# ===========================================
# DRIVER ANALYTICS
# ===========================================
@router.get("/drivers")
async def get_driver_analytics(
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """Get driver performance analytics"""
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    return await service.get_driver_analytics(start_date, end_date)


# ===========================================
# USER ANALYTICS
# ===========================================
@router.get("/users")
async def get_user_analytics(
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """Get user analytics"""
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    return await service.get_user_analytics(start_date, end_date)


# ===========================================
# GEOGRAPHIC ANALYTICS
# ===========================================
@router.get("/geographic")
async def get_geographic_analytics(
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """Get geographic breakdown of rides"""
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    return await service.get_geographic_analytics(start_date, end_date)


# ===========================================
# EVENT TRACKING
# ===========================================
@router.post("/events")
async def track_event(
    event_type: str,
    event_source: str,
    user_id: Optional[str] = None,
    driver_id: Optional[str] = None,
    ride_id: Optional[str] = None,
    properties: Optional[dict] = None,
    service: AnalyticsService = Depends(get_analytics_service),
):
    """Track an analytics event"""
    event_id = await service.track_event(
        event_type=event_type,
        event_source=event_source,
        user_id=user_id,
        driver_id=driver_id,
        ride_id=ride_id,
        properties=properties,
    )
    return {"event_id": event_id, "status": "tracked"}


# ===========================================
# DEPENDENCY PROVIDERS FOR NEW SERVICES
# ===========================================
async def get_prediction_service(
    db: AsyncSession = Depends(get_session),
) -> PredictionService:
    """Dependency for getting prediction service"""
    redis = await get_redis()
    cache = CacheService(redis)
    return PredictionService(db, cache)


async def get_cohort_service(
    db: AsyncSession = Depends(get_session),
) -> CohortService:
    """Dependency for getting cohort service"""
    redis = await get_redis()
    cache = CacheService(redis)
    return CohortService(db, cache)


# ===========================================
# PREDICTION ENDPOINTS
# ===========================================
@router.get("/predictions/demand")
async def predict_demand(
    lat: float = Query(..., description="Latitude"),
    lng: float = Query(..., description="Longitude"),
    target_time: Optional[datetime] = Query(None),
    horizon_hours: int = Query(24, ge=1, le=168),
    service: PredictionService = Depends(get_prediction_service),
):
    """Predict ride demand for a location"""
    if not target_time:
        target_time = datetime.utcnow()
    return await service.predict_demand(lat, lng, target_time, horizon_hours)


@router.get("/predictions/surge")
async def predict_surge(
    lat: float = Query(..., description="Latitude"),
    lng: float = Query(..., description="Longitude"),
    target_time: Optional[datetime] = Query(None),
    service: PredictionService = Depends(get_prediction_service),
):
    """Predict surge multiplier for a location"""
    if not target_time:
        target_time = datetime.utcnow()
    return await service.predict_surge(lat, lng, target_time)


@router.get("/predictions/revenue")
async def predict_revenue(
    start_date: datetime = Query(..., description="Start date for prediction"),
    end_date: datetime = Query(..., description="End date for prediction"),
    service: PredictionService = Depends(get_prediction_service),
):
    """Predict revenue for a date range"""
    return await service.predict_revenue(start_date, end_date)


@router.get("/predictions/eta")
async def predict_eta(
    pickup_lat: float = Query(...),
    pickup_lng: float = Query(...),
    dropoff_lat: float = Query(...),
    dropoff_lng: float = Query(...),
    service: PredictionService = Depends(get_prediction_service),
):
    """Predict ETA for a ride"""
    return await service.predict_eta(
        pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, datetime.utcnow()
    )


@router.get("/predictions/driver-allocation")
async def predict_driver_allocation(
    region_id: str = Query(..., description="Region ID"),
    target_time: Optional[datetime] = Query(None),
    service: PredictionService = Depends(get_prediction_service),
):
    """Predict optimal driver allocation for a region"""
    if not target_time:
        target_time = datetime.utcnow()
    return await service.predict_driver_allocation(region_id, target_time)


# ===========================================
# COHORT ANALYSIS ENDPOINTS
# ===========================================
@router.get("/cohorts/retention")
async def get_retention(
    cohort_type: str = Query("weekly", regex="^(daily|weekly|monthly)$"),
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    periods: int = Query(12, ge=1, le=52),
    service: CohortService = Depends(get_cohort_service),
):
    """Get user retention by cohort"""
    return await service.get_user_retention(cohort_type, start_date, end_date, periods)


@router.get("/cohorts/ltv")
async def get_ltv(
    cohort_type: str = Query("monthly", regex="^(weekly|monthly)$"),
    start_date: Optional[datetime] = Query(None),
    months_to_analyze: int = Query(12, ge=1, le=24),
    service: CohortService = Depends(get_cohort_service),
):
    """Get lifetime value by cohort"""
    return await service.get_cohort_ltv(cohort_type, start_date, months_to_analyze)


@router.get("/cohorts/churn")
async def get_churn(
    inactive_days: int = Query(30, ge=7, le=90),
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    service: CohortService = Depends(get_cohort_service),
):
    """Get churn analysis"""
    return await service.get_churn_analysis(inactive_days, start_date, end_date)


@router.get("/cohorts/frequency")
async def get_frequency(
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    service: CohortService = Depends(get_cohort_service),
):
    """Get user frequency analysis"""
    return await service.get_frequency_analysis(start_date, end_date)
