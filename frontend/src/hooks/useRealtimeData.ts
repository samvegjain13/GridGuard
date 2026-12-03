import { useEffect, useRef, useState, useCallback } from 'react';
import api from '../api/client';

export interface LiveReading {
  meter_id: string;
  label: string;
  meter_type: string;
  power_w: number;
  timestamp: string;
  is_simulated: boolean;
}

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'polling';

export function useRealtimeData() {
  const [readings, setReadings] = useState<LiveReading[]>([]);
  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const wsRef = useRef<WebSocket | null>(null);
  const intervalRef = useRef<number | null>(null);

  const handleMessage = useCallback((data: any) => {
    if (data.readings && Array.isArray(data.readings)) {
      setReadings(data.readings);
    }
  }, []);

  const startPolling = useCallback(() => {
    setConnState('polling');
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = window.setInterval(async () => {
      try {
        const { data } = await api.get('/simulator/status');
        if (data.readings) {
          setReadings(data.readings);
        }
      } catch {}
    }, 30000);
  }, []);

  const trySSE = useCallback(async () => {
    try {
      const token = localStorage.getItem('access_token');
      if (!token) {
        startPolling();
        return;
      }
      const response = await fetch('/api/sse/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok || !response.body) {
        startPolling();
        return;
      }
      setConnState('connected');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              handleMessage(JSON.parse(line.slice(6)));
            } catch {}
          }
        }
      }
    } catch {
      startPolling();
    }
  }, [handleMessage, startPolling]);

  const connectWS = useCallback(async () => {
    try {
      const { data } = await api.post('/auth/ws-ticket');
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const wsUrl = `${proto}://${window.location.host}/ws/dashboard?ticket=${encodeURIComponent(data.ticket)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => setConnState('connected');
      ws.onmessage = (e) => {
        try {
          handleMessage(JSON.parse(e.data));
        } catch {}
      };
      ws.onclose = () => {
        setConnState('reconnecting');
        setTimeout(() => trySSE(), 2000);
      };
      ws.onerror = () => ws.close();
    } catch {
      trySSE();
    }
  }, [handleMessage, trySSE]);

  useEffect(() => {
    connectWS();
    return () => {
      wsRef.current?.close();
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [connectWS]);

  return { readings, connState };
}
