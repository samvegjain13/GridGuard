import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Gauge, Trophy, Wrench, Check } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import AnimatedNumber from '../components/ui/AnimatedNumber';
import InfoTip from '../components/ui/InfoTip';

interface ScoreItem {
  building_id: string;
  building_name: string;
  area_sqm: number;
  total_kwh_30d: number;
  eui: number;
  eui_benchmark: number;
  eui_score: number;
  stability_score: number;
  open_alerts: number;
  load_factor: number;
  load_score: number;
  score: number;
  rating: string;
  biggest_lever: string;
  lever_points_available: number;
}

function ratingColor(rating: string) {
  if (rating === 'Leading') return 'var(--accent-emerald)';
  if (rating === 'Steady') return 'var(--brand-primary)';
  if (rating === 'Improving') return 'var(--accent-amber)';
  return 'var(--accent-rose)';
}

function Bar({ label, value, max, color, info }: { label: string; value: number; max: number; color: string; info?: string }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span className="micro-label">
          {label}
          {info && <InfoTip text={info} />}
        </span>
        <span className="mono-data" style={{ fontSize: '0.65625rem', color: 'var(--text-secondary)' }}>
          {value} / {max}
        </span>
      </div>
      <div style={{ height: 7, borderRadius: 4, background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', overflow: 'hidden' }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${(value / max) * 100}%` }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
          style={{ height: '100%', borderRadius: 4, background: color, opacity: 0.85 }}
        />
      </div>
    </div>
  );
}

export default function EnergyScorePage() {
  const [items, setItems] = useState<ScoreItem[]>([]);
  const [orgAverage, setOrgAverage] = useState<number | null>(null);
  const [weakest, setWeakest] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/insights/energy-score')
      .then((r) => {
        setItems(r.data.items || []);
        setOrgAverage(r.data.org_average);
        setWeakest(r.data.weakest);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · insights"
        title="Organization Energy Score"
        description="One fair 0–100 score per building — normalized by floor area, so a cold storage and an office compare on performance, not raw size."
        accentIcon={<Gauge size={14} />}
      />

      {loading && (
        <div className="panel" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.8125rem' }}>
          Scoring your buildings…
        </div>
      )}

      {!loading && items.length === 0 && (
        <div className="panel corner-ticks" style={{ padding: '2.5rem', textAlign: 'center' }}>
          <Gauge size={26} color="var(--text-tertiary)" style={{ margin: '0 auto 0.75rem' }} />
          <h2 className="display-title" style={{ fontSize: '1rem', margin: '0 0 0.4rem' }}>Nothing to score yet</h2>
          <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', maxWidth: 420, margin: '0 auto' }}>
            Register buildings with main meters and 30 days of readings — scores appear automatically.
          </p>
        </div>
      )}

      {!loading && items.length > 0 && (
        <>
          {/* Org summary */}
          <motion.div variants={itemVariants} className="panel-elevated corner-ticks" style={{ padding: '1.4rem', marginBottom: '1.4rem', display: 'grid', gridTemplateColumns: 'minmax(180px, auto) 1fr', gap: '1.6rem', alignItems: 'center' }}>
            <div style={{ textAlign: 'center' }}>
              <div className="micro-label" style={{ marginBottom: 6 }}>Organization score</div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 4 }}>
                <AnimatedNumber value={orgAverage || 0} className="mono-data" style={{ fontSize: '3rem', fontWeight: 600, color: 'var(--brand-primary)', lineHeight: 1 }} />
                <span className="mono-data" style={{ fontSize: '1rem', color: 'var(--text-tertiary)' }}>/ 100</span>
              </div>
              <div style={{ marginTop: 6, fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>average of {items.length} buildings</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div className="panel-inset" style={{ padding: '0.7rem 1rem', display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                <Trophy size={15} color="var(--accent-emerald)" style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                  Best performer: <strong style={{ color: 'var(--text-primary)' }}>{items[0]?.building_name}</strong>
                  <span className="mono-data" style={{ fontSize: '0.65625rem', color: 'var(--accent-emerald)', marginLeft: 6 }}>
                    {items[0]?.score} / 100
                  </span>
                </span>
              </div>
              {weakest && (
                <div className="panel-inset" style={{ padding: '0.7rem 1rem', display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                  <Wrench size={15} color="var(--accent-amber)" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                    Biggest opportunity: <strong style={{ color: 'var(--text-primary)' }}>{weakest.name}</strong> — improve its{' '}
                    <strong style={{ color: 'var(--accent-amber)' }}>{weakest.biggest_lever}</strong> for up to{' '}
                    <strong className="mono-data" style={{ color: 'var(--text-primary)' }}>{weakest.lever_points_available} pts</strong>
                  </span>
                </div>
              )}
            </div>
          </motion.div>

          {/* Per-building cards, ranked */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.1rem' }}>
            {items.map((b, idx) => {
              const rc = ratingColor(b.rating);
              const best = idx === 0;
              return (
                <motion.div
                  key={b.building_id}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: idx * 0.09, ease: [0.16, 1, 0.3, 1] }}
                  className={best ? 'panel-elevated corner-ticks' : 'panel'}
                  style={{ padding: '1.3rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '0.9rem', borderColor: best ? 'var(--accent-emerald)' : undefined }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        {best && <Trophy size={13} color="var(--accent-emerald)" style={{ flexShrink: 0 }} />}
                        <h3 className="display-title" style={{ fontSize: '0.95rem', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {b.building_name}
                        </h3>
                      </div>
                      <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
                        {b.area_sqm.toLocaleString()} M² · {Math.round(b.total_kwh_30d).toLocaleString()} KWH / 30D
                      </span>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div className="mono-data" style={{ fontSize: '1.9rem', fontWeight: 600, color: rc, lineHeight: 1 }}>
                        {b.score}
                      </div>
                      <span className="tag" style={{ background: `color-mix(in srgb, ${rc} 12%, transparent)`, color: rc, marginTop: 3 }}>
                        {b.rating}
                      </span>
                    </div>
                  </div>

                  {/* Component bars */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    <Bar
                      label="Efficiency (EUI vs benchmark)"
                      value={b.eui_score}
                      max={50}
                      color="var(--brand-primary)"
                      info="Energy per square metre over 30 days, scored against other buildings of the same type."
                    />
                    <Bar
                      label="Stability (open alerts)"
                      value={b.stability_score}
                      max={25}
                      color="var(--signal)"
                      info="Deducts points for each open alert on this building's meters in the last 30 days."
                    />
                    <Bar
                      label="Load factor (steady draw)"
                      value={b.load_score}
                      max={25}
                      color="var(--accent-amber)"
                      info="Average vs peak draw from 30 days of metered data — steadier operation scores higher."
                    />
                  </div>

                  {/* Facts */}
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span className="mono-data" style={{ fontSize: '0.5625rem', letterSpacing: '0.06em', padding: '0.22rem 0.55rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      EUI {b.eui} / {b.eui_benchmark} kWh/m²
                    </span>
                    <span className="mono-data" style={{ fontSize: '0.5625rem', letterSpacing: '0.06em', padding: '0.22rem 0.55rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      LOAD FACTOR {Math.round(b.load_factor * 100)}%
                    </span>
                    <span className="mono-data" style={{ fontSize: '0.5625rem', letterSpacing: '0.06em', padding: '0.22rem 0.55rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      {b.open_alerts} OPEN ALERTS
                    </span>
                  </div>

                  {/* Lever */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.71875rem', color: 'var(--text-secondary)', borderTop: '1px dashed var(--border-muted)', paddingTop: '0.7rem' }}>
                    <Check size={13} color="var(--accent-emerald)" style={{ flexShrink: 0 }} />
                    Biggest lever: <strong style={{ color: 'var(--text-primary)' }}>{b.biggest_lever}</strong> — up to{' '}
                    <strong className="mono-data" style={{ color: 'var(--text-primary)' }}>{b.lever_points_available} pts</strong> available
                  </div>
                </motion.div>
              );
            })}
          </div>

          <div className="mono-data" style={{ marginTop: '1.4rem', fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.12em', textAlign: 'center' }}>
            SCORE = EFFICIENCY (50) + STABILITY (25) + LOAD FACTOR (25) · NORMALIZED BY FLOOR AREA · SIMULATED DATA
          </div>
        </>
      )}
    </div>
  );
}
