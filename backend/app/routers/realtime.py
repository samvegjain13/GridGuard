import asyncio
import json
from typing import Set
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Request, Query, HTTPException, Depends
from fastapi.responses import StreamingResponse
from app.auth.jwt import (
    validate_and_consume_ws_ticket,
    validate_and_consume_sse_ticket,
    decode_access_token,
)
from app.simulator.engine import simulator_engine

router = APIRouter(tags=["Realtime Streaming"])


class ConnectionHub:
    def __init__(self):
        self.active_ws: Set[WebSocket] = set()
        self.sse_queues: Set[asyncio.Queue] = set()
        simulator_engine.register_listener(self.on_simulator_event)

    async def on_simulator_event(self, event: dict):
        payload = json.dumps(event)
        # Broadcast to WebSockets
        dead_ws = []
        for ws in list(self.active_ws):
            try:
                await ws.send_text(payload)
            except Exception:
                dead_ws.append(ws)
        for ws in dead_ws:
            self.active_ws.discard(ws)

        # Broadcast to SSE queues
        for q in list(self.sse_queues):
            try:
                q.put_nowait(payload)
            except asyncio.QueueFull:
                pass


hub = ConnectionHub()


@router.websocket("/ws/dashboard")
async def ws_dashboard(websocket: WebSocket, ticket: str = Query(...)):
    ticket_data = validate_and_consume_ws_ticket(ticket)
    if not ticket_data:
        await websocket.close(code=4001, reason="Invalid or expired WS ticket")
        return

    await websocket.accept()
    hub.active_ws.add(websocket)
    try:
        # Send immediate initial buffer snapshot
        initial_readings = [
            buf[-1] for buf in simulator_engine.ring_buffers.values() if len(buf) > 0
        ]
        await websocket.send_text(
            json.dumps({
                "event": "initial_snapshot",
                "is_simulated": True,
                "data_disclaimer": "Simulated live 5-second telemetry",
                "readings": initial_readings,
            })
        )
        while True:
            # Keep connection alive; wait for client pings or disconnect
            await websocket.receive_text()
    except WebSocketDisconnect:
        hub.active_ws.discard(websocket)
    except Exception:
        hub.active_ws.discard(websocket)


@router.get("/api/sse/dashboard")
async def sse_dashboard(request: Request, ticket: str | None = Query(None)):
    """
    Supports BOTH:
    1. Authorization: Bearer <jwt> (for fetch() ReadableStream clients)
    2. ?ticket=<sse_ticket> (for native browser EventSource fallback)
    """
    authorized = False
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1]
        if decode_access_token(token):
            authorized = True
    elif ticket:
        if validate_and_consume_sse_ticket(ticket):
            authorized = True

    if not authorized:
        raise HTTPException(status_code=401, detail="Invalid or missing SSE authentication.")

    q: asyncio.Queue = asyncio.Queue(maxsize=50)
    hub.sse_queues.add(q)

    async def event_generator():
        try:
            # Send initial snapshot
            initial_readings = [
                buf[-1] for buf in simulator_engine.ring_buffers.values() if len(buf) > 0
            ]
            yield f"data: {json.dumps({'event': 'initial_snapshot', 'is_simulated': True, 'readings': initial_readings})}\n\n"

            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            hub.sse_queues.discard(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
