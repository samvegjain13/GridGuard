import asyncio
import json
from typing import Dict, Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Request, Query, HTTPException
from fastapi.responses import StreamingResponse
from app.auth.jwt import (
    validate_and_consume_ws_ticket,
    validate_and_consume_sse_ticket,
    decode_access_token,
)
from app.simulator.engine import simulator_engine

router = APIRouter(tags=["Realtime Streaming"])


def _scope_readings(event: dict, org_id: Optional[str]) -> dict:
    """
    Data isolation: filter a simulator event's readings down to the connection's
    organization. A connection with no org (unregistered) receives no telemetry.
    """
    if "readings" not in event or not isinstance(event["readings"], list):
        return event
    scoped = dict(event)
    scoped["readings"] = [
        r for r in event["readings"] if r.get("org_id") is not None and r.get("org_id") == org_id
    ]
    return scoped


class ConnectionHub:
    def __init__(self):
        # connection -> org_id (None = unscoped/unauthenticated, receives nothing)
        self.active_ws: Dict[WebSocket, Optional[str]] = {}
        self.sse_queues: Dict[asyncio.Queue, Optional[str]] = {}
        simulator_engine.register_listener(self.on_simulator_event)

    async def on_simulator_event(self, event: dict):
        # Per-connection scoping: serialize one payload per distinct org.
        scoped_payloads: Dict[Optional[str], str] = {}

        def payload_for(org_id: Optional[str]) -> str:
            if org_id not in scoped_payloads:
                scoped_payloads[org_id] = json.dumps(_scope_readings(event, org_id))
            return scoped_payloads[org_id]

        dead_ws = []
        for ws, org_id in list(self.active_ws.items()):
            try:
                await ws.send_text(payload_for(org_id))
            except Exception:
                dead_ws.append(ws)
        for ws in dead_ws:
            self.active_ws.pop(ws, None)

        for q, org_id in list(self.sse_queues.items()):
            try:
                q.put_nowait(payload_for(org_id))
            except asyncio.QueueFull:
                pass


hub = ConnectionHub()


@router.websocket("/ws/dashboard")
async def ws_dashboard(websocket: WebSocket, ticket: str = Query(...)):
    ticket_data = validate_and_consume_ws_ticket(ticket)
    if not ticket_data:
        await websocket.close(code=4001, reason="Invalid or expired WS ticket")
        return

    ticket_org = ticket_data.get("org_id")
    org_id = str(ticket_org) if ticket_org else None
    await websocket.accept()
    hub.active_ws[websocket] = org_id
    try:
        # Send immediate initial buffer snapshot (scoped to this org)
        initial_event = {
            "event": "initial_snapshot",
            "is_simulated": True,
            "data_disclaimer": "Simulated live 30-second telemetry",
            "readings": [
                buf[-1] for buf in simulator_engine.ring_buffers.values() if len(buf) > 0
            ],
        }
        await websocket.send_text(json.dumps(_scope_readings(initial_event, org_id)))
        while True:
            # Keep connection alive; wait for client pings or disconnect
            await websocket.receive_text()
    except WebSocketDisconnect:
        hub.active_ws.pop(websocket, None)
    except Exception:
        hub.active_ws.pop(websocket, None)


@router.get("/api/sse/dashboard")
async def sse_dashboard(request: Request, ticket: str | None = Query(None)):
    """
    Supports BOTH:
    1. Authorization: Bearer <jwt> (for fetch() ReadableStream clients)
    2. ?ticket=<sse_ticket> (for native browser EventSource fallback)

    The stream is scoped to the authenticated user's organization.
    """
    org_id: Optional[str] = None
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1]
        claims = decode_access_token(token)
        if claims:
            org_id = claims.get("org_id")
    elif ticket:
        ticket_data = validate_and_consume_sse_ticket(ticket)
        if ticket_data:
            ticket_org = ticket_data.get("org_id")
            org_id = str(ticket_org) if ticket_org else None

    if not org_id:
        raise HTTPException(status_code=401, detail="Invalid or missing SSE authentication.")

    q: asyncio.Queue = asyncio.Queue(maxsize=50)
    hub.sse_queues[q] = org_id

    async def event_generator():
        try:
            # Send initial snapshot (scoped to this org)
            initial_event = {
                "event": "initial_snapshot",
                "is_simulated": True,
                "readings": [
                    buf[-1] for buf in simulator_engine.ring_buffers.values() if len(buf) > 0
                ],
            }
            yield f"data: {json.dumps(_scope_readings(initial_event, org_id))}\n\n"

            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            hub.sse_queues.pop(q, None)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
