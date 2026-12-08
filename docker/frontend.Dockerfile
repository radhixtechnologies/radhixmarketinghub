FROM node:22-alpine AS builder
WORKDIR /app

ARG VITE_API_BASE_URL=/api/v1
ARG VITE_SOCKET_URL=
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_SOCKET_URL=$VITE_SOCKET_URL

COPY package.json package-lock.json* ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/validation/package.json packages/validation/
COPY apps/frontend/package.json apps/frontend/

RUN npm ci --workspace=@radhix/shared-types --workspace=@radhix/validation --workspace=@radhix/frontend

COPY packages/ packages/
COPY apps/frontend/ apps/frontend/

RUN npm run build --workspace=@radhix/shared-types \
 && npm run build --workspace=@radhix/validation \
 && npm run build --workspace=@radhix/frontend

FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/frontend/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
