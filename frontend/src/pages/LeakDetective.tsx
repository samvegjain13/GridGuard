import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { SearchAlert, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';

interface LeakIncident {
  id: string;
  appliance_name: string;
  location: string;
  category: string;
  detected_power_w: number | null;
  severity: 'critical' | 'high' | 'medium';
  suspected_cause: string;
  action_recommendation: string;
  monthly_waste_kwh: number;
  monthly_waste_inr: number;
  meter_id: string | null;
}

export default function LeakDetectivePage() {
  const [incidents, setIncidents] = useState<LeakIncident[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<LeakIncident | null>(null);
  const [history, setHistory] = useState<{ hour: string; normal: number | null; observed: number | null }[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const chartTokens = useChartTokens();

  useEffect(() => {
    // Build investigation leads from the meter's REAL records: ghost-power
    // alerts (draw while the space was empty) + the optimization analysis.
    Promise.all([
      api.get('/alerts').catch(() => ({ data: { items: [] } })),
      api.get('/insights/optimization').catch(() => ({ data: { suggestions: [] } })),
    ]).then(([alertsRes, optRes]) => {
      const alerts = (alertsRes.data.items || []) as any[];
      const suggestions = (optRes.data.suggestions || []) as any[];

      const incidents: LeakIncident[] = [];
      const seen = new Set<string>();
      const meterByAppliance = new Map<string, string | null>();

      for (const a of alerts) {
        const meta = a.metadata_json || {};
        const name = meta.appliance_name || a.title;
        const key = `alert-${a.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        meterByAppliance.set(`${name}|${meta.room_name || '—'}`, a.meter_id || null);
        const monthlyInr = Number(meta.potential_inr || 0);
        const severity = monthlyInr >= 400 ? 'critical' : monthlyInr >= 120 ? 'high' : 'medium';
        incidents.push({
          id: key,
          appliance_name: name,
          location: meta.room_name || '—',
          category: (a.category || 'consumption').replace(/^\w/, (c: string) => c.toUpperCase()),
          detected_power_w: meta.power_w != null ? Number(meta.power_w) : null,
          severity,
          suspected_cause: a.message || 'Consumption detected while the space was empty.',
          action_recommendation: 'Schedule a smart-plug cutoff or enable auto-off for this meter.',
          monthly_waste_kwh: Number(meta.potential_kwh || 0),
          monthly_waste_inr: monthlyInr,
          meter_id: a.meter_id || null,
        });
      }

      for (const s of suggestions) {
        const matchKey = `${s.appliance_name}|${s.room_name}`;
        // The optimization analysis aggregates all events for the appliance —
        // if an alert lead for the same appliance exists, adopt the aggregate
        // instead of showing the appliance twice.
        const existing = incidents.find(
          (i) => `${i.appliance_name}|${i.location}` === matchKey
        );
        if (existing) {
          existing.monthly_waste_kwh = Number(s.potential_savings_kwh_month || 0);
          existing.monthly_waste_inr = Number(s.potential_savings_inr_month || 0);
          continue;
        }
        const key = `opt-${s.appliance_name}-${s.room_name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const monthlyInr = Number(s.potential_savings_inr_month || 0);
        const severity = monthlyInr >= 400 ? 'critical' : monthlyInr >= 120 ? 'high' : 'medium';
        incidents.push({
          id: key,
          appliance_name: s.appliance_name,
          location: s.room_name || '—',
          category: (s.category || 'consumption').replace(/^\w/, (c: string) => c.toUpperCase()),
          detected_power_w: null,
          severity,
          suspected_cause: s.recommendation,
          action_recommendation: 'Review the schedule and enable auto-off for the affected hours.',
          monthly_waste_kwh: Number(s.potential_savings_kwh_month || 0),
          monthly_waste_inr: monthlyInr,
          meter_id: meterByAppliance.get(matchKey) || null,
        });
      }

      incidents.sort((a, b) => b.monthly_waste_inr - a.monthly_waste_inr);
      setIncidents(incidents);
      setSelectedIncident(incidents[0] || null);
      setLoading(false);
    });
  }, []);

  // Lazily fetch the selected appliance's REAL last-24h consumption and its
  // learned hour-norm, so the chart shows actual vs expected — no fabrication.
  useEffect(() => {
    if (!selectedIncident?.meter_id) {
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    Promise.all([
      api.get(`/analytics/consumption/hourly?meter_id=${selectedIncident.meter_id}&days_ago=1`)
        .catch(() => ({ data: { items: [] } })),
      api.get(`/insights/fingerprint?meter_id=${selectedIncident.meter_id}`)
        .catch(() => ({ data: { profile: [] } })),
    ]).then(([hourlyRes, fpRes]) => {
      const hourly = (hourlyRes.data.items || []) as any[];
      const profile = (fpRes.data.profile || []) as any[];
      const merged = hourly.map((h) => {
        const norm = profile.find((p) => p.hour === h.hour);
        return {
          hour: `${String(h.hour).padStart(2, '0')}:00`,
          observed: Number(h.energy_kwh.toFixed(3)),
          normal: norm ? Number(norm.avg_kwh.toFixed(3)) : null,
        };
      });
      setHistory(merged);
      setHistoryLoading(false);
    });
  }, [selectedIncident]);

  const LeakTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    return (
      <div className="chart-tooltip">
        <div className="tt-label">{label}</div>
        {payload.map((p: any, i: number) => (
          <div key={i} className="tt-value" style={{ color: p.dataKey === 'observed' ? chartTokens.danger : chartTokens.primary, marginTop: i > 0 ? 2 : 0 }}>
            {p.name}: {p.value != null ? `${p.value} kWh` : '—'}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        eyebrow="Pro suite · AI diagnostics"
        title="Energy Leak Detective"
        description="Finds appliances that quietly start using more power than they should — and why it might be happening."
        accentIcon={<SearchAlert size={14} />}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '380px 1fr', gap: '1.5rem', alignItems: 'flex-start' }}>
        {/* Left: Incident List */}
        <motion.div variants={itemVariants} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 0.25rem' }}>
            <span className="micro-label">
              Active Anomaly Leads ({incidents.length})
            </span>
            <span className="mono-data" style={{ fontSize: '0.625rem', color: chartTokens.secondary, fontWeight: 600, letterSpacing: '0.08em' }}>FROM YOUR ALERTS</span>
          </div>

          {loading && (
            <div className="panel-interactive" style={{ padding: '1.125rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
              Analyzing your alerts…
            </div>
          )}

          {!loading && incidents.length === 0 && (
            <div className="panel-interactive" style={{ padding: '1.125rem', display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
              <CheckCircle2 size={16} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
              <span style={{ fontSize: '0.78125rem', color: 'var(--text-secondary)' }}>
                No leaks detected right now — nothing is running noticeably above its normal pattern.
              </span>
            </div>
          )}

          {incidents.map((item) => {
            const isSelected = selectedIncident?.id === item.id;
            const borderAccent = item.severity === 'critical' ? chartTokens.danger : item.severity === 'high' ? chartTokens.warning : chartTokens.secondary;
            return (
              <div
                key={item.id}
                onClick={() => setSelectedIncident(item)}
                className={isSelected ? 'panel-elevated' : 'panel-interactive'}
                style={{
                  padding: '1.125rem',
                  cursor: 'pointer',
                  borderColor: isSelected ? chartTokens.secondary : undefined,
                  borderLeft: `3px solid ${borderAccent}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.78125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {item.appliance_name}
                  </span>
                  <span
                    className="tag"
                    style={{
                      background: item.severity === 'critical' ? 'var(--accent-rose-subtle)' : item.severity === 'high' ? 'var(--accent-amber-subtle)' : 'var(--bg-inset)',
                      color: borderAccent,
                      flexShrink: 0,
                    }}
                  >
                    {item.severity}
                  </span>
                </div>
                <div className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.06em', marginBottom: '0.5rem' }}>
                  {item.location.toUpperCase()}{item.category && item.category !== item.location ? ` · ${item.category.toUpperCase()}` : ''}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.71875rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    ≈ ₹{item.monthly_waste_inr.toLocaleString()} / mo avoidable
                  </span>
                  {item.detected_power_w != null && (
                    <span className="mono-data" style={{ color: chartTokens.danger, fontWeight: 600 }}>
                      {Math.round(item.detected_power_w).toLocaleString()} W now
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </motion.div>

        {/* Right: Detail View */}
        <motion.div variants={itemVariants} className="panel" style={{ padding: '1.5rem' }}>
          {!selectedIncident ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
              Select an anomaly lead to investigate.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.1rem', flexWrap: 'wrap', gap: '0.6rem' }}>
                <div>
                  <div className="micro-label" style={{ marginBottom: 4 }}>Investigation</div>
                  <h2 className="display-title" style={{ fontSize: '1.05rem', margin: 0 }}>{selectedIncident.appliance_name}</h2>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                    {selectedIncident.location} · {selectedIncident.category}
                  </span>
                </div>
                <span
                  className="tag"
                  style={{
                    background: selectedIncident.severity === 'critical' ? 'var(--accent-rose-subtle)' : 'var(--accent-amber-subtle)',
                    color: selectedIncident.severity === 'critical' ? chartTokens.danger : chartTokens.warning,
                  }}
                >
                  {selectedIncident.severity === 'critical' ? <AlertTriangle size={11} style={{ marginRight: 4 }} /> : null}
                  {selectedIncident.severity}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.7rem', marginBottom: '1.1rem' }}>
                <div className="panel-inset" style={{ padding: '0.7rem 0.9rem' }}>
                  <span className="metric-label">Avoidable / month</span>
                  <div className="mono-data" style={{ fontSize: '1.1rem', fontWeight: 600, color: chartTokens.danger, marginTop: 3 }}>
                    {selectedIncident.monthly_waste_kwh.toFixed(1)} kWh
                  </div>
                </div>
                <div className="panel-inset" style={{ padding: '0.7rem 0.9rem' }}>
                  <span className="metric-label">Cost impact</span>
                  <div className="mono-data" style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 3 }}>
                    ₹{selectedIncident.monthly_waste_inr.toLocaleString()}
                  </div>
                </div>
                {selectedIncident.detected_power_w != null && (
                  <div className="panel-inset" style={{ padding: '0.7rem 0.9rem' }}>
                    <span className="metric-label">Draw when found</span>
                    <div className="mono-data" style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 3 }}>
                      {Math.round(selectedIncident.detected_power_w).toLocaleString()} W
                    </div>
                  </div>
                )}
              </div>

              <div className="panel-inset" style={{ padding: '0.8rem 1rem', marginBottom: '1rem' }}>
                <span className="metric-label" style={{ display: 'block', marginBottom: 3 }}>What was detected</span>
                <span style={{ fontSize: '0.78125rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {selectedIncident.suspected_cause}
                </span>
              </div>

              <div className="panel-inset" style={{ padding: '0.8rem 1rem', marginBottom: '1.2rem' }}>
                <span className="metric-label" style={{ display: 'block', marginBottom: 3 }}>Recommended action</span>
                <span style={{ fontSize: '0.78125rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {selectedIncident.action_recommendation}
                </span>
              </div>

              {/* Real last-24h actual vs the learned hour-norm */}
              <div className="micro-label" style={{ marginBottom: 8 }}>
                Last 24 hours — actual vs this meter's normal
              </div>
              <div style={{ height: 200, width: '100%' }}>
                {historyLoading || history.length === 0 ? (
                  <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>
                    {historyLoading ? 'Loading recent readings…' : 'No recent hourly data for this meter.'}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={history}>
                      <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
                      <XAxis dataKey="hour" tick={{ fill: chartTokens.textMuted, fontSize: 9, fontFamily: 'IBM Plex Mono' }} axisLine={{ stroke: chartTokens.grid }} tickLine={false} interval={2} />
                      <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
                      <Tooltip content={<LeakTooltip />} cursor={{ stroke: chartTokens.primary, strokeOpacity: 0.3, strokeDasharray: '3 3' }} />
                      <Area type="monotone" dataKey="normal" stroke={chartTokens.primary} strokeWidth={1.5} strokeDasharray="4 3" fill="none" name="This meter's normal" connectNulls />
                      <Area type="monotone" dataKey="observed" stroke={chartTokens.danger} strokeWidth={2} fill={chartTokens.danger} fillOpacity={0.08} name="Observed" connectNulls />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
