import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Building2, MapPin } from 'lucide-react';
import api from '../api/client';
import { useChartTokens } from '../hooks/useChartTokens';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

export default function EnterpriseBuildings() {
  const chartTokens = useChartTokens();
  const [buildings, setBuildings] = useState<any[]>([]);

  useEffect(() => {
    api.get('/analytics/building-comparison?days=30')
      .then((r) => setBuildings(r.data.items || []))
      .catch(() => {});
  }, []);

  const facilityDetails = [
    {
      id: 'bld-apex',
      name: 'Apex Corporate Tower',
      location: 'Cyber Hub Phase 2, Gurugram',
      type: 'Grade-A Commercial Office',
      area_sqm: 6500,
      total_kwh: 24500,
      eui: 142,
      peak_kw: 124.5,
      floors: 2,
      zones: 4,
      machinery: ['Central Chiller AHU Loop 01', 'Variable Refrigerant Volume (VRV-02)', 'Server Room Precision Inrow Chiller'],
      status: 'Optimal',
    },
    {
      id: 'bld-nexgen',
      name: 'NexGen R&D Facility',
      location: 'Electronic City, Bengaluru',
      type: 'Specialized High-Tech Laboratory',
      area_sqm: 4800,
      total_kwh: 15200,
      eui: 185,
      peak_kw: 78.2,
      floors: 2,
      zones: 4,
      machinery: ['Cleanroom HEPA Recirculators', 'Environmental Chamber Banks', 'Optics Lab Chilled Loop'],
      status: 'High Load',
    },
    {
      id: 'bld-alpha',
      name: 'Alpha Logistics & Cold Storage Hub',
      location: 'Bhiwandi Industrial Corridor, Mumbai',
      type: 'Industrial Cold Storage & Automated Distribution',
      area_sqm: 8200,
      total_kwh: 8500,
      eui: 98,
      peak_kw: 42.0,
      floors: 1,
      zones: 2,
      machinery: ['Dual Ammonia Screw Compressors (x2)', 'High-Bay Conveyor Sorter Drive', 'AGV Charging Hubs'],
      status: 'Optimal',
    },
  ];

  const chartData = buildings.length > 0 ? buildings : facilityDetails.map(f => ({
    building_name: f.name.split(' ')[0],
    total_energy_kwh: f.total_kwh,
    kwh_per_sqm: f.eui,
  }));

  const statusTone = (status: string) =>
    status === 'Optimal'
      ? { border: 'var(--brand-primary)', bg: 'var(--accent-amber-subtle)', color: 'var(--accent-amber)' }
      : { border: 'var(--signal)', bg: 'var(--signal-subtle)', color: 'var(--signal)' };

  const ChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="chart-tooltip">
          <div className="tt-label">{label}</div>
          {payload.map((p: any, i: number) => (
            <div key={i} className="tt-value" style={{ color: p.color }}>
              {p.name}: {typeof p.value === 'number' ? p.value.toLocaleString() : p.value}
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
        eyebrow="Enterprise · portfolio"
        title="Commercial Building Portfolio"
        description="Enterprise Edition — Comprehensive multi-site building roster, energy intensity comparisons, and gross area metrics."
        accentIcon={<Building2 size={14} />}
      />

      {/* Cross-Building Intensity Chart */}
      <motion.div variants={itemVariants} className="panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>Intensity benchmark</div>
            <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
              Energy vs building size — last 30 days
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
              Area-normalized intensity in kWh/m² across regional corporate sites
            </span>
          </div>
          <span className="tag" style={{ background: 'var(--accent-amber-subtle)', color: 'var(--accent-amber)', border: '1px solid var(--accent-amber)' }}>
            ISO 50001 Verified
          </span>
        </div>

        <div style={{ height: 240, width: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
              <XAxis dataKey="building_name" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
              <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: chartTokens.primary, fillOpacity: 0.06 }} />
              <Bar dataKey="total_energy_kwh" fill={chartTokens.secondary} radius={[2, 2, 0, 0]} name="Total 30D Energy (kWh)" />
              <Bar dataKey="kwh_per_sqm" fill={chartTokens.primary} radius={[2, 2, 0, 0]} name="kWh per m²" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </motion.div>

      {/* Buildings Detailed Roster */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {facilityDetails.map((bld) => {
          const tone = statusTone(bld.status);
          return (
            <motion.div
              key={bld.id}
              variants={itemVariants}
              className="panel-interactive"
              style={{ padding: '1.5rem', borderLeft: `3px solid ${tone.border}` }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.875rem', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <Building2 size={15} color="var(--brand-primary)" />
                    <h3 className="display-title" style={{ fontSize: '1.05rem', margin: 0 }}>
                      {bld.name}
                    </h3>
                    <span className="tag" style={{ background: tone.bg, color: tone.color, border: `1px solid ${tone.color}` }}>
                      {bld.status}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--text-tertiary)', fontSize: '0.75rem', marginTop: 4 }}>
                    <MapPin size={13} /> {bld.location} • <span style={{ color: 'var(--text-secondary)' }}>{bld.type}</span>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <span className="micro-label" style={{ display: 'block', marginBottom: 2 }}>Highest power draw</span>
                  <span className="mono-data" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--brand-primary)' }}>
                    {bld.peak_kw} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>kW</span>
                  </span>
                </div>
              </div>

              <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', padding: '0.85rem 1rem', marginBottom: '1rem' }}>
                <div>
                  <span className="metric-label" style={{ display: 'block' }}>Gross Usable Area</span>
                  <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>{bld.area_sqm.toLocaleString()} m²</div>
                </div>
                <div>
                  <span className="metric-label" style={{ display: 'block' }}>30D Total Electricity</span>
                  <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--brand-primary)', marginTop: 2 }}>{bld.total_kwh.toLocaleString()} kWh</div>
                </div>
                <div>
                  <span className="metric-label" style={{ display: 'block' }}>Energy per m² (EUI)</span>
                  <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--signal)', marginTop: 2 }}>{bld.eui} kWh/m²</div>
                </div>
                <div>
                  <span className="metric-label" style={{ display: 'block' }}>Hierarchy Composition</span>
                  <div className="mono-data" style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-secondary)', marginTop: 4 }}>{bld.floors} Floors • {bld.zones} Zones</div>
                </div>
              </div>

              <div>
                <span className="micro-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
                  Primary Metered Infrastructure
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {bld.machinery.map((m, mIdx) => (
                    <span key={mIdx} className="tag" style={{ background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      ⚙️ {m}
                    </span>
                  ))}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
