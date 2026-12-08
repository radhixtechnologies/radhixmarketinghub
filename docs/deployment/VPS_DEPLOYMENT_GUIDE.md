# Radhix Marketing Hub — Ubuntu VPS Production Deployment Guide

## 1. Server Requirements

- **OS:** Ubuntu 24.04 LTS (VPS / VM — do not use shared hosting; persistent BullMQ workers and Redis are required)
- **Specs (20,000+ sends/month baseline):** 2 vCPU, 4 GB RAM, 40 GB SSD
- **Domain:** DNS A record pointing `marketing.radhix.com` to VPS public IP

## 2. Provision System Services (Node.js, PostgreSQL, Redis, Nginx)

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs postgresql postgresql-contrib redis-server nginx certbot python3-certbot-nginx build-essential
sudo npm install -g pm2
```

Configure Redis persistence (`appendonly yes` in `/etc/redis/redis.conf`) and restart Redis:
```bash
sudo systemctl enable --now redis-server
```

Create dedicated PostgreSQL database and user:
```bash
sudo -u postgres psql -c "CREATE USER radhix_user WITH PASSWORD 'STRONG_RANDOM_DB_PASSWORD';"
sudo -u postgres psql -c "CREATE DATABASE radhix_marketing_hub OWNER radhix_user;"
```

## 3. Deploy Application Code

```bash
sudo mkdir -p /opt/radhix-marketing-hub /var/www/radhix-marketing-hub/frontend /var/log/radhix-marketing-hub /var/backups/radhix-marketing-hub
sudo chown -R $USER:$USER /opt/radhix-marketing-hub /var/www/radhix-marketing-hub /var/log/radhix-marketing-hub /var/backups/radhix-marketing-hub

cd /opt/radhix-marketing-hub
# Clone or upload repository here, then create production .env (chmod 600)
cp .env.example .env
chmod 600 .env
```

Set production values in `.env`:
- `NODE_ENV=production`
- `APP_URL=https://marketing.radhix.com`
- `API_URL=https://marketing.radhix.com`
- `COOKIE_DOMAIN=marketing.radhix.com`
- `COOKIE_SECURE=true`
- Strong 64-char hex keys for `ENCRYPTION_KEY`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET`
- Set `ENABLE_LIVE_DISPATCH=true` and `TEST_SANDBOX_MODE=false` only after verifying provider credentials & SES Production Access.

Build & migrate:
```bash
npm ci
npm run build
npm run prisma:generate
npm exec --workspace=@radhix/backend -- prisma migrate deploy
npm run prisma:seed

cp -r apps/frontend/dist/* /var/www/radhix-marketing-hub/frontend/
```

## 4. Start Persistent Processes (PM2 or systemd)

Using PM2 (`infrastructure/deployment/ecosystem.config.js`):
```bash
pm2 start infrastructure/deployment/ecosystem.config.js
pm2 save
pm2 startup
```

Or using systemd units (`infrastructure/deployment/radhix-api.service` and `radhix-worker.service`).

## 5. Configure Nginx & HTTPS (Let's Encrypt)

```bash
sudo cp infrastructure/nginx/radhix-marketing-hub.conf /etc/nginx/sites-available/radhix-marketing-hub
sudo ln -s /etc/nginx/sites-available/radhix-marketing-hub /etc/nginx/sites-enabled/
sudo nginx -t
sudo certbot --nginx -d marketing.radhix.com
sudo systemctl reload nginx
```

Verify health endpoint:
```bash
curl -fsS https://marketing.radhix.com/api/v1/health
```

## 6. Automated PostgreSQL Backups & Restore Verification

Install daily cron job (`02:00 AM IST` / server time):
```bash
chmod +x /opt/radhix-marketing-hub/infrastructure/backup/*.sh
(crontab -l 2>/dev/null; echo "0 2 * * * /opt/radhix-marketing-hub/infrastructure/backup/backup-postgres.sh >> /var/log/radhix-marketing-hub/backup.log 2>&1") | crontab -
```

Test backup and restoration on a staging database before go-live:
```bash
/opt/radhix-marketing-hub/infrastructure/backup/backup-postgres.sh
/opt/radhix-marketing-hub/infrastructure/backup/restore-postgres.sh /var/backups/radhix-marketing-hub/radhix_hub_YYYYMMDD_HHMMSS.dump
```
