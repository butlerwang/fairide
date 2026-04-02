# Local Development with Docker

## Prerequisites
- Docker Desktop
- Bun 1.3.11+

## Start local Supabase stack

```bash
cp docker/.env.example docker/.env
docker compose -f docker/docker-compose.yml up -d
```

This starts:
- PostgreSQL (port 5432) with PostGIS
- Supabase Studio (port 3001) — visual DB browser
- Kong API Gateway (port 8000)
- GoTrue Auth (phone OTP with auto-confirm for testing)
- Supabase Realtime
- Storage

## Run migrations

```bash
bunx supabase db push
```

## Connect your app

Copy these to `.env.local`:
```
NEXT_PUBLIC_SUPABASE_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY from docker/.env>
SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY from docker/.env>
```

## Stop

```bash
docker compose -f docker/docker-compose.yml down
```
