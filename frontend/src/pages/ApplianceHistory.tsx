import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { History, Cpu } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import AnimatedNumber from '../components/ui/AnimatedNumber';
import { friendlyAppliance } from '../utils/labels';

interface DailyPoint {
  date: string;
  energy_kwh: number;
}

export default function ApplianceHistory() {
  const chartTokens = useChartTokens();
  const [appliances, setAppliances] = useState<{ id: string; name: string; total30: number | null }[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [daily, setDaily] = useState<DailyPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Load this org's appliance meters + 30-day totals
    Promise.all([
      api.get('/meters').catch(() => ({ data: [] })),
      api.get('/org/buildings').catch(() => ({ data: [] })),
    ]).then(async ([metersRes, bldRes]) => {
      const meters = Array.isArray(metersRes.data) ? metersRes.data : (metersRes.data.items || []);
      const appliances = meters.filter((m: any) => m.meter_type === 'appliance');

      const buildings = Array.isArray(bldRes.data) ? bldRes.data : (bldRes.data.items || []);
      let totals = new Map<string, number>();
      if (buildings.length > 0) {
        try {
          const br = await api.get(`/analytics/appliance-breakdown?building_id=${buildings[0].id}&days=30`);
          for (const item of br.data.items || []) {
            totals.set(item.appliance_name, item.energy_kwh);
          }
        } catch {}
      }

      const list = appliances.map((m: any) => ({
        id: m.id,
        name: friendlyAppliance(m.label || m.name),
        total30: totals.get(m.label) ?? totals.get(m.name) ?? null,
      }));
      setAppliances(list);
      if (list.length > 0) setSelected(list[0].id);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!selected) return;
    setDaily([]);
    api.get(`/analytics/consumption/daily?meter_id=${selected}&days=30`)
      .then((r) => setDaily(r.data.items || []))
      .catch(() => {});
  }, [selected]);

  const selectedName = appliances.find((a) => a.id === selected)?.name || '';
  const total30 = daily.reduce((s, d) => s + (d.energy_kwh || 0), 0);
  const avgDay = daily.length > 0 ? total30 / daily.length : 0;
  const peakDay = daily.reduce<DailyPoint | null>((best, d) => (!best || d.energy_kwh > best.energy_kwh ? d : best), null);
  const estCost = total30 * 6.5; // blended domestic slab, labelled as estimate

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="chart-tooltip">
          <div className="tt-label">{label}</div>
          <div className="tt-value" style={{ color: chartTokens.primary }}>{payload[0].value} kWh</div>
        </div>
      );
    }
    return null;
  };

  return (
    <div>
      <PageHeader
        eyebrow="My appliances · history"
        title="Appliance History"
        description="Pick an appliance and see exactly how much power it used each day."
        accentIcon={<History size={14} />}
      />

      {loading && (
        <div className="panel" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.8125rem' }}>
          Loading your appliance meters…
        </div>
      )}

      {!loading && appliances.length === 0 && (
        <div className="panel corner-ticks" style={{ padding: '2.5rem', textAlign: 'center' }}>
          <Cpu size={26} color="var(--text-tertiary)" style={{ margin: '0 auto 0.75rem' }} />
          <h2 className="display-title" style={{ fontSize: '1rem', margin: '0 0 0.4rem' }}>No appliance meters yet</h2>
          <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', maxWidth: 420, margin: '0 auto' }}>
            Appliance meters appear here once extra monitoring units are attached to your appliances.
          </p>
        </div>
      )}

      {!loading && appliances.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 300px) minmax(0, 1fr)', gap: '1.25rem', alignItems: 'start' }}>
          {/* Appliance picker */}
          <motion.div variants={itemVariants} className="panel" style={{ padding: '1rem' }}>
            <div className="micro-label" style={{ padding: '0 0.4rem 0.7rem' }}>
              Your appliances · {appliances.length}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: 460, overflowY: 'auto' }}>
              {appliances.map((a) => {
                const active = a.id === selected;
                return (
                  <button
                    key={a.id}
                    onClick={() => setSelected(a.id)}
                    className="panel-interactive"
                    style={{
                      padding: '0.65rem 0.8rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.6rem',
                      borderLeft: `3px solid ${active ? 'var(--brand-primary)' : 'var(--border-subtle)'}`,
                      background: active ? 'var(--brand-primary-subtle)' : 'var(--bg-surface)',
                    }}
                  >
                    <span style={{ fontSize: '0.78125rem', fontWeight: active ? 600 : 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {a.name}
                    </span>
                    {a.total30 !== null && (
                      <span className="mono-data" style={{ fontSize: '0.625rem', color: active ? 'var(--brand-primary)' : 'var(--text-tertiary)', flexShrink: 0 }}>
                        {a.total30.toFixed(1)} kWh
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </motion.div>

          {/* Daily chart */}
          <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.4rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '1.1rem' }}>
              <div>
                <div className="micro-label" style={{ marginBottom: 4 }}>Daily usage — last 30 days</div>
                <h2 className="display-title" style={{ fontSize: '1.05rem', margin: 0 }}>{selectedName}</h2>
              </div>
              <span className="tag" style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>
                demo data
              </span>
            </div>

            {/* Summary tiles */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.7rem', marginBottom: '1.2rem' }}>
              <div className="panel-inset" style={{ padding: '0.75rem 0.9rem' }}>
                <span className="micro-label">30-day total</span>
                <AnimatedNumber value={Number(total30.toFixed(1))} suffix=" kWh" className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--brand-primary)', display: 'block', marginTop: 3 }} />
              </div>
              <div className="panel-inset" style={{ padding: '0.75rem 0.9rem' }}>
                <span className="micro-label">Average / day</span>
                <AnimatedNumber value={Number(avgDay.toFixed(2))} suffix=" kWh" className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', marginTop: 3 }} />
              </div>
              <div className="panel-inset" style={{ padding: '0.75rem 0.9rem' }}>
                <span className="micro-label">Highest day</span>
                <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--signal)', marginTop: 3 }}>
                  {peakDay ? `${peakDay.energy_kwh.toFixed(1)} kWh` : '—'}
                </div>
                <span style={{ fontSize: '0.65625rem', color: 'var(--text-tertiary)' }}>{peakDay ? peakDay.date.slice(5) : 'no data yet'}</span>
              </div>
              <div className="panel-inset" style={{ padding: '0.75rem 0.9rem' }}>
                <span className="micro-label">30-day cost</span>
                <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 3 }}>
                  ₹{Math.round(estCost).toLocaleString()}
                </div>
                <span style={{ fontSize: '0.65625rem', color: 'var(--text-tertiary)' }}>estimate at ₹6.5 / unit</span>
              </div>
            </div>

            <div style={{ height: 280, width: '100%' }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={daily.length > 0 ? daily : []}>
                  <defs>
                    <linearGradient id="applianceHistGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartTokens.primary} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={chartTokens.primary} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} tickFormatter={(v: string) => v.slice(5)} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
                  <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} cursor={{ stroke: chartTokens.primary, strokeDasharray: '3 3', strokeOpacity: 0.4 }} />
                  <Area type="monotone" dataKey="energy_kwh" stroke={chartTokens.primary} strokeWidth={2} fill="url(#applianceHistGrad)" fillOpacity={1} name="Usage" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {daily.length === 0 && (
              <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>
                No daily history for this appliance yet — new meters need a little time to collect data.
              </div>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
}
