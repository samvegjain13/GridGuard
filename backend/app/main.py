import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.database import engine, Base
from app.models import *  # noqa
from app.simulator.recovery import WALRecoveryService
from app.simulator.engine import simulator_engine
from app.seed.run import seed_demo_data
from app.routers import (
    health,
    auth,
    hierarchy,
    readings,
    analytics,
    alerts_insights,
    forecast,
    simulator,
    realtime,
    subscription,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("gridguard.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Ensure schema exists
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # 2. Recover any uncommitted WAL batches from previous crash BEFORE starting simulator
    await WALRecoveryService.recover_pending_batches()

    # 3. Seed demo environment if in demo/dev mode
    if settings.GRIDGUARD_ENV in ("demo", "development"):
        await seed_demo_data()

    # 4. Auto-start simulator if configured
    if settings.SIMULATOR_AUTO_START and settings.GRIDGUARD_ENV != "testing":
        await simulator_engine.start()

    yield

    # Shutdown gracefully
    await simulator_engine.stop()
    await engine.dispose()


app = FastAPI(
    title="GridGuard API",
    description="Energy Intelligence Platform — live metering, waste detection, forecasting and optimization for households, facilities and portfolios.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register all routers
app.include_router(health.router)
app.include_router(auth.router)
app.include_router(hierarchy.router)
app.include_router(readings.router)
app.include_router(analytics.router)
app.include_router(alerts_insights.router)
app.include_router(forecast.router)
app.include_router(simulator.router)
app.include_router(realtime.router)
app.include_router(subscription.router)
