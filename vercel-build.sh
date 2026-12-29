set -eu
npm run build
if [ "${VERCEL_ENV:-}" = production ] && [ -n "${DATABASE_URL:-}" ]; then
  cd backend
  DATABASE_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}" ../node_modules/.bin/prisma migrate deploy
  ../node_modules/.bin/tsx prisma/seed.ts --templates-only
fi
