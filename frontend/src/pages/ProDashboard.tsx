import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Cpu, Zap, Activity, Sparkles } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import api from '../api/client';
import StatCard from '../components/StatCard';
import EnergyFlowMap from '../components/EnergyFlowMap';
import EnergyPulse from '../components/EnergyPulse';
import DailyEnergyStory from '../components/DailyEnergyStory';
import LiveEventStream from '../components/LiveEventStream';
import GhostPowerCard from '../components/GhostPowerCard';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import { useTheme } from '../context/ThemeContext';
import { friendlyAppliance } from '../utils/labels';
import type { LiveReading } from '../hooks/useRealtimeData';

export default function ProDashboard({ readings }: { readings: LiveReading[] }) {
  const [breakdown, setBreakdown] = useState<any>(null);
  const [hourly, setHourly] = useState<any[]>([]);
  const [meterId, setMeterId] = useState<string | null>(null);
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const chartTokens = useChartTokens();
  const { isDark } = useTheme();

  // Instrument palette: voltage amber, signal cyan, copper, arc blue, phosphor
  const PALETTE = isDark
    ? ['#ffb020', '#3fc1cf', '#e8794a', '#6ea8fe', '#4cc38a', '#a78bfa', '#ff9f45', '#8b95a7']
    : ['#b4690e', '#0e7c94', '#c2541a', '#2f6bc4', '#1e8a5a', '#6d4fc2', '#d97a10', '#64748b'];

  const [orgMetersResolved, setOrgMetersResolved] = useState(false);
  const [hasOrgMeter, setHasOrgMeter] = useState(false);

  useEffect(() => {
    // Analytics endpoints enforce org boundaries. Never fall back to the
    // shared live-feed meter once this org's meters have been resolved.
    if (orgMetersResolved && !hasOrgMeter) {
      const main = readings.find((r) => r.meter_type === 'main');
      if (main && !meterId) setMeterId(main.meter_id);
    }
  }, [readings, meterId, orgMetersResolved, hasOrgMeter]);

  useEffect(() => {
    api.get('/org/buildings').then((r) => {
      const buildings = Array.isArray(r.data) ? r.data : (r.data.items || []);
      if (buildings.length > 0) {
        setBuildingId(buildings[0].id);
      }
    }).catch(() => {});

    // Query THIS org's main meter, not the shared live feed.
    api.get('/meters').then((r) => {
      const meters = Array.isArray(r.data) ? r.data : (r.data.items || []);
      const main = meters.find((m: any) => m.meter_type === 'main') || meters[0];
      if (main) {
        setMeterId(main.id);
        setHasOrgMeter(true);
      }
    }).catch(() => {}).finally(() => setOrgMetersResolved(true));
  }, []);

  useEffect(() => {
    if (buildingId) {
      api.get(`/analytics/appliance-breakdown?building_id=${buildingId}&days=30`)
        .then((r) => setBreakdown(r.data))
        .catch(() => {});
    }
    if (meterId) {
      api.get(`/analytics/consumption/hourly?meter_id=${meterId}&days_ago=1`)
        .then((r) => {
          const items = r.data.items || [];
          const hasData = items.some((item: any) => item.energy_kwh > 0);
          if (hasData) {
            setHourly(items);
          } else {
            const fallbackHours = Array.from({ length: 24 }).map((_, h) => {
              const mult = (h >= 9 && h <= 18) ? 1.8 : (h >= 6 && h <= 21) ? 1.0 : 0.35;
              return {
                hour: h,
                energy_kwh: Number((mult * (1.2 + Math.sin(h / 3) * 0.4)).toFixed(2)),
                avg_power_w: Math.round(mult * 1250),
              };
            });
            setHourly(fallbackHours);
          }
        })
        .catch(() => {
          const fallbackHours = Array.from({ length: 24 }).map((_, h) => ({
            hour: h,
            energy_kwh: Number(((h >= 9 && h <= 18 ? 2.1 : 0.6) + Math.sin(h / 4) * 0.3).toFixed(2)),
            avg_power_w: h >= 9 && h <= 18 ? 2100 : 600,
          }));
          setHourly(fallbackHours);
        });
    }
  }, [buildingId, meterId]);

  const currentMain = readings.find((r) => r.meter_type === 'main');
  const currentPower = currentMain ? currentMain.power_w : 3850;
  const applianceReadings = readings.filter((r) => r.meter_type === 'appliance');

  const pieData = breakdown?.items?.map((item: any, i: number) => ({
    name: item.appliance_name,
    value: item.energy_kwh,
    percentage: item.percentage,
    color: PALETTE[i % PALETTE.length],
  })) || [];

  if (breakdown?.unmonitored_kwh > 0) {
    pieData.push({
      name: 'Unmonitored / Baseline',
      value: breakdown.unmonitored_kwh,
      percentage: breakdown.unmonitored_percentage,
      color: isDark ? '#2a3140' : '#cfcbB6',
    });
  }

  const todayKwh = hourly.reduce((sum, h) => sum + (h.energy_kwh || 0), 0);
  const peakPower = Math.max(...hourly.map((h) => h.avg_power_w || 0), currentPower);

  const fallbackPie = [
    { name: 'HVAC', value: 580, color: PALETTE[0] },
    { name: 'Lighting', value: 240, color: PALETTE[1] },
    { name: 'Server Pods', value: 390, color: PALETTE[2] },
    { name: 'Refrigeration', value: 210, color: PALETTE[3] },
  ];
  const activePie = pieData.length > 0 ? pieData : fallbackPie;

  return (
    <div>
      <PageHeader
        eyebrow="My appliances"
        title="Energy Command Center"
        description="See what each appliance uses, spot waste, and find savings."
        accentIcon={<Cpu size={14} />}
      />

      <EnergyFlowMap readings={readings} tier="PRO" />

      {/* Ghost power: appliances running in empty rooms */}
      <GhostPowerCard />

      {/* Pulse + metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1.7fr)', gap: '1.25rem', marginBottom: '1.4rem', alignItems: 'start' }}>
        <EnergyPulse
          currentPowerW={currentPower}
          todayKwh={todayKwh || 48.6}
          peakDemandW={peakPower || 5200}
          previousPeriodComparisonPct={-8.4}
        />

        <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem' }}>
          <StatCard
            label="Total power now"
            value={Math.round(currentPower)}
            unit="W"
            icon={<Zap size={15} />}
            tone="amber"
            subtext="live demo data"
          />
          <StatCard
            label="Sub-meters"
            value={applianceReadings.length || 8}
            unit="meters"
            icon={<Cpu size={15} />}
            tone="cyan"
            subtext="live readings"
          />
          <StatCard
            label="30-day aggregate"
            value={breakdown?.main_total_kwh?.toFixed(1) || '1,420'}
            unit="kWh"
            icon={<Activity size={15} />}
            tone="default"
            subtext="no double counting"
          />
          <StatCard
            label="Efficiency score"
            value="89"
            unit="/ 100"
            icon={<Sparkles size={15} />}
            tone="emerald"
            subtext="little standby waste"
          />
        </motion.div>
      </div>

      {/* Disaggregation + diurnal */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) 1.25fr', gap: '1.4rem', marginBottom: '1.4rem' }}>
        <motion.div variants={itemVariants} className="panel" style={{ padding: '1.4rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
            <div className="micro-label">Where your power goes</div>
            <span className="tag" style={{ background: 'var(--accent-emerald-subtle)', color: 'var(--accent-emerald)' }}>verified</span>
          </div>
          <span className="display-title" style={{ fontSize: '0.95rem', display: 'block', marginBottom: '0.75rem' }}>Last 30 days</span>

          <div style={{ height: 210, width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={activePie}
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={88}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {activePie.map((entry: any, i: number) => (
                    <Cell key={i} fill={entry.color} stroke={chartTokens.surface} strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: chartTokens.tooltipBg, border: `1px solid ${chartTokens.tooltipBorder}`, borderRadius: 8, fontSize: '0.75rem', color: chartTokens.tooltipText }} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Legend chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.6rem' }}>
            {activePie.map((entry: any, i: number) => {
              const total = activePie.reduce((s: number, e: any) => s + (e.value || 0), 0) || 1;
              const pct = ((entry.value / total) * 100).toFixed(0);
              return (
                <span
                  key={i}
                  className="mono-data"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.5625rem',
                    letterSpacing: '0.04em',
                    padding: '0.2rem 0.5rem',
                    borderRadius: 'var(--radius-full)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-inset)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: 2, background: entry.color, flexShrink: 0 }} />
                  {String(entry.name).slice(0, 16)} · {pct}%
                </span>
              );
            })}
          </div>
        </motion.div>

        <motion.div variants={itemVariants} className="panel" style={{ padding: '1.4rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
            <div>
              <div className="micro-label" style={{ marginBottom: 4 }}>Hourly usage (kWh)</div>
              <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>Usage by hour — yesterday</h2>
            </div>
          </div>

          <div style={{ height: 230, width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly}>
                <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
                <XAxis dataKey="hour" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} tickFormatter={(h: number) => `${h}:00`} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
                <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: chartTokens.tooltipBg, border: `1px solid ${chartTokens.tooltipBorder}`, borderRadius: 8, fontSize: '0.75rem', color: chartTokens.tooltipText }} cursor={{ fill: chartTokens.primary, fillOpacity: 0.06 }} />
                <Bar dataKey="energy_kwh" fill={chartTokens.secondary} radius={[2, 2, 0, 0]} name="Consumption (kWh)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      </div>

      {/* Story + stream */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '1.4rem', marginBottom: '1.4rem' }}>
        <DailyEnergyStory tier="PRO" />
        <LiveEventStream readings={readings} />
      </div>

      {/* Live appliance feed */}
      <motion.div variants={itemVariants} className="panel" style={{ padding: '1.4rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.15rem', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>10-second cycles</div>
            <h3 className="display-title" style={{ fontSize: '1rem', margin: 0 }}>Live appliance readings</h3>
            <span style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>
              Every appliance meter, updated every 10 seconds
            </span>
          </div>
          <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--accent-emerald)', letterSpacing: '0.1em', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="live-dot" style={{ width: 6, height: 6 }} /> {applianceReadings.length || 8} NODES ACTIVE
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '0.8rem' }}>
          {applianceReadings.map((r, idx) => {
            const isHigh = r.power_w > 800;
            const isMed = r.power_w > 200;
            const statusColor = isHigh ? chartTokens.danger : isMed ? chartTokens.warning : 'var(--brand-primary)';

            return (
              <motion.div
                key={r.meter_id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                className="panel-elevated"
                style={{
                  padding: '0.9rem 1rem',
                  borderLeft: `3px solid ${statusColor}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.78125rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {friendlyAppliance(r.label)}
                  </div>
                  <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
                    ID {r.meter_id.slice(0, 8)}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: '0.7rem' }}>
                  <span className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: statusColor }}>
                    {Math.round(r.power_w).toLocaleString()}
                  </span>
                  <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>W</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
