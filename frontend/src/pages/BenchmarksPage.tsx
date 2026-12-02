import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Award } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

export default function BenchmarksPage() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.get('/insights/benchmarks').then((r) => setData(r.data)).catch(() => {});
  }, []);

  if (!data) {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '1rem 0' }}>
        <span className="live-dot" />
        <span className="micro-label">Calculating energy scores...</span>
      </div>
    );
  }

  const ratingTone = (rating: string) => {
    if (rating === 'Top 25%') return { color: 'var(--accent-emerald)', bg: 'var(--accent-emerald-subtle)' };
    if (rating === 'Average') return { color: 'var(--accent-amber)', bg: 'var(--accent-amber-subtle)' };
    return { color: 'var(--accent-rose)', bg: 'var(--accent-rose-subtle)' };
  };

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · benchmarking"
        title="Facility Energy Intensity Benchmarking"
        description="Compare buildings fairly using energy per square metre, scored against similar facilities."
        accentIcon={<Award size={14} />}
      />

      {/* Benchmark List */}
      <motion.div variants={itemVariants} className="panel" style={{ padding: '1.5rem' }}>
        <div style={{ marginBottom: '1.1rem' }}>
          <div className="micro-label" style={{ marginBottom: 4 }}>Peer Benchmarking</div>
          <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
            How your buildings rank
          </h2>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <th className="micro-label" style={{ textAlign: 'left', padding: '0 0.75rem 0.6rem 0' }}>Facility</th>
              <th className="micro-label" style={{ textAlign: 'right', padding: '0 0.75rem 0.6rem' }}>kWh per m²</th>
              <th className="micro-label" style={{ textAlign: 'right', padding: '0 0.75rem 0.6rem' }}>Industry Median</th>
              <th className="micro-label" style={{ textAlign: 'right', padding: '0 0.75rem 0.6rem' }}>Carbon kg CO₂e</th>
              <th className="micro-label" style={{ textAlign: 'right', padding: '0 0 0.6rem 0' }}>Performance</th>
            </tr>
          </thead>
          <tbody>
            {data.items?.map((b: any) => {
              const tone = ratingTone(b.performance_rating);
              return (
                <tr
                  key={b.building_id}
                  style={{ borderBottom: '1px solid var(--border-subtle)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <td style={{ padding: '0.9rem 0.75rem 0.9rem 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <span style={{ width: 3, height: 22, borderRadius: 2, background: tone.color, flexShrink: 0 }} />
                      <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>{b.building_name}</span>
                    </div>
                  </td>
                  <td className="mono-data" style={{ padding: '0.9rem 0.75rem', textAlign: 'right', fontSize: '0.875rem', color: 'var(--text-primary)' }}>
                    {b.energy_intensity_kwh_sqm}
                  </td>
                  <td className="mono-data" style={{ padding: '0.9rem 0.75rem', textAlign: 'right', fontSize: '0.875rem', color: 'var(--text-tertiary)' }}>
                    {b.benchmark_median}
                  </td>
                  <td className="mono-data" style={{ padding: '0.9rem 0.75rem', textAlign: 'right', fontSize: '0.875rem', color: 'var(--accent-rose)' }}>
                    {b.carbon_emissions_kg}
                  </td>
                  <td style={{ padding: '0.9rem 0', textAlign: 'right' }}>
                    <span className="tag" style={{ background: tone.bg, color: tone.color }}>{b.performance_rating}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </motion.div>
    </div>
  );
}
