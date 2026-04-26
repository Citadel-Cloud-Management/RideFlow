from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, Dict, Any, List
from enum import Enum


class PeriodType(str, Enum):
    HOUR = "hour"
    DAY = "day"
    WEEK = "week"
    MONTH = "month"


class DateRangeRequest(BaseModel):
    start_date: Optional[datetime] = Field(None, description="Start date for analytics")
    end_date: Optional[datetime] = Field(None, description="End date for analytics")


class PeriodResponse(BaseModel):
    start: datetime
    end: datetime


class MetricValue(BaseModel):
    value: float
    change_percentage: Optional[float] = None
    previous_value: Optional[float] = None
