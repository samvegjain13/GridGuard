.PHONY: demo up down build clean test seed migrate

demo:
	docker compose up --build -d
	@echo ""
	@echo "=========================================================="
	@echo " GridGuard Platform is running!"
	@echo " Frontend Dashboard: http://localhost:5173"
	@echo " Backend REST APIs:  http://localhost:8000"
	@echo " API Documentation:  http://localhost:8000/docs"
	@echo ""
	@echo " Demo Accounts:"
	@echo "  BASIC User:      basic@demo.gridguard      / GridGuard-Demo-2026!"
	@echo "  PRO User:        pro@demo.gridguard        / GridGuard-Demo-2026!"
	@echo "  ENTERPRISE Mgr:  enterprise@demo.gridguard / GridGuard-Demo-2026!"
	@echo "=========================================================="

up:
	docker compose up -d

down:
	docker compose down

build:
	docker compose build

test:
	cd backend && pytest

migrate:
	cd backend && alembic upgrade head

seed:
	cd backend && python -m app.seed.run
