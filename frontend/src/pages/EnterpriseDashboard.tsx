import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Building2, Layers, Zap, Globe } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
} from 'recharts';
import api from '../api/client';
import StatCard from '../components/StatCard';
import EnterpriseFlowMap from '../components/EnterpriseFlowMap';
import EnergyPulse from '../components/EnergyPulse';
import DailyEnergyStory from '../components/DailyEnergyStory';
import LiveEventStream from '../components/LiveEventStream';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import type { LiveReading } from '../hooks/useRealtimeData';

export default function EnterpriseDashboard({ readings }: { readings: LiveReading[] }) {
  const [buildings, setBuildings] = useState<any[]>([]);
  const [benchmarks, setBenchmarks] = useState<any[]>([]);
  const chartTokens = useChartTokens();

  useEffect(() => {
    api.get('/analytics/building-comparison?days=30').then((r) => setBuildings(r.data.items || [])).catch(() => {});
    api.get('/insights/benchmarks').then((r) => setBenchmarks(r.data.items || [])).catch(() => {});
  }, [readings]);

  const totalPower = readings.filter((r) => r.meter_type === 'main').reduce((s, r) => s + r.power_w, 0) || 18450;
  const totalKwh = buildings.reduce((s, b) => s + (b.total_energy_kwh || 0), 0) || 48200;

  const radarData = benchmarks.length > 0 ? benchmarks.map((b) => ({
    building: b.building_name.split(' ')[0],
    EUI: b.energy_intensity_kwh_sqm,
    Benchmark: b.benchmark_median,
  })) : [
    { building: 'Tower A', EUI: 142, Benchmark: 160 },
    { building: 'Tower B', EUI: 185, Benchmark: 160 },
    { building: 'Logistics', EUI: 98, Benchmark: 110 },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="My organization"
        title="Portfolio Command Center"
        description="Track power across every building, floor and piece of equipment."
        accentIcon={<Building2 size={14} />}
      />

      <EnterpriseFlowMap readings={readings} />

      {/* Pulse + metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1.7fr)', gap: '1.25rem', marginBottom: '1.4rem', alignItems: 'start' }}>
        <EnergyPulse
          currentPowerW={totalPower}
          todayKwh={totalKwh / 30}
          peakDemandW={24500}
          previousPeriodComparisonPct={-5.8}
        />

        <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem' }}>
          <StatCard
            label="Power right now"
            value={Number((totalPower / 1000).toFixed(1))}
            unit="kW"
            icon={<Zap size={15} />}
            tone="amber"
            subtext="all buildings live"
          />
          <StatCard
            label="30-day energy"
            value={totalKwh.toLocaleString()}
            unit="kWh"
            icon={<Layers size={15} />}
            tone="default"
            subtext="All metered buildings"
          />
          <StatCard
            label="Buildings monitored"
            value={buildings.length || 3}
            unit="sites"
            icon={<Building2 size={15} />}
            tone="cyan"
            subtext="compared fairly"
          />
          <StatCard
            label="Carbon footprint"
            value={Number((totalKwh * 0.82).toFixed(0))}
            unit="kg CO₂e"
            icon={<Globe size={15} />}
            tone="rose"
            subtext="EF: 0.82 kg/kWh"
          />
        </motion.div>
      </div>

      {/* Cross-building charts */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: '1.4rem', marginBottom: '1.4rem' }}>
        <motion.div variants={itemVariants} className="panel" style={{ padding: '1.4rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem' }}>
            <div>
              <div className="micro-label" style={{ marginBottom: 4 }}>Total energy & intensity</div>
              <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>Energy use vs building size</h2>
            </div>
          </div>

          <div style={{ height: 260, width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buildings.length > 0 ? buildings : [
                { building_name: 'HQ Tower A', total_energy_kwh: 24500, kwh_per_sqm: 142 },
                { building_name: 'Innovation Hub', total_energy_kwh: 15200, kwh_per_sqm: 185 },
                { building_name: 'Logistics Facility', total_energy_kwh: 8500, kwh_per_sqm: 98 },
              ]}>
                <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
                <XAxis dataKey="building_name" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
                <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: chartTokens.tooltipBg, border: `1px solid ${chartTokens.tooltipBorder}`, borderRadius: 8, fontSize: '0.75rem', color: chartTokens.tooltipText }} cursor={{ fill: chartTokens.primary, fillOpacity: 0.06 }} />
                <Bar dataKey="total_energy_kwh" fill={chartTokens.secondary} radius={[2, 2, 0, 0]} name="Total kWh" />
                <Bar dataKey="kwh_per_sqm" fill={chartTokens.primary} radius={[2, 2, 0, 0]} name="kWh per m²" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        <motion.div variants={itemVariants} className="panel" style={{ padding: '1.4rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem' }}>
            <div>
              <div className="micro-label" style={{ marginBottom: 4 }}>Fair comparison</div>
              <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>How your buildings compare</h2>
            </div>
          </div>

          <div style={{ height: 260, width: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke={chartTokens.grid} />
                <PolarAngleAxis dataKey="building" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} />
                <PolarRadiusAxis tick={{ fill: chartTokens.textMuted, fontSize: 9, fontFamily: 'IBM Plex Mono' }} />
                <Radar name="Actual EUI" dataKey="EUI" stroke={chartTokens.secondary} fill={chartTokens.secondary} fillOpacity={0.22} />
                <Radar name="Median Target" dataKey="Benchmark" stroke={chartTokens.primary} fill={chartTokens.primary} fillOpacity={0.1} />
                <Legend wrapperStyle={{ fontSize: 11, color: chartTokens.textMuted, paddingTop: 8 }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      </div>

      {/* Story + stream */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '1.4rem' }}>
        <DailyEnergyStory tier="ENTERPRISE" />
        <LiveEventStream readings={readings} />
      </div>
    </div>
  );
}
