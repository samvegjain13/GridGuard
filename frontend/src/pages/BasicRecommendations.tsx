import { motion } from 'motion/react';
import { Sparkles, Lightbulb } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

const impactTone: Record<string, { color: string; bg: string }> = {
  High: { color: 'var(--accent-rose)', bg: 'var(--accent-rose-subtle)' },
  Medium: { color: 'var(--accent-amber)', bg: 'var(--accent-amber-subtle)' },
  Low: { color: 'var(--accent-emerald)', bg: 'var(--accent-emerald-subtle)' },
};

export default function BasicRecommendations() {
  const tips = [
    {
      id: 'tip-1',
      title: 'Thermostat Setpoint Calibration',
      savings: '₹620 / month (approx 80 kWh)',
      category: 'Cooling Efficiency',
      impact: 'High',
      text: 'Increasing target AC thermostat from 21°C to 24°C reduces seasonal compressor runtime by 18% without compromising thermal comfort.',
      action: 'Set daytime AC setpoint to 24°C',
    },
    {
      id: 'tip-2',
      title: 'Water Heater Pre-Heating Optimization',
      savings: '₹340 / month (approx 44 kWh)',
      category: 'Geyser Management',
      impact: 'Medium',
      text: 'Switching off the 25L storage water heater 20 minutes before bathing leverages residual tank heat and eliminates unnecessary reheating cycles.',
      action: 'Activate manual timer switch',
    },
    {
      id: 'tip-3',
      title: 'Evening Slab Avoidance Protocol',
      savings: '₹480 / month (approx 62 kWh)',
      category: 'Peak Tariff Avoidance',
      impact: 'Medium',
      text: 'Shifting heavy domestic washing machine runs from peak hours (18:00 – 21:00) to off-peak daytime hours prevents higher billing slab brackets.',
      action: 'Shift laundry schedule to weekend morning',
    },
    {
      id: 'tip-4',
      title: 'Standby Vampire Load Elimination',
      savings: '₹210 / month (approx 28 kWh)',
      category: 'Phantom Load',
      impact: 'Low',
      text: 'Living room entertainment hubs and microwave displays consume 15-25W continuous standby power when unused.',
      action: 'Use master power strip switch at night',
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Efficiency directives"
        title="Household Energy Tips & Bill Reduction Plan"
        description="Household Plan — High-impact practical adjustments tailored to residential tariff brackets and aggregate load patterns"
        accentIcon={<Sparkles size={14} />}
      />

      {/* Aggregate Savings Banner */}
      <motion.div
        variants={itemVariants}
        className="panel corner-ticks"
        style={{ padding: '1.5rem', marginBottom: '1.5rem', borderLeft: '4px solid var(--brand-primary)' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <span className="metric-label">Cumulative Achievable Savings</span>
            <div className="metric-value" style={{ color: 'var(--brand-primary)', marginTop: 4 }}>
              ₹1,650 <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-secondary)' }}>/ month reduction</span>
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>
              Corresponds to ~214 kWh avoidable domestic electricity burn
            </span>
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <div className="panel-inset" style={{ textAlign: 'center', padding: '0.5rem 1rem' }}>
              <span className="micro-label">Tariff Slab Risk</span>
              <div className="mono-data" style={{ fontSize: '0.9375rem', fontWeight: 700, color: 'var(--accent-amber)' }}>Moderate</div>
            </div>
            <div className="panel-inset" style={{ textAlign: 'center', padding: '0.5rem 1rem' }}>
              <span className="micro-label">Actions Pending</span>
              <div className="mono-data" style={{ fontSize: '0.9375rem', fontWeight: 700, color: 'var(--brand-primary)' }}>4 Recommended</div>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Actionable Cards Grid */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
        {tips.map((tip) => {
          const impact = impactTone[tip.impact] ?? impactTone.Low;
          return (
            <div
              key={tip.id}
              className="panel-elevated"
              style={{
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.6rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="micro-label">{tip.category}</span>
                  <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                    <span className="tag" style={{ background: impact.bg, color: impact.color }}>
                      {tip.impact} impact
                    </span>
                    <span className="tag" style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>
                      {tip.savings}
                    </span>
                  </div>
                </div>

                <h3 className="display-title" style={{ fontSize: '0.95rem', margin: '0 0 0.5rem 0' }}>
                  {tip.title}
                </h3>

                <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  {tip.text}
                </p>
              </div>

              <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Lightbulb size={13} color="var(--accent-amber)" /> Recommended Step
                </span>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem' }}
                  onClick={() => alert(`Marked guideline "${tip.title}" as acknowledged.`)}
                >
                  Acknowledge Tip
                </button>
              </div>
            </div>
          );
        })}
      </motion.div>
    </div>
  );
}
