import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Cpu } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import type { LiveReading } from '../hooks/useRealtimeData';

interface Props {
  readings: LiveReading[];
}

interface CatalogEntry {
  meter_id: string;
  name: string;
  room: string;
  kwh_30d: number;
  cost_inr: number;
  pct: number;
}

const TARIFF_INR_PER_KWH = 6.5;

export default function ApplianceMeters({ readings }: Props) {
  const chartTokens = useChartTokens();
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.get('/org/buildings').then((r) => {
      const buildings = Array.isArray(r.data) ? r.data : (r.data.items || []);
      if (buildings.length > 0) {
        setBuildingId(buildings[0].id);
      }
    }).catch(() => {});
  }, []);

  // Fetch the catalog ONCE per building — NOT per live-tick. The feed updates
  // every 30s; with `readings` in the deps a 5-6 s breakdown query would be
  // cancelled mid-flight on every tick and the page could sit at zeros forever.
  useEffect(() => {
    if (!buildingId) return;
    let cancelled = false;
    setLoaded(false);
    Promise.all([
      api.get('/meters'),
      api.get(`/analytics/appliance-breakdown?building_id=${buildingId}&days=30`),
    ]).then(([metersRes, breakdownRes]) => {
      if (cancelled) return;
      const meters = Array.isArray(metersRes.data) ? metersRes.data : (metersRes.data.items || []);
      const appliances = meters.filter((m: any) => m.meter_type === 'appliance');
      const rooms = new Map(
        meters
          .filter((m: any) => m.meter_type === 'room' && m.room_id)
          .map((m: any): [string, string] => [m.room_id, m.label])
      );
      const breakdown = new Map(
        ((breakdownRes.data.items || []) as any[]).map((it: any): [string, any] => [it.appliance_id, it])
      );

      const entries: CatalogEntry[] = appliances.map((m: any) => {
        const bd = m.appliance_id ? breakdown.get(m.appliance_id) : null;
        const kwh30 = bd?.energy_kwh ?? 0;
        const roomLabel = String(rooms.get(m.room_id) || '—').replace(/ Meter$/i, '');
        return {
          meter_id: m.id,
          name: (m.label || 'Appliance').replace(/\s+CT$/i, ''),
          room: roomLabel,
          kwh_30d: Number(kwh30.toFixed(1)),
          cost_inr: Math.round(kwh30 * TARIFF_INR_PER_KWH),
          pct: bd?.percentage ?? 0,
        };
      });
      setCatalog(entries);
      setLoaded(true);
    }).catch(() => setLoaded(true));
    return () => { cancelled = true; };
  }, [buildingId]);

  // Live watts are joined at render time — feed ticks re-render the cards
  // without re-fetching anything.
  const liveByMeter = new Map(readings.map((r) => [r.meter_id, r.power_w]));
  const cards = catalog.map((entry) => {
    const live = liveByMeter.get(entry.meter_id) ?? 0;
    const avgW = entry.kwh_30d * 1000 / 720; // 30d of hours
    return {
      ...entry,
      power_w: live,
      running: live > Math.max(2.0, avgW * 0.12),
    };
  });

  const totalLive = cards.reduce((s, c) => s + c.power_w, 0);
  const total30d = cards.reduce((s, c) => s + c.kwh_30d, 0);
  const totalCost = Math.round(total30d * TARIFF_INR_PER_KWH);
  const top = cards.length > 0 ? cards.reduce((a, b) => (b.kwh_30d > a.kwh_30d ? b : a)) : null;

  return (
    <div>
      <PageHeader
        eyebrow="Pro suite · appliances"
        title="Appliance-by-appliance costs and running time"
        description="Each appliance has its own meter — see its cost, running time and load."
        accentIcon={<Cpu size={14} />}
      />

      {/* Summary Row */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
        <div className="panel" style={{ padding: '1.125rem' }}>
          <span className="metric-label">Monitored appliances</span>
          <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>
            {cards.length}
          </div>
          <span className="mono-data" style={{ fontSize: '0.71875rem', color: chartTokens.primary, fontWeight: 600, marginTop: 4, display: 'block' }}>
            Hardware model: ₹250/node
          </span>
        </div>

        <div className="panel" style={{ padding: '1.125rem' }}>
          <span className="metric-label">Total appliance load</span>
          <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 600, color: chartTokens.secondary, marginTop: 4 }}>
            {Math.round(totalLive).toLocaleString()} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>Watts</span>
          </div>
          <span style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>
            Sum of individual branch circuits
          </span>
        </div>

        <div className="panel" style={{ padding: '1.125rem' }}>
          <span className="metric-label">30-day appliance cost</span>
          <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>
            ₹{totalCost.toLocaleString()}
          </div>
          <span className="mono-data" style={{ fontSize: '0.71875rem', color: chartTokens.primary, fontWeight: 600, marginTop: 4, display: 'block' }}>
            ₹{TARIFF_INR_PER_KWH.toFixed(2)} / kWh blended tariff
          </span>
        </div>

        <div className="panel" style={{ padding: '1.125rem' }}>
          <span className="metric-label">Largest consumer</span>
          {top ? (
            <>
              <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 600, color: chartTokens.danger, marginTop: 4 }}>
                {top.pct.toFixed(0)}<span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>% of load</span>
              </div>
              <span style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>
                {top.name} · {top.kwh_30d} kWh / 30d
              </span>
            </>
          ) : (
            <span style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', display: 'block', marginTop: 8 }}>—</span>
          )}
        </div>
      </motion.div>

      {/* Appliance Hardware Grid */}
      <motion.div variants={itemVariants} className="panel" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>Your appliance meters</div>
            <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
              Appliance meter list
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
              Non-invasive current transformer readings updating on the 30-second simulator cycle
            </span>
          </div>
          {cards.length > 0 && (
            <span className="mono-data" style={{ fontSize: '0.625rem', color: chartTokens.primary, fontWeight: 600, letterSpacing: '0.1em', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="live-dot live-dot--amber" style={{ width: 6, height: 6 }} /> LIVE · 30S
            </span>
          )}
        </div>

        {loaded && cards.length === 0 && (
          <div style={{ padding: '1rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
            No appliance meters found for this home.
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
          {cards.map((app, idx) => {
            const statusColor = app.running ? chartTokens.primary : chartTokens.secondary;

            return (
              <div
                key={app.meter_id}
                className="panel-elevated"
                style={{
                  padding: '1.25rem',
                  borderLeft: `3px solid ${statusColor}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem', gap: '0.5rem' }}>
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ fontSize: '0.78125rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {app.name}
                      </h3>
                      <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
                        METER {idx + 1} · {app.room.toUpperCase()}
                      </span>
                    </div>
                    <span
                      className="tag"
                      style={{
                        background: app.running ? 'var(--brand-primary-subtle)' : 'var(--bg-inset)',
                        color: statusColor,
                        flexShrink: 0,
                      }}
                    >
                      {app.running ? 'Running now' : 'Idle'}
                    </span>
                  </div>

                  <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', padding: '0.65rem 0.85rem', marginTop: '0.875rem' }}>
                    <div>
                      <span className="metric-label" style={{ display: 'block' }}>Active Demand</span>
                      <span className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: statusColor }}>
                        {Math.round(app.power_w).toLocaleString()} <span style={{ fontSize: '0.6875rem', fontWeight: 500, color: 'var(--text-tertiary)' }}>W</span>
                      </span>
                    </div>
                    <div>
                      <span className="metric-label" style={{ display: 'block' }}>Monthly Invoice</span>
                      <span className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        ₹{app.cost_inr.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: '0.875rem', paddingTop: '0.65rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.71875rem' }}>
                  <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>30-DAY ENERGY: {app.kwh_30d} kWh</span>
                  <span className="mono-data" style={{ fontSize: '0.625rem', color: chartTokens.secondary, fontWeight: 600, letterSpacing: '0.1em', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span className="live-dot" style={{ width: 5, height: 5 }} /> 30S STREAM
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
