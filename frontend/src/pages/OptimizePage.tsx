import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Sparkles, Check } from 'lucide-react';
import api from '../api/client';
import StatCard from '../components/StatCard';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

export default function OptimizePage() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.get('/insights/optimization').then((r) => setData(r.data)).catch(() => {});
  }, []);

  if (!data) return <p className="mono-data" style={{ color: 'var(--text-tertiary)', fontSize: '0.75rem', letterSpacing: '0.08em' }}>Analyzing occupancy patterns and energy waste...</p>;

  return (
    <div>
      <PageHeader
        eyebrow="Pro suite · optimization"
        title="Automated Waste Elimination & Recommendations"
        description="Simple changes that cut standby and cooling waste, ranked by savings."
        accentIcon={<Sparkles size={14} />}
      />

      {/* Metrics */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        <StatCard
          label="Facility Waste Score"
          value={data.waste_score}
          unit="/ 100"
          tone={data.waste_score > 65 ? 'emerald' : 'rose'}
          subtext="Higher is cleaner"
        />
        <StatCard
          label="Avoidable Monthly Waste"
          value={data.monthly_avoidable_kwh}
          unit="kWh"
          tone="amber"
          subtext="Parasitic loads"
        />
        <StatCard
          label="Potential Monthly Cost Savings"
          value={`₹${data.monthly_avoidable_inr.toLocaleString()}`}
          tone="emerald"
          subtext="Recoverable savings"
        />
      </motion.div>

      {/* Suggestions List */}
      <motion.div variants={itemVariants} style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
        {data.suggestions?.map((s: any, idx: number) => {
          const isHigh = s.priority === 'High';
          const priorityColor = isHigh ? 'var(--accent-rose)' : 'var(--accent-amber)';

          return (
            <div
              key={idx}
              className="panel"
              style={{
                padding: '1.25rem',
                borderLeft: `3px solid ${priorityColor}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <span style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {s.appliance_name}
                  </span>
                  <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em', marginLeft: 8 }}>
                    {String(s.room_name).toUpperCase()}{s.category && s.category !== s.room_name ? ` · ${String(s.category).toUpperCase()}` : ''}
                  </span>
                </div>

                <span className="mono-data" style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--accent-emerald)' }}>
                  Save ₹{s.potential_savings_inr_month}/mo ({s.potential_savings_kwh_month} kWh)
                </span>
              </div>

              <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {s.recommendation}
              </p>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.65rem', borderTop: '1px solid var(--border-subtle)' }}>
                <span
                  className="tag"
                  style={{ background: isHigh ? 'var(--accent-rose-subtle)' : 'var(--accent-amber-subtle)', color: priorityColor }}
                >
                  Priority: {s.priority}
                </span>

                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.25rem 0.65rem' }}
                  onClick={() => alert(`Automation applied for ${s.appliance_name}`)}
                >
                  <Check size={13} /> Activate Rule
                </button>
              </div>
            </div>
          );
        })}
      </motion.div>
    </div>
  );
}
