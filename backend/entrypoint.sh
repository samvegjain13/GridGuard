#!/bin/bash
set -e

# 1. Generate JWT secret if not provided (dev/demo only)
if [ -z "$JWT_SECRET_KEY" ]; then
    if [ "$GRIDGUARD_ENV" = "demo" ] || [ "$GRIDGUARD_ENV" = "development" ]; then
        export JWT_SECRET_KEY=$(python -c "import secrets; print(secrets.token_urlsafe(64))")
        echo "WARNING: JWT_SECRET_KEY not set. Auto-generated for $GRIDGUARD_ENV environment."
    else
        echo "ERROR: JWT_SECRET_KEY must be set in production."
        exit 1
    fi
fi

# 2. Ensure WAL and data directories exist
mkdir -p /app/data/simulator_wal /app/data/ml_models

# 3. Wait for DB if using postgresql
if [[ "$DATABASE_URL" == *"postgres"* ]]; then
    python -c "
import asyncio, asyncpg, os, time
async def wait():
    clean_url = os.environ['DATABASE_URL'].replace('+asyncpg', '')
    for i in range(30):
        try:
            conn = await asyncpg.connect(clean_url)
            await conn.close()
            print('PostgreSQL connection established.')
            return
        except Exception as e:
            time.sleep(1)
    raise Exception('Database not ready after 30s')
asyncio.run(wait())
"
fi

# 4. Run migrations
alembic upgrade head

# 5. Recover any uncommitted WAL batches on startup
python -m app.simulator.recovery

# 6. Seed demo data (idempotent, only in demo/dev)
if [ "$GRIDGUARD_ENV" = "demo" ] || [ "$GRIDGUARD_ENV" = "development" ]; then
    python -m app.seed.run
fi

# 7. Start the application
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
