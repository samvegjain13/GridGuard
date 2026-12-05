import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Receipt, AlertTriangle } from 'lucide-react';
import api from '../api/client';
import StatCard from '../components/StatCard';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import type { LiveReading } from '../hooks/useRealtimeData';

export default function BillEstimate({ readings }: { readings: LiveReading[] }) {
  const [bill, setBill] = useState<any>(null);

  useEffect(() => {
    const main = readings.find((r) => r.meter_type === 'main');
    if (main) {
      api.get(`/insights/bill-estimate?meter_id=${main.meter_id}`)
        .then((r) => setBill(r.data))
        .catch(() => {});
    } else {
      api.get('/meters').then((r) => {
        const meters = Array.isArray(r.data) ? r.data : (r.data.items || []);
        const m = meters.find((x: any) => x.meter_type === 'main');
        if (m) {
          api.get(`/insights/bill-estimate?meter_id=${m.id}`).then((res) => setBill(res.data)).catch(() => {});
        }
      }).catch(() => {});
    }
  }, [readings]);

  if (!bill) return <p className="mono-data" style={{ color: 'var(--text-tertiary)', fontSize: '0.8125rem' }}>Compiling billing analytics and rate slab model...</p>;

  return (
    <div>
      <PageHeader
        eyebrow="Billing forecast"
        title="Tariff & Electricity Bill Forecasting"
        description="Dynamic burn-rate projection calculated against tiered domestic & commercial utility tariffs"
        accentIcon={<Receipt size={14} />}
      />

      {/* Hero Metrics */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        <StatCard
          label="Period Accrued Energy"
          value={bill.current_kwh}
          unit="kWh"
          tone="cyan"
          subtext={`${bill.days_elapsed} days recorded`}
          info="Energy recorded by your own meter since the billing cycle started."
        />
        <StatCard
          label="Projected Total Energy"
          value={bill.projected_kwh}
          unit="kWh"
          tone="default"
          subtext="Month-end forecast"
          info="Usage so far, continued at the same daily rate through month end."
        />
        <StatCard
          label="Accrued Cost to Date"
          value={`₹${bill.current_cost_inr.toLocaleString()}`}
          tone="emerald"
          subtext="Actual accrued expense"
          info="Accrued energy × the active slab rate."
        />
        <StatCard
          label="Forecast Invoice Total"
          value={`₹${bill.projected_cost_inr.toLocaleString()}`}
          tone={bill.bill_spike_detected ? 'rose' : 'default'}
          trend={bill.bill_spike_detected ? { value: 25, label: 'Spike' } : undefined}
          subtext="Expected invoice"
          info="Projected energy × the active slab rate — the same projection the alerts and Budget Guardian use."
        />
      </motion.div>

      {/* Slab Details */}
      <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.5rem' }}>
        <div className="micro-label" style={{ marginBottom: 4 }}>Cycle parameters</div>
        <h2 className="display-title" style={{ fontSize: '0.95rem', margin: '0 0 1rem 0' }}>
          Active Billing Cycle & Slab Parameters
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', fontSize: '0.8125rem' }}>
          <div><span style={{ color: 'var(--text-tertiary)' }}>Billing Cycle Window:</span> <strong className="mono-data" style={{ color: 'var(--text-primary)' }}>{bill.billing_cycle_start} → {bill.billing_cycle_end}</strong></div>
          <div><span style={{ color: 'var(--text-tertiary)' }}>Days Elapsed:</span> <strong className="mono-data" style={{ color: 'var(--text-primary)' }}>{bill.days_elapsed} / 30 days</strong></div>
          <div><span style={{ color: 'var(--text-tertiary)' }}>Applied Tariff Tier:</span> <strong className="mono-data" style={{ color: 'var(--signal)' }}>{bill.tariff_slab}</strong></div>
          <div><span style={{ color: 'var(--text-tertiary)' }}>Forecast Model Confidence:</span> <strong className="mono-data" style={{ color: 'var(--accent-emerald)' }}>{bill.confidence_pct}%</strong></div>
        </div>

        {bill.bill_spike_detected && (
          <div style={{ marginTop: '1.5rem', padding: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--accent-rose-subtle)', border: '1px solid var(--accent-rose)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--accent-rose)', fontSize: '0.8125rem', fontWeight: 700 }}>
              <AlertTriangle size={15} /> Bill Spike Anomaly Warning
            </span>
            <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              Current trajectory indicates monthly consumption will exceed 350 kWh. Higher tariff tier (₹7.80/kWh) will be applied across your remaining days.
            </p>
          </div>
        )}
      </motion.div>
    </div>
  );
}
