# File Service

RideFlow File Upload Service with S3 Presigned URLs. This service handles secure file uploads and downloads for documents, profile images, and other media assets.

## Tech Stack

- **Runtime**: Node.js >= 18.0.0
- **Framework**: Express.js
- **Language**: TypeScript
- **Storage**: AWS S3
- **Cache**: Redis (ioredis)
- **Validation**: Zod
- **Logging**: Pino
- **Security**: Helmet, JWT

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Service port | `3000` |
| `NODE_ENV` | Environment (development/production) | `development` |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `AWS_ACCESS_KEY_ID` | AWS access key | - |
| `AWS_SECRET_ACCESS_KEY` | AWS secret key | - |
| `AWS_REGION` | AWS region | `us-east-1` |
| `S3_BUCKET` | S3 bucket name | - |
| `PRESIGNED_URL_EXPIRY` | Presigned URL expiry in seconds | `3600` |
| `MAX_FILE_SIZE` | Maximum file size in bytes | `10485760` |
| `JWT_SECRET` | JWT signing secret | - |
| `CORS_ORIGINS` | Allowed CORS origins | `*` |

## Getting Started

### Prerequisites

- Node.js 18+
- Redis
- AWS S3 bucket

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

Base path: `/api/v1/files`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check endpoint |
| `GET` | `/ready` | Readiness probe |
| `GET` | `/live` | Liveness probe |
| `POST` | `/upload/presigned` | Get presigned URL for upload |
| `GET` | `/download/:fileId` | Get presigned URL for download |
| `GET` | `/:fileId/metadata` | Get file metadata |
| `DELETE` | `/:fileId` | Delete file |
| `GET` | `/user/:userId` | List user files |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development server with hot reload |
| `npm run build` | Build TypeScript to JavaScript |
| `npm start` | Start production server |
| `npm test` | Run tests with Jest |
| `npm run lint` | Run ESLint |
| `npm run type-check` | Run TypeScript type checking |
