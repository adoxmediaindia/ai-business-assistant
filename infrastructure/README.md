# Infrastructure Services

This directory contains containerization and local infrastructure manifests for the **AI Business Assistant** monorepo.

## Services

- **PostgreSQL 16**: Optional local fallback database matching Supabase's PostgreSQL core.
- **Redis 7**: Caching and background job queue broker for asynchronous AI tasks (e.g. WhatsApp webhooks).

## Usage

To spin up local development infrastructure using Docker:

```bash
docker-compose up -d
```

> **Note**: For cloud-native development with Supabase, set `DATABASE_URL` and `DIRECT_URL` in `apps/api/.env` pointing to your Supabase project instead of running local Docker containers.
