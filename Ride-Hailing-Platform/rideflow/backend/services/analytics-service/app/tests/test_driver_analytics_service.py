"""
Tests for Driver Analytics Service
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.driver_analytics_service import DriverAnalyticsService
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
def driver_analytics_service(mock_db, mock_cache):
    """Create driver analytics service instance"""
    return DriverAnalyticsService(db=mock_db, cache=mock_cache)


@pytest.fixture
def sample_date_range():
    """Sample date range for tests"""
    end_date = datetime.utcnow()
    start_date = end_date - timedelta(days=30)
    return start_date, end_date


@pytest.fixture
def sample_driver_performance_rows():
    """Sample driver performance query results"""
    return [
        MagicMock(
            driver_id="driver-1",
            name="John Doe",
            total_rides=100,
            completed_rides=90,
            cancelled_rides=5,
            acceptance_rate=85.0,
            avg_rating=4.8,
            rating_count=80,
            avg_response_time=120.5,
            total_online_hours=200.0,
            total_earnings=150000,  # cents
            total_tips=5000,
        ),
        MagicMock(
            driver_id="driver-2",
            name="Jane Smith",
            total_rides=80,
            completed_rides=75,
            cancelled_rides=3,
            acceptance_rate=90.0,
            avg_rating=4.9,
            rating_count=70,
            avg_response_time=100.0,
            total_online_hours=180.0,
            total_earnings=140000,
            total_tips=6000,
        ),
    ]


@pytest.fixture
def sample_earnings_rows():
    """Sample earnings query results"""
    return [
        MagicMock(
            driver_id="driver-1",
            total_earnings=150000,
            total_tips=5000,
            completed_rides=90,
        ),
        MagicMock(
            driver_id="driver-2",
            total_earnings=140000,
            total_tips=6000,
            completed_rides=75,
        ),
        MagicMock(
            driver_id="driver-3",
            total_earnings=50000,
            total_tips=2000,
            completed_rides=30,
        ),
    ]


class TestDriverAnalyticsService:
    """Test cases for DriverAnalyticsService"""

    @pytest.mark.asyncio
    async def test_get_driver_performance_with_data(
        self, driver_analytics_service, mock_db, sample_date_range, sample_driver_performance_rows
    ):
        """Test getting driver performance with valid data"""
        start_date, end_date = sample_date_range

        # Mock database response
        mock_result = MagicMock()
        mock_result.all.return_value = sample_driver_performance_rows
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_performance(
            start_date=start_date,
            end_date=end_date,
            limit=100,
            min_rides=1,
        )

        assert result is not None
        assert result.period.start == start_date
        assert result.period.end == end_date
        assert len(result.drivers) == 2
        assert result.total_drivers == 2

        # Check first driver metrics
        driver1 = result.drivers[0]
        assert driver1.driver_id == "driver-1"
        assert driver1.driver_name == "John Doe"
        assert driver1.total_rides == 100
        assert driver1.completed_rides == 90

    @pytest.mark.asyncio
    async def test_get_driver_performance_uses_cache(
        self, driver_analytics_service, mock_cache, sample_date_range
    ):
        """Test that cached results are returned when available"""
        start_date, end_date = sample_date_range

        cached_data = {
            "period": {"start": start_date.isoformat(), "end": end_date.isoformat()},
            "drivers": [],
            "total_drivers": 0,
            "summary": {
                "average_acceptance_rate": 0,
                "average_rating": 0,
                "average_earnings_per_hour": 0,
                "total_active_drivers": 0,
            },
        }
        mock_cache.get.return_value = cached_data

        result = await driver_analytics_service.get_driver_performance(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        mock_cache.get.assert_called_once()

    @pytest.mark.asyncio
    async def test_get_driver_performance_empty_result(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test getting driver performance with no data"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = []
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_performance(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.total_drivers == 0
        assert len(result.drivers) == 0
        assert result.summary["total_active_drivers"] == 0

    @pytest.mark.asyncio
    async def test_get_driver_performance_calculates_summary(
        self, driver_analytics_service, mock_db, sample_date_range, sample_driver_performance_rows
    ):
        """Test that summary statistics are calculated correctly"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = sample_driver_performance_rows
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_performance(
            start_date=start_date,
            end_date=end_date,
        )

        assert "average_acceptance_rate" in result.summary
        assert "average_rating" in result.summary
        assert "average_earnings_per_hour" in result.summary
        assert "total_active_drivers" in result.summary
        assert result.summary["total_active_drivers"] == 2

    @pytest.mark.asyncio
    async def test_get_driver_earnings_with_data(
        self, driver_analytics_service, mock_db, sample_date_range, sample_earnings_rows
    ):
        """Test getting driver earnings distribution"""
        start_date, end_date = sample_date_range

        # Mock database response
        mock_result = MagicMock()
        mock_result.all.return_value = sample_earnings_rows
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_earnings(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.period.start == start_date
        assert result.period.end == end_date
        assert len(result.distribution) > 0
        assert "total_earnings" in result.summary

    @pytest.mark.asyncio
    async def test_get_driver_earnings_empty_result(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test getting driver earnings with no data"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = []
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_earnings(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.summary["total_earnings"] == 0
        assert result.summary["average_earnings"] == 0

    @pytest.mark.asyncio
    async def test_get_driver_earnings_calculates_distribution(
        self, driver_analytics_service, mock_db, sample_date_range, sample_earnings_rows
    ):
        """Test that earnings distribution is calculated correctly"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = sample_earnings_rows
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_earnings(
            start_date=start_date,
            end_date=end_date,
        )

        # Should have distribution buckets
        assert len(result.distribution) > 0

        # Each bucket should have required fields
        for bucket in result.distribution:
            assert hasattr(bucket, "range_min")
            assert hasattr(bucket, "range_max")
            assert hasattr(bucket, "driver_count")
            assert hasattr(bucket, "percentage")

    @pytest.mark.asyncio
    async def test_get_driver_utilization_with_data(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test getting driver utilization rates"""
        start_date, end_date = sample_date_range

        utilization_rows = [
            MagicMock(
                driver_id="driver-1",
                name="John Doe",
                total_online_hours=200.0,
                total_ride_hours=150.0,
                total_idle_hours=50.0,
                total_rides=100,
                total_earnings=150000,
            ),
            MagicMock(
                driver_id="driver-2",
                name="Jane Smith",
                total_online_hours=180.0,
                total_ride_hours=120.0,
                total_idle_hours=60.0,
                total_rides=80,
                total_earnings=140000,
            ),
        ]

        mock_result = MagicMock()
        mock_result.all.return_value = utilization_rows
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_utilization(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.drivers) == 2
        assert "average_utilization_rate" in result.summary
        assert "total_online_hours" in result.summary

    @pytest.mark.asyncio
    async def test_get_driver_utilization_calculates_metrics(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test that utilization metrics are calculated correctly"""
        start_date, end_date = sample_date_range

        utilization_rows = [
            MagicMock(
                driver_id="driver-1",
                name="Test Driver",
                total_online_hours=100.0,
                total_ride_hours=60.0,  # 60% utilization
                total_idle_hours=40.0,
                total_rides=50,
                total_earnings=100000,
            ),
        ]

        mock_result = MagicMock()
        mock_result.all.return_value = utilization_rows
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_utilization(
            start_date=start_date,
            end_date=end_date,
        )

        driver = result.drivers[0]
        # 60 / 100 * 100 = 60%
        assert driver.utilization_rate == 60.0
        # 50 / 100 = 0.5 rides per hour
        assert driver.rides_per_hour == 0.5

    @pytest.mark.asyncio
    async def test_get_driver_utilization_distribution(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test utilization distribution calculation"""
        start_date, end_date = sample_date_range

        utilization_rows = [
            MagicMock(
                driver_id=f"driver-{i}",
                name=f"Driver {i}",
                total_online_hours=100.0,
                total_ride_hours=i * 10.0,  # Varying utilization
                total_idle_hours=100.0 - i * 10.0,
                total_rides=i * 5,
                total_earnings=i * 10000,
            )
            for i in range(1, 11)  # 10 drivers with 10-100% utilization
        ]

        mock_result = MagicMock()
        mock_result.all.return_value = utilization_rows
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_utilization(
            start_date=start_date,
            end_date=end_date,
        )

        # Check distribution ranges exist
        assert len(result.utilization_distribution) == 5
        ranges = [d["range"] for d in result.utilization_distribution]
        assert "0-20%" in ranges
        assert "80-100%" in ranges


class TestDriverAnalyticsServiceEdgeCases:
    """Test edge cases for DriverAnalyticsService"""

    @pytest.mark.asyncio
    async def test_handles_null_values_in_performance(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test handling of null values in driver performance data"""
        start_date, end_date = sample_date_range

        rows_with_nulls = [
            MagicMock(
                driver_id="driver-1",
                name="Test Driver",
                total_rides=50,
                completed_rides=None,
                cancelled_rides=None,
                acceptance_rate=None,
                avg_rating=None,
                rating_count=None,
                avg_response_time=None,
                total_online_hours=None,
                total_earnings=None,
                total_tips=None,
            ),
        ]

        mock_result = MagicMock()
        mock_result.all.return_value = rows_with_nulls
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_performance(
            start_date=start_date,
            end_date=end_date,
        )

        # Should handle nulls gracefully
        assert result is not None
        assert len(result.drivers) == 1
        driver = result.drivers[0]
        assert driver.completed_rides == 0
        assert driver.cancelled_rides == 0

    @pytest.mark.asyncio
    async def test_handles_zero_online_hours(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test handling division by zero for online hours"""
        start_date, end_date = sample_date_range

        utilization_rows = [
            MagicMock(
                driver_id="driver-1",
                name="Zero Hours Driver",
                total_online_hours=0,
                total_ride_hours=0,
                total_idle_hours=0,
                total_rides=0,
                total_earnings=0,
            ),
        ]

        mock_result = MagicMock()
        mock_result.all.return_value = utilization_rows
        mock_db.execute.return_value = mock_result

        result = await driver_analytics_service.get_driver_utilization(
            start_date=start_date,
            end_date=end_date,
        )

        # Should handle zero hours without division error
        assert result is not None

    @pytest.mark.asyncio
    async def test_caches_driver_performance_result(
        self, driver_analytics_service, mock_db, mock_cache, sample_date_range
    ):
        """Test that driver performance results are cached"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = []
        mock_db.execute.return_value = mock_result

        await driver_analytics_service.get_driver_performance(
            start_date=start_date,
            end_date=end_date,
        )

        # Verify cache.set was called
        mock_cache.set.assert_called_once()
        call_args = mock_cache.set.call_args
        assert call_args[1]["ttl"] == 300  # 5 minutes TTL

    @pytest.mark.asyncio
    async def test_respects_min_rides_filter(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test that min_rides filter is applied"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = []
        mock_db.execute.return_value = mock_result

        await driver_analytics_service.get_driver_performance(
            start_date=start_date,
            end_date=end_date,
            min_rides=10,
        )

        # Verify the query was executed
        mock_db.execute.assert_called()

    @pytest.mark.asyncio
    async def test_respects_limit_parameter(
        self, driver_analytics_service, mock_db, sample_date_range
    ):
        """Test that limit parameter is applied"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = []
        mock_db.execute.return_value = mock_result

        await driver_analytics_service.get_driver_performance(
            start_date=start_date,
            end_date=end_date,
            limit=50,
        )

        mock_db.execute.assert_called()
