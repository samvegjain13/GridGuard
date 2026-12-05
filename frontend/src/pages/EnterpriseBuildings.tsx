import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Building2, MapPin } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';

interface BuildingRow {
  id: string;
  name: string;
  location: string;
  area_sqm: number;
  total_energy_kwh: number;
  kwh_per_sqm: number;
}

export default function EnterpriseBuildings() {
  const chartTokens = useChartTokens();
  const [buildings, setBuildings] = useState<BuildingRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Single catalog: canonical building identity from /org/buildings joined
    // with the real 30-day metered energy from building-comparison.
    Promise.all([
      api.get('/org/buildings'),
      api.get('/analytics/building-comparison?days=30'),
    ]).then(([bldRes, cmpRes]) => {
      const canonical = (Array.isArray(bldRes.data) ? bldRes.data : (bldRes.data.items || [])) as any[];
      const comparison = new Map(
        ((cmpRes.data.items || []) as any[]).map((it: any): [string, any] => [it.building_name, it])
      );
      const rows: BuildingRow[] = canonical.map((b) => {
        const cmp = comparison.get(b.name) || {};
        return {
          id: b.id,
          name: b.name,
          location: b.address || '—',
          area_sqm: Number(b.area_sqm || 0),
          total_energy_kwh: Number(cmp.total_energy_kwh || 0),
          kwh_per_sqm: Number(cmp.kwh_per_sqm || 0),
        };
      });
      setBuildings(rows);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const chartData = buildings.map((b) => ({
    building_name: b.name,
    total_energy_kwh: b.total_energy_kwh,
    kwh_per_sqm: b.area_sqm > 0 ? Number((b.total_energy_kwh / b.area_sqm).toFixed(1)) : 0,
  }));
  const medianEui = (() => {
    const euis = buildings.map((b) => b.area_sqm > 0 ? b.total_energy_kwh / b.area_sqm : 0).sort((a, b) => a - b);
    return euis.length ? euis[Math.floor(euis.length / 2)] : 0;
  })();

  const ChartTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || payload.length) {
      // Recharts calls with payload for hovered points; keep default-ish
    }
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
        description="Enterprise Edition — building roster with metered 30-day energy and area-normalized intensity from one shared catalog."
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
              Area-normalized intensity in kWh/m² across the portfolio
            </span>
          </div>
        </div>

        <div style={{ height: 240, width: '100%' }}>
          {buildings.length === 0 ? (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
              Loading your buildings…
            </div>
          ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="2 5" stroke={chartTokens.grid} vertical={false} />
              <XAxis dataKey="building_name" tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} axisLine={{ stroke: chartTokens.grid }} tickLine={false} />
              <YAxis tick={{ fill: chartTokens.textMuted, fontSize: 10, fontFamily: 'IBM Plex Mono' }} unit=" kWh" axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: chartTokens.primary, fillOpacity: 0.06 }} />
              <Bar dataKey="total_energy_kwh" fill={chartTokens.secondary} radius={[2, 2, 0, 0]} name="Total 30D Energy (kWh)" />
            </BarChart>
          </ResponsiveContainer>
          )}
        </div>
      </motion.div>

      {/* Buildings Detailed Roster — from the shared catalog */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {loading && (
          <div className="panel" style={{ padding: '1.5rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
            Loading your buildings…
          </div>
        )}
        {buildings.map((bld) => {
          const eui = bld.area_sqm > 0 ? bld.total_energy_kwh / bld.area_sqm : 0;
          const status = eui > medianEui * 1.15 ? 'High intensity' : eui < medianEui * 0.85 ? 'Low intensity' : 'Near portfolio median';
          const tone = status === 'High intensity' ? chartTokens.danger : status === 'Low intensity' ? 'var(--accent-emerald)' : chartTokens.primary;
          return (
            <motion.div
              key={bld.id}
              variants={itemVariants}
              className="panel-interactive"
              style={{ padding: '1.5rem', borderLeft: `3px solid ${tone}` }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.875rem', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <Building2 size={15} color="var(--brand-primary)" />
                    <h3 className="display-title" style={{ fontSize: '1.05rem', margin: 0 }}>
                      {bld.name}
                    </h3>
                    <span className="tag" style={{ background: 'var(--bg-inset)', color: tone, border: `1px solid ${tone}` }}>
                      {status}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--text-tertiary)', fontSize: '0.75rem', marginTop: 4 }}>
                    <MapPin size={13} /> {bld.location}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <span className="micro-label" style={{ display: 'block', marginBottom: 2 }}>30D average draw</span>
                  <span className="mono-data" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--brand-primary)' }}>
                    {bld.area_sqm > 0 ? Math.round(bld.total_energy_kwh / 720).toLocaleString() : '—'} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>kW</span>
                  </span>
                </div>
              </div>

              <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', padding: '0.85rem 1rem' }}>
                <div>
                  <span className="metric-label" style={{ display: 'block' }}>Gross Usable Area</span>
                  <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>{bld.area_sqm.toLocaleString()} m²</div>
                </div>
                <div>
                  <span className="metric-label" style={{ display: 'block' }}>30D Total Electricity</span>
                  <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--brand-primary)', marginTop: 2 }}>{Math.round(bld.total_energy_kwh).toLocaleString()} kWh</div>
                </div>
                <div>
                  <span className="metric-label" style={{ display: 'block' }}>Energy per m² (EUI)</span>
                  <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--signal)', marginTop: 2 }}>{eui.toFixed(1)} kWh/m²</div>
                </div>
              </div>

              <div style={{ marginTop: '0.9rem', paddingTop: '0.65rem', borderTop: '1px dashed var(--border-subtle)', fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>
                Metered 30-day totals from this building's own meters — the same figures shown on Energy Score and Reports.
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
