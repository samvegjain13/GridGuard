import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldCheck, SearchAlert, Ghost, TrendingUp, Receipt,
  Activity, ChevronDown, ArrowRight, Zap, Check, Home, Cpu, Building2,
} from 'lucide-react';
import SiteNav from '../components/SiteNav';
import Logo from '../components/Logo';

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.6, ease: EASE },
};

/** Ambient 24h load curve — the same instrument trace as the console. */
function LoadCurve() {
  return (
    <svg viewBox="0 0 480 190" width="100%" height="190" style={{ display: 'block' }} aria-hidden>
      <defs>
        <linearGradient id="heroFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity={0.22} />
          <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity={0} />
        </linearGradient>
      </defs>
      {[40, 80, 120, 160].map((y) => (
        <line key={y} x1={0} y1={y} x2={480} y2={y} stroke="var(--grid-line-strong)" strokeWidth={1} />
      ))}
      {[80, 160, 240, 320, 400].map((x) => (
        <line key={x} x1={x} y1={0} x2={x} y2={190} stroke="var(--grid-line-strong)" strokeWidth={1} />
      ))}
      <path
        d="M0,150 C40,148 60,120 90,118 C120,116 130,150 160,152 C190,154 200,110 230,95 C255,82 265,120 290,130 C315,140 330,70 360,55 C385,42 395,95 420,105 C445,115 465,90 480,80 L480,190 L0,190 Z"
        fill="url(#heroFill)"
      />
      <path
        className="flow-path"
        d="M0,150 C40,148 60,120 90,118 C120,116 130,150 160,152 C190,154 200,110 230,95 C255,82 265,120 290,130 C315,140 330,70 360,55 C385,42 395,95 420,105 C445,115 465,90 480,80"
        fill="none"
        stroke="var(--brand-primary)"
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle cx={360} cy={55} r={4} fill="var(--brand-primary)" />
    </svg>
  );
}

const CYCLE = [
  {
    icon: <Activity size={20} />,
    step: '01 · Detect',
    title: 'Spot unusual usage',
    text: 'Live meters watch your power every 30 seconds and flag anything that doesn’t look normal.',
  },
  {
    icon: <SearchAlert size={20} />,
    step: '02 · Understand',
    title: 'Know where and why',
    text: 'Trace any spike to the room or appliance behind it — including things running in empty rooms.',
  },
  {
    icon: <TrendingUp size={20} />,
    step: '03 · Predict',
    title: 'See the bill coming',
    text: 'Forecasts of your usage and month-end bill, so nothing on the invoice surprises you.',
  },
  {
    icon: <Zap size={20} />,
    step: '04 · Optimize',
    title: 'Cut the waste',
    text: 'Plain suggestions with estimated savings — what to switch off, when, and what it saves.',
  },
];

const FEATURES = [
  {
    icon: <Ghost size={18} />,
    name: 'Ghost power',
    text: 'Finds appliances quietly running in empty rooms, and shows roughly what they cost you.',
    tone: 'var(--accent-rose)',
  },
  {
    icon: <SearchAlert size={18} />,
    name: 'Energy Leak Detective',
    text: 'Notices when an appliance slowly starts using more than it should — before the bill does.',
    tone: 'var(--accent-violet)',
  },
  {
    icon: <Receipt size={18} />,
    name: 'Budget Guardian',
    text: 'Set a monthly budget. Get warned before you cross it, with simple ways to stay on track.',
    tone: 'var(--accent-emerald)',
  },
  {
    icon: <TrendingUp size={18} />,
    name: 'Demand forecasting',
    text: 'For companies: predict next week’s demand across every building and avoid peak penalties.',
    tone: 'var(--signal)',
  },
];

const PLANS = [
  {
    id: 'BASIC',
    icon: <Home size={17} />,
    name: 'Basic',
    price: '₹50',
    per: '/month',
    setup: '+ ₹250 one-time first month (1 monitoring device, free installation)',
    features: ['Whole-home live usage', 'Bill estimate & spike alerts', 'Budget Guardian', 'Saving tips'],
  },
  {
    id: 'PRO',
    icon: <Cpu size={17} />,
    name: 'Pro',
    price: '₹300',
    per: '/month',
    setup: '+ ₹250 per extra appliance device · installation always free',
    highlight: true,
    features: ['Everything in Basic', 'Per-appliance costs & history', 'Ghost power & Leak Detective', 'Savings Simulator'],
  },
  {
    id: 'ENTERPRISE',
    icon: <Building2 size={17} />,
    name: 'Enterprise',
    price: 'Flexible',
    per: 'pricing',
    setup: 'Priced by your buildings, floors, rooms and devices.',
    features: ['Everything in Pro, per building', 'Floors, zones & equipment', 'Forecasting & benchmarking', 'Team access & reports'],
  },
];

const FAQS = [
  {
    q: 'How does GridGuard get my electricity data?',
    a: 'A small monitoring unit is installed at your main electricity supply by our team (free installation). It sends readings over Wi-Fi. If you choose Pro, additional small units are clipped onto the appliances you want to track individually. Everything on this demo site uses simulated meter data — clearly labelled — so you can explore before any hardware is installed.',
  },
  {
    q: 'What is "Ghost power"?',
    a: 'Ghost power is electricity being used in a room where nobody is present — for example an AC running in an empty bedroom. GridGuard combines room presence sensors with live power readings, waits for a minimum vacancy time, excludes things that normally run all day (like fridges), and then tells you roughly how much that idle running costs you.',
  },
  {
    q: 'How accurate are the bill estimates?',
    a: 'Bill estimates use your actual metered energy with standard slab tariffs, so they are usually close — but they are estimates. Your official bill comes from your electricity board and can include fixed charges, duties or local tariffs that differ from our assumptions.',
  },
  {
    q: 'What is the difference between Basic and Pro?',
    a: 'Basic watches your whole home as one meter — usage, bill estimate, budget and tips. Pro adds a small meter on each appliance you care about, so you can see exactly what the AC, geyser or refrigerator costs, hour by hour, plus ghost-power and leak detection.',
  },
  {
    q: 'Is my data secure?',
    a: 'Yes. Every user’s data is isolated at the account and organization level, sessions use secure rotating tokens, and all meter data is tied to your account only. We never sell or share your consumption data.',
  },
  {
    q: 'Can GridGuard monitor my office, hotel or factory?',
    a: 'That’s the Enterprise plan. We monitor whole buildings down to floors, zones and individual equipment, with benchmarking, demand forecasting and team access. Pricing depends on the number of buildings, floors, rooms and devices — email us and we will build a plan for you.',
  },
];

function FaqItem({ q, a, open, onToggle }: { q: string; a: string; open: boolean; onToggle: () => void }) {
  return (
    <div className="panel" style={{ overflow: 'hidden' }}>
      <button
        onClick={onToggle}
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
          padding: '1.05rem 1.2rem',
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>{q}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25 }} style={{ color: open ? 'var(--brand-primary)' : 'var(--text-tertiary)', display: 'flex', flexShrink: 0 }}>
          <ChevronDown size={17} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            style={{ overflow: 'hidden' }}
          >
            <p style={{ margin: 0, padding: '0 1.2rem 1.15rem', fontSize: '0.8125rem', lineHeight: 1.65, color: 'var(--text-secondary)', maxWidth: 720 }}>
              {a}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const location = useLocation();

  // Smooth-scroll to a section when arriving with a hash (e.g. from the tour nav)
  useEffect(() => {
    if (location.hash) {
      const el = document.getElementById(location.hash.slice(1));
      if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 80);
    } else {
      window.scrollTo(0, 0);
    }
  }, [location]);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)' }}>
      <SiteNav />

      {/* ── Hero ────────────────────────────────────────────── */}
      <section className="grid-canvas" style={{ borderBottom: '1px solid var(--border-subtle)', overflow: 'hidden' }}>
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '4.5rem 1.5rem 4rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '3rem', alignItems: 'center' }}>
          <motion.div initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, ease: EASE }}>
            <div className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1.1rem' }}>
              <span className="live-dot" />
              Live energy monitoring · demo data
            </div>
            <h1 className="display-title" style={{ fontSize: 'clamp(2.2rem, 4.6vw, 3.4rem)', lineHeight: 1.04, margin: 0 }}>
              Every watt,<br />
              <span style={{ color: 'var(--brand-primary)' }}>accounted for.</span>
            </h1>
            <p style={{ margin: '1.2rem 0 0', fontSize: '1rem', lineHeight: 1.65, color: 'var(--text-secondary)', maxWidth: 480 }}>
              Your electricity bill tells you what you owe. GridGuard tells you
              <strong style={{ color: 'var(--text-primary)' }}> why</strong> — which appliance, which room,
              which hour — and how to bring it down. For homes, appliance geeks and whole companies.
            </p>
            <div style={{ display: 'flex', gap: '0.7rem', marginTop: '1.8rem', flexWrap: 'wrap' }}>
              <Link to="/login?mode=register" className="btn-primary" style={{ textDecoration: 'none', padding: '0.7rem 1.4rem', fontSize: '0.875rem' }}>
                Get started — it's quick <ArrowRight size={15} />
              </Link>
              <Link to="/see-how-it-works" className="btn-secondary" style={{ textDecoration: 'none', padding: '0.7rem 1.4rem', fontSize: '0.875rem' }}>
                See how it works
              </Link>
            </div>
            {/* Stat strip — equal columns so the spacing reads even */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, auto)', gap: '1.6rem', marginTop: '2.2rem', justifyContent: 'start' }}>
              {[
                ['30 s', 'live update speed'],
                ['DETECT → OPTIMIZE', 'the full picture'],
                ['From ₹50/mo', 'no hidden fees'],
              ].map(([v, l]) => (
                <div key={l} style={{ minWidth: 110 }}>
                  <div className="mono-data" style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)' }}>{v}</div>
                  <div style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)', marginTop: 2 }}>{l}</div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Deliberate amber backing card — a visible offset along the full
              bottom-right edge, not an accidental sliver. */}
          <motion.div
            initial={{ opacity: 0, y: 26 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EASE, delay: 0.15 }}
            style={{ position: 'relative' }}
          >
            <div
              aria-hidden
              style={{
                position: 'absolute',
                top: 14,
                left: 14,
                right: -14,
                bottom: -14,
                background: 'var(--brand-primary-subtle)',
                border: '1px solid var(--border-accent)',
                borderRadius: 'var(--radius-lg)',
              }}
            />
            <div
              className="panel-elevated corner-ticks scan-sweep"
              style={{ position: 'relative', padding: '1.25rem 1.25rem 0.9rem' }}
            >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.7rem' }}>
              <span className="micro-label">Network load · 24h</span>
              <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--brand-primary)', letterSpacing: '0.1em' }}>PEAK 18:40</span>
            </div>
            <LoadCurve />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem', marginTop: '0.9rem', paddingBottom: '0.3rem' }}>
              {[
                ['NOW', '2.4 kW'],
                ['TODAY', '12.4 kWh'],
                ['BILL SO FAR', '₹81'],
              ].map(([l, v]) => (
                <div key={l} className="panel-inset" style={{ padding: '0.55rem 0.7rem' }}>
                  <div className="micro-label" style={{ fontSize: '0.5rem' }}>{l}</div>
                  <div className="mono-data" style={{ fontSize: '0.95rem', fontWeight: 600, marginTop: 2 }}>{v}</div>
                </div>
              ))}
            </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── How it works ────────────────────────────────────── */}
      <section id="how" style={{ maxWidth: 1160, margin: '0 auto', padding: '4.5rem 1.5rem' }}>
        <motion.div {...fadeUp} style={{ textAlign: 'center', marginBottom: '3rem' }}>
          <div className="micro-label" style={{ marginBottom: '0.7rem' }}>What GridGuard does</div>
          <h2 className="display-title" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', margin: 0 }}>
            From raw meter readings to money in your pocket
          </h2>
          <p style={{ margin: '0.8rem auto 0', fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: 560 }}>
            Most meters only count. GridGuard follows a simple cycle — so every alert ends in an action.
          </p>
        </motion.div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
          {CYCLE.map((c, i) => (
            <motion.div
              key={c.step}
              initial={{ opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.55, ease: EASE, delay: i * 0.1 }}
              className="panel-interactive"
              style={{ padding: '1.4rem 1.3rem', borderTop: '3px solid var(--brand-primary)' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.9rem' }}>
                <div
                  style={{
                    width: 38, height: 38, borderRadius: 'var(--radius-md)',
                    background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  {c.icon}
                </div>
                <span className="micro-label" style={{ color: 'var(--brand-primary)' }}>{c.step}</span>
              </div>
              <h3 className="display-title" style={{ fontSize: '1rem', margin: '0 0 0.45rem' }}>{c.title}</h3>
              <p style={{ margin: 0, fontSize: '0.8125rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>{c.text}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── Signature features ──────────────────────────────── */}
      <section style={{ background: 'var(--bg-surface)', borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '4.5rem 1.5rem' }}>
          <motion.div {...fadeUp} style={{ marginBottom: '2.8rem' }}>
            <div className="micro-label" style={{ marginBottom: '0.7rem' }}>Signature tools</div>
            <h2 className="display-title" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', margin: 0 }}>
              Not just charts — answers
            </h2>
          </motion.div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            {FEATURES.map((f, i) => (
              <motion.div
                key={f.name}
                initial={{ opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ duration: 0.55, ease: EASE, delay: i * 0.08 }}
                className="panel"
                style={{ padding: '1.4rem 1.3rem', borderLeft: `3px solid ${f.tone}` }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.6rem', color: f.tone }}>
                  {f.icon}
                  <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>{f.name}</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.8125rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>{f.text}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Plans ───────────────────────────────────────────── */}
      <section id="plans" className="grid-canvas" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '4.5rem 1.5rem' }}>
          <motion.div {...fadeUp} style={{ textAlign: 'center', marginBottom: '2.8rem' }}>
            <div className="micro-label" style={{ marginBottom: '0.7rem' }}>Plans & pricing</div>
            <h2 className="display-title" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', margin: 0 }}>
              Start small. Grow when you're ready.
            </h2>
            <p style={{ margin: '0.8rem auto 0', fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: 520 }}>
              One platform, three products. Change your plan any time from inside the app.
            </p>
          </motion.div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '1.1rem', maxWidth: 1000, margin: '0 auto' }}>
            {PLANS.map((p, i) => (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ duration: 0.55, ease: EASE, delay: i * 0.1 }}
                className={p.highlight ? 'panel-elevated corner-ticks' : 'panel'}
                style={{ padding: '1.6rem 1.5rem', display: 'flex', flexDirection: 'column', borderColor: p.highlight ? 'var(--brand-primary)' : undefined, position: 'relative' }}
              >
                {p.highlight && (
                  <span className="tag" style={{ position: 'absolute', top: 14, right: 14, background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>
                    most popular
                  </span>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', marginBottom: '0.8rem' }}>
                  {p.icon}
                  <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>{p.name}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.3rem' }}>
                  <span className="mono-data" style={{ fontSize: '2.1rem', fontWeight: 600, color: 'var(--text-primary)' }}>{p.price}</span>
                  <span style={{ fontSize: '0.8125rem', color: 'var(--text-tertiary)' }}>{p.per}</span>
                </div>
                <p style={{ margin: '0.5rem 0 1.1rem', fontSize: '0.71875rem', color: 'var(--text-secondary)', lineHeight: 1.5, minHeight: 42 }}>{p.setup}</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1, marginBottom: '1.3rem' }}>
                  {p.features.map((f) => (
                    <div key={f} style={{ display: 'flex', gap: '0.5rem', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                      <Check size={14} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
                      {f}
                    </div>
                  ))}
                </div>
                <Link
                  to="/login?mode=register"
                  className={p.highlight ? 'btn-primary' : 'btn-secondary'}
                  style={{ textDecoration: 'none', width: '100%', justifyContent: 'center' }}
                >
                  {p.id === 'ENTERPRISE' ? 'Start with Enterprise' : `Choose ${p.name}`}
                </Link>
              </motion.div>
            ))}
          </div>
          <p style={{ textAlign: 'center', marginTop: '1.4rem', fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>
            Prices are proposed figures for this release. Hardware counts and installation are handled by the GridGuard team.
          </p>
        </div>
      </section>

      {/* ── About ───────────────────────────────────────────── */}
      <section style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-subtle)' }}>
        <div style={{ maxWidth: 780, margin: '0 auto', padding: '4.5rem 1.5rem', textAlign: 'center' }}>
          <motion.div {...fadeUp}>
            <div className="micro-label" style={{ marginBottom: '0.7rem' }}>About us</div>
            <h2 className="display-title" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', margin: 0 }}>
              Bills arrive with a number. We give you the story.
            </h2>
            <p style={{ margin: '1.1rem auto 0', fontSize: '0.9rem', lineHeight: 1.75, color: 'var(--text-secondary)', textAlign: 'left' }}>
              GridGuard started with a simple frustration: the electricity bill arrives, the number is bigger than
              last time, and nobody can say why. We built the platform we wanted — a small device at the meter,
              honest software on top, and answers in plain language. Today GridGuard watches homes appliance by
              appliance, and organizations building by building. We believe energy savings shouldn't need an
              engineering degree: <strong style={{ color: 'var(--text-primary)' }}>detect what's unusual, understand where and why,
              predict what's coming, and optimize with confidence.</strong>
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '1.6rem', marginTop: '2rem', flexWrap: 'wrap' }}>
              {[
                ['Households', 'understand the bill'],
                ['Prosumer homes', 'master every appliance'],
                ['Companies', 'run leaner buildings'],
              ].map(([t, d]) => (
                <div key={t} className="panel-inset" style={{ padding: '0.8rem 1.2rem' }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.875rem', color: 'var(--text-primary)' }}>{t}</div>
                  <div style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)', marginTop: 2 }}>{d}</div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── FAQ ─────────────────────────────────────────────── */}
      <section id="faq" style={{ maxWidth: 820, margin: '0 auto', padding: '4.5rem 1.5rem' }}>
        <motion.div {...fadeUp} style={{ textAlign: 'center', marginBottom: '2.4rem' }}>
          <div className="micro-label" style={{ marginBottom: '0.7rem' }}>FAQ</div>
          <h2 className="display-title" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', margin: 0 }}>
            Questions people ask us
          </h2>
        </motion.div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {FAQS.map((f, i) => (
            <motion.div key={f.q} {...fadeUp} transition={{ ...fadeUp.transition, delay: i * 0.05 }}>
              <FaqItem q={f.q} a={f.a} open={openFaq === i} onToggle={() => setOpenFaq(openFaq === i ? null : i)} />
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── Final CTA ───────────────────────────────────────── */}
      <section className="grid-canvas" style={{ borderTop: '1px solid var(--border-subtle)' }}>
        <div style={{ maxWidth: 700, margin: '0 auto', padding: '4.5rem 1.5rem', textAlign: 'center' }}>
          <motion.div {...fadeUp}>
            <ShieldCheck size={34} color="var(--brand-primary)" style={{ marginBottom: '1rem' }} />
            <h2 className="display-title" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', margin: 0 }}>
              Your next bill doesn't have to be a surprise.
            </h2>
            <p style={{ margin: '1rem auto 1.8rem', fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: 480 }}>
              Create an account and explore the full console with simulated meters — no hardware needed to look around.
            </p>
            <Link to="/login?mode=register" className="btn-primary" style={{ textDecoration: 'none', padding: '0.75rem 1.6rem', fontSize: '0.9rem' }}>
              Get started now <ArrowRight size={15} />
            </Link>
          </motion.div>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer style={{ borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '2rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <Logo size="sm" />
          <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.14em' }}>
            DEMO MODE · METER DATA IS SIMULATED · HELLO@GRIDGUARD.APP
          </span>
          <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.14em' }}>
            © 2026 GRIDGUARD
          </span>
        </div>
      </footer>
    </div>
  );
}
