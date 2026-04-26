"""
Tests for Ride Analytics Service
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.ride_analytics_service import RideAnalyticsService
from app.schemas.analytics import PeriodResponse


@pytest.fixture
def mock_db():
    """Mock database session"""
    session = AsyncMock(spec=AsyncSession)
    session.execute = AsyncMock()
    session.commit = AsyncMock()
    session.rollback = AsyncMock()
    return session


@pytest.fixture
def mock_cache():
    """Mock cache service"""
    cache = MagicMock()
    cache.get = AsyncMock(return_value=None)
    cache.set = AsyncMock()
    cache.delete = AsyncMock()
    cache.make_key = MagicMock(side_effect=lambda *args: ":".join(str(a) for a in args))
    return cache


@pytest.fixture
def ride_analytics_service(mock_db, mock_cache):
    """Create ride analytics service instance"""
    return RideAnalyticsService(db=mock_db, cache=mock_cache)


@pytest.fixture
def sample_date_range():
    """Sample date range for tests"""
    end_date = datetime.utcnow()
    start_date = end_date - timedelta(days=30)
    return start_date, end_date


@pytest.fixture
def sample_ride_summary_row():
    """Sample ride summary query result"""
    return MagicMock(
        total_rides=1000,
        completed_rides=900,
        cancelled_rides=80,
        in_progress_rides=20,
        total_revenue=5000000,  # $50,000 in cents
        avg_fare=5000,  # $50 in cents
        avg_duration=25.5,
        avg_distance=8.5,
        total_distance=7650.0,
    )


@pytest.fixture
def sample_period_rows():
    """Sample rides by period query results"""
    base_date = datetime.utcnow() - timedelta(days=7)
    return [
        MagicMock(
            period=base_date + timedelta(days=i),
            total_rides=100 + i * 10,
            completed_rides=90 + i * 9,
            cancelled_rides=5 + i,
            revenue=500000 + i * 50000,
            avg_fare=5000 + i * 100,
        )
        for i in range(7)
    ]


@pytest.fixture
def sample_region_rows():
    """Sample rides by region query results"""
    return [
        MagicMock(
            pickup_region_id="region-1",
            pickup_city="Downtown",
            avg_lat=37.7749,
            avg_lng=-122.4194,
            total_rides=500,
            completed_rides=450,
            cancelled_rides=30,
            revenue=2500000,
            avg_fare=5000,
        ),
        MagicMock(
            pickup_region_id="region-2",
            pickup_city="Airport",
            avg_lat=37.6213,
            avg_lng=-122.3790,
            total_rides=300,
            completed_rides=280,
            cancelled_rides=15,
            revenue=2000000,
            avg_fare=6667,
        ),
        MagicMock(
            pickup_region_id="region-3",
            pickup_city="Suburbs",
            avg_lat=37.5585,
            avg_lng=-122.2711,
            total_rides=200,
            completed_rides=180,
            cancelled_rides=10,
            revenue=1000000,
            avg_fare=5000,
        ),
    ]


@pytest.fixture
def sample_peak_hours_rows():
    """Sample peak hours query results"""
    return [
        MagicMock(
            hour=i,
            day_of_week=None,
            total_rides=50 + abs(12 - i) * 10,  # Peak at noon
            avg_wait_time=120 + abs(12 - i) * 5,
            surge_rides=10 + abs(12 - i) * 2,
        )
        for i in range(24)
    ]


class TestRideAnalyticsService:
    """Test cases for RideAnalyticsService"""

    @pytest.mark.asyncio
    async def test_get_ride_summary_with_data(
        self, ride_analytics_service, mock_db, sample_date_range, sample_ride_summary_row
    ):
        """Test getting ride summary with valid data"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.first.return_value = sample_ride_summary_row
        mock_db.execute.return_value = mock_result

        result = await ride_analytics_service.get_ride_summary(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.period.start == start_date
        assert result.period.end == end_date
        assert result.total_rides == 1000
        assert result.completed_rides == 900
        assert result.cancelled_rides == 80

    @pytest.mark.asyncio
    async def test_get_ride_summary_uses_cache(
        self, ride_analytics_service, mock_cache, sample_date_range
    ):
        """Test that cached results are returned when available"""
        start_date, end_date = sample_date_range

        cached_data = {
            "period": {"start": start_date.isoformat(), "end": end_date.isoformat()},
            "total_rides": 1000,
            "completed_rides": 900,
            "cancelled_rides": 80,
            "in_progress_rides": 20,
            "completion_rate": 90.0,
            "cancellation_rate": 8.0,
            "total_revenue": 50000.0,
            "average_fare": 50.0,
            "average_duration_minutes": 25.5,
            "average_distance_km": 8.5,
            "total_distance_km": 7650.0,
        }
        mock_cache.get.return_value = cached_data

        result = await ride_analytics_service.get_ride_summary(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        mock_cache.get.assert_called_once()

    @pytest.mark.asyncio
    async def test_get_ride_summary_calculates_rates(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test that completion and cancellation rates are calculated correctly"""
        start_date, end_date = sample_date_range

        summary_row = MagicMock(
            total_rides=100,
            completed_rides=80,
            cancelled_rides=15,
            in_progress_rides=5,
            total_revenue=400000,
            avg_fare=5000,
            avg_duration=20.0,
            avg_distance=7.5,
            total_distance=600.0,
        )

        mock_result = MagicMock()
        mock_result.first.return_value = summary_row
        mock_db.execute.return_value = mock_result

        result = await ride_analytics_service.get_ride_summary(
            start_date=start_date,
            end_date=end_date,
        )

        # 80/100 = 80%
        assert result.completion_rate == 80.0
        # 15/100 = 15%
        assert result.cancellation_rate == 15.0

    @pytest.mark.asyncio
    async def test_get_ride_summary_empty_result(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test getting ride summary with no data"""
        start_date, end_date = sample_date_range

        empty_row = MagicMock(total_rides=0)

        mock_result = MagicMock()
        mock_result.first.return_value = empty_row
        mock_db.execute.return_value = mock_result

        result = await ride_analytics_service.get_ride_summary(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.total_rides == 0
        assert result.completion_rate == 0
        assert result.cancellation_rate == 0

    @pytest.mark.asyncio
    async def test_get_rides_by_period_with_data(
        self, ride_analytics_service, mock_db, sample_date_range, sample_period_rows
    ):
        """Test getting rides grouped by time period"""
        start_date, end_date = sample_date_range

        # Period query
        mock_result1 = MagicMock()
        mock_result1.all.return_value = sample_period_rows

        # Summary query (called internally)
        summary_row = MagicMock(
            total_rides=1000,
            completed_rides=900,
            cancelled_rides=80,
            in_progress_rides=20,
            total_revenue=5000000,
            avg_fare=5000,
            avg_duration=25.5,
            avg_distance=8.5,
            total_distance=7650.0,
        )
        mock_result2 = MagicMock()
        mock_result2.first.return_value = summary_row

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await ride_analytics_service.get_rides_by_period(
            start_date=start_date,
            end_date=end_date,
            period_type="day",
        )

        assert result is not None
        assert result.period_type == "day"
        assert len(result.data) == 7

    @pytest.mark.asyncio
    async def test_get_rides_by_period_different_types(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test rides by period with different period types"""
        start_date, end_date = sample_date_range

        for period_type in ["hour", "day", "week", "month"]:
            mock_result1 = MagicMock()
            mock_result1.all.return_value = []

            mock_result2 = MagicMock()
            mock_result2.first.return_value = MagicMock(total_rides=0)

            mock_db.execute.side_effect = [mock_result1, mock_result2]

            result = await ride_analytics_service.get_rides_by_period(
                start_date=start_date,
                end_date=end_date,
                period_type=period_type,
            )

            assert result is not None
            assert result.period_type == period_type
            mock_db.execute.reset_mock()

    @pytest.mark.asyncio
    async def test_get_rides_by_region_with_data(
        self, ride_analytics_service, mock_db, sample_date_range, sample_region_rows
    ):
        """Test getting rides grouped by geographic region"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = sample_region_rows
        mock_db.execute.return_value = mock_result

        result = await ride_analytics_service.get_rides_by_region(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.regions) == 3
        assert result.total_regions == 3

    @pytest.mark.asyncio
    async def test_get_rides_by_region_calculates_market_share(
        self, ride_analytics_service, mock_db, sample_date_range, sample_region_rows
    ):
        """Test that market share percentages are calculated correctly"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = sample_region_rows
        mock_db.execute.return_value = mock_result

        result = await ride_analytics_service.get_rides_by_region(
            start_date=start_date,
            end_date=end_date,
        )

        # Total rides: 500 + 300 + 200 = 1000
        # Region 1: 500/1000 = 50%
        # Region 2: 300/1000 = 30%
        # Region 3: 200/1000 = 20%
        assert result.regions[0].market_share_percentage == 50.0
        assert result.regions[1].market_share_percentage == 30.0
        assert result.regions[2].market_share_percentage == 20.0

    @pytest.mark.asyncio
    async def test_get_peak_hours_with_data(
        self, ride_analytics_service, mock_db, sample_date_range, sample_peak_hours_rows
    ):
        """Test analyzing peak usage hours"""
        start_date, end_date = sample_date_range

        # Hourly query
        mock_result1 = MagicMock()
        mock_result1.all.return_value = sample_peak_hours_rows

        # Weekly query
        mock_result2 = MagicMock()
        mock_result2.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await ride_analytics_service.get_peak_hours(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.hourly_breakdown) == 24
        assert len(result.peak_hours) == 6
        assert len(result.lowest_demand_hours) == 6

    @pytest.mark.asyncio
    async def test_get_peak_hours_identifies_peaks_correctly(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test that peak and low hours are identified correctly"""
        start_date, end_date = sample_date_range

        # Create hours with known peaks at 8, 12, 18 and lows at 3, 4, 5
        hourly_data = []
        for hour in range(24):
            if hour in [8, 12, 18]:
                rides = 200  # Peak
            elif hour in [3, 4, 5]:
                rides = 10  # Low
            else:
                rides = 50  # Average

            hourly_data.append(MagicMock(
                hour=hour,
                total_rides=rides,
                avg_wait_time=120,
                surge_rides=10,
            ))

        mock_result1 = MagicMock()
        mock_result1.all.return_value = hourly_data

        mock_result2 = MagicMock()
        mock_result2.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await ride_analytics_service.get_peak_hours(
            start_date=start_date,
            end_date=end_date,
        )

        # Peak hours should include 8, 12, 18
        assert 8 in result.peak_hours
        assert 12 in result.peak_hours
        assert 18 in result.peak_hours

        # Low hours should include 3, 4, 5
        assert 3 in result.lowest_demand_hours
        assert 4 in result.lowest_demand_hours
        assert 5 in result.lowest_demand_hours


class TestRideAnalyticsServiceEdgeCases:
    """Test edge cases for RideAnalyticsService"""

    @pytest.mark.asyncio
    async def test_handles_null_values_in_summary(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test handling of null values in ride summary"""
        start_date, end_date = sample_date_range

        null_row = MagicMock(
            total_rides=100,
            completed_rides=None,
            cancelled_rides=None,
            in_progress_rides=None,
            total_revenue=None,
            avg_fare=None,
            avg_duration=None,
            avg_distance=None,
            total_distance=None,
        )

        mock_result = MagicMock()
        mock_result.first.return_value = null_row
        mock_db.execute.return_value = mock_result

        result = await ride_analytics_service.get_ride_summary(
            start_date=start_date,
            end_date=end_date,
        )

        # Should handle nulls gracefully
        assert result is not None
        assert result.total_rides == 100

    @pytest.mark.asyncio
    async def test_handles_zero_rides_in_region(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test handling when regions have zero rides"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = []
        mock_db.execute.return_value = mock_result

        result = await ride_analytics_service.get_rides_by_region(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.regions) == 0
        assert result.total_regions == 0

    @pytest.mark.asyncio
    async def test_caches_ride_summary_result(
        self, ride_analytics_service, mock_db, mock_cache, sample_date_range
    ):
        """Test that ride summary results are cached"""
        start_date, end_date = sample_date_range

        summary_row = MagicMock(
            total_rides=100,
            completed_rides=90,
            cancelled_rides=5,
            in_progress_rides=5,
            total_revenue=500000,
            avg_fare=5000,
            avg_duration=20.0,
            avg_distance=8.0,
            total_distance=720.0,
        )

        mock_result = MagicMock()
        mock_result.first.return_value = summary_row
        mock_db.execute.return_value = mock_result

        await ride_analytics_service.get_ride_summary(
            start_date=start_date,
            end_date=end_date,
        )

        # Verify cache.set was called with TTL
        mock_cache.set.assert_called_once()
        call_args = mock_cache.set.call_args
        assert call_args[1]["ttl"] == 300  # 5 minutes TTL

    @pytest.mark.asyncio
    async def test_handles_missing_region_info(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test handling rides with missing region information"""
        start_date, end_date = sample_date_range

        region_rows = [
            MagicMock(
                pickup_region_id=None,
                pickup_city=None,
                avg_lat=None,
                avg_lng=None,
                total_rides=50,
                completed_rides=45,
                cancelled_rides=3,
                revenue=250000,
                avg_fare=5000,
            ),
        ]

        mock_result = MagicMock()
        mock_result.all.return_value = region_rows
        mock_db.execute.return_value = mock_result

        result = await ride_analytics_service.get_rides_by_region(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.regions) == 1
        # Should use default values for missing data
        assert result.regions[0].region_id == "unknown"
        assert result.regions[0].region_name == "Unknown"

    @pytest.mark.asyncio
    async def test_handles_zero_average_rides_per_hour(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test handling peak hours when average is zero"""
        start_date, end_date = sample_date_range

        mock_result1 = MagicMock()
        mock_result1.all.return_value = []  # No hourly data

        mock_result2 = MagicMock()
        mock_result2.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await ride_analytics_service.get_peak_hours(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.hourly_breakdown) == 0

    @pytest.mark.asyncio
    async def test_calculates_surge_frequency(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test that surge frequency is calculated correctly"""
        start_date, end_date = sample_date_range

        hourly_data = [
            MagicMock(
                hour=12,
                total_rides=100,
                avg_wait_time=150,
                surge_rides=25,  # 25% surge
            ),
        ]

        mock_result1 = MagicMock()
        mock_result1.all.return_value = hourly_data

        mock_result2 = MagicMock()
        mock_result2.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await ride_analytics_service.get_peak_hours(
            start_date=start_date,
            end_date=end_date,
        )

        assert result.hourly_breakdown[0].surge_frequency_percentage == 25.0

    @pytest.mark.asyncio
    async def test_weekly_pattern_included_when_available(
        self, ride_analytics_service, mock_db, sample_date_range
    ):
        """Test that weekly pattern is included in response"""
        start_date, end_date = sample_date_range

        hourly_data = [
            MagicMock(hour=12, total_rides=100, avg_wait_time=120, surge_rides=10)
        ]

        weekly_data = [
            MagicMock(
                hour=12,
                day_of_week=1,  # Monday
                total_rides=150,
                avg_wait_time=130,
                surge_rides=15,
            )
        ]

        mock_result1 = MagicMock()
        mock_result1.all.return_value = hourly_data

        mock_result2 = MagicMock()
        mock_result2.all.return_value = weekly_data

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await ride_analytics_service.get_peak_hours(
            start_date=start_date,
            end_date=end_date,
        )

        assert result.weekly_pattern is not None
        assert len(result.weekly_pattern) == 1
        assert result.weekly_pattern[0].day_of_week == 1
