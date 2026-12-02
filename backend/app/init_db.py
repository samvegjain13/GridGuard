import asyncio
from app.database import engine, Base
from app.models import *


async def init_db():
    print("Connecting to database...")
    async with engine.begin() as conn:
        print("Creating all tables for 14 entities...")
        await conn.run_sync(Base.metadata.create_all)
    print("Database schema successfully initialized!")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(init_db())
