import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ShieldCheck, Pencil, Check, TrendingUp, TrendingDown, Lightbulb } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';

interface BillEstimate {
  current_kwh: number;
  projected_kwh: number;
  current_cost_inr: number;
  projected_cost_inr: number;
  days_elapsed: number;
  days_remaining: number;
  tariff_slab: string;
  bill_spike_detected: boolean;
}

type Risk = 'ontrack' | 'close' | 'projected' | 'over';

const riskMeta: Record<Risk, { label: string; color: string; bg: string; note: string }> = {
  ontrack: {
    label: 'On track',
    color: 'var(--accent-emerald)',
    bg: 'var(--accent-emerald-subtle)',
    note: 'At this pace you will stay within your budget.',
  },
  close: {
    label: 'Getting close',
    color: 'var(--accent-amber)',
    bg: 'var(--accent-amber-subtle)',
    note: 'You are close to your budget. A few small changes will keep you safe.',
  },
  projected: {
    label: 'On track to exceed',
    color: 'var(--accent-amber)',
    bg: 'var(--accent-amber-subtle)',
    note: 'At this pace you will cross your budget before the month ends — nothing over yet.',
  },
  over: {
    label: 'Over budget',
    color: 'var(--accent-rose)',
    bg: 'var(--accent-rose-subtle)',
    note: 'You have already spent more than your monthly budget.',
  },
};

export default function BudgetGuardian() {
  const chartTokens = useChartTokens();
  const [bill, setBill] = useState<BillEstimate | null>(null);
  const [budget, setBudget] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Prefer this user's own org main meter; the live feed is org-agnostic.
    const load = async () => {
      let meterId: string | null = null;
      try {
        const res = await api.get('/meters');
        const meters = Array.isArray(res.data) ? res.data : (res.data.items || []);
        const main = meters.find((m: any) => m.meter_type === 'main') || meters[0];
        if (main) meterId = main.id;
      } catch {}
      if (!meterId) return;
      api.get(`/insights/bill-estimate?meter_id=${meterId}`).then((r) => setBill(r.data)).catch(() => {});
    };
    load();
    api.get('/insights/budget').then((r) => {
      const b = r.data.monthly_budget_inr;
      setBudget(b);
      if (b) setDraft(String(b));
    }).catch(() => {});
  }, []);

  const saveBudget = async () => {
    const val = parseFloat(draft);
    if (!val || val <= 0) return;
    setSaving(true);
    try {
      const r = await api.put('/insights/budget', { monthly_budget_inr: val });
      setBudget(r.data.monthly_budget_inr);
      setEditing(false);
    } catch {}
    setSaving(false);
  };

  // "Over budget" is reserved for an ACTUAL overrun (spent > budget). A
  // projection past the budget is "On track to exceed" — a warning, not a fact.
  const risk: Risk | null =
    budget && bill
      ? bill.current_cost_inr > budget
        ? 'over'
        : bill.projected_cost_inr > budget
          ? 'projected'
          : bill.projected_cost_inr > budget * 0.85
            ? 'close'
            : 'ontrack'
      : null;

  const pctUsed = budget && bill ? Math.min(150, (bill.current_cost_inr / budget) * 100) : 0;
  const projectedPct = budget && bill ? Math.min(150, (bill.projected_cost_inr / budget) * 100) : 0;
  const safeDaily =
    budget && bill && bill.days_remaining > 0
      ? Math.max(0, (budget - bill.current_cost_inr) / bill.days_remaining)
      : 0;
  const overspend = budget && bill ? Math.max(0, bill.projected_cost_inr - budget) : 0;

  // Plain-language suggestions, scaled to the projected overspend
  const tariff = bill && bill.projected_kwh > 0 ? bill.projected_cost_inr / bill.projected_kwh : 7.0;
  const suggestions =
    risk === 'over' || risk === 'projected' || risk === 'close'
      ? [
          {
            title: 'Run the AC 1 hour less each day',
            save: Math.round(1.5 * tariff * 30),
          },
          {
            title: 'Set the AC to 24°C instead of 21°C',
            save: Math.round(1.2 * tariff * 30),
          },
          {
            title: 'Shorten geyser use by 15 minutes a day',
            save: Math.round(0.6 * tariff * 30),
          },
          {
            title: 'Switch off set-top box and chargers at night',
            save: Math.round(0.3 * tariff * 30),
          },
        ].slice(0, risk === 'close' ? 3 : 4)
      : [];

  const barColor = risk === 'over' ? chartTokens.danger : risk === 'close' || risk === 'projected' ? 'var(--accent-amber)' : 'var(--accent-emerald)';

  return (
    <div>
      <PageHeader
        eyebrow="My home · budget"
        title="Budget Guardian"
        description="Set a monthly budget. GridGuard watches your bill and warns you before you cross it."
        accentIcon={<ShieldCheck size={14} />}
        actions={
          budget && (
            <button className="btn-secondary" onClick={() => { setEditing(true); setDraft(String(budget)); }}>
              <Pencil size={13} /> Change budget
            </button>
          )
        }
      />

      {/* Setup state */}
      {(budget === null || editing) && (
        <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.75rem', marginBottom: '1.4rem' }}>
          <h2 className="display-title" style={{ fontSize: '1.05rem', margin: '0 0 0.35rem' }}>
            {budget === null ? 'Set your monthly budget' : 'Change your monthly budget'}
          </h2>
          <p style={{ margin: '0 0 1.1rem', fontSize: '0.8125rem', color: 'var(--text-secondary)', maxWidth: 520 }}>
            Enter the amount you usually want to spend on electricity in a month. You can change it any time.
          </p>
          <div style={{ display: 'flex', gap: '0.6rem', maxWidth: 360 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <span className="mono-data" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)', fontSize: '0.875rem' }}>
                ₹
              </span>
              <input
                type="number"
                className="input-base"
                style={{ paddingLeft: 28, fontSize: '1rem' }}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="2500"
                min={1}
                onKeyDown={(e) => e.key === 'Enter' && saveBudget()}
              />
            </div>
            <button className="btn-primary" onClick={saveBudget} disabled={saving || !draft}>
              <Check size={14} /> {saving ? 'Saving…' : 'Save'}
            </button>
            {editing && budget !== null && (
              <button className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>
            )}
          </div>
        </motion.div>
      )}

      {/* Dashboard state */}
      {budget !== null && !editing && (
        <>
          {!bill && (
            <div className="panel" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.8125rem' }}>
              Loading your meter readings…
            </div>
          )}

          {bill && (
            <>
              {/* Progress + prediction */}
              <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.4rem', marginBottom: '1.4rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.2rem' }}>
                  <div>
                    <div className="micro-label" style={{ marginBottom: 4 }}>This month so far</div>
                    <div className="mono-data" style={{ fontSize: '2rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      ₹{Math.round(bill.current_cost_inr).toLocaleString()}
                      <span className="mono-data" style={{ fontSize: '0.875rem', color: 'var(--text-tertiary)', fontWeight: 500 }}> / ₹{budget.toLocaleString()}</span>
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                      {bill.current_kwh.toFixed(1)} kWh used · day {bill.days_elapsed} of 30
                    </span>
                  </div>
                  {risk && (
                    <span
                      className="tag"
                      style={{ background: riskMeta[risk].bg, color: riskMeta[risk].color, fontSize: '0.6875rem', padding: '0.35rem 0.75rem' }}
                    >
                      {risk === 'over' || risk === 'projected' ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                      {riskMeta[risk].label}
                    </span>
                  )}
                </div>

                {/* Budget bar */}
                <div style={{ position: 'relative', height: 14, borderRadius: 7, background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', overflow: 'hidden' }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, pctUsed)}%` }}
                    transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                    style={{ height: '100%', borderRadius: 7, background: barColor, opacity: 0.85 }}
                  />
                  {/* Month-end prediction marker */}
                  {projectedPct <= 150 && (
                    <div
                      style={{
                        position: 'absolute',
                        left: `${Math.min(100, projectedPct)}%`,
                        top: -3,
                        bottom: -3,
                        width: 2,
                        background: 'var(--text-primary)',
                        opacity: 0.7,
                      }}
                      title={`Predicted month-end: ₹${Math.round(bill.projected_cost_inr).toLocaleString()}`}
                    />
                  )}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.45rem', fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>
                  <span>{Math.round(pctUsed)}% of budget used</span>
                  {projectedPct <= 150 && (
                    <span>▲ predicted month-end: <strong className="mono-data" style={{ color: risk ? riskMeta[risk].color : 'inherit' }}>₹{Math.round(bill.projected_cost_inr).toLocaleString()}</strong></span>
                  )}
                </div>

                {/* Key numbers */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.8rem', marginTop: '1.3rem' }}>
                  <div className="panel-inset" style={{ padding: '0.8rem 1rem' }}>
                    <span className="micro-label">Predicted bill</span>
                    <div className="mono-data" style={{ fontSize: '1.25rem', fontWeight: 600, color: risk ? riskMeta[risk].color : 'var(--text-primary)', marginTop: 3 }}>
                      ₹{Math.round(bill.projected_cost_inr).toLocaleString()}
                    </div>
                    <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>if usage stays the same</span>
                  </div>
                  <div className="panel-inset" style={{ padding: '0.8rem 1rem' }}>
                    <span className="micro-label">{overspend > 0 ? 'May exceed by' : 'Room left'}</span>
                    <div className="mono-data" style={{ fontSize: '1.25rem', fontWeight: 600, color: overspend > 0 ? chartTokens.danger : 'var(--accent-emerald)', marginTop: 3 }}>
                      ₹{Math.round(overspend > 0 ? overspend : budget - bill.current_cost_inr).toLocaleString()}
                    </div>
                    <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>
                      {overspend > 0 ? 'by month end' : `${bill.days_remaining} days to go`}
                    </span>
                  </div>
                  <div className="panel-inset" style={{ padding: '0.8rem 1rem' }}>
                    <span className="micro-label">Safe daily spend</span>
                    <div className="mono-data" style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 3 }}>
                      ₹{Math.round(safeDaily)}
                    </div>
                    <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>per day, to stay on budget</span>
                  </div>
                </div>

                {risk && (
                  <div style={{ marginTop: '1rem', fontSize: '0.8125rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShieldCheck size={14} color={riskMeta[risk].color} />
                    {riskMeta[risk].note}
                  </div>
                )}
              </motion.div>

              {/* Suggestions */}
              {suggestions.length > 0 && (
                <motion.div variants={itemVariants} className="panel" style={{ padding: '1.4rem' }}>
                  <div className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '1rem' }}>
                    <Lightbulb size={13} color="var(--accent-amber)" />
                    Suggested actions to get back on track
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.8rem' }}>
                    {suggestions.map((s, i) => (
                      <motion.div
                        key={s.title}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                        className="panel-elevated"
                        style={{ padding: '1rem 1.1rem', borderLeft: '3px solid var(--accent-emerald)' }}
                      >
                        <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>{s.title}</div>
                        <div className="mono-data" style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--accent-emerald)', marginTop: 6 }}>
                          saves about ₹{s.save.toLocaleString()} / month
                        </div>
                        <div style={{ fontSize: '0.65625rem', color: 'var(--text-tertiary)', marginTop: 3 }}>estimate — actual savings depend on usage</div>
                      </motion.div>
                    ))}
                  </div>
                </motion.div>
              )}

              <div className="mono-data" style={{ marginTop: '1rem', fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.12em', textAlign: 'center' }}>
                ESTIMATES FROM DEMO METER DATA · YOUR ACTUAL BILL COMES FROM YOUR ELECTRICITY BOARD
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
