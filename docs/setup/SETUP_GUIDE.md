# Radhix Marketing Hub — Local Setup Guide

## 1. Prerequisites

- **Node.js:** v20 LTS or newer (verified with `v25.2.1`)
- **npm:** v10+ (verified with `11.6.2`)
- **PostgreSQL:** 16 or 18 (must be running with a created database `radhix_marketing_hub`)
- **Redis:** 7+ (required for BullMQ background workers, delayed scheduling, and live queue depths; on Windows, install Memurai or run Redis inside WSL2/Docker)

## 2. Environment Configuration

Copy `.env.example` to `.env` at the repository root and configure strong unique secrets:

```bash
cp .env.example .env
```

Generate cryptographic keys using Node.js:

```bash
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('CSRF_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```

Keep `ENABLE_LIVE_DISPATCH=false` and `TEST_SANDBOX_MODE=true` during development so accidental tests never send real WhatsApp or Email messages.

## 3. Install, Migrate & Seed

```bash
npm install
npm run build --workspace=@radhix/shared-types
npm run build --workspace=@radhix/validation
npm run prisma:generate
npm exec --workspace=@radhix/backend -- prisma migrate deploy
npm run prisma:seed
```

The seed script populates:
- 4 system roles (`SUPER_ADMIN`, `MARKETING_MANAGER`, `MARKETING_EXECUTIVE`, `SALES_EXECUTIVE`) and granular permissions.
- Global `SystemSetting` (`Radhix Technologies`, `Asia/Kolkata`, `INR`, `20,000` monthly target).
- 11 default Contact Tags.
- 10 ready-made responsive Email Templates.
- Initial Super Admin user (using `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`). Rotate the initial password immediately upon first login.

## 4. Running Services

Start API + Frontend:
```bash
npm run dev
```

Start BullMQ Queue Worker + Scheduler + Outbox Sweeper in a second terminal:
```bash
npm run dev:worker
```

URLs:
- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:4000/api/v1`
- **Swagger / OpenAPI:** `http://localhost:4000/api/docs`

## 5. Configuring Meta WhatsApp & Amazon SES

Both integrations start in `NOT CONFIGURED` status until configured by a `SUPER_ADMIN`:
1. **Meta WhatsApp Cloud API (`/whatsapp/accounts`):** Provide `WABA ID`, `Phone Number ID`, `Meta App ID`, `Meta App Secret`, `System User Access Token`, and `Webhook Verify Token`, then click **Test Connection**. Configure Meta callback URL to `https://<your-domain>/api/v1/webhooks/meta/whatsapp`.
2. **Amazon SES v2 (`/email/ses`):** Provide IAM `Access Key ID`, `Secret Access Key`, `AWS Region`, `Verified Sender Email`, `Configuration Set`, and `SNS Topic ARN`, then click **Test Connection**. Subscribe your SNS Topic to `https://<your-domain>/api/v1/webhooks/ses/events`. Request SES Production Access in AWS Console before sending to unverified recipients.
