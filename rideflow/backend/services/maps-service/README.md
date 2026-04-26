# Maps Service

Multi-provider maps abstraction service for RideFlow. This service provides a unified interface for geocoding, routing, distance calculations, and ETA estimations across multiple map providers (Google Maps, OpenStreetMap, Mapbox, HERE).

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Cache**: Redis (ioredis)
- **Rate Limiting**: express-rate-limit with Redis store
- **HTTP Client**: Axios
- **Geospatial**: geolib
- **Maps**: @googlemaps/google-maps-services-js
- **Validation**: Zod
- **Logging**: Pino

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `3018` |
| `NODE_ENV` | Environment (development/production) | `development` |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `GOOGLE_MAPS_API_KEY` | Google Maps API key | - |
| `MAPBOX_ACCESS_TOKEN` | Mapbox access token | - |
| `HERE_API_KEY` | HERE Maps API key | - |
| `DEFAULT_PROVIDER` | Default maps provider | `google` |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window in ms | `60000` |
| `RATE_LIMIT_MAX_REQUESTS` | Max requests per window | `100` |

## Getting Started

### Prerequisites

- Node.js 18+
- Redis
- At least one maps provider API key

### Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

### Production

```bash
# Build the application
npm run build

# Start production server
npm start
```

## API Endpoints

Base path: `/maps`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check with provider status |
| `POST` | `/geocode` | Convert address to coordinates |
| `POST` | `/reverse-geocode` | Convert coordinates to address |
| `POST` | `/route` | Calculate route between points |
| `POST` | `/distance` | Calculate distance between points |
| `POST` | `/eta` | Get estimated time of arrival |
| `POST` | `/directions` | Get turn-by-turn directions |
| `POST` | `/places/search` | Search for places |
| `GET` | `/places/:placeId` | Get place details |
| `POST` | `/places/autocomplete` | Get place autocomplete suggestions |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
