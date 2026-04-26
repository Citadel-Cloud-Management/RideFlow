# Analytics Service

Analytics and reporting service for the RideFlow ride-hailing platform. This service provides comprehensive data analytics, business intelligence, and reporting capabilities using real-time and historical data.

## Tech Stack

- **Runtime**: Python 3.11+
- **Framework**: FastAPI
- **Server**: Uvicorn (ASGI)
- **Database**: PostgreSQL (asyncpg + SQLAlchemy)
- **Cache**: Redis
- **Message Queue**: Apache Kafka (aiokafka)
- **Data Processing**: Pandas, NumPy
- **Validation**: Pydantic
- **Monitoring**: Prometheus

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `8000` |
| `HOST` | Service host | `0.0.0.0` |
| `DEBUG` | Debug mode | `false` |
| `DATABASE_URL` | PostgreSQL connection string | - |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `KAFKA_BROKERS` | Comma-separated Kafka broker addresses | `localhost:9092` |
| `ALLOWED_ORIGINS` | Allowed CORS origins | `*` |
| `JWT_SECRET` | JWT signing secret | - |

## Getting Started

### Prerequisites

- Python 3.11+
- PostgreSQL
- Redis
- Kafka (optional, for event streaming)

### Installation

```bash
# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Run database migrations
alembic upgrade head

# Start development server
uvicorn app.main:app --reload
```

### Production

```bash
# Start production server
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Docker

```bash
docker build -t analytics-service .
docker run -p 8000:8000 analytics-service
```

## API Endpoints

Base path: `/api/v1`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `GET` | `/docs` | OpenAPI documentation (Swagger) |
| `GET` | `/redoc` | ReDoc documentation |
| `GET` | `/analytics/rides` | Get ride analytics |
| `GET` | `/analytics/drivers` | Get driver performance analytics |
| `GET` | `/analytics/revenue` | Get revenue analytics |
| `GET` | `/analytics/dashboard` | Get dashboard metrics |
| `POST` | `/reports/generate` | Generate custom reports |

## Scripts

| Command | Description |
|---------|-------------|
| `uvicorn app.main:app --reload` | Start development server |
| `pytest` | Run tests |
| `pytest --cov` | Run tests with coverage |
| `alembic upgrade head` | Run database migrations |
| `alembic revision --autogenerate -m "message"` | Create new migration |
