import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Home, Cpu, Building2, Check, Mail, ShieldCheck } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { useAuth } from '../context/AuthContext';

const PLANS = [
  {
    id: 'BASIC',
    name: 'Basic',
    tagline: 'Understand your home’s power and your bill',
    price: '₹50',
    per: '/month',
    setup: '₹250 one-time in the first month — we give you 1 monitoring device and install it for free.',
    icon: <Home size={18} />,
    features: [
      'Total home electricity usage, live',
      'Daily, weekly and monthly usage',
      'Estimated bill and bill-spike alerts',
      'Budget Guardian — set a monthly limit',
      'Simple saving tips',
    ],
  },
  {
    id: 'PRO',
    name: 'Pro',
    tagline: 'Know what every appliance is doing',
    price: '₹300',
    per: '/month',
    setup: '+ ₹250 for each extra appliance device you add. Installation is always free.',
    icon: <Cpu size={18} />,
    highlight: true,
    features: [
      'Everything in Basic',
      'Per-appliance meters, costs and history',
      'Hourly usage patterns',
      'Ghost power — waste in empty rooms',
      'Energy Leak Detective (AI)',
      'Savings Simulator and Optimization',
    ],
  },
  {
    id: 'ENTERPRISE',
    name: 'Enterprise',
    tagline: 'One view for your whole organization',
    price: 'Flexible',
    per: 'pricing',
    setup: 'Pricing depends on your number of buildings, floors, rooms and devices.',
    icon: <Building2 size={18} />,
    contactOnly: true,
    features: [
      'Everything in Pro, for every building',
      'Buildings, floors, zones and equipment',
      'Demand forecasting and benchmarking',
      'Team access and organization reports',
      'Onboarding and support included',
    ],
  },
];

export default function SubscriptionPage() {
  const { user, refreshUser } = useAuth();
  const [currentTier, setCurrentTier] = useState<string>(user?.effective_tier || 'BASIC');
  const [switching, setSwitching] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    api.get('/subscription').then((r) => setCurrentTier(r.data.tier)).catch(() => {});
  }, []);

  const changePlan = async (tier: string) => {
    if (tier === currentTier) return;
    if (tier === 'BASIC' && currentTier === 'PRO') {
      const ok = window.confirm('Move to Basic? You will lose appliance-level pages until you upgrade again.');
      if (!ok) return;
    }
    setSwitching(tier);
    setMessage(null);
    try {
      const r = await api.post('/subscription/change', { tier });
      setCurrentTier(r.data.tier);
      await refreshUser();
      setMessage({ kind: 'ok', text: `Done! You are now on the ${r.data.tier === 'PRO' ? 'Pro' : 'Basic'} plan.` });
    } catch (err: any) {
      setMessage({ kind: 'err', text: err.response?.data?.detail || 'Could not change the plan. Please try again.' });
    }
    setSwitching(null);
  };

  return (
    <div>
      <PageHeader
        eyebrow="My account"
        title="Plans & Subscription"
        description="Pick the plan that fits your home or company. Change any time — it takes effect immediately."
        accentIcon={<ShieldCheck size={14} />}
      />

      {message && (
        <div
          className="rise-in"
          style={{
            padding: '0.6rem 0.9rem',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.2rem',
            background: message.kind === 'ok' ? 'var(--accent-emerald-subtle)' : 'var(--accent-rose-subtle)',
            border: `1px solid ${message.kind === 'ok' ? 'var(--accent-emerald)' : 'var(--accent-rose)'}`,
            color: message.kind === 'ok' ? 'var(--accent-emerald)' : 'var(--accent-rose)',
            fontSize: '0.8125rem',
          }}
        >
          {message.text}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.1rem', alignItems: 'stretch' }}>
        {PLANS.map((plan, idx) => {
          const isCurrent = plan.id === currentTier;
          return (
            <motion.div
              key={plan.id}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: idx * 0.1, ease: [0.16, 1, 0.3, 1] }}
              className={isCurrent ? 'panel-elevated corner-ticks' : plan.highlight ? 'panel corner-ticks' : 'panel'}
              style={{
                padding: '1.5rem',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
                borderColor: isCurrent ? 'var(--brand-primary)' : plan.highlight ? 'var(--border-accent)' : undefined,
              }}
            >
              {isCurrent && (
                <span className="tag" style={{ position: 'absolute', top: 14, right: 14, background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>
                  your plan
                </span>
              )}
              {plan.highlight && !isCurrent && (
                <span className="tag" style={{ position: 'absolute', top: 14, right: 14, background: 'var(--signal-subtle)', color: 'var(--signal)' }}>
                  most popular
                </span>
              )}

              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-md)',
                  background: isCurrent ? 'var(--brand-primary-subtle)' : 'var(--bg-inset)',
                  color: isCurrent ? 'var(--brand-primary)' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '0.9rem',
                }}
              >
                {plan.icon}
              </div>

              <h2 className="display-title" style={{ fontSize: '1.1rem', margin: 0 }}>{plan.name}</h2>
              <p style={{ margin: '0.3rem 0 0.9rem', fontSize: '0.78125rem', color: 'var(--text-tertiary)' }}>{plan.tagline}</p>

              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.3rem', marginBottom: '0.4rem' }}>
                <span className="mono-data" style={{ fontSize: '2rem', fontWeight: 600, color: 'var(--text-primary)' }}>{plan.price}</span>
                <span style={{ fontSize: '0.78125rem', color: 'var(--text-tertiary)' }}>{plan.per}</span>
              </div>
              <p style={{ margin: '0 0 1.1rem', fontSize: '0.71875rem', color: 'var(--text-secondary)', lineHeight: 1.5, minHeight: 44 }}>
                {plan.setup}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '1.3rem', flex: 1 }}>
                {plan.features.map((f) => (
                  <div key={f} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.78125rem', color: 'var(--text-secondary)' }}>
                    <Check size={13} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
                    {f}
                  </div>
                ))}
              </div>

              {plan.contactOnly ? (
                <a
                  href="mailto:hello@gridguard.app?subject=Enterprise%20plan%20enquiry&body=Hi%20GridGuard%20team%2C%0A%0AWe%20are%20interested%20in%20an%20Enterprise%20plan.%0A%0ABuildings%3A%20%0AFloors%20per%20building%3A%20%0ARooms%20%2F%20zones%3A%20%0ADevices%20needed%3A%20%0A%0AThanks!"
                  className={isCurrent ? 'btn-secondary' : 'btn-primary'}
                  style={{ width: '100%', textDecoration: 'none' }}
                >
                  <Mail size={14} /> Email us for pricing
                </a>
              ) : isCurrent ? (
                <button className="btn-secondary" disabled style={{ width: '100%', opacity: 0.6 }}>
                  Current plan
                </button>
              ) : (
                <button className="btn-primary" onClick={() => changePlan(plan.id)} disabled={switching !== null} style={{ width: '100%' }}>
                  {switching === plan.id ? 'Switching…' : `Switch to ${plan.name}`}
                </button>
              )}
            </motion.div>
          );
        })}
      </div>

      <div className="mono-data" style={{ marginTop: '1.4rem', fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.12em', textAlign: 'center' }}>
        PRICES ARE PROPOSED DEMO FIGURES · DEVICE COUNTS AND INSTALLATION ARE HANDLED BY THE GRIDGUARD TEAM
      </div>
    </div>
  );
}
