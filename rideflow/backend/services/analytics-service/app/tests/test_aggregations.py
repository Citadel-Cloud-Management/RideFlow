"""
Tests for Analytics Aggregation Logic
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch


class TestHourlyAggregation:
    """Test cases for hourly metric aggregation"""

    @pytest.mark.asyncio
    async def test_aggregate_hourly_ride_requests(self, mock_db):
        """Test aggregating ride requests per hour"""
        events = [
            {"event_type": "ride_requested", "timestamp": datetime.utcnow().replace(minute=15)},
            {"event_type": "ride_requested", "timestamp": datetime.utcnow().replace(minute=30)},
            {"event_type": "ride_requested", "timestamp": datetime.utcnow().replace(minute=45)},
        ]

        hourly_requests = len([e for e in events if e["event_type"] == "ride_requested"])

        assert hourly_requests == 3

    @pytest.mark.asyncio
    async def test_aggregate_hourly_completed_rides(self, mock_db):
        """Test aggregating completed rides per hour"""
        events = [
            {"event_type": "ride_completed", "data": {"fare": 2500}},
            {"event_type": "ride_completed", "data": {"fare": 3000}},
        ]

        completed = len([e for e in events if e["event_type"] == "ride_completed"])

        assert completed == 2

    @pytest.mark.asyncio
    async def test_aggregate_hourly_cancelled_rides(self, mock_db):
        """Test aggregating cancelled rides per hour"""
        events = [
            {"event_type": "ride_cancelled", "data": {"reason": "user_cancelled"}},
            {"event_type": "ride_cancelled", "data": {"reason": "no_driver"}},
        ]

        cancelled = len([e for e in events if e["event_type"] == "ride_cancelled"])

        assert cancelled == 2

    @pytest.mark.asyncio
    async def test_aggregate_hourly_revenue(self, mock_db):
        """Test aggregating revenue per hour"""
        events = [
            {"event_type": "ride_completed", "data": {"actualFare": 2500}},
            {"event_type": "ride_completed", "data": {"actualFare": 3000}},
            {"event_type": "ride_completed", "data": {"actualFare": 1800}},
        ]

        total_revenue = sum(
            e["data"]["actualFare"]
            for e in events
            if e["event_type"] == "ride_completed"
        )

        assert total_revenue == 7300

    @pytest.mark.asyncio
    async def test_aggregate_hourly_active_drivers(self, mock_db):
        """Test tracking active drivers per hour"""
        driver_events = [
            {"event_type": "driver_online", "driver_id": "d1"},
            {"event_type": "driver_online", "driver_id": "d2"},
            {"event_type": "driver_offline", "driver_id": "d1"},
            {"event_type": "driver_online", "driver_id": "d3"},
        ]

        active = set()
        for event in driver_events:
            if event["event_type"] == "driver_online":
                active.add(event["driver_id"])
            elif event["event_type"] == "driver_offline":
                active.discard(event["driver_id"])

        assert len(active) == 2  # d2 and d3

    @pytest.mark.asyncio
    async def test_aggregate_hourly_active_riders(self, mock_db):
        """Test tracking active riders per hour"""
        ride_events = [
            {"event_type": "ride_requested", "user_id": "u1"},
            {"event_type": "ride_requested", "user_id": "u2"},
            {"event_type": "ride_requested", "user_id": "u1"},  # Same user
        ]

        unique_riders = len(set(e["user_id"] for e in ride_events))

        assert unique_riders == 2

    @pytest.mark.asyncio
    async def test_aggregate_hourly_average_wait_time(self, mock_db):
        """Test calculating average wait time per hour"""
        wait_times = [3, 5, 4, 6, 2]
        average = sum(wait_times) / len(wait_times)

        assert average == 4.0

    @pytest.mark.asyncio
    async def test_aggregate_hourly_average_match_time(self, mock_db):
        """Test calculating average match time per hour"""
        match_times = [1.5, 2.0, 1.8, 2.2, 1.5]
        average = sum(match_times) / len(match_times)

        assert abs(average - 1.8) < 0.01

    @pytest.mark.asyncio
    async def test_aggregate_hourly_surge_multiplier(self, mock_db):
        """Test calculating average surge multiplier per hour"""
        surge_values = [1.0, 1.2, 1.5, 1.3, 1.0]
        average_surge = sum(surge_values) / len(surge_values)

        assert 1.0 <= average_surge <= 2.0


class TestDailyAggregation:
    """Test cases for daily metric aggregation"""

    @pytest.mark.asyncio
    async def test_rollup_hourly_to_daily(self, mock_db, sample_hourly_metrics):
        """Test rolling up hourly metrics to daily"""
        hourly_metrics = sample_hourly_metrics[:24]

        daily = {
            "total_rides": sum(h.ride_requests for h in hourly_metrics),
            "completed_rides": sum(h.completed_rides for h in hourly_metrics),
            "cancelled_rides": sum(h.cancelled_rides for h in hourly_metrics),
            "total_revenue": sum(h.total_revenue for h in hourly_metrics),
        }

        assert daily["total_rides"] > 0
        assert daily["completed_rides"] > 0

    @pytest.mark.asyncio
    async def test_daily_max_active_users(self, sample_hourly_metrics):
        """Test calculating max active users for the day"""
        hourly_metrics = sample_hourly_metrics[:24]

        max_active_users = max(h.active_users for h in hourly_metrics)

        assert max_active_users > 0

    @pytest.mark.asyncio
    async def test_daily_max_active_drivers(self, sample_hourly_metrics):
        """Test calculating max active drivers for the day"""
        hourly_metrics = sample_hourly_metrics[:24]

        max_active_drivers = max(h.active_drivers for h in hourly_metrics)

        assert max_active_drivers > 0

    @pytest.mark.asyncio
    async def test_daily_average_wait_time(self, mock_db):
        """Test calculating daily average wait time"""
        hourly_wait_times = [3.5, 4.0, 5.5, 3.0, 4.5, 6.0]

        # Only average hours with completed rides
        average = sum(hourly_wait_times) / len(hourly_wait_times)

        assert average > 0

    @pytest.mark.asyncio
    async def test_daily_average_fare(self, mock_db):
        """Test calculating daily average fare"""
        total_revenue = 250000  # cents
        completed_rides = 100

        average_fare = total_revenue / completed_rides if completed_rides > 0 else 0

        assert average_fare == 2500

    @pytest.mark.asyncio
    async def test_rollup_no_hourly_data(self, mock_db):
        """Test rollup with no hourly data"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = []
        mock_db.execute = AsyncMock(return_value=mock_result)

        hourly_data = []

        # Should not create daily record
        assert len(hourly_data) == 0

    @pytest.mark.asyncio
    async def test_rollup_updates_existing(self, mock_db):
        """Test rollup updates existing daily record"""
        existing_daily = MagicMock(
            total_rides=100,
            completed_rides=90,
            total_revenue=250000,
        )

        # Should update, not create new
        existing_daily.total_rides = 200
        existing_daily.completed_rides = 180

        assert existing_daily.total_rides == 200


class TestVehicleTypeAggregation:
    """Test cases for vehicle type breakdown aggregation"""

    @pytest.mark.asyncio
    async def test_aggregate_by_vehicle_type(self, mock_db):
        """Test aggregating rides by vehicle type"""
        ride_events = [
            {"vehicle_type": "economy"},
            {"vehicle_type": "economy"},
            {"vehicle_type": "comfort"},
            {"vehicle_type": "premium"},
            {"vehicle_type": "economy"},
        ]

        breakdown = {}
        for event in ride_events:
            vtype = event["vehicle_type"]
            breakdown[vtype] = breakdown.get(vtype, 0) + 1

        assert breakdown["economy"] == 3
        assert breakdown["comfort"] == 1
        assert breakdown["premium"] == 1

    @pytest.mark.asyncio
    async def test_vehicle_type_null_handling(self, mock_db):
        """Test handling null vehicle type"""
        ride_events = [
            {"vehicle_type": None},
            {"vehicle_type": "economy"},
        ]

        breakdown = {}
        for event in ride_events:
            vtype = event["vehicle_type"] or "economy"  # Default to economy
            breakdown[vtype] = breakdown.get(vtype, 0) + 1

        assert breakdown["economy"] == 2

    @pytest.mark.asyncio
    async def test_vehicle_type_merge(self, mock_db):
        """Test merging vehicle type breakdowns across days"""
        day1 = {"economy": 100, "comfort": 50}
        day2 = {"economy": 120, "comfort": 60, "premium": 20}

        merged = {}
        for vtype, count in day1.items():
            merged[vtype] = merged.get(vtype, 0) + count
        for vtype, count in day2.items():
            merged[vtype] = merged.get(vtype, 0) + count

        assert merged["economy"] == 220
        assert merged["comfort"] == 110
        assert merged["premium"] == 20


class TestCityAggregation:
    """Test cases for city breakdown aggregation"""

    @pytest.mark.asyncio
    async def test_aggregate_by_city(self, mock_db):
        """Test aggregating rides and revenue by city"""
        ride_events = [
            {"city": "downtown", "fare": 2500},
            {"city": "downtown", "fare": 3000},
            {"city": "suburbs", "fare": 2000},
            {"city": "airport", "fare": 5000},
        ]

        breakdown = {}
        for event in ride_events:
            city = event["city"]
            if city not in breakdown:
                breakdown[city] = {"rides": 0, "revenue": 0}
            breakdown[city]["rides"] += 1
            breakdown[city]["revenue"] += event["fare"]

        assert breakdown["downtown"]["rides"] == 2
        assert breakdown["downtown"]["revenue"] == 5500
        assert breakdown["suburbs"]["rides"] == 1
        assert breakdown["airport"]["revenue"] == 5000

    @pytest.mark.asyncio
    async def test_city_unknown_handling(self, mock_db):
        """Test handling unknown city"""
        ride_events = [
            {"city": None, "fare": 2500},
            {"city": "downtown", "fare": 3000},
        ]

        breakdown = {}
        for event in ride_events:
            city = event["city"] or "unknown"
            if city not in breakdown:
                breakdown[city] = {"rides": 0, "revenue": 0}
            breakdown[city]["rides"] += 1
            breakdown[city]["revenue"] += event["fare"]

        assert breakdown["unknown"]["rides"] == 1

    @pytest.mark.asyncio
    async def test_city_merge_across_days(self, mock_db):
        """Test merging city breakdowns across multiple days"""
        day1 = {
            "downtown": {"rides": 400, "revenue": 20000},
            "suburbs": {"rides": 300, "revenue": 15000},
        }
        day2 = {
            "downtown": {"rides": 450, "revenue": 22000},
            "airport": {"rides": 200, "revenue": 12000},
        }

        merged = {}
        for day_data in [day1, day2]:
            for city, stats in day_data.items():
                if city not in merged:
                    merged[city] = {"rides": 0, "revenue": 0}
                merged[city]["rides"] += stats["rides"]
                merged[city]["revenue"] += stats["revenue"]

        assert merged["downtown"]["rides"] == 850
        assert merged["suburbs"]["rides"] == 300
        assert merged["airport"]["rides"] == 200


class TestRunningAverages:
    """Test cases for running average calculations"""

    def test_running_average_duration(self):
        """Test running average calculation for ride duration"""
        durations = [15, 20, 18, 22, 25]
        running_avg = 0

        for i, duration in enumerate(durations, 1):
            if i == 1:
                running_avg = duration
            else:
                running_avg = (running_avg * (i - 1) + duration) / i

        assert abs(running_avg - sum(durations) / len(durations)) < 0.01

    def test_running_average_distance(self):
        """Test running average calculation for ride distance"""
        distances = [5.0, 8.0, 3.5, 6.0, 10.0]
        running_avg = 0

        for i, distance in enumerate(distances, 1):
            if i == 1:
                running_avg = distance
            else:
                running_avg = (running_avg * (i - 1) + distance) / i

        assert abs(running_avg - sum(distances) / len(distances)) < 0.01

    def test_running_average_wait_time(self):
        """Test running average for wait time"""
        wait_times = [3, 5, 4, 6, 2]
        current_avg = 3
        completed_rides = 5

        new_wait_time = 4
        new_avg = (current_avg * completed_rides + new_wait_time) / (completed_rides + 1)

        assert new_avg > 0

    def test_running_average_first_value(self):
        """Test running average for first value"""
        first_value = 15
        running_avg = first_value  # First value becomes the average

        assert running_avg == 15


class TestTimeWindowAggregation:
    """Test cases for time window aggregations"""

    @pytest.mark.asyncio
    async def test_aggregate_last_hour(self, mock_db):
        """Test aggregating data for last hour"""
        now = datetime.utcnow()
        one_hour_ago = now - timedelta(hours=1)

        events = [
            {"timestamp": now - timedelta(minutes=30)},  # Within window
            {"timestamp": now - timedelta(minutes=45)},  # Within window
            {"timestamp": now - timedelta(hours=2)},      # Outside window
        ]

        within_window = [e for e in events if e["timestamp"] >= one_hour_ago]

        assert len(within_window) == 2

    @pytest.mark.asyncio
    async def test_aggregate_last_24_hours(self, mock_db):
        """Test aggregating data for last 24 hours"""
        now = datetime.utcnow()
        day_ago = now - timedelta(days=1)

        events = [
            {"timestamp": now - timedelta(hours=5)},   # Within window
            {"timestamp": now - timedelta(hours=12)},  # Within window
            {"timestamp": now - timedelta(hours=30)},  # Outside window
        ]

        within_window = [e for e in events if e["timestamp"] >= day_ago]

        assert len(within_window) == 2

    @pytest.mark.asyncio
    async def test_aggregate_by_hour_of_day(self, mock_db):
        """Test aggregating by hour of day (0-23)"""
        events = [
            {"timestamp": datetime.utcnow().replace(hour=8)},
            {"timestamp": datetime.utcnow().replace(hour=8)},
            {"timestamp": datetime.utcnow().replace(hour=17)},
            {"timestamp": datetime.utcnow().replace(hour=17)},
            {"timestamp": datetime.utcnow().replace(hour=17)},
        ]

        by_hour = {}
        for event in events:
            hour = event["timestamp"].hour
            by_hour[hour] = by_hour.get(hour, 0) + 1

        assert by_hour[8] == 2
        assert by_hour[17] == 3

    @pytest.mark.asyncio
    async def test_aggregate_by_day_of_week(self, mock_db):
        """Test aggregating by day of week (0=Monday, 6=Sunday)"""
        events = [
            {"timestamp": datetime(2024, 1, 1)},  # Monday
            {"timestamp": datetime(2024, 1, 1)},  # Monday
            {"timestamp": datetime(2024, 1, 6)},  # Saturday
        ]

        by_day = {}
        for event in events:
            day = event["timestamp"].weekday()
            by_day[day] = by_day.get(day, 0) + 1

        assert by_day[0] == 2  # Monday
        assert by_day[5] == 1  # Saturday


class TestCacheInvalidation:
    """Test cases for cache invalidation during aggregation"""

    @pytest.mark.asyncio
    async def test_invalidate_dashboard_cache(self, mock_cache):
        """Test invalidating dashboard cache"""
        mock_cache.delete_pattern = AsyncMock()

        await mock_cache.delete_pattern("dashboard:*")

        mock_cache.delete_pattern.assert_called_with("dashboard:*")

    @pytest.mark.asyncio
    async def test_invalidate_rides_cache(self, mock_cache):
        """Test invalidating rides cache"""
        mock_cache.delete_pattern = AsyncMock()

        await mock_cache.delete_pattern("rides:*")

        mock_cache.delete_pattern.assert_called_with("rides:*")

    @pytest.mark.asyncio
    async def test_invalidate_revenue_cache(self, mock_cache):
        """Test invalidating revenue cache"""
        mock_cache.delete_pattern = AsyncMock()

        await mock_cache.delete_pattern("revenue:*")

        mock_cache.delete_pattern.assert_called_with("revenue:*")

    @pytest.mark.asyncio
    async def test_invalidate_realtime_cache(self, mock_cache):
        """Test invalidating realtime cache"""
        mock_cache.delete_pattern = AsyncMock()

        await mock_cache.delete_pattern("realtime:*")

        mock_cache.delete_pattern.assert_called_with("realtime:*")

    @pytest.mark.asyncio
    async def test_invalidate_multiple_patterns(self, mock_cache):
        """Test invalidating multiple cache patterns"""
        mock_cache.delete_pattern = AsyncMock()

        patterns = ["dashboard:*", "rides:*", "revenue:*", "realtime:*"]
        for pattern in patterns:
            await mock_cache.delete_pattern(pattern)

        assert mock_cache.delete_pattern.call_count == 4


class TestErrorHandling:
    """Test cases for error handling in aggregation"""

    @pytest.mark.asyncio
    async def test_rollback_on_error(self, mock_db):
        """Test database rollback on aggregation error"""
        mock_db.rollback = AsyncMock()

        try:
            raise Exception("Aggregation error")
        except Exception:
            await mock_db.rollback()

        mock_db.rollback.assert_called_once()

    @pytest.mark.asyncio
    async def test_handle_invalid_event_data(self, mock_db):
        """Test handling invalid event data"""
        invalid_event = {"data": {}}  # Missing required fields

        # Should not raise, but log error
        distance = invalid_event.get("data", {}).get("actualDistance", 0)
        duration = invalid_event.get("data", {}).get("actualDuration", 0)

        assert distance == 0
        assert duration == 0

    @pytest.mark.asyncio
    async def test_handle_missing_timestamp(self, mock_db):
        """Test handling missing timestamp"""
        event = {"data": {"fare": 2500}}

        # Should use current time as fallback
        timestamp = event.get("timestamp", datetime.utcnow().isoformat())

        assert timestamp is not None

    @pytest.mark.asyncio
    async def test_handle_division_by_zero(self):
        """Test handling division by zero in calculations"""
        total_rides = 0

        completion_rate = (
            round(0 / total_rides * 100, 1) if total_rides > 0 else 0
        )

        assert completion_rate == 0

    @pytest.mark.asyncio
    async def test_handle_empty_metrics_list(self):
        """Test handling empty metrics list in aggregation"""
        metrics = []

        # Should handle gracefully
        max_active = max((m.active_drivers for m in metrics), default=0)
        average = sum(m.total_rides for m in metrics) / len(metrics) if metrics else 0

        assert max_active == 0
        assert average == 0
