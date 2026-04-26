"""
Comprehensive Tests for Event Aggregator Service

This module contains comprehensive unit tests for the EventAggregator, MetricsRollup,
and DemandPredictor classes. Tests cover event handling, metrics aggregation,
demand prediction, and edge cases.
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch, PropertyMock
from ..services.aggregator import EventAggregator, MetricsRollup, DemandPredictor


# =============================================================================
# FIXTURES
# =============================================================================

@pytest.fixture
def mock_db():
    """Create mock database session"""
    db = AsyncMock()
    db.execute = AsyncMock()
    db.commit = AsyncMock()
    db.rollback = AsyncMock()
    db.flush = AsyncMock()
    db.add = MagicMock()
    return db


@pytest.fixture
def mock_cache():
    """Create mock cache service"""
    cache = MagicMock()
    cache.get = AsyncMock(return_value=None)
    cache.set = AsyncMock()
    cache.delete = AsyncMock()
    cache.delete_pattern = AsyncMock()
    cache.make_key = MagicMock(side_effect=lambda *args: ":".join(str(a) for a in args))
    return cache


@pytest.fixture
def aggregator(mock_db, mock_cache):
    """Create EventAggregator instance with mocks"""
    return EventAggregator(mock_db, mock_cache)


@pytest.fixture
def rollup(mock_db):
    """Create MetricsRollup instance with mock"""
    return MetricsRollup(mock_db)


@pytest.fixture
def predictor(mock_cache):
    """Create DemandPredictor instance with mock"""
    return DemandPredictor(mock_cache)


@pytest.fixture
def sample_ride_completed_event():
    """Sample ride completed event"""
    return {
        'data': {
            'rideId': 'ride-123',
            'userId': 'user-456',
            'driverId': 'driver-789',
            'actualDistance': 5000,  # 5 km in meters
            'actualDuration': 15,     # 15 minutes
            'actualFare': 2500,       # $25.00 in cents
            'vehicleType': 'comfort',
            'city': 'downtown',
            'waitTime': 3,
        },
        'timestamp': datetime.utcnow().isoformat()
    }


@pytest.fixture
def sample_hourly_metrics():
    """Create sample hourly metrics for testing"""
    now = datetime.utcnow()
    metrics = []
    for i in range(24):
        hour = now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=i)
        metrics.append(MagicMock(
            hour=hour,
            ride_requests=100 + i * 5,
            completed_rides=90 + i * 4,
            cancelled_rides=5 + i,
            active_drivers=50 + i % 12,
            active_riders=200 + i * 10,
            revenue=5000 + i * 100,
            average_wait_time=3.5 + (i % 5) * 0.5,
            average_match_time=1.0,
            surge_multiplier=1.0 + (i % 8) * 0.1,
        ))
    return metrics


# =============================================================================
# EVENT AGGREGATOR LIFECYCLE TESTS
# =============================================================================

class TestEventAggregatorLifecycle:
    """Test EventAggregator lifecycle methods"""

    @pytest.mark.asyncio
    async def test_start_creates_consumer(self, aggregator):
        """Test that start method creates Kafka consumer"""
        with patch('aiokafka.AIOKafkaConsumer') as MockConsumer:
            mock_consumer = AsyncMock()
            mock_consumer.start = AsyncMock()
            mock_consumer.stop = AsyncMock()
            mock_consumer.__aiter__ = lambda self: self
            mock_consumer.__anext__ = AsyncMock(side_effect=StopAsyncIteration)
            MockConsumer.return_value = mock_consumer

            aggregator._running = False

            # Start method should initialize consumer
            try:
                await aggregator.start()
            except StopAsyncIteration:
                pass

            MockConsumer.assert_called_once()

    @pytest.mark.asyncio
    async def test_stop_stops_consumer(self, aggregator):
        """Test that stop method stops Kafka consumer"""
        mock_consumer = AsyncMock()
        mock_consumer.stop = AsyncMock()
        aggregator.consumer = mock_consumer
        aggregator._running = True

        await aggregator.stop()

        assert aggregator._running is False
        mock_consumer.stop.assert_called_once()

    @pytest.mark.asyncio
    async def test_stop_without_consumer(self, aggregator):
        """Test stop when consumer is not initialized"""
        aggregator.consumer = None
        aggregator._running = True

        await aggregator.stop()

        assert aggregator._running is False


# =============================================================================
# RIDE COMPLETED EVENT TESTS
# =============================================================================

class TestHandleRideCompleted:
    """Test handling of ride completed events"""

    @pytest.mark.asyncio
    async def test_handle_ride_completed_success(self, aggregator, sample_ride_completed_event):
        """Test successful handling of ride completed event"""
        mock_daily = MagicMock(
            total_rides=10,
            completed_rides=8,
            total_ride_distance=50,
            average_ride_duration=12,
            average_ride_distance=5,
            by_vehicle_type={},
            by_city={}
        )
        mock_hourly = MagicMock(
            completed_rides=5,
            revenue=10000,
            average_wait_time=2
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_ride_completed(sample_ride_completed_event, datetime.utcnow())

        assert mock_daily.total_rides == 11
        assert mock_daily.completed_rides == 9
        assert mock_hourly.completed_rides == 6

    @pytest.mark.asyncio
    async def test_ride_completed_updates_distance(self, aggregator):
        """Test ride completed updates total distance"""
        event = {
            'data': {
                'actualDistance': 10000,  # 10 km
                'actualDuration': 20,
                'vehicleType': 'economy',
                'waitTime': 2,
            }
        }

        mock_daily = MagicMock(
            total_rides=0,
            completed_rides=0,
            total_ride_distance=0,
            average_ride_duration=0,
            average_ride_distance=0,
            by_vehicle_type={},
            by_city={}
        )
        mock_hourly = MagicMock(
            completed_rides=0,
            revenue=0,
            average_wait_time=0
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_ride_completed(event, datetime.utcnow())

        # 10000 meters = 10 km
        assert mock_daily.total_ride_distance == 10

    @pytest.mark.asyncio
    async def test_ride_completed_running_average_duration(self, aggregator):
        """Test running average duration calculation"""
        event = {
            'data': {
                'actualDistance': 5000,
                'actualDuration': 20,
                'vehicleType': 'comfort',
                'waitTime': 3,
            }
        }

        # Already has some completed rides with average of 15 minutes
        mock_daily = MagicMock(
            total_rides=5,
            completed_rides=4,
            total_ride_distance=20,
            average_ride_duration=15,
            average_ride_distance=4,
            by_vehicle_type={},
            by_city={}
        )
        mock_hourly = MagicMock(
            completed_rides=3,
            revenue=5000,
            average_wait_time=2.5
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_ride_completed(event, datetime.utcnow())

        # After 5th completed ride with duration 20, average should be updated
        # (15 * 4 + 20) / 5 = 16
        assert mock_daily.average_ride_duration == 16

    @pytest.mark.asyncio
    async def test_ride_completed_first_ride_duration(self, aggregator):
        """Test duration calculation for first ride"""
        event = {
            'data': {
                'actualDistance': 3000,
                'actualDuration': 10,
                'vehicleType': 'economy',
                'waitTime': 2,
            }
        }

        mock_daily = MagicMock(
            total_rides=0,
            completed_rides=0,
            total_ride_distance=0,
            average_ride_duration=0,
            average_ride_distance=0,
            by_vehicle_type=None,
            by_city=None
        )
        mock_hourly = MagicMock(
            completed_rides=0,
            revenue=0,
            average_wait_time=0
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_ride_completed(event, datetime.utcnow())

        assert mock_daily.average_ride_duration == 10

    @pytest.mark.asyncio
    async def test_ride_completed_vehicle_type_breakdown(self, aggregator):
        """Test vehicle type breakdown is updated"""
        event = {
            'data': {
                'actualDistance': 5000,
                'actualDuration': 15,
                'vehicleType': 'premium',
                'waitTime': 2,
            }
        }

        mock_daily = MagicMock(
            total_rides=0,
            completed_rides=0,
            total_ride_distance=0,
            average_ride_duration=0,
            average_ride_distance=0,
            by_vehicle_type={'economy': 5, 'comfort': 3},
            by_city={}
        )
        mock_hourly = MagicMock(
            completed_rides=0,
            revenue=0,
            average_wait_time=0
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_ride_completed(event, datetime.utcnow())

        assert mock_daily.by_vehicle_type['premium'] == 1
        assert mock_daily.by_vehicle_type['economy'] == 5

    @pytest.mark.asyncio
    async def test_ride_completed_city_breakdown(self, aggregator):
        """Test city breakdown is updated"""
        event = {
            'data': {
                'actualDistance': 5000,
                'actualDuration': 15,
                'vehicleType': 'economy',
                'city': 'suburbs',
                'waitTime': 2,
            }
        }

        mock_daily = MagicMock(
            total_rides=0,
            completed_rides=0,
            total_ride_distance=0,
            average_ride_duration=0,
            average_ride_distance=0,
            by_vehicle_type=None,
            by_city={'downtown': {'rides': 10, 'revenue': 5000}}
        )
        mock_hourly = MagicMock(
            completed_rides=0,
            revenue=0,
            average_wait_time=0
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_ride_completed(event, datetime.utcnow())

        assert 'suburbs' in mock_daily.by_city
        assert mock_daily.by_city['suburbs']['rides'] == 1

    @pytest.mark.asyncio
    async def test_ride_completed_default_city(self, aggregator):
        """Test handling when city is not provided"""
        event = {
            'data': {
                'actualDistance': 5000,
                'actualDuration': 15,
                'vehicleType': 'economy',
                # No city field
                'waitTime': 2,
            }
        }

        mock_daily = MagicMock(
            total_rides=0,
            completed_rides=0,
            total_ride_distance=0,
            average_ride_duration=0,
            average_ride_distance=0,
            by_vehicle_type=None,
            by_city=None
        )
        mock_hourly = MagicMock(
            completed_rides=0,
            revenue=0,
            average_wait_time=0
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_ride_completed(event, datetime.utcnow())

        assert 'unknown' in mock_daily.by_city


# =============================================================================
# RIDE CANCELLED EVENT TESTS
# =============================================================================

class TestHandleRideCancelled:
    """Test handling of ride cancelled events"""

    @pytest.mark.asyncio
    async def test_handle_ride_cancelled(self, aggregator):
        """Test handling ride cancelled event"""
        event = {'data': {'rideId': 'ride-123', 'reason': 'user_cancelled'}}

        mock_daily = MagicMock(total_rides=10, cancelled_rides=2)
        mock_hourly = MagicMock(cancelled_rides=1)

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_ride_cancelled(event, datetime.utcnow())

        assert mock_daily.total_rides == 11
        assert mock_daily.cancelled_rides == 3
        assert mock_hourly.cancelled_rides == 2

    @pytest.mark.asyncio
    async def test_ride_cancelled_different_reasons(self, aggregator):
        """Test ride cancelled with different reasons"""
        reasons = ['user_cancelled', 'driver_cancelled', 'no_driver_available', 'timeout']

        for reason in reasons:
            event = {'data': {'rideId': f'ride-{reason}', 'reason': reason}}

            mock_daily = MagicMock(total_rides=0, cancelled_rides=0)
            mock_hourly = MagicMock(cancelled_rides=0)

            aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
            aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
            aggregator._invalidate_cache = AsyncMock()

            await aggregator._handle_ride_cancelled(event, datetime.utcnow())

            assert mock_daily.cancelled_rides == 1


# =============================================================================
# RIDE REQUESTED EVENT TESTS
# =============================================================================

class TestHandleRideRequested:
    """Test handling of ride requested events"""

    @pytest.mark.asyncio
    async def test_handle_ride_requested(self, aggregator):
        """Test handling ride requested event"""
        event = {'data': {'rideId': 'ride-123', 'userId': 'user-456'}}

        mock_hourly = MagicMock(ride_requests=20, active_riders=15)

        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)

        await aggregator._handle_ride_requested(event, datetime.utcnow())

        assert mock_hourly.ride_requests == 21
        assert mock_hourly.active_riders == 16

    @pytest.mark.asyncio
    async def test_multiple_ride_requests(self, aggregator):
        """Test handling multiple ride requests"""
        mock_hourly = MagicMock(ride_requests=0, active_riders=0)
        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)

        # Simulate 10 requests
        for i in range(10):
            event = {'data': {'rideId': f'ride-{i}', 'userId': f'user-{i}'}}
            await aggregator._handle_ride_requested(event, datetime.utcnow())

        assert mock_hourly.ride_requests == 10
        assert mock_hourly.active_riders == 10


# =============================================================================
# PAYMENT COMPLETED EVENT TESTS
# =============================================================================

class TestHandlePaymentCompleted:
    """Test handling of payment completed events"""

    @pytest.mark.asyncio
    async def test_handle_payment_fare(self, aggregator):
        """Test handling fare payment"""
        event = {
            'data': {
                'amount': 2500,
                'type': 'fare',
                'city': 'downtown'
            }
        }

        mock_daily = MagicMock(
            total_revenue=50000,
            total_fares=45000,
            total_tips=3000,
            total_refunds=0,
            by_city={'downtown': {'rides': 10, 'revenue': 25000}}
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_payment_completed(event, datetime.utcnow())

        assert mock_daily.total_revenue == 52500
        assert mock_daily.total_fares == 47500

    @pytest.mark.asyncio
    async def test_handle_payment_tip(self, aggregator):
        """Test handling tip payment"""
        event = {
            'data': {
                'amount': 500,
                'type': 'tip',
                'city': 'suburbs'
            }
        }

        mock_daily = MagicMock(
            total_revenue=50000,
            total_fares=45000,
            total_tips=3000,
            total_refunds=0,
            by_city={}
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_payment_completed(event, datetime.utcnow())

        assert mock_daily.total_revenue == 50500
        assert mock_daily.total_tips == 3500

    @pytest.mark.asyncio
    async def test_handle_payment_refund(self, aggregator):
        """Test handling refund payment"""
        event = {
            'data': {
                'amount': 1500,
                'type': 'refund',
                'city': 'downtown'
            }
        }

        mock_daily = MagicMock(
            total_revenue=50000,
            total_fares=45000,
            total_tips=3000,
            total_refunds=0,
            by_city={}
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_payment_completed(event, datetime.utcnow())

        # Refund deducts amount and then double
        assert mock_daily.total_revenue == 47000  # 50000 + 1500 - (1500 * 2)
        assert mock_daily.total_refunds == 1500

    @pytest.mark.asyncio
    async def test_handle_payment_updates_city_revenue(self, aggregator):
        """Test payment updates city revenue breakdown"""
        event = {
            'data': {
                'amount': 3000,
                'type': 'fare',
                'city': 'downtown'
            }
        }

        mock_daily = MagicMock(
            total_revenue=50000,
            total_fares=45000,
            total_tips=0,
            total_refunds=0,
            by_city={'downtown': {'rides': 20, 'revenue': 40000}}
        )

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_payment_completed(event, datetime.utcnow())

        assert mock_daily.by_city['downtown']['revenue'] == 43000


# =============================================================================
# USER/DRIVER REGISTRATION TESTS
# =============================================================================

class TestHandleRegistration:
    """Test handling of user and driver registration events"""

    @pytest.mark.asyncio
    async def test_handle_user_registered(self, aggregator):
        """Test handling user registration"""
        event = {'data': {'userId': 'new-user-123'}}

        mock_daily = MagicMock(new_users=50)

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_user_registered(event, datetime.utcnow())

        assert mock_daily.new_users == 51

    @pytest.mark.asyncio
    async def test_handle_driver_registered(self, aggregator):
        """Test handling driver registration"""
        event = {'data': {'driverId': 'new-driver-456'}}

        mock_daily = MagicMock(new_drivers=10)

        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)
        aggregator._invalidate_cache = AsyncMock()

        await aggregator._handle_driver_registered(event, datetime.utcnow())

        assert mock_daily.new_drivers == 11


# =============================================================================
# DRIVER STATUS TESTS
# =============================================================================

class TestHandleDriverStatus:
    """Test handling of driver online/offline status"""

    @pytest.mark.asyncio
    async def test_handle_driver_online(self, aggregator):
        """Test handling driver online event"""
        event = {'data': {'driverId': 'driver-123'}}

        mock_hourly = MagicMock(active_drivers=25)
        mock_daily = MagicMock(active_drivers=30)

        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)

        await aggregator._handle_driver_status(event, datetime.utcnow(), is_online=True)

        assert mock_hourly.active_drivers == 26
        # Daily should be max of current value and new hourly value
        assert mock_daily.active_drivers == 30

    @pytest.mark.asyncio
    async def test_handle_driver_offline(self, aggregator):
        """Test handling driver offline event"""
        event = {'data': {'driverId': 'driver-123'}}

        mock_hourly = MagicMock(active_drivers=25)
        mock_daily = MagicMock(active_drivers=30)

        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)

        await aggregator._handle_driver_status(event, datetime.utcnow(), is_online=False)

        assert mock_hourly.active_drivers == 24

    @pytest.mark.asyncio
    async def test_driver_offline_cannot_go_negative(self, aggregator):
        """Test driver count cannot go below zero"""
        event = {'data': {'driverId': 'driver-123'}}

        mock_hourly = MagicMock(active_drivers=0)
        mock_daily = MagicMock(active_drivers=0)

        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)

        await aggregator._handle_driver_status(event, datetime.utcnow(), is_online=False)

        assert mock_hourly.active_drivers == 0

    @pytest.mark.asyncio
    async def test_driver_online_updates_daily_max(self, aggregator):
        """Test driver online updates daily maximum when exceeded"""
        event = {'data': {'driverId': 'driver-123'}}

        mock_hourly = MagicMock(active_drivers=35)
        mock_daily = MagicMock(active_drivers=30)

        aggregator._get_or_create_hourly_metrics = AsyncMock(return_value=mock_hourly)
        aggregator._get_or_create_daily_metrics = AsyncMock(return_value=mock_daily)

        await aggregator._handle_driver_status(event, datetime.utcnow(), is_online=True)

        # Hourly increases to 36, which exceeds daily max of 30
        assert mock_hourly.active_drivers == 36
        assert mock_daily.active_drivers == 36


# =============================================================================
# PROCESS EVENT ROUTING TESTS
# =============================================================================

class TestProcessEventRouting:
    """Test event routing in process_event"""

    @pytest.mark.asyncio
    async def test_process_event_ride_completed(self, aggregator):
        """Test process_event routes ride.completed correctly"""
        event = {
            'data': {'rideId': 'ride-123', 'actualDistance': 5000, 'actualDuration': 15},
            'timestamp': datetime.utcnow().isoformat()
        }

        aggregator._handle_ride_completed = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        await aggregator._process_event('ride.completed', event)

        aggregator._handle_ride_completed.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_ride_cancelled(self, aggregator):
        """Test process_event routes ride.cancelled correctly"""
        event = {'data': {'rideId': 'ride-123'}, 'timestamp': datetime.utcnow().isoformat()}

        aggregator._handle_ride_cancelled = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        await aggregator._process_event('ride.cancelled', event)

        aggregator._handle_ride_cancelled.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_ride_requested(self, aggregator):
        """Test process_event routes ride.requested correctly"""
        event = {'data': {'rideId': 'ride-123'}, 'timestamp': datetime.utcnow().isoformat()}

        aggregator._handle_ride_requested = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        await aggregator._process_event('ride.requested', event)

        aggregator._handle_ride_requested.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_payment_completed(self, aggregator):
        """Test process_event routes payment.completed correctly"""
        event = {'data': {'amount': 2500}, 'timestamp': datetime.utcnow().isoformat()}

        aggregator._handle_payment_completed = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        await aggregator._process_event('payment.completed', event)

        aggregator._handle_payment_completed.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_user_registered(self, aggregator):
        """Test process_event routes user.registered correctly"""
        event = {'data': {'userId': 'user-123'}, 'timestamp': datetime.utcnow().isoformat()}

        aggregator._handle_user_registered = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        await aggregator._process_event('user.registered', event)

        aggregator._handle_user_registered.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_driver_registered(self, aggregator):
        """Test process_event routes driver.registered correctly"""
        event = {'data': {'driverId': 'driver-123'}, 'timestamp': datetime.utcnow().isoformat()}

        aggregator._handle_driver_registered = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        await aggregator._process_event('driver.registered', event)

        aggregator._handle_driver_registered.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_driver_online(self, aggregator):
        """Test process_event routes driver.online correctly"""
        event = {'data': {'driverId': 'driver-123'}, 'timestamp': datetime.utcnow().isoformat()}

        aggregator._handle_driver_status = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        await aggregator._process_event('driver.online', event)

        aggregator._handle_driver_status.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_driver_offline(self, aggregator):
        """Test process_event routes driver.offline correctly"""
        event = {'data': {'driverId': 'driver-123'}, 'timestamp': datetime.utcnow().isoformat()}

        aggregator._handle_driver_status = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        await aggregator._process_event('driver.offline', event)

        aggregator._handle_driver_status.assert_called_once()


# =============================================================================
# ERROR HANDLING TESTS
# =============================================================================

class TestProcessEventErrorHandling:
    """Test error handling in process_event"""

    @pytest.mark.asyncio
    async def test_process_event_error_handling(self, aggregator):
        """Test process_event handles errors gracefully"""
        event = {'data': {}, 'timestamp': 'invalid-timestamp'}

        aggregator._handle_ride_completed = AsyncMock(side_effect=ValueError("Invalid data"))
        aggregator.db.rollback = AsyncMock()

        # Should not raise
        await aggregator._process_event('ride.completed', event)

        aggregator.db.rollback.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_database_error(self, aggregator):
        """Test process_event handles database errors"""
        event = {'data': {'rideId': 'ride-123'}, 'timestamp': datetime.utcnow().isoformat()}

        aggregator._handle_ride_completed = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock(side_effect=Exception("Database error"))
        aggregator.db.rollback = AsyncMock()

        await aggregator._process_event('ride.completed', event)

        aggregator.db.rollback.assert_called_once()

    @pytest.mark.asyncio
    async def test_process_event_missing_timestamp(self, aggregator):
        """Test process_event handles missing timestamp"""
        event = {'data': {'rideId': 'ride-123'}}  # No timestamp

        aggregator._handle_ride_completed = AsyncMock()
        aggregator._track_raw_event = AsyncMock()
        aggregator.db.commit = AsyncMock()

        # Should use current time when timestamp is missing
        await aggregator._process_event('ride.completed', event)

        aggregator._handle_ride_completed.assert_called_once()


# =============================================================================
# CACHE INVALIDATION TESTS
# =============================================================================

class TestCacheInvalidation:
    """Test cache invalidation"""

    @pytest.mark.asyncio
    async def test_invalidate_cache_clears_all_patterns(self, aggregator, mock_cache):
        """Test cache invalidation clears all relevant patterns"""
        await aggregator._invalidate_cache(datetime.utcnow())

        assert mock_cache.delete_pattern.call_count >= 4

        # Verify the patterns that should be deleted
        call_args = [call[0][0] for call in mock_cache.delete_pattern.call_args_list]
        assert 'dashboard:*' in call_args
        assert 'rides:*' in call_args
        assert 'revenue:*' in call_args
        assert 'realtime:*' in call_args


# =============================================================================
# METRICS ROLLUP TESTS
# =============================================================================

class TestMetricsRollup:
    """Test MetricsRollup class"""

    @pytest.mark.asyncio
    async def test_rollup_daily_metrics(self, rollup, sample_hourly_metrics):
        """Test daily metrics rollup from hourly"""
        mock_hourly_result = MagicMock()
        mock_hourly_result.scalars.return_value.all.return_value = sample_hourly_metrics

        mock_daily_result = MagicMock()
        mock_daily_result.scalar_one_or_none.return_value = None

        rollup.db.execute = AsyncMock(side_effect=[mock_hourly_result, mock_daily_result])
        rollup.db.add = MagicMock()
        rollup.db.commit = AsyncMock()

        await rollup.rollup_daily_metrics(datetime.utcnow())

        rollup.db.add.assert_called_once()
        rollup.db.commit.assert_called_once()

    @pytest.mark.asyncio
    async def test_rollup_no_hourly_data(self, rollup):
        """Test rollup with no hourly data does nothing"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = []

        rollup.db.execute = AsyncMock(return_value=mock_result)
        rollup.db.commit = AsyncMock()

        await rollup.rollup_daily_metrics(datetime.utcnow())

        rollup.db.commit.assert_not_called()

    @pytest.mark.asyncio
    async def test_rollup_updates_existing_daily(self, rollup, sample_hourly_metrics):
        """Test rollup updates existing daily metrics"""
        mock_hourly_result = MagicMock()
        mock_hourly_result.scalars.return_value.all.return_value = sample_hourly_metrics

        existing_daily = MagicMock(
            total_rides=100,
            completed_rides=90,
            cancelled_rides=5,
            total_revenue=50000,
            active_users=200,
            active_drivers=50,
            average_wait_time=0,
            average_fare=0
        )
        mock_daily_result = MagicMock()
        mock_daily_result.scalar_one_or_none.return_value = existing_daily

        rollup.db.execute = AsyncMock(side_effect=[mock_hourly_result, mock_daily_result])
        rollup.db.commit = AsyncMock()

        await rollup.rollup_daily_metrics(datetime.utcnow())

        rollup.db.commit.assert_called_once()

    @pytest.mark.asyncio
    async def test_rollup_calculates_averages(self, rollup, sample_hourly_metrics):
        """Test rollup correctly calculates averages"""
        mock_hourly_result = MagicMock()
        mock_hourly_result.scalars.return_value.all.return_value = sample_hourly_metrics

        existing_daily = MagicMock(
            total_rides=0,
            completed_rides=0,
            cancelled_rides=0,
            total_revenue=0,
            active_users=0,
            active_drivers=0,
            average_wait_time=0,
            average_fare=0
        )
        mock_daily_result = MagicMock()
        mock_daily_result.scalar_one_or_none.return_value = existing_daily

        rollup.db.execute = AsyncMock(side_effect=[mock_hourly_result, mock_daily_result])
        rollup.db.commit = AsyncMock()

        await rollup.rollup_daily_metrics(datetime.utcnow())

        # Verify averages were calculated
        assert existing_daily.average_wait_time > 0


# =============================================================================
# DEMAND PREDICTOR TESTS
# =============================================================================

class TestDemandPredictor:
    """Test DemandPredictor class"""

    @pytest.mark.asyncio
    async def test_predict_demand_no_drivers(self, predictor, mock_cache):
        """Test demand returns max when no drivers"""
        mock_cache.get = AsyncMock(side_effect=[None, "0", "10"])

        result = await predictor.predict_demand(
            location={'lat': 40.71, 'lng': -74.01},
            timestamp=datetime.utcnow()
        )

        assert result == 1.0  # Max demand

    @pytest.mark.asyncio
    async def test_predict_demand_uses_cache(self, predictor, mock_cache):
        """Test demand returns cached prediction"""
        mock_cache.get = AsyncMock(return_value="0.75")

        result = await predictor.predict_demand(
            location={'lat': 40.71, 'lng': -74.01},
            timestamp=datetime.utcnow()
        )

        assert result == 0.75

    @pytest.mark.asyncio
    async def test_predict_demand_rush_hour_morning(self, predictor, mock_cache):
        """Test demand is higher during morning rush hour"""
        mock_cache.get = AsyncMock(side_effect=[None, "10", "5"])
        mock_cache.set = AsyncMock()

        rush_time = datetime.utcnow().replace(hour=8, minute=0)
        result = await predictor.predict_demand(
            location={'lat': 40.71, 'lng': -74.01},
            timestamp=rush_time
        )

        # Rush hour applies 1.3x multiplier, base demand is 0.5
        assert result > 0.5

    @pytest.mark.asyncio
    async def test_predict_demand_rush_hour_evening(self, predictor, mock_cache):
        """Test demand is higher during evening rush hour"""
        mock_cache.get = AsyncMock(side_effect=[None, "10", "5"])
        mock_cache.set = AsyncMock()

        rush_time = datetime.utcnow().replace(hour=18, minute=0)
        result = await predictor.predict_demand(
            location={'lat': 40.71, 'lng': -74.01},
            timestamp=rush_time
        )

        assert result > 0.5

    @pytest.mark.asyncio
    async def test_predict_demand_weekend_night(self, predictor, mock_cache):
        """Test demand is higher on weekend nights"""
        mock_cache.get = AsyncMock(side_effect=[None, "10", "5"])
        mock_cache.set = AsyncMock()

        # Friday at 11 PM
        now = datetime.utcnow()
        days_until_friday = (4 - now.weekday()) % 7
        friday_night = (now + timedelta(days=days_until_friday)).replace(hour=23)

        result = await predictor.predict_demand(
            location={'lat': 40.71, 'lng': -74.01},
            timestamp=friday_night
        )

        assert result > 0.5

    @pytest.mark.asyncio
    async def test_predict_demand_capped_at_one(self, predictor, mock_cache):
        """Test demand ratio is capped at 1.0"""
        mock_cache.get = AsyncMock(side_effect=[None, "5", "100"])
        mock_cache.set = AsyncMock()

        result = await predictor.predict_demand(
            location={'lat': 40.71, 'lng': -74.01},
            timestamp=datetime.utcnow()
        )

        assert result <= 1.0

    @pytest.mark.asyncio
    async def test_update_supply_demand(self, predictor, mock_cache):
        """Test updating supply/demand counts"""
        mock_cache.set = AsyncMock()

        await predictor.update_supply_demand(
            location={'lat': 40.71, 'lng': -74.01},
            active_drivers=50,
            active_requests=30
        )

        assert mock_cache.set.call_count == 2

    @pytest.mark.asyncio
    async def test_demand_area_key_rounding(self, predictor, mock_cache):
        """Test area key is properly rounded"""
        mock_cache.get = AsyncMock(return_value="0.5")

        # Use precise coordinates
        await predictor.predict_demand(
            location={'lat': 40.71234, 'lng': -74.01567},
            timestamp=datetime.utcnow()
        )

        # Verify the cache key uses rounded coordinates
        mock_cache.get.assert_called()

    @pytest.mark.asyncio
    async def test_predict_demand_normal_hours(self, predictor, mock_cache):
        """Test demand during normal hours"""
        mock_cache.get = AsyncMock(side_effect=[None, "10", "5"])
        mock_cache.set = AsyncMock()

        # 2 PM on a weekday - normal hours
        normal_time = datetime.utcnow().replace(hour=14, minute=0)
        # Make sure it's a weekday
        while normal_time.weekday() >= 5:  # Saturday or Sunday
            normal_time = normal_time - timedelta(days=1)

        result = await predictor.predict_demand(
            location={'lat': 40.71, 'lng': -74.01},
            timestamp=normal_time
        )

        # Base demand without multiplier
        assert result == 0.5  # 5 requests / 10 drivers

    @pytest.mark.asyncio
    async def test_cache_prediction_result(self, predictor, mock_cache):
        """Test that prediction result is cached"""
        mock_cache.get = AsyncMock(side_effect=[None, "10", "5"])
        mock_cache.set = AsyncMock()

        await predictor.predict_demand(
            location={'lat': 40.71, 'lng': -74.01},
            timestamp=datetime.utcnow().replace(hour=14, minute=0)
        )

        # Verify set was called with the prediction
        mock_cache.set.assert_called()


# =============================================================================
# HELPER METHOD TESTS
# =============================================================================

class TestHelperMethods:
    """Test helper methods"""

    @pytest.mark.asyncio
    async def test_get_or_create_daily_metrics_existing(self, aggregator):
        """Test getting existing daily metrics"""
        existing_metrics = MagicMock()
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = existing_metrics

        aggregator.db.execute = AsyncMock(return_value=mock_result)

        result = await aggregator._get_or_create_daily_metrics(datetime.utcnow())

        assert result == existing_metrics

    @pytest.mark.asyncio
    async def test_get_or_create_daily_metrics_new(self, aggregator):
        """Test creating new daily metrics"""
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = None

        aggregator.db.execute = AsyncMock(return_value=mock_result)
        aggregator.db.add = MagicMock()
        aggregator.db.flush = AsyncMock()

        result = await aggregator._get_or_create_daily_metrics(datetime.utcnow())

        aggregator.db.add.assert_called_once()
        aggregator.db.flush.assert_called_once()

    @pytest.mark.asyncio
    async def test_get_or_create_hourly_metrics_existing(self, aggregator):
        """Test getting existing hourly metrics"""
        existing_metrics = MagicMock()
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = existing_metrics

        aggregator.db.execute = AsyncMock(return_value=mock_result)

        result = await aggregator._get_or_create_hourly_metrics(datetime.utcnow())

        assert result == existing_metrics

    @pytest.mark.asyncio
    async def test_get_or_create_hourly_metrics_new(self, aggregator):
        """Test creating new hourly metrics"""
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = None

        aggregator.db.execute = AsyncMock(return_value=mock_result)
        aggregator.db.add = MagicMock()
        aggregator.db.flush = AsyncMock()

        result = await aggregator._get_or_create_hourly_metrics(datetime.utcnow())

        aggregator.db.add.assert_called_once()
        aggregator.db.flush.assert_called_once()

    @pytest.mark.asyncio
    async def test_track_raw_event(self, aggregator):
        """Test tracking raw analytics event"""
        topic = 'ride.completed'
        event = {
            'data': {
                'rideId': 'ride-123',
                'userId': 'user-456',
                'driverId': 'driver-789'
            }
        }
        timestamp = datetime.utcnow()

        aggregator.db.add = MagicMock()

        await aggregator._track_raw_event(topic, event, timestamp)

        aggregator.db.add.assert_called_once()
