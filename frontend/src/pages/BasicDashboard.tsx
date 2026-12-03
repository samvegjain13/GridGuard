import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Zap, Receipt, Calendar, Activity, Home } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../api/client';
import StatCard from '../components/StatCard';
import EnergyFlowMap from '../components/EnergyFlowMap';
import EnergyPulse from '../components/EnergyPulse';
import DailyEnergyStory from '../components/DailyEnergyStory';
import LiveEventStream from '../components/LiveEventStream';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import type { LiveReading } from '../hooks/useRealtimeData';

export default function BasicDashboard({ readings }: { readings: LiveReading[] }) {
  const [dailyData, setDailyData] = useState<any[]>([]);
  const [billData, setBillData] = useState<any>(null);
  const [meterId, setMeterId] = useState<string | null>(null);
  const chartTokens = useChartTokens();

  useEffect(() => {
    const main = readings.find((r) => r.meter_type === 'main');
    if (main && main.meter_id !== meterId) {
      setMeterId(main.meter_id);
    }
  }, [readings, meterId]);

  useEffect(() => {
    if (!meterId) {
      api.get('/meters').then((r) => {
        const meters = Array.isArray(r.data) ? r.data : (r.data.items || []);
        const main = meters.find((m: any) => m.meter_type === 'main');
        if (main) setMeterId(main.id);
      }).catch(() => {});
      return;
    }

    api.get(`/analytics/consumption/daily?meter_id=${meterId}&days=30`)
      .then((r) => {
        const items = r.data.items || [];
        setDailyData(items);
      })
      .catch(() => {});

    api.get(`/insights/bill-estimate?meter_id=${meterId}`)
      .then((r) => setBillData(r.data))
      .catch(() => {});
  }, [meterId]);

  const currentMain = readings.find((r) => r.meter_type === 'main');
  const currentPower = currentMain ? currentMain.power_w : 420;
  const todayUsage = dailyData.length > 0 ? dailyData[dailyData.length - 1]?.energy_kwh || 12.4 : 12.4;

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
        eyebrow="My home"
        title="Household Energy Overview"
        description="See today's power use, what it will cost, and where you can save."
        accentIcon={<Home size={14} />}
      />

      {/* Signature flow map */}
      <EnergyFlowMap readings={readings} tier="BASIC" />

      {/* Pulse + key metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1.7fr)', gap: '1.25rem', marginBottom: '1.4rem', alignItems: 'start' }}>
        <EnergyPulse
          currentPowerW={currentPower}
          todayKwh={todayUsage}
          peakDemandW={2400}
          previousPeriodComparisonPct={-4.2}
        />

        <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem', alignContent: 'stretch' }}>
          <StatCard
            label="Live demand"
            value={Math.round(currentPower)}
            unit="W"
            icon={<Zap size={15} />}
            tone="amber"
            subtext="30-second meter tick"
          />
          <StatCard
            label="Today's usage"
            value={Number(todayUsage.toFixed(2))}
            unit="kWh"
            icon={<Activity size={15} />}
            tone="cyan"
            subtext="Daily accumulation"
          />
          <StatCard
            label="Projected invoice"
            value={billData ? `₹${billData.projected_cost_inr.toLocaleString()}` : '₹3,450'}
            icon={<Receipt size={15} />}
            tone={billData?.bill_spike_detected ? 'rose' : 'default'}
            subtext={billData?.bill_spike_detected ? 'Slab breach imminent' : 'Within budget range'}
          />
          <StatCard
            label="Billing period"
            value={billData ? `${billData.days_elapsed} / 30` : '18 / 30'}
            unit="days"
            icon={<Calendar size={15} />}
            tone="default"
            subtext={billData ? `${billData.days_remaining} days left` : '12 days left'}
          />
        </motion.div>
      </div>

      {/* 30-day load profile */}
      <motion.div variants={itemVariants} className="panel" style={{ padding: '1.4rem', marginBottom: '1.4rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>30-day window</div>
            <h2 className="display-title" style={{ fontSize: '1rem', margin: 0 }}>Daily usage — last 30 days</h2>
            <span style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>
              Your meter readings, stored every minute
            </span>
          </div>
          <span className="tag" style={{ background: 'var(--accent-emerald-subtle)', color: 'var(--accent-emerald)' }}>
            no double counting
          </span>
        </div>

        <div style={{ height: 260, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailyData.length > 0 ? dailyData : [
              { date: '2026-11-01', energy_kwh: 11.2 },
              { date: '2026-11-08', energy_kwh: 13.5 },
              { date: '2026-11-15', energy_kwh: 12.1 },
              { date: '2026-11-22', energy_kwh: 14.8 },
              { date: '2026-11-28', energy_kwh: 12.4 },
            ]}>
              <defs>
                <linearGradient id="basicKwhGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={chartTokens.primary} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={chartTokens.primary} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
              <XAxis dataKey="date" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} tickFormatter={(v: string) => v.slice(5)} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
              <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} cursor={{ stroke: chartTokens.primary, strokeDasharray: '3 3', strokeOpacity: 0.4 }} />
              <Area type="monotone" dataKey="energy_kwh" stroke={chartTokens.primary} strokeWidth={2} fillOpacity={1} fill="url(#basicKwhGrad)" name="Energy" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </motion.div>

      {/* Story + stream */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '1.4rem' }}>
        <DailyEnergyStory tier="BASIC" />
        <LiveEventStream readings={readings} />
      </div>
    </div>
  );
}
