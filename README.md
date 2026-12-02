# GridGuard — AI-Powered Energy Monitoring & Optimization

> **Hackathon Prototype** — All device readings and occupancy events are simulated.

## Quick Start (Local Development)

### Prerequisites
- Python 3.12+
- Node.js 18+
- npm

### 1. Clone & Create Virtual Environment

```powershell
cd GridGuard
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

### 2. Install Backend Dependencies

```powershell
pip install -r backend\requirements.txt
```

### 3. Run Backend

```powershell
cd backend
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

The backend will:
- Create the SQLite database (`backend/gridguard.db`)
- Recover any pending WAL batches
- Seed 90 days of demo data (3 users, 5 scenarios)
- Auto-start the simulator engine

API docs: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

### 4. Install & Run Frontend

```powershell
cd frontend
npm install
npm run dev
```

Frontend: [http://localhost:5173](http://localhost:5173)

### Demo Credentials

| Tier       | Email                        | Password                |
|------------|------------------------------|-------------------------|
| BASIC      | basic@demo.gridguard         | GridGuard-Demo-2026!    |
| PRO        | pro@demo.gridguard           | GridGuard-Demo-2026!    |
| ENTERPRISE | enterprise@demo.gridguard    | GridGuard-Demo-2026!    |
| Admin      | admin@demo.gridguard         | GridGuard-Demo-2026!    |

### 5. Run Tests

```powershell
cd backend
python -m pytest tests/ -v
```

## Project Structure

```
GridGuard/
├── .venv/                  # Python virtual environment (project root)
├── backend/
│   ├── app/                # FastAPI application
│   │   ├── auth/           # JWT, dependencies
│   │   ├── ml/             # Forecaster, anomaly detector
│   │   ├── models/         # 14 SQLAlchemy ORM models
│   │   ├── routers/        # API endpoints
│   │   ├── schemas/        # Pydantic request/response models
│   │   ├── seed/           # Demo data seeder
│   │   ├── services/       # Hierarchy validator
│   │   └── simulator/      # Engine, WAL, profiles, recovery
│   ├── alembic/            # Database migrations
│   ├── data/               # Runtime data (WAL, ML models)
│   ├── tests/              # pytest test suite
│   ├── requirements.txt    # Python dependencies
│   └── Dockerfile
├── frontend/
│   ├── src/                # React + TypeScript + Tailwind
│   ├── package.json        # Node dependencies
│   └── vite.config.ts
├── docker-compose.yml
├── Makefile
└── .env.example
```

## Architecture

See the approved architecture document for full details:
- 14 database entities with composite foreign key hierarchy integrity
- Durable WAL-based simulator with crash recovery
- 3-tier subscription gating (BASIC / PRO / ENTERPRISE)
- SARIMAX forecasting + Isolation Forest anomaly detection
- Real-time streaming: WebSocket → fetch-SSE → EventSource → Polling fallback
