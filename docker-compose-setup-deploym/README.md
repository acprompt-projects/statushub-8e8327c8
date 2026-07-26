# StatusHub — Docker Compose Deployment

This directory contains the Docker Compose orchestration for the StatusHub
platform: a unified status page and incident management service.

## Services

| Service    | Container            | Port | Description                          |
|------------|----------------------|------|--------------------------------------|
| db         | statushub-db         | 5432 | PostgreSQL 16 database               |
| api        | statushub-api        | 4000 | Backend API (Node.js)                |
| frontend   | statushub-frontend   | 3000 | Public-facing dashboard (Next.js)    |

## Prerequisites

- Docker 24+
- Docker Compose v2.20+
- A copy of the `api/` and `frontend/` source directories (siblings of this folder)

## Quickstart

```bash
# 1. Configure environment variables
cp .env.example .env
# Edit .env and set JWT_SECRET, POSTGRES_PASSWORD, SMTP_*, etc.

# 2. Build and start all services
docker compose up -d --build

# 3. Verify services are running
docker compose ps

# 4. View logs
docker compose logs -f api
```

Once running:

- Frontend dashboard: http://localhost:3000
- API health check:   http://localhost:4000/health
- Database:           localhost:5432

## Environment Variables

See `.env.example` for the full list. Critical variables:

| Variable             | Default                  | Purpose                              |
|----------------------|--------------------------|--------------------------------------|
| POSTGRES_PASSWORD    | (none — must set)        | Database password                    |
| JWT_SECRET           | change-me-in-production  | Signs authentication tokens          |
| CORS_ORIGIN          | http://localhost:3000    | Allowed origin for API requests      |
| NEXT_PUBLIC_API_URL  | http://localhost:4000    | API URL exposed to the browser       |
| SMTP_HOST / SMTP_*   | (empty)                  | Outbound email for notifications     |
| FROM_EMAIL           | noreply@statushub.local  | Sender address for notification mail |

## Common Commands

```bash
# Stop services (keeps data volume)
docker compose down

# Stop and remove the database volume (DESTRUCTIVE)
docker compose down -v

# Rebuild a single service after code changes
docker compose up -d --build api

# Open a shell in the API container
docker compose exec api sh

# Connect to the database
docker compose exec db psql -U statushub -d statushub
```

## Production Notes

1. **Never use defaults in production.** Generate a strong `JWT_SECRET` and a
   unique `POSTGRES_PASSWORD`.
2. Place a reverse proxy (Nginx, Caddy, Cloudflare) in front of the frontend
   and API to terminate TLS.
3. Set `CORS_ORIGIN` and `NEXT_PUBLIC_API_URL` to your public domain(s).
4. Back up the `db_data` volume on a regular schedule.
5. Configure SMTP credentials so subscriber notifications can be delivered.

## Troubleshooting

- **API won't start / DB connection refused:** ensure the `db` healthcheck
  passes (`docker compose ps`). The API waits for a healthy DB before starting.
- **Frontend can't reach API:** confirm `NEXT_PUBLIC_API_URL` is reachable from
  the user's browser (not just from inside Docker).
- **Port already in use:** change `FRONTEND_PORT`, `API_PORT`, or
  `POSTGRES_PORT` in `.env` to free ports on the host.

## Project Layout

```
statushub/
├── api/                       # Backend source (Dockerfile expected)
├── frontend/                  # Frontend source (Dockerfile expected)
└── docker-compose-setup-deploym/
    ├── docker-compose.yml
    ├── .env.example
    └── README.md
```