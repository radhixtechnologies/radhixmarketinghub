# Radhix Marketing Hub

> **Tagline:** The Next Technology Frontier  
> **Organization:** Radhix Technologies (Pvt Ltd) — Internal Marketing Automation Platform

Radhix Marketing Hub is a modular monolith internal marketing automation platform designed for Radhix Technologies' Admin, Marketing, and Sales teams to manage contacts, consent, WhatsApp Business Cloud API campaigns & inbox, Amazon SES email campaigns & drag-and-drop templates, automated follow-ups, team permissions, and campaign analytics.

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui components, React Router, TanStack Query, Zustand, React Hook Form, Zod, Recharts, Lucide Icons, Socket.IO Client
- **Backend:** Node.js, NestJS, TypeScript, Prisma ORM, Swagger/OpenAPI, Socket.IO
- **Database & Queues:** PostgreSQL, Redis, BullMQ (separate worker process + transactional outbox)
- **Integrations:** Official Meta WhatsApp Business Cloud API + Webhooks, Amazon SES API v2 (AWS SDK v3) + SNS event notifications

## Monorepo Structure

```
radhix-marketing-hub/
├── apps/
│   ├── frontend/          # React + Vite admin application
│   └── backend/           # NestJS REST API, Socket.IO gateway, and BullMQ worker process
├── packages/
│   ├── shared-types/      # Shared TypeScript enums, permission keys, API response types
│   └── validation/        # Shared Zod schemas
├── infrastructure/        # Nginx, PM2/systemd, automated PostgreSQL backup scripts
├── docs/                  # Architecture roadmap, setup guide, API notes, deployment docs
└── docker/                # Production & development container definitions
```

## Quick Start (Development)

1. Copy `.env.example` to `.env` and populate secrets (`ENCRYPTION_KEY`, JWT secrets, PostgreSQL & Redis URLs).
2. Install dependencies: `npm install`
3. Generate Prisma client and run migrations: `npm run prisma:generate && npm run prisma:migrate`
4. Seed roles, permissions, default settings, and initial Super Admin: `npm run prisma:seed`
5. Start development servers:
   - API + Frontend: `npm run dev`
   - Background Queue Worker: `npm run dev:worker`
