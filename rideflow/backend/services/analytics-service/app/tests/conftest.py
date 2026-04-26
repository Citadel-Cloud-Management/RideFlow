"""
Pytest fixtures for analytics service tests
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from sqlalchemy.ext.asyncio import AsyncSession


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
    cache.make_key = MagicMock(side_effect=lambda *args: ":".join(args))
    return cache


@pytest.fixture
def sample_hourly_metrics():
    """Sample hourly metrics data"""
    now = datetime.utcnow()
    metrics = []
    for i in range(168):  # 7 days * 24 hours
        hour = now - timedelta(hours=i)
        metrics.append(MagicMock(
            hour=hour,
            ride_requests=100 + (i % 24) * 5,
            completed_rides=90 + (i % 24) * 4,
            cancelled_rides=5,
            active_drivers=50 + (i % 12),
            active_users=200 + (i % 24) * 10,
            total_revenue=5000 + (i % 24) * 100,
            average_surge=1.0 + (i % 8) * 0.1,
        ))
    return metrics


@pytest.fixture
def sample_daily_metrics():
    """Sample daily metrics data"""
    now = datetime.utcnow()
    metrics = []
    for i in range(90):  # 90 days
        date = (now - timedelta(days=i)).date()
        metrics.append(MagicMock(
            date=date,
            total_rides=1000 + i * 10,
            completed_rides=900 + i * 9,
            total_revenue=50000 + i * 500,
            average_fare=2500,
            unique_users=500 + i * 5,
            unique_drivers=100 + i,
            by_city={
                "downtown": {"rides": 400, "revenue": 20000},
                "suburbs": {"rides": 300, "revenue": 15000},
                "airport": {"rides": 200, "revenue": 12000},
            }
        ))
    return metrics


@pytest.fixture
def sample_user_cohorts():
    """Sample user cohort data for retention analysis"""
    return [
        MagicMock(
            user_id="user1",
            created_at=datetime(2024, 1, 1),
            first_ride_at=datetime(2024, 1, 2),
            last_ride_at=datetime(2024, 11, 15),
            total_rides=50,
            total_spent=125000,
        ),
        MagicMock(
            user_id="user2",
            created_at=datetime(2024, 2, 1),
            first_ride_at=datetime(2024, 2, 5),
            last_ride_at=datetime(2024, 8, 20),
            total_rides=20,
            total_spent=50000,
        ),
        MagicMock(
            user_id="user3",
            created_at=datetime(2024, 3, 1),
            first_ride_at=datetime(2024, 3, 1),
            last_ride_at=datetime(2024, 11, 28),
            total_rides=100,
            total_spent=250000,
        ),
    ]
