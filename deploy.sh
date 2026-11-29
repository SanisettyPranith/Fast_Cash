#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Fast Cash — Ubuntu VPS Deployment Script (Django + Gunicorn + MySQL + React + Nginx)
# Usage:
#   chmod +x deploy.sh
#   sudo DOMAIN=your-domain.com ./deploy.sh
# Or for IP-only deployment:
#   sudo ./deploy.sh
# ==============================================================================

APP_NAME="fastcash"
APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
APP_USER="${APP_USER:-${SUDO_USER:-$USER}}"
DOMAIN="${DOMAIN:-_}"

DB_NAME="${DB_NAME:-fast_cash_db}"
DB_USER="${DB_USER:-fastcash_user}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-3306}"

FRONTEND_DIR="$APP_DIR/fast-cash-frontend"
WEB_ROOT="/var/www/${APP_NAME}"
VENV_DIR="$APP_DIR/venv"
GUNICORN_SOCK="/run/${APP_NAME}/gunicorn.sock"
SYSTEMD_FILE="/etc/systemd/system/${APP_NAME}.service"
NGINX_SITE="/etc/nginx/sites-available/${APP_NAME}"
NGINX_LINK="/etc/nginx/sites-enabled/${APP_NAME}"

if [[ $EUID -ne 0 ]]; then
  echo "Please run this script with sudo: sudo ./deploy.sh"
  exit 1
fi

echo "==> [1/7] Installing Ubuntu system dependencies..."
apt-get update -y
apt-get install -y \
  python3 python3-venv python3-dev python3-pip \
  build-essential pkg-config default-libmysqlclient-dev \
  mysql-server nginx curl openssl

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 18 ]]; then
  echo "==> Installing Node.js 20 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

echo "==> [2/7] Configuring MySQL database (${DB_NAME}) & .env..."
systemctl enable --now mysql

if [[ ! -f "$APP_DIR/.env" ]]; then
  DB_PASS="${DB_PASS:-$(openssl rand -hex 16)}"
  SECRET_KEY="$(openssl rand -base64 48 | tr -d '\n')"

  mysql -u root <<MYSQL_EOF
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
MYSQL_EOF

  if [[ "$DOMAIN" == "_" ]]; then
    ALLOWED_HOSTS_VAL="*"
    CORS_ALL_VAL="True"
    CORS_ORIGINS_VAL=""
    CSRF_ORIGINS_VAL=""
  else
    ALLOWED_HOSTS_VAL="${DOMAIN},localhost,127.0.0.1"
    CORS_ALL_VAL="False"
    CORS_ORIGINS_VAL="https://${DOMAIN},http://${DOMAIN}"
    CSRF_ORIGINS_VAL="https://${DOMAIN},http://${DOMAIN}"
  fi

  cat > "$APP_DIR/.env" <<ENV_EOF
DJANGO_DEBUG=False
DJANGO_SECRET_KEY=${SECRET_KEY}
DJANGO_ALLOWED_HOSTS=${ALLOWED_HOSTS_VAL}
CORS_ALLOW_ALL_ORIGINS=${CORS_ALL_VAL}
CORS_ALLOWED_ORIGINS=${CORS_ORIGINS_VAL}
CSRF_TRUSTED_ORIGINS=${CSRF_ORIGINS_VAL}

DB_NAME=${DB_NAME}
DB_USER=${DB_USER}
DB_PASSWORD=${DB_PASS}
DB_HOST=${DB_HOST}
DB_PORT=${DB_PORT}
ENV_EOF
  chown "$APP_USER:$APP_USER" "$APP_DIR/.env"
  chmod 600 "$APP_DIR/.env"
  echo "Created $APP_DIR/.env with fresh MySQL credentials."
else
  echo "Existing $APP_DIR/.env found; keeping current environment configuration."
fi

echo "==> [3/7] Setting up Python virtualenv & installing backend requirements..."
if [[ ! -d "$VENV_DIR" ]]; then
  sudo -u "$APP_USER" python3 -m venv "$VENV_DIR"
fi
sudo -u "$APP_USER" "$VENV_DIR/bin/pip" install --upgrade pip
sudo -u "$APP_USER" "$VENV_DIR/bin/pip" install -r "$APP_DIR/requirements.txt"

echo "==> [4/7] Running Django database migrations & collectstatic..."
sudo -u "$APP_USER" "$VENV_DIR/bin/python" "$APP_DIR/manage.py" migrate --noinput
sudo -u "$APP_USER" "$VENV_DIR/bin/python" "$APP_DIR/manage.py" collectstatic --noinput

echo "==> [5/7] Building React frontend (fast-cash-frontend)..."
cd "$FRONTEND_DIR"
if [[ -f "$FRONTEND_DIR/package-lock.json" ]]; then
  sudo -u "$APP_USER" npm ci
else
  sudo -u "$APP_USER" npm install
fi
sudo -u "$APP_USER" env REACT_APP_API_URL=/api/ npm run build
cd "$APP_DIR"

echo "==> [6/7] Configuring Gunicorn systemd service..."
cat > "$SYSTEMD_FILE" <<SERVICE_EOF
[Unit]
Description=Fast Cash Gunicorn Daemon
After=network.target mysql.service

[Service]
User=${APP_USER}
Group=www-data
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
RuntimeDirectory=${APP_NAME}
RuntimeDirectoryMode=0755
ExecStart=${VENV_DIR}/bin/gunicorn \\
  --access-logfile - \\
  --error-logfile - \\
  --workers 3 \\
  --umask 007 \\
  --bind unix:${GUNICORN_SOCK} \\
  fastcash_backend.wsgi:application
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
SERVICE_EOF

systemctl daemon-reload
systemctl enable "${APP_NAME}.service"
systemctl restart "${APP_NAME}.service"

echo "==> [7/7] Configuring Nginx reverse proxy & static React build..."
mkdir -p "${WEB_ROOT}/build" "${WEB_ROOT}/staticfiles"
rm -rf "${WEB_ROOT}/build/"* "${WEB_ROOT}/staticfiles/"*
cp -a "${FRONTEND_DIR}/build/." "${WEB_ROOT}/build/"
cp -a "${APP_DIR}/staticfiles/." "${WEB_ROOT}/staticfiles/"
chown -R root:www-data "${WEB_ROOT}"
chmod -R a+rX "${WEB_ROOT}"

if [[ "$DOMAIN" == "_" ]]; then
  LISTEN_DIRECTIVE="80 default_server"
else
  LISTEN_DIRECTIVE="80"
fi

{
  if [[ "$DOMAIN" != "_" ]]; then
    cat <<NGINX_REDIRECT
server {
    listen 80 default_server;
    server_name _;
    return 301 http://${DOMAIN}\$request_uri;
}

NGINX_REDIRECT
  fi
  cat <<NGINX_EOF
server {
    listen ${LISTEN_DIRECTIVE};
    server_name ${DOMAIN};

    client_max_body_size 25M;

    root ${WEB_ROOT}/build;
    index index.html;

    location /static/ {
        root ${WEB_ROOT}/build;
        try_files \$uri @django_static;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location @django_static {
        rewrite ^/static/(.*)\$ /\$1 break;
        root ${WEB_ROOT}/staticfiles;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location /api/ {
        include proxy_params;
        proxy_pass http://unix:${GUNICORN_SOCK};
    }

    location /media/ {
        alias ${APP_DIR}/media/;
        expires 7d;
        add_header Cache-Control "public";
    }

    location /admin/ {
        include proxy_params;
        proxy_pass http://unix:${GUNICORN_SOCK};
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
NGINX_EOF
} > "$NGINX_SITE"

ln -sf "$NGINX_SITE" "$NGINX_LINK"
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl restart nginx

echo ""
echo "=================================================================="
echo " Fast Cash deployed successfully!"
echo "------------------------------------------------------------------"
if [[ "$DOMAIN" == "_" ]]; then
  SERVER_IP="$(hostname -I | awk '{print $1}')"
  echo " App URL:   http://${SERVER_IP}/"
  echo " API URL:   http://${SERVER_IP}/api/"
else
  echo " App URL:   http://${DOMAIN}/"
  echo " API URL:   http://${DOMAIN}/api/"
  echo ""
  echo " To enable free HTTPS (SSL), run:"
  echo "   sudo apt-get install -y certbot python3-certbot-nginx"
  echo "   sudo certbot --nginx -d ${DOMAIN}"
fi
echo ""
echo " Service status: sudo systemctl status ${APP_NAME}"
echo " Service logs:   sudo journalctl -u ${APP_NAME} -f"
echo "=================================================================="
