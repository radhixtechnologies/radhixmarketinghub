# Radhix Marketing Hub — Implementation Roadmap & Architecture Checklist

## 1. Repository Inspection Findings

- **Existing State:** Greenfield repository at `D:\React\Radhix Marketing Hub` (previously empty; Git initialized in Phase 1).
- **Available Local Tooling:**
  - Node.js `v25.2.1`, npm `11.6.2`, Git `2.51.2`.
  - PostgreSQL `18` installed (`C:\Program Files\PostgreSQL\18\bin\psql.exe`).
  - `pnpm`, `docker`, and `redis-server` are not installed globally on PATH on this Windows workstation.
- **Missing Configuration / Credentials:**
  - `.env` does not exist yet (template created at `.env.example`; real DB password, JWT secrets, 32-byte AES-256-GCM `ENCRYPTION_KEY`, and Redis connection must be configured locally).
  - Meta WhatsApp Business Cloud API credentials (`META_APP_ID`, `META_APP_SECRET`, `META_WABA_ID`, `META_PHONE_NUMBER_ID`, `META_ACCESS_TOKEN`, `META_WEBHOOK_VERIFY_TOKEN`) are intentionally absent and must remain `NOT CONFIGURED` until provided by Admin.
  - Amazon SES v2 credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, verified sender identity, configuration set, SNS topic) are intentionally absent and must remain `NOT CONFIGURED` until provided by Admin.

## 2. Architectural Decisions & Risk Mitigations

1. **Modular Monolith + Split Worker Process:**
   - Single NestJS codebase (`apps/backend`) with two runtime entrypoints: `main.ts` (REST API, Swagger, Socket.IO gateway) and `worker.ts` (BullMQ consumers, Transactional Outbox dispatcher, Campaign Scheduler). Prevents duplicate scheduled execution across HTTP replicas while keeping deployment simple via PM2/systemd.
2. **PostgreSQL Transactional Outbox & Idempotent Recipient Reservation:**
   - Every campaign dispatch creates `CampaignRecipient` rows with a unique `(campaignId, contactId)` constraint and deterministic `idempotencyKey`, paired with `OutboxEvent` records in the same Prisma transaction.
   - BullMQ jobs use `jobId = idempotencyKey`, and workers perform an atomic conditional state transition + campaign status check before calling Meta/SES so pause/cancel halts unsent recipients and retries never double-send.
3. **Strict Multi-Channel Consent & Suppression Isolation:**
   - WhatsApp consent and Email consent are tracked independently in `ContactConsent` (`channel = WHATSAPP | EMAIL`).
   - `SuppressionEntry` blocks hard bounces, complaints, and opt-outs across both audience estimation and worker-level dispatch verification; suppressed entries are never automatically reactivated.
4. **Out-of-Order & Duplicate Webhook Protection:**
   - `WebhookEvent` deduplicates raw provider events via unique `(provider, externalEventId)` and stores raw payloads securely for async queue processing.
   - Status transitions enforce monotonic progression (`QUEUED -> SUBMITTED -> SENT -> DELIVERED -> READ`) so late `sent` callbacks cannot downgrade a `delivered`/`read` state.
5. **WhatsApp 24-Hour Customer Service Window:**
   - `WhatsAppConversation.lastInboundAt` is enforced server-side: free-form replies are permitted only inside the 24-hour service window; outside that window, only approved WhatsApp templates are accepted.
6. **Secret & Cookie Security:**
   - Provider secrets and 2FA TOTP secrets are encrypted at rest via AES-256-GCM (`ENCRYPTION_KEY`) and masked in all API responses.
   - Browser authentication uses HTTP-only cookies (`radhix_access_token`, rotating `radhix_refresh_token` hashed in `UserSession`) plus double-submit CSRF protection (`X-CSRF-Token`).

## 3. Phase Execution Checklist

- [x] **Phase 1 — Foundation** (Monorepo, shared packages, complete 34+ model Prisma schema, Auth/RBAC/2FA/Cookies/CSRF, Settings, Audit, Dashboard shell & Auth UI)
- [x] **Phase 2 — Contact CRM** (Contacts CRUD, Custom Fields, 11 Initial Tags, Segments, CSV/XLSX Import/Export workflow, Duplicate Detection & Merge, Consent & Suppression)
- [x] **Phase 3 — WhatsApp Marketing** (Meta Cloud API Config & Connection Test, Template Sync, Campaigns & Estimator, BullMQ Worker, Webhooks, Message Logs, Real-time Socket.IO Inbox)
- [x] **Phase 4 — Email Marketing** (Amazon SES v2 Config & Quota Check, Visual Drag-and-Drop Email Builder, 10 Ready Templates, Campaigns, SNS Event Tracking, Unsubscribe & Suppression)
- [x] **Phase 5 — Unified Campaign Manager & Scheduler** (Unified Workflow, Approvals with Audit Snapshot, Scheduler with `Asia/Kolkata`, Pause/Resume/Cancel, Expenditure Tracking)
- [x] **Phase 6 — Automation & Team Management** (Rule Builder, Loop Protection, Triggers/Conditions/Actions, Follow-up Tasks, Team CRUD, Role Permissions Matrix, Notifications)
- [x] **Phase 7 — Analytics & Reporting** (Real PostgreSQL KPIs & Recharts Visualizations, WhatsApp/Email/Employee/Cost Reports, UTM Attribution, CSV/XLSX/PDF Exports)
- [x] **Phase 8 — Finalization & Deployment** (Security Audit, Automated Tests, Responsive Verification, Dockerfiles, Nginx, PM2/systemd, PostgreSQL Backup/Restore Scripts, Setup & API Docs)
