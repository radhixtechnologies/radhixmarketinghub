FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/validation/package.json packages/validation/
COPY apps/backend/package.json apps/backend/

RUN npm ci --workspace=@radhix/shared-types --workspace=@radhix/validation --workspace=@radhix/backend

COPY packages/ packages/
COPY apps/backend/ apps/backend/

RUN npm run build --workspace=@radhix/shared-types \
 && npm run build --workspace=@radhix/validation \
 && npm run prisma:generate --workspace=@radhix/backend \
 && npm run build --workspace=@radhix/backend

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S radhix && adduser -S radhix -G radhix

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared-types/package.json ./packages/shared-types/
COPY --from=builder /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=builder /app/packages/validation/package.json ./packages/validation/
COPY --from=builder /app/packages/validation/dist ./packages/validation/dist
COPY --from=builder /app/apps/backend/package.json ./apps/backend/
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist
COPY --from=builder /app/apps/backend/prisma ./apps/backend/prisma
COPY --from=builder /app/apps/backend/node_modules ./apps/backend/node_modules

RUN mkdir -p /app/uploads && chown -R radhix:radhix /app
USER radhix

EXPOSE 4000
CMD ["node", "apps/backend/dist/main.js"]
