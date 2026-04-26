"""
Tests for Analytics Service
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock
from ..services.analytics_service import AnalyticsService


class TestAnalyticsService:
    """Test cases for AnalyticsService"""

    @pytest.fixture
    def analytics_service(self, mock_db, mock_cache):
        """Create analytics service instance with mocks"""
        return AnalyticsService(mock_db, mock_cache)

    # ===========================================
    # EVENT TRACKING TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_track_event(self, analytics_service):
        """Test event tracking creates event in database"""
        analytics_service.db.flush = AsyncMock()

        event_id = await analytics_service.track_event(
            event_type="ride_completed",
            event_source="ride-service",
            user_id="user123",
            ride_id="ride456",
            properties={"fare": 2500}
        )

        assert event_id is not None
        analytics_service.db.add.assert_called_once()
        analytics_service.db.flush.assert_called_once()

    @pytest.mark.asyncio
    async def test_track_event_minimal(self, analytics_service):
        """Test event tracking with minimal parameters"""
        analytics_service.db.flush = AsyncMock()

        event_id = await analytics_service.track_event(
            event_type="app_opened",
            event_source="mobile-app"
        )

        assert event_id is not None

    @pytest.mark.asyncio
    async def test_track_event_with_driver(self, analytics_service):
        """Test event tracking with driver ID"""
        analytics_service.db.flush = AsyncMock()

        event_id = await analytics_service.track_event(
            event_type="driver_online",
            event_source="driver-service",
            driver_id="driver789"
        )

        assert event_id is not None

    # ===========================================
    # DASHBOARD METRICS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_dashboard_metrics(
        self, analytics_service, mock_cache, sample_daily_metrics
    ):
        """Test dashboard metrics calculation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_dashboard_metrics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert "rides" in result
        assert "revenue" in result
        assert "users" in result
        assert "performance" in result
        assert result["rides"]["total"] > 0

    @pytest.mark.asyncio
    async def test_get_dashboard_metrics_uses_cache(
        self, analytics_service, mock_cache
    ):
        """Test dashboard returns cached result"""
        cached_dashboard = {
            "rides": {"total": 1000},
            "revenue": {"total": 50000}
        }
        mock_cache.get = AsyncMock(return_value=cached_dashboard)

        result = await analytics_service.get_dashboard_metrics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert result == cached_dashboard
        analytics_service.db.execute.assert_not_called()

    @pytest.mark.asyncio
    async def test_get_dashboard_metrics_empty(self, analytics_service):
        """Test dashboard with no data"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = []
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_dashboard_metrics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert result["rides"]["total"] == 0
        assert result["revenue"]["total"] == 0

    @pytest.mark.asyncio
    async def test_get_dashboard_completion_rate(
        self, analytics_service, sample_daily_metrics
    ):
        """Test dashboard completion rate calculation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_dashboard_metrics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert "completion_rate" in result["rides"]
        assert 0 <= result["rides"]["completion_rate"] <= 100

    # ===========================================
    # REALTIME METRICS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_realtime_metrics(
        self, analytics_service, mock_cache, sample_hourly_metrics
    ):
        """Test realtime metrics"""
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = sample_hourly_metrics[0]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_realtime_metrics()

        assert "rides" in result
        assert "revenue" in result
        assert "supply_demand" in result
        assert "performance" in result

    @pytest.mark.asyncio
    async def test_get_realtime_metrics_uses_cache(
        self, analytics_service, mock_cache
    ):
        """Test realtime returns cached result"""
        cached_realtime = {
            "rides": {"requests": 50, "completed": 45},
            "revenue": 1250.00
        }
        mock_cache.get = AsyncMock(return_value=cached_realtime)

        result = await analytics_service.get_realtime_metrics()

        assert result == cached_realtime

    @pytest.mark.asyncio
    async def test_get_realtime_metrics_empty(self, analytics_service):
        """Test realtime with no current hour data"""
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = None
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_realtime_metrics()

        assert result["rides"]["requests"] == 0
        assert result["revenue"] == 0

    # ===========================================
    # RIDE ANALYTICS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_ride_analytics(
        self, analytics_service, sample_daily_metrics
    ):
        """Test ride analytics"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_ride_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31),
            group_by="day"
        )

        assert "time_series" in result
        assert "by_vehicle_type" in result
        assert "summary" in result
        assert len(result["time_series"]) == 30

    @pytest.mark.asyncio
    async def test_get_ride_analytics_uses_cache(
        self, analytics_service, mock_cache
    ):
        """Test ride analytics returns cached result"""
        cached_rides = {
            "time_series": [],
            "summary": {"total_rides": 1000}
        }
        mock_cache.get = AsyncMock(return_value=cached_rides)

        result = await analytics_service.get_ride_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert result == cached_rides

    @pytest.mark.asyncio
    async def test_ride_analytics_summary(
        self, analytics_service, sample_daily_metrics
    ):
        """Test ride analytics summary calculations"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_ride_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        summary = result["summary"]
        assert "total_rides" in summary
        assert "completion_rate" in summary
        assert "average_duration" in summary
        assert "average_distance" in summary

    # ===========================================
    # REVENUE ANALYTICS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_revenue_analytics(
        self, analytics_service, sample_daily_metrics
    ):
        """Test revenue analytics"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_revenue_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert "time_series" in result
        assert "summary" in result
        assert len(result["time_series"]) == 30

    @pytest.mark.asyncio
    async def test_revenue_analytics_summary(
        self, analytics_service, sample_daily_metrics
    ):
        """Test revenue summary calculations"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_revenue_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        summary = result["summary"]
        assert "total_revenue" in summary
        assert "total_fares" in summary
        assert "total_tips" in summary
        assert "average_fare" in summary
        assert "revenue_per_ride" in summary

    # ===========================================
    # DRIVER ANALYTICS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_driver_analytics(
        self, analytics_service, sample_daily_metrics
    ):
        """Test driver analytics"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_driver_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert "summary" in result
        summary = result["summary"]
        assert "total_new_drivers" in summary
        assert "max_active_drivers" in summary
        assert "average_rating" in summary
        assert "average_acceptance_rate" in summary

    @pytest.mark.asyncio
    async def test_driver_analytics_uses_cache(
        self, analytics_service, mock_cache
    ):
        """Test driver analytics returns cached result"""
        cached_drivers = {
            "summary": {"total_new_drivers": 50, "average_rating": 4.8}
        }
        mock_cache.get = AsyncMock(return_value=cached_drivers)

        result = await analytics_service.get_driver_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert result == cached_drivers

    # ===========================================
    # USER ANALYTICS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_user_analytics(
        self, analytics_service, sample_daily_metrics
    ):
        """Test user analytics"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_user_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert "time_series" in result
        assert "summary" in result
        assert len(result["time_series"]) == 30

    @pytest.mark.asyncio
    async def test_user_analytics_summary(
        self, analytics_service, sample_daily_metrics
    ):
        """Test user summary calculations"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_user_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        summary = result["summary"]
        assert "total_new_users" in summary
        assert "max_active_users" in summary
        assert "average_daily_active" in summary

    # ===========================================
    # GEOGRAPHIC ANALYTICS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_geographic_analytics(
        self, analytics_service, sample_daily_metrics
    ):
        """Test geographic analytics"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_geographic_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        assert "by_city" in result
        # From sample data, should have downtown, suburbs, airport
        assert len(result["by_city"]) > 0

    @pytest.mark.asyncio
    async def test_geographic_city_aggregation(
        self, analytics_service, sample_daily_metrics
    ):
        """Test geographic city data aggregation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_geographic_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        for city, data in result["by_city"].items():
            assert "rides" in data
            assert "revenue" in data

    # ===========================================
    # HELPER METHOD TESTS
    # ===========================================
    def test_empty_dashboard_metrics(self, analytics_service):
        """Test empty dashboard metrics structure"""
        result = analytics_service._empty_dashboard_metrics()

        assert result["rides"]["total"] == 0
        assert result["revenue"]["total"] == 0
        assert result["users"]["new_users"] == 0
        assert result["performance"]["average_wait_time"] == 0

    def test_empty_realtime_metrics(self, analytics_service):
        """Test empty realtime metrics structure"""
        result = analytics_service._empty_realtime_metrics()

        assert result["rides"]["requests"] == 0
        assert result["revenue"] == 0
        assert result["supply_demand"]["surge_multiplier"] == 1.0

    # ===========================================
    # CACHE BEHAVIOR TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_dashboard_caches_result(
        self, analytics_service, mock_cache, sample_daily_metrics
    ):
        """Test dashboard result is cached"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics[:30]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        await analytics_service.get_dashboard_metrics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 31)
        )

        mock_cache.set.assert_called()

    @pytest.mark.asyncio
    async def test_realtime_short_cache_ttl(
        self, analytics_service, mock_cache, sample_hourly_metrics
    ):
        """Test realtime uses short cache TTL"""
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = sample_hourly_metrics[0]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        await analytics_service.get_realtime_metrics()

        # Verify cache.set was called with ttl=60
        call_args = mock_cache.set.call_args
        assert call_args[1].get("ttl") == 60

    # ===========================================
    # EDGE CASES
    # ===========================================
    @pytest.mark.asyncio
    async def test_single_day_analytics(
        self, analytics_service, sample_daily_metrics
    ):
        """Test analytics for single day"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = [sample_daily_metrics[0]]
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_ride_analytics(
            start_date=datetime(2024, 10, 1),
            end_date=datetime(2024, 10, 1)
        )

        assert len(result["time_series"]) == 1

    @pytest.mark.asyncio
    async def test_large_date_range(
        self, analytics_service, sample_daily_metrics
    ):
        """Test analytics for large date range"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics
        analytics_service.db.execute = AsyncMock(return_value=mock_result)

        result = await analytics_service.get_ride_analytics(
            start_date=datetime(2024, 1, 1),
            end_date=datetime(2024, 12, 31)
        )

        assert "time_series" in result
        assert "summary" in result
