# Radhix Marketing Hub — Security Audit Report

**Audit Date:** 2026-12-07  
**Architecture:** Modular Monolith (NestJS + Prisma + PostgreSQL + Redis/BullMQ + React)

## Security Controls Verified

1. **Authentication & Session Management (`src/auth/`, `src/common/guards.ts`)**
   - Passwords hashed with `bcryptjs` (cost factor 12).
   - Access tokens (`15m` default TTL) and rotating refresh tokens (`7d` default TTL) stored exclusively in `HttpOnly`, `SameSite=Lax` cookies; refresh token hashes stored in PostgreSQL (`UserSession`) for instant revocation on logout, password reset, password change, or employee deactivation.
   - Zero authentication tokens or provider secrets stored in browser `localStorage`.
   - Failed login throttling & temporary lockout enforced against `SystemSetting`.
   - Optional RFC 6238 TOTP Two-Factor Authentication with AES-256-GCM encrypted secret storage.

2. **CSRF, XSS, Injection & Transport Protections**
   - Double-submit CSRF guard (`CsrfGuard`) validates `X-CSRF-Token` against `radhix_csrf_token` cookie on all authenticated mutating requests.
   - Global `helmet()` HTTP security headers and strict CORS origin allowlisting with `credentials: true`.
   - Rate limiting configured globally via `@nestjs/throttler` (`120 req/min`).
   - SQL Injection prevented via Prisma parameterized queries across every module.
   - Email HTML sanitized with `sanitize-html` (blocking `<script>`, inline JS handlers, `javascript:` URLs) and all user-controlled dynamic variables HTML-escaped prior to template interpolation.
   - `AllExceptionsFilter` strips stack traces, database error details, and secrets from HTTP responses.

3. **Backend RBAC & Data Access Enforcement**
   - Every protected route declares `@RequirePermissions(...)` enforced server-side by `PermissionsGuard` against PostgreSQL role-permission mappings.
   - `SALES_EXECUTIVE` role enforces row-level assignee scoping in `ContactsService` and `AutomationService.listFollowUps`.
   - All privileged actions write immutable `AuditLog` entries.

4. **API Credential & Webhook Security**
   - Meta Access Tokens, Meta App Secrets, AWS Access Key IDs, and AWS Secret Access Keys are encrypted at rest via AES-256-GCM (`CryptoService`) and masked in all API responses.
   - Meta WhatsApp webhooks verify `X-Hub-Signature-256` using `crypto.timingSafeEqual` against `req.rawBody`.
   - Amazon SES SNS `SubscriptionConfirmation` validates `https://` protocol and `.amazonaws.com` hostname before confirming.
   - Public one-click unsubscribe tokens are HMAC-SHA256 signed and verified with `crypto.timingSafeEqual`.

5. **Messaging Compliance & Safe Dispatch Guards**
   - Channel consent (`WHATSAPP` vs `EMAIL`) is strictly isolated in `ContactConsent`.
   - Suppressed contacts (`SuppressionEntry`) are blocked at both audience calculation and worker dispatch time and never auto-reactivated.
   - WhatsApp Inbox enforces Meta's 24-hour Customer Service Window server-side (`422 CUSTOMER_SERVICE_WINDOW_CLOSED`).
   - `ENABLE_LIVE_DISPATCH` defaults to `false` (sandbox/safe mode) and requires explicit `confirmProductionSend: true` before live campaign dispatch.

## Security Audit Findings & Recommendations

- **Environment Secrets Before Go-Live:** Generate unique 64-char hex secrets for `ENCRYPTION_KEY`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `CSRF_SECRET` in `.env`, set `COOKIE_SECURE=true` behind Nginx TLS, and rotate the initial Super Admin password on first sign-in.
- **Live Dependency Audit:** Run `npm audit --omit=dev` on the target deployment server after network install to verify production packages.
