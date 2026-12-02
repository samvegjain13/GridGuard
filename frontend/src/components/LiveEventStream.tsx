import { motion, AnimatePresence } from 'motion/react';
import { useEffect, useState } from 'react';
import { Activity, Radio, AlertTriangle, Users, Zap } from 'lucide-react';
import { useChartTokens } from '../hooks/useChartTokens';
import { itemVariants } from './ui/PageTransition';
import type { LiveReading } from '../hooks/useRealtimeData';

interface EventItem {
  id: string;
  timestamp: string;
  type: 'tick' | 'anomaly' | 'occupancy' | 'alert';
  message: string;
  detail?: string;
}

interface Props {
  readings: LiveReading[];
}

export default function LiveEventStream({ readings }: Props) {
  const chartTokens = useChartTokens();
  const [events, setEvents] = useState<EventItem[]>([]);

  // Append simulator tick events whenever real-time readings update
  useEffect(() => {
    if (!readings || readings.length === 0) return;

    const mainReading = readings.find((r) => r.meter_type === 'main') || readings[0];
    const newEvent: EventItem = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      type: 'tick',
      message: `Main meter read ${Math.round(mainReading.power_w).toLocaleString()} W`,
      detail: `${readings.length} appliance meters updated in the last 10 seconds`,
    };

    setEvents((prev) => [newEvent, ...prev.slice(0, 19)]);
  }, [readings]);

  // Initial event log
  useEffect(() => {
    setEvents([
      {
        id: 'init-1',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        type: 'tick',
        message: 'Connected — live updates started',
        detail: 'Data storage checked and working',
      },
      {
        id: 'init-2',
        timestamp: new Date(Date.now() - 30000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        type: 'anomaly',
        message: 'Server-room AC is switching on and off too fast',
        detail: 'Now 3,450 W — normally about 1,200 W',
      },
      {
        id: 'init-3',
        timestamp: new Date(Date.now() - 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        type: 'occupancy',
        message: 'Presence sensor: the boardroom is empty',
        detail: 'No one inside — but the AC is still running',
      },
    ]);
  }, []);

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'anomaly':
        return <AlertTriangle size={12} color={chartTokens.danger} />;
      case 'occupancy':
        return <Users size={12} color="var(--signal)" />;
      case 'alert':
        return <Zap size={12} color={chartTokens.warning} />;
      default:
        return <Radio size={12} color="var(--brand-primary)" />;
    }
  };

  return (
    <motion.div variants={itemVariants} className="panel" style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
        <div className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Activity size={13} color="var(--brand-primary)" />
          Live event stream
        </div>
        <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--accent-emerald)', letterSpacing: '0.12em', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span className="live-dot" style={{ width: 6, height: 6 }} /> WS SYNC
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: 250, overflowY: 'auto', paddingRight: 2 }}>
        <AnimatePresence initial={false}>
          {events.map((evt) => (
            <motion.div
              key={evt.id}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              style={{
                padding: '0.45rem 0.6rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-inset)',
                border: '1px solid var(--border-subtle)',
                borderLeft: `2px solid ${
                  evt.type === 'anomaly' ? chartTokens.danger : evt.type === 'occupancy' ? 'var(--signal)' : 'var(--border-muted)'
                }`,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.55rem',
                fontSize: '0.71875rem',
              }}
            >
              <div style={{ marginTop: 3, flexShrink: 0 }}>{getTypeIcon(evt.type)}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <span style={{ fontWeight: 500, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {evt.message}
                  </span>
                  <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', flexShrink: 0 }}>
                    {evt.timestamp}
                  </span>
                </div>
                {evt.detail && (
                  <div style={{ fontSize: '0.65625rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
                    {evt.detail}
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
