# Radhix Marketing Hub — REST API Reference

Base URL: `/api/v1` · Interactive Swagger Docs: `/api/docs`

## Response Envelope

Success responses return:
```json
{
  "success": true,
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 },
  "timestamp": "2026-12-07T08:00:00.000Z"
}
```

Error responses strip stack traces & internal secrets:
```json
{
  "success": false,
  "error": { "code": "FORBIDDEN", "message": "..." },
  "timestamp": "2026-12-07T08:00:00.000Z",
  "path": "/api/v1/..."
}
```

## Authentication & CSRF

- Cookie-based authentication (`radhix_access_token` HttpOnly, `radhix_refresh_token` HttpOnly scoped to `/api/v1/auth`).
- Mutating endpoints require `X-CSRF-Token` header matching `radhix_csrf_token` cookie.
- Endpoints:
  - `GET /auth/csrf`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
  - `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/change-password`
  - `GET /auth/me`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`, `GET /auth/login-history`
  - `POST /auth/2fa/setup`, `POST /auth/2fa/enable`, `POST /auth/2fa/disable`

## Route Summary

- **Dashboard:** `GET /dashboard/summary`, `GET /health`
- **Contacts CRM:** `GET/POST /contacts`, `GET/PATCH/DELETE /contacts/:id`, `POST /contacts/bulk/tag`, `POST /contacts/bulk/assign`, `GET /contacts/duplicates`, `POST /contacts/merge`, `POST /contacts/:id/notes`, `POST /contacts/:id/follow-ups`, `PATCH /contacts/follow-ups/:taskId`, `GET /contacts/export`
- **Tags, Segments, Suppression, Imports:** `/tags`, `/segments`, `/contacts/suppression`, `/imports` (`POST /imports/upload`, `POST /imports/:id/preview`, `POST /imports/:id/confirm`)
- **WhatsApp:** `/whatsapp/accounts`, `/whatsapp/templates`, `/whatsapp/campaigns`, `/whatsapp/messages`, `/whatsapp/conversations`
- **Email & SES:** `/email/accounts`, `/email/templates`, `/email/campaigns`, `/email/logs`, `GET/POST /email/unsubscribe`
- **Unified Campaigns & Approvals:** `/campaigns`, `/approvals`, `/scheduled-campaigns`, `/queue/health`
- **Automation & Team:** `/automation/rules`, `/automation/logs`, `/automation/follow-ups`, `/team`, `/roles`, `/permissions`, `/audit`
- **Analytics & Settings:** `GET /analytics`, `GET /analytics/export`, `/settings`
- **Webhooks (`@Public()`, `@SkipCsrf()`):** `GET/POST /webhooks/meta/whatsapp`, `POST /webhooks/ses/events`, `GET /webhooks/events`
