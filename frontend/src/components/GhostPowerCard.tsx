import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Ghost, Users } from 'lucide-react';
import api from '../api/client';
import { useChartTokens } from '../hooks/useChartTokens';
import { itemVariants } from './ui/PageTransition';

interface GhostItem {
  room_name: string;
  appliance_name: string;
  power_w: number;
  vacancy_minutes: number;
  person_count: number;
  potential_kwh: number;
  potential_inr: number;
}

interface GhostData {
  scanned_sensors: number;
  vacant_rooms: number;
  items: GhostItem[];
  total_ghost_watts: number;
  total_potential_inr: number;
  disclaimer: string | null;
}

/** Live "Ghost power" card: appliances running in empty rooms. */
export default function GhostPowerCard() {
  const chartTokens = useChartTokens();
  const [data, setData] = useState<GhostData | null>(null);

  useEffect(() => {
    const load = () => api.get('/insights/ghost').then((r) => setData(r.data)).catch(() => {});
    load();
    const t = setInterval(load, 30000); // re-scan every 30s
    return () => clearInterval(t);
  }, []);

  const ghosts = data?.items || [];
  const active = ghosts.length > 0;

  return (
    <motion.div
      variants={itemVariants}
      className="panel"
      style={{
        padding: '1.15rem',
        marginBottom: '1.4rem',
        borderLeft: `3px solid ${active ? chartTokens.danger : 'var(--border-subtle)'}`,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: active ? '1rem' : 0, flexWrap: 'wrap', gap: '0.5rem' }}>
        <div className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Ghost size={13} color={active ? chartTokens.danger : 'var(--text-tertiary)'} />
          Ghost power — running in empty rooms
        </div>
        {data && (
          <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>
            {data.scanned_sensors} SENSORS CHECKED
          </span>
        )}
      </div>

      {active ? (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.8rem' }}>
            {ghosts.map((g, i) => (
              <motion.div
                key={`${g.room_name}-${g.appliance_name}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}
                className="panel-inset"
                style={{ flex: '1 1 240px', padding: '0.8rem 1rem', borderLeft: `3px solid ${chartTokens.danger}` }}
              >
                <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {g.appliance_name} <span style={{ color: 'var(--text-tertiary)', fontWeight: 500 }}>in {g.room_name}</span>
                </div>
                <div className="mono-data" style={{ fontSize: '1.05rem', fontWeight: 600, color: chartTokens.danger, marginTop: 4 }}>
                  {Math.round(g.power_w)} W
                  <span style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', fontWeight: 500 }}> · empty {g.vacancy_minutes} min</span>
                </div>
                <div className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--accent-emerald)', marginTop: 4, letterSpacing: '0.04em' }}>
                  ~₹{g.potential_inr} avoidable so far
                </div>
              </motion.div>
            ))}
          </div>
          <div style={{ marginTop: '0.8rem', fontSize: '0.71875rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span>
              Total ghost power now: <strong className="mono-data" style={{ color: chartTokens.danger }}>{Math.round(data!.total_ghost_watts)} W</strong>
              {' · '}turning these off saves about <strong className="mono-data" style={{ color: 'var(--accent-emerald)' }}>₹{data!.total_potential_inr}</strong> for the time they ran.
            </span>
          </div>
        </>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78125rem', color: 'var(--text-secondary)' }}>
          <Users size={13} color="var(--accent-emerald)" />
          No ghost power right now — everything running is in a room someone is using.
        </div>
      )}

      {data?.disclaimer && (
        <div style={{ marginTop: active ? '0.6rem' : '0.5rem', fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>
          {data.disclaimer}
        </div>
      )}
    </motion.div>
  );
}
