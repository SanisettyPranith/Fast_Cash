#!/usr/bin/env bash
set -euo pipefail

# Pull latest code from Git, run Django migrations/collectstatic,
# rebuild React frontend, publish static files, and restart Gunicorn.

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="${APP_DIR}/fast-cash-frontend"
VENV_DIR="${APP_DIR}/venv"
WEB_ROOT="/var/www/fastcash"
BRANCH="${BRANCH:-main}"

echo "==> [1/5] Pulling latest changes from origin/${BRANCH}..."
cd "$APP_DIR"
git pull --ff-only origin "$BRANCH"

echo "==> [2/5] Updating Python dependencies & running Django migrations..."
"${VENV_DIR}/bin/pip" install -r "${APP_DIR}/requirements.txt"
"${VENV_DIR}/bin/python" "${APP_DIR}/manage.py" migrate --noinput
"${VENV_DIR}/bin/python" "${APP_DIR}/manage.py" collectstatic --noinput

echo "==> [3/5] Building React frontend..."
cd "$FRONTEND_DIR"
if [[ -f "${FRONTEND_DIR}/package-lock.json" ]]; then
  npm ci
else
  npm install
fi
env REACT_APP_API_URL=/api/ npm run build

echo "==> [4/5] Publishing build & staticfiles to ${WEB_ROOT}..."
mkdir -p "${WEB_ROOT}/build" "${WEB_ROOT}/staticfiles"
rm -rf "${WEB_ROOT}/build/"* "${WEB_ROOT}/staticfiles/"*
cp -a "${FRONTEND_DIR}/build/." "${WEB_ROOT}/build/"
cp -a "${APP_DIR}/staticfiles/." "${WEB_ROOT}/staticfiles/"
chown -R root:www-data "${WEB_ROOT}"
chmod -R a+rX "${WEB_ROOT}"

echo "==> [5/5] Restarting fastcash service..."
systemctl restart fastcash.service
systemctl reload nginx

echo "Update complete."
