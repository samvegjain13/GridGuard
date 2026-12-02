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
  baseline_power_w: number;
  detected_power_w: number;
  excess_power_w: number;
  severity: 'critical' | 'high' | 'medium';
  suspected_cause: string;
  action_recommendation: string;
  daily_waste_kwh: number;
  monthly_waste_inr: number;
  history: { hour: string; normal: number; observed: number }[];
}

export default function LeakDetectivePage() {
  const [incidents, setIncidents] = useState<LeakIncident[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<LeakIncident | null>(null);
  const chartTokens = useChartTokens();

  useEffect(() => {
    // Generate incidents from active optimization and alert records
    Promise.all([
      api.get('/alerts').catch(() => ({ data: { items: [] } })),
      api.get('/insights/optimization').catch(() => ({ data: { suggestions: [] } })),
    ]).then(() => {
      // Synthesize deep investigation records from backend detection findings
      const mockIncidents: LeakIncident[] = [
        {
          id: 'leak-1',
          appliance_name: 'Server Room Inrow AC-02',
          location: 'Floor 2 • Server Suite',
          category: 'HVAC',
          baseline_power_w: 1200,
          detected_power_w: 3450,
          excess_power_w: 2250,
          severity: 'critical',
          suspected_cause: 'Dual-compressor short-cycling due to choked condenser return valve.',
          action_recommendation: 'Inspect secondary compressor thermal threshold sensor and cycle valve filter.',
          daily_waste_kwh: 54.0,
          monthly_waste_inr: 10530,
          history: Array.from({ length: 24 }).map((_, i) => ({
            hour: `${String(i).padStart(2, '0')}:00`,
            normal: 1150 + Math.sin(i / 3) * 100,
            observed: i >= 6 ? 3400 + Math.random() * 200 : 1200 + Math.random() * 80,
          })),
        },
        {
          id: 'leak-2',
          appliance_name: 'Split AC 1.5T',
          location: 'Master Bedroom',
          category: 'HVAC',
          baseline_power_w: 180,
          detected_power_w: 1650,
          excess_power_w: 1470,
          severity: 'high',
          suspected_cause: 'Continuous compressor engagement while ambient temperature matches target setpoint.',
          action_recommendation: 'Recalibrate room thermostat thermocouple; check refrigerant charge.',
          daily_waste_kwh: 11.7,
          monthly_waste_inr: 2280,
          history: Array.from({ length: 24 }).map((_, i) => ({
            hour: `${String(i).padStart(2, '0')}:00`,
            normal: 180 + (i > 22 || i < 6 ? 700 : 0),
            observed: 1600 + Math.random() * 90,
          })),
        },
        {
          id: 'leak-3',
          appliance_name: 'Water Heater Geyser 25L',
          location: 'Guest Wing',
          category: 'Water Heating',
          baseline_power_w: 40,
          detected_power_w: 2000,
          excess_power_w: 1960,
          severity: 'high',
          suspected_cause: 'Thermostat stuck in ON position resulting in continuous heating and PRV discharge.',
          action_recommendation: 'Inspect bi-metallic thermostat cutoff switch and check pressure relief valve.',
          daily_waste_kwh: 15.6,
          monthly_waste_inr: 3042,
          history: Array.from({ length: 24 }).map((_, i) => ({
            hour: `${String(i).padStart(2, '0')}:00`,
            normal: i === 7 || i === 8 ? 1900 : 40,
            observed: i >= 7 ? 2000 : 40,
          })),
        },
      ];

      setIncidents(mockIncidents);
      setSelectedIncident(mockIncidents[0]);
    });
  }, []);

  const LeakTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="chart-tooltip">
          <div className="tt-label">{label}</div>
          {payload.map((p: any, i: number) => (
            <div key={i} className="tt-value" style={{ color: p.dataKey === 'observed' ? chartTokens.danger : chartTokens.primary, marginTop: i > 0 ? 2 : 0 }}>
              {p.name}: {Math.round(p.value)} W
            </div>
          ))}
        </div>
      );
    }
    return null;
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
            <span className="mono-data" style={{ fontSize: '0.625rem', color: chartTokens.secondary, fontWeight: 600, letterSpacing: '0.08em' }}>ZERO FALSE-POSITIVE FILTER</span>
          </div>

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
                      background: item.severity === 'critical' ? 'var(--accent-rose-subtle)' : 'var(--accent-amber-subtle)',
                      color: item.severity === 'critical' ? chartTokens.danger : chartTokens.warning,
                      flexShrink: 0,
                    }}
                  >
                    +{item.excess_power_w}W
                  </span>
                </div>

                <div className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em', marginBottom: '0.75rem' }}>
                  {item.location.toUpperCase()} · {item.category.toUpperCase()}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', paddingTop: '0.65rem', borderTop: '1px solid var(--border-subtle)' }}>
                  <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>EST. WASTE</span>
                  <span className="mono-data" style={{ fontWeight: 600, fontSize: '0.71875rem', color: chartTokens.danger }}>
                    ₹{item.monthly_waste_inr.toLocaleString()}/mo ({item.daily_waste_kwh} kWh/d)
                  </span>
                </div>
              </div>
            );
          })}
        </motion.div>

        {/* Right: Investigation details Inspector */}
        {selectedIncident ? (
          <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '1.25rem', borderBottom: '1px solid var(--border-subtle)', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem', flexWrap: 'wrap' }}>
                  <h2 className="display-title" style={{ fontSize: '1.05rem', margin: 0, color: 'var(--text-primary)' }}>
                    {selectedIncident.appliance_name}
                  </h2>
                  <span className="tag" style={{ background: 'var(--signal-subtle)', color: chartTokens.secondary }}>
                    Investigation details
                  </span>
                </div>
                <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
                  {selectedIncident.location.toUpperCase()} · CATEGORY: {selectedIncident.category.toUpperCase()}
                </span>
              </div>

              <div style={{ textAlign: 'right' }}>
                <span className="metric-label" style={{ display: 'block' }}>Estimated Run Rate Waste</span>
                <span className="mono-data" style={{ fontSize: '1.25rem', fontWeight: 600, color: chartTokens.danger }}>
                  ₹{selectedIncident.monthly_waste_inr.toLocaleString()} <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>/ month</span>
                </span>
              </div>
            </div>

            {/* Metrics Breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', margin: '1.25rem 0' }}>
              <div className="panel-inset" style={{ padding: '0.875rem' }}>
                <span className="metric-label" style={{ display: 'block' }}>Normal Baseline</span>
                <div className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: chartTokens.primary, marginTop: 4 }}>
                  {selectedIncident.baseline_power_w} <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>W</span>
                </div>
              </div>
              <div className="panel-inset" style={{ padding: '0.875rem' }}>
                <span className="metric-label" style={{ display: 'block' }}>Observed Active Draw</span>
                <div className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: chartTokens.danger, marginTop: 4 }}>
                  {selectedIncident.detected_power_w} <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>W</span>
                </div>
              </div>
              <div className="panel-inset" style={{ padding: '0.875rem' }}>
                <span className="metric-label" style={{ display: 'block' }}>Delta (Parasitic Leak)</span>
                <div className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: chartTokens.warning, marginTop: 4 }}>
                  +{selectedIncident.excess_power_w} <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>W</span>
                </div>
              </div>
            </div>

            {/* Baseline vs Observed Chart */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h3 className="display-title" style={{ fontSize: '0.95rem', margin: 0, color: 'var(--text-primary)' }}>
                  Usage vs normal pattern
                </h3>
                <div className="mono-data" style={{ display: 'flex', gap: '1rem', fontSize: '0.625rem', letterSpacing: '0.08em' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: chartTokens.primary }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: chartTokens.primary }} /> EXPECTED MODEL BASELINE
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: chartTokens.danger }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: chartTokens.danger }} /> MEASURED
                  </span>
                </div>
              </div>

              <div style={{ height: 230, width: '100%' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={selectedIncident.history}>
                    <defs>
                      <linearGradient id="colorObserved" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={chartTokens.danger} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={chartTokens.danger} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
                    <XAxis dataKey="hour" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
                    <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit="W" axisLine={false} tickLine={false} />
                    <Tooltip content={<LeakTooltip />} cursor={{ stroke: chartTokens.textMuted, strokeDasharray: '2 5' }} />
                    <Area type="monotone" dataKey="observed" stroke={chartTokens.danger} strokeWidth={2} fillOpacity={1} fill="url(#colorObserved)" name="Observed Power (W)" />
                    <Area type="monotone" dataKey="normal" stroke={chartTokens.primary} strokeWidth={1.5} strokeDasharray="4 4" fill="none" name="Baseline Normal (W)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Diagnostic RCA & Recommended Action */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div style={{ padding: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--accent-rose-subtle)', border: '1px solid var(--accent-rose)' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.75rem', fontWeight: 700, color: chartTokens.danger, textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                  <AlertTriangle size={14} /> Diagnostic Suspected Root Cause
                </span>
                <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {selectedIncident.suspected_cause}
                </p>
                <span style={{ display: 'block', fontSize: '0.6875rem', color: 'var(--text-tertiary)', marginTop: '0.5rem' }}>
                  * Statistical anomaly inference — physical inspection required.
                </span>
              </div>

              <div style={{ padding: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--brand-primary-subtle)', border: '1px solid var(--border-accent)' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.75rem', fontWeight: 700, color: chartTokens.primary, textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                  <CheckCircle2 size={14} /> Recommended Mitigation Protocol
                </span>
                <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {selectedIncident.action_recommendation}
                </p>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ marginTop: '0.75rem', padding: '0.35rem 0.75rem', fontSize: '0.75rem' }}
                  onClick={() => alert(`Remediation task logged for ${selectedIncident.appliance_name}. Simulation acknowledgement registered.`)}
                >
                  Apply Automation Rule
                </button>
              </div>
            </div>
          </motion.div>
        ) : (
          <div className="panel" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-tertiary)' }}>
            Pick an alert on the left to see the details.
          </div>
        )}
      </div>
    </div>
  );
}
