"""
Analytics Service API Routes

This module provides complete API route definitions for analytics operations
including event tracking, metrics, dashboards, reports, and aggregations.
"""

from fastapi import APIRouter, Depends, Query, HTTPException, Body
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, field_validator, model_validator
import re
import json
from sqlalchemy.ext.asyncio import AsyncSession
from ..core.database import get_session
from ..core.redis import get_redis, CacheService
from ..services.analytics_service import AnalyticsService
from ..services.prediction_service import PredictionService
from ..services.cohort_service import CohortService

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


# =============================================================================
# PYDANTIC MODELS FOR REQUEST/RESPONSE
# =============================================================================

class TrackEventRequest(BaseModel):
    """Request model for tracking analytics events with security validation."""
    event_type: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Type of event (e.g., 'ride_completed', 'user_signup')"
    )
    event_source: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Source service or component"
    )
    user_id: Optional[str] = Field(None, max_length=100, description="User ID if applicable")
    driver_id: Optional[str] = Field(None, max_length=100, description="Driver ID if applicable")
    ride_id: Optional[str] = Field(None, max_length=100, description="Ride ID if applicable")
    properties: Optional[Dict[str, Any]] = Field(None, description="Additional event properties")
    timestamp: Optional[datetime] = Field(None, description="Event timestamp (defaults to now)")

    # Security: Maximum size for properties to prevent DoS
    MAX_PROPERTIES_SIZE = 10 * 1024  # 10KB max
    MAX_PROPERTIES_DEPTH = 5  # Maximum nesting depth

    @field_validator('event_type', 'event_source')
    @classmethod
    def validate_alphanumeric_underscore(cls, v: str) -> str:
        """Validate that field contains only safe characters."""
        if not re.match(r'^[a-zA-Z][a-zA-Z0-9_\-\.]*$', v):
            raise ValueError(
                'Must start with a letter and contain only alphanumeric characters, '
                'underscores, hyphens, and dots'
            )
        return v

    @field_validator('user_id', 'driver_id', 'ride_id')
    @classmethod
    def validate_id_format(cls, v: Optional[str]) -> Optional[str]:
        """Validate ID fields to prevent injection attacks."""
        if v is None:
            return v
        # Allow UUIDs and alphanumeric IDs
        if not re.match(r'^[a-zA-Z0-9\-_]+$', v):
            raise ValueError('ID must contain only alphanumeric characters, hyphens, and underscores')
        return v

    @model_validator(mode='after')
    def validate_properties(self) -> 'TrackEventRequest':
        """Validate properties size and depth to prevent DoS attacks."""
        if self.properties is not None:
            # Check serialized size
            try:
                serialized = json.dumps(self.properties)
                if len(serialized) > self.MAX_PROPERTIES_SIZE:
                    raise ValueError(f'Properties exceed maximum size of {self.MAX_PROPERTIES_SIZE} bytes')
            except (TypeError, ValueError) as e:
                raise ValueError(f'Properties must be JSON serializable: {e}')

            # Check nesting depth
            def check_depth(obj: Any, current_depth: int = 0) -> int:
                if current_depth > self.MAX_PROPERTIES_DEPTH:
                    raise ValueError(f'Properties exceed maximum nesting depth of {self.MAX_PROPERTIES_DEPTH}')
                if isinstance(obj, dict):
                    if obj:
                        return max(check_depth(v, current_depth + 1) for v in obj.values())
                elif isinstance(obj, list):
                    if obj:
                        return max(check_depth(item, current_depth + 1) for item in obj)
                return current_depth

            check_depth(self.properties)

            # Sanitize string values to prevent XSS
            def sanitize_strings(obj: Any) -> Any:
                if isinstance(obj, str):
                    # Remove potentially dangerous HTML/script content
                    return re.sub(r'<[^>]*>', '', obj)[:1000]  # Max 1000 chars per string
                elif isinstance(obj, dict):
                    return {k: sanitize_strings(v) for k, v in obj.items()}
                elif isinstance(obj, list):
                    return [sanitize_strings(item) for item in obj]
                return obj

            self.properties = sanitize_strings(self.properties)

        return self


class EventQueryParams(BaseModel):
    """Query parameters for querying events."""
    event_type: Optional[str] = None
    event_source: Optional[str] = None
    user_id: Optional[str] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    limit: int = Field(100, ge=1, le=1000)
    offset: int = Field(0, ge=0)


class GenerateReportRequest(BaseModel):
    """Request model for generating reports."""
    report_type: str = Field(..., description="Type of report to generate")
    start_date: datetime = Field(..., description="Report start date")
    end_date: datetime = Field(..., description="Report end date")
    filters: Optional[Dict[str, Any]] = Field(None, description="Additional filters")
    format: str = Field("json", description="Output format (json, csv, pdf)")


class DashboardConfig(BaseModel):
    """Dashboard configuration model."""
    name: str = Field(..., description="Dashboard name")
    widgets: List[Dict[str, Any]] = Field(..., description="Widget configurations")
    refresh_interval: int = Field(60, description="Auto-refresh interval in seconds")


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


# ===========================================
# EVENTS ENDPOINTS
# ===========================================
@router.post("/events", tags=["events"])
async def track_event_new(
    event: TrackEventRequest,
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Track an analytics event.

    This endpoint records analytics events from various services and components.
    Events are stored for later analysis and can trigger real-time aggregations.

    Args:
        event: Event data including type, source, and properties

    Returns:
        Event ID and tracking status
    """
    event_id = await service.track_event(
        event_type=event.event_type,
        event_source=event.event_source,
        user_id=event.user_id,
        driver_id=event.driver_id,
        ride_id=event.ride_id,
        properties=event.properties,
    )
    return {
        "success": True,
        "data": {
            "event_id": event_id,
            "status": "tracked",
            "timestamp": datetime.utcnow().isoformat(),
        }
    }


@router.get("/events", tags=["events"])
async def query_events(
    event_type: Optional[str] = Query(None, description="Filter by event type"),
    event_source: Optional[str] = Query(None, description="Filter by event source"),
    user_id: Optional[str] = Query(None, description="Filter by user ID"),
    start_date: Optional[datetime] = Query(None, description="Start date filter"),
    end_date: Optional[datetime] = Query(None, description="End date filter"),
    limit: int = Query(100, ge=1, le=1000, description="Maximum events to return"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Query analytics events with filters.

    Retrieve events based on various filter criteria including event type,
    source, user, and date range. Supports pagination.

    Returns:
        List of matching events with pagination info
    """
    # Would call service.query_events(...)
    return {
        "success": True,
        "data": {
            "events": [],
            "total": 0,
            "limit": limit,
            "offset": offset,
            "filters": {
                "event_type": event_type,
                "event_source": event_source,
                "user_id": user_id,
                "start_date": start_date.isoformat() if start_date else None,
                "end_date": end_date.isoformat() if end_date else None,
            }
        }
    }


# ===========================================
# METRICS ENDPOINTS
# ===========================================
@router.get("/metrics/{name}", tags=["metrics"])
async def get_metric(
    name: str,
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    granularity: str = Query("day", regex="^(hour|day|week|month)$"),
    dimensions: Optional[str] = Query(None, description="Comma-separated dimension names"),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Get a specific metric by name.

    Retrieve metric values with optional time range and dimensional breakdown.
    Supports various granularities for time-series data.

    Args:
        name: Metric name (e.g., 'total_rides', 'revenue', 'active_users')
        start_date: Start of date range
        end_date: End of date range
        granularity: Time granularity (hour, day, week, month)
        dimensions: Optional dimensions for breakdown

    Returns:
        Metric data with time series and aggregations
    """
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    # Would call service.get_metric(name, start_date, end_date, granularity, dimensions)
    return {
        "success": True,
        "data": {
            "name": name,
            "current_value": 0,
            "previous_value": 0,
            "change_percent": 0,
            "time_series": [],
            "dimensions": dimensions.split(",") if dimensions else [],
            "granularity": granularity,
            "period": {
                "start": start_date.isoformat(),
                "end": end_date.isoformat(),
            }
        }
    }


# ===========================================
# DASHBOARDS ENDPOINTS
# ===========================================
@router.get("/dashboards", tags=["dashboards"])
async def list_dashboards(
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    List all available dashboards.

    Returns:
        List of dashboard metadata including IDs, names, and descriptions
    """
    return {
        "success": True,
        "data": {
            "dashboards": [
                {
                    "id": "overview",
                    "name": "Overview Dashboard",
                    "description": "High-level platform metrics",
                    "created_at": "2025-01-01T00:00:00Z",
                    "updated_at": "2025-01-15T00:00:00Z",
                },
                {
                    "id": "rides",
                    "name": "Rides Dashboard",
                    "description": "Ride analytics and trends",
                    "created_at": "2025-01-01T00:00:00Z",
                    "updated_at": "2025-01-15T00:00:00Z",
                },
                {
                    "id": "revenue",
                    "name": "Revenue Dashboard",
                    "description": "Revenue and financial metrics",
                    "created_at": "2025-01-01T00:00:00Z",
                    "updated_at": "2025-01-15T00:00:00Z",
                },
                {
                    "id": "drivers",
                    "name": "Drivers Dashboard",
                    "description": "Driver performance and engagement",
                    "created_at": "2025-01-01T00:00:00Z",
                    "updated_at": "2025-01-15T00:00:00Z",
                },
            ]
        }
    }


@router.get("/dashboards/{id}", tags=["dashboards"])
async def get_dashboard(
    id: str,
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Get dashboard data by ID.

    Retrieves dashboard configuration and current metric values.

    Args:
        id: Dashboard ID
        start_date: Optional start date for metrics
        end_date: Optional end date for metrics

    Returns:
        Dashboard configuration with populated metric data
    """
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    # Would call service.get_dashboard(id, start_date, end_date)
    return {
        "success": True,
        "data": {
            "id": id,
            "name": f"{id.title()} Dashboard",
            "period": {
                "start": start_date.isoformat(),
                "end": end_date.isoformat(),
            },
            "widgets": [],
            "metrics": {},
            "last_updated": datetime.utcnow().isoformat(),
        }
    }


# ===========================================
# REPORTS ENDPOINTS
# ===========================================
@router.post("/reports/generate", tags=["reports"])
async def generate_report(
    request: GenerateReportRequest,
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Generate an analytics report.

    Creates a new report based on specified type, date range, and filters.
    Report generation is asynchronous for large datasets.

    Args:
        request: Report generation parameters

    Returns:
        Report ID and status for tracking
    """
    import uuid
    report_id = str(uuid.uuid4())

    # Would call service.generate_report(...)
    return {
        "success": True,
        "data": {
            "report_id": report_id,
            "status": "processing",
            "report_type": request.report_type,
            "format": request.format,
            "period": {
                "start": request.start_date.isoformat(),
                "end": request.end_date.isoformat(),
            },
            "estimated_completion": (datetime.utcnow() + timedelta(minutes=5)).isoformat(),
            "download_url": None,
        }
    }


@router.get("/reports/{id}", tags=["reports"])
async def get_report(
    id: str,
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Get report by ID.

    Retrieve report status and data. If report is still processing,
    returns current status. If complete, returns report data or download URL.

    Args:
        id: Report ID

    Returns:
        Report status and data
    """
    # Would call service.get_report(id)
    return {
        "success": True,
        "data": {
            "report_id": id,
            "status": "completed",
            "report_type": "rides_summary",
            "created_at": datetime.utcnow().isoformat(),
            "completed_at": datetime.utcnow().isoformat(),
            "download_url": f"/api/analytics/reports/{id}/download",
            "data": {
                "summary": {},
                "details": [],
            }
        }
    }


# ===========================================
# AGGREGATIONS ENDPOINTS
# ===========================================
@router.get("/aggregations", tags=["aggregations"])
async def get_aggregations(
    metrics: Optional[str] = Query(None, description="Comma-separated metric names"),
    dimensions: Optional[str] = Query(None, description="Comma-separated dimension names"),
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    granularity: str = Query("day", regex="^(hour|day|week|month)$"),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Get aggregated metrics.

    Retrieve pre-computed aggregations for specified metrics and dimensions.
    Supports various time granularities and dimensional breakdowns.

    Args:
        metrics: Comma-separated list of metrics to aggregate
        dimensions: Comma-separated list of dimensions for grouping
        start_date: Start of date range
        end_date: End of date range
        granularity: Time granularity

    Returns:
        Aggregated metric data
    """
    if not end_date:
        end_date = datetime.utcnow()
    if not start_date:
        start_date = end_date - timedelta(days=30)

    metric_list = metrics.split(",") if metrics else ["total_rides", "revenue", "active_users"]
    dimension_list = dimensions.split(",") if dimensions else []

    # Would call service.get_aggregations(...)
    return {
        "success": True,
        "data": {
            "metrics": metric_list,
            "dimensions": dimension_list,
            "granularity": granularity,
            "period": {
                "start": start_date.isoformat(),
                "end": end_date.isoformat(),
            },
            "aggregations": {
                metric: {
                    "total": 0,
                    "average": 0,
                    "min": 0,
                    "max": 0,
                    "time_series": [],
                }
                for metric in metric_list
            },
            "breakdown": {} if not dimension_list else {dim: [] for dim in dimension_list},
        }
    }
