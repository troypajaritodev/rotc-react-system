# MinSU-ROTC OPMS — Production Deployment Guide

## 1. Switch Database from SQLite to PostgreSQL or MySQL
For multi-user concurrency in production, update `server/prisma/schema.prisma`:

```prisma
datasource db {
  provider = "postgresql" // or "mysql"
  url      = env("DATABASE_URL")
}
```

Then run migrations and seed initial roles/campuses/criteria:
```bash
npx prisma migrate deploy
npm run db:seed
```

## 2. Environment Variables (`server/.env`)
- `PORT=4000`
- `DATABASE_URL="postgresql://user:password@host:5432/minsu_rotc_opms"`
- `JWT_SECRET="<strong-random-64-char-secret>"`
- `JWT_EXPIRES_IN="8h"`
- `CORS_ORIGIN="https://op.rotc.minsu.edu.ph,https://admin.rotc.minsu.edu.ph,https://instructor.rotc.minsu.edu.ph"`

## 3. HTTPS (SSL/TLS) Requirement
Modern browsers require **HTTPS** for:
- PWA Service Worker registration (`dist/sw.js`) & offline caching
- `MediaDevices` camera access (`QrCameraScanner`)

## 4. Client Environment Variables & Build
Before building `client/`, set optional production variables (or configure Nginx/Caddy to proxy `/api`):
- `VITE_API_URL="https://api.rotc.minsu.edu.ph"` (leave empty if `/api` is reverse-proxied on the same origin)
- `VITE_STUDENT_ORIGIN="https://op.rotc.minsu.edu.ph"` (used for the Instructor's shareable OP check-in link)

```bash
npm run build
npm --prefix server run start
```
Serve `client/dist/` behind Nginx, Caddy, or Vercel with `/api` proxied to `http://localhost:4000`.

## 5. Docker Deployment (Optional)
A multi-stage `Dockerfile` is included at the repository root for containerized API deployment:
```bash
docker build -t minsu-rotc-opms-api .
docker run -d -p 4000:4000 --env-file server/.env minsu-rotc-opms-api
```
