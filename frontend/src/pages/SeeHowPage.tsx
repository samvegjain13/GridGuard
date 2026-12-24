import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft, ArrowRight, Home, Cpu, Building2, Wifi, Server,
  Play, RotateCcw, ShieldCheck, Zap,
} from 'lucide-react';
import SiteNav from '../components/SiteNav';
import Twin3D, { type BuildingT } from '../components/twin3d/Twin3D';

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
type Tier = 'BASIC' | 'PRO' | 'ENTERPRISE';

/* ────────────────────────────────────────────────────────────
   Digital-twin scene model
   ──────────────────────────────────────────────────────────── */
const SCENES: Record<Tier, { buildings: BuildingT[] }> = {
  BASIC: {
    buildings: [
      {
        name: 'Sharma Residence · 2 floors',
        floors: [
          {
            name: 'First Floor',
            rooms: [
              { name: 'Master Bedroom', appliances: [{ name: 'Split AC 1.5T', w: 1480 }, { name: 'Ceiling Fan', w: 75 }] },
              { name: 'Study', appliances: [{ name: 'PC + Monitor', w: 190 }, { name: 'Lights', w: 60 }] },
            ],
          },
          {
            name: 'Ground Floor',
            rooms: [
              { name: 'Living Room', appliances: [{ name: 'TV + Setup box', w: 140 }, { name: 'Lights', w: 80 }] },
              { name: 'Kitchen & Utility', appliances: [{ name: 'Fridge 260L', w: 150, alwaysOn: true }, { name: 'Microwave', w: 1200 }] },
            ],
          },
        ],
      },
    ],
  },
  PRO: {
    buildings: [
      {
        name: 'Verma Household · 3 floors',
        floors: [
          {
            name: 'Floor 2',
            rooms: [
              { name: 'Master Bedroom', appliances: [{ name: 'Split AC 1.5T', w: 1480 }, { name: 'Geyser 25L', w: 2000 }] },
              { name: 'Kids Room', appliances: [{ name: 'Split AC 1T', w: 1100 }, { name: 'Lights', w: 60 }] },
            ],
          },
          {
            name: 'Floor 1',
            rooms: [
              { name: 'Living Room', appliances: [{ name: 'TV + Console', w: 220 }, { name: 'Desert Cooler', w: 230 }] },
              { name: 'Dining', appliances: [{ name: 'Lights', w: 90 }] },
            ],
          },
          {
            name: 'Ground Floor',
            rooms: [
              { name: 'Kitchen', appliances: [{ name: 'Fridge 260L', w: 150, alwaysOn: true }, { name: 'Mixer Grinder', w: 750 }] },
              { name: 'Utility', appliances: [{ name: 'Washing Machine', w: 500 }, { name: 'WiFi Router', w: 12, alwaysOn: true }] },
            ],
          },
        ],
      },
    ],
  },
  ENTERPRISE: {
    buildings: [
      {
        name: 'Tower A · Corporate HQ',
        floors: [
          { name: 'Floor 2', rooms: [{ name: 'Server Room', appliances: [{ name: 'Rack PDU-A', w: 7200 }, { name: 'Precision AC', w: 5400 }] }] },
          { name: 'Floor 1', rooms: [{ name: 'Engineering', appliances: [{ name: 'Workstations', w: 4600 }, { name: 'VRV Unit', w: 3800 }] }] },
        ],
      },
      {
        name: 'Tower B · Cold Storage',
        floors: [
          { name: 'Floor 1', rooms: [{ name: 'Cold Vault', appliances: [{ name: 'Ammonia Chiller 01', w: 12600 }] }] },
          { name: 'Ground', rooms: [{ name: 'Loading Bay', appliances: [{ name: 'Conveyor Line', w: 3100 }, { name: 'Dock Lights', w: 800 }] }] },
        ],
      },
    ],
  },
};

const STAGES = [
  { key: 'building', label: 'The property' },
  { key: 'devices', label: 'The devices' },
  { key: 'data', label: 'To the server' },
  { key: 'math', label: 'The maths' },
];

/* ────────────────────────────────────────────────────────────
   Stage narration + server console
   ──────────────────────────────────────────────────────────── */
function stageStory(tier: Tier, stage: number): { title: string; body: string } {
  if (tier === 'BASIC') {
    return [
      {
        title: 'This is a 2-floor home on one meter',
        body: 'Every appliance sits on a circuit behind the walls. Without help, all of it adds up to a single number on one meter — and the bill only shows up at the end of the month.',
      },
      {
        title: 'One small device watches everything',
        body: 'The GridGuard unit clips onto the main supply — free installation, done by our team. It samples the total power every 30 seconds and needs no batteries or wiring changes.',
      },
      {
        title: 'Readings travel to the server',
        body: 'Every 30 seconds the unit sends a timestamped batch over Wi-Fi. The server stores each batch safely, rejects duplicates, and keeps buffering if Wi-Fi drops — nothing is lost.',
      },
      {
        title: 'The maths that fills your console',
        body: 'Energy = power × time. Cost = energy × tariff. GridGuard sums today’s samples into kWh, applies your slab tariff, estimates the month-end bill and checks for spikes — live.',
      },
    ][stage];
  }
  if (tier === 'PRO') {
    return [
      {
        title: 'This 3-floor home has an appliance story',
        body: 'ACs upstairs, a cooler and TV in the living room, the fridge and washing machine below. On one combined meter they all hide inside a single number.',
      },
      {
        title: 'Every appliance gets its own tiny ESP meter',
        body: 'A small clip-on unit (₹250 each) sits on the appliances you care about, while the main unit still watches the whole house. No rewiring — the amber devices on each appliance are the added meters.',
      },
      {
        title: 'All ESPs report to the main unit',
        body: 'Each appliance meter beams its readings to the GridGuard main unit, which checks the child totals add up to the main meter — so nothing is ever counted twice.',
      },
      {
        title: 'The main unit streams everything to the cloud',
        body: 'One aggregated batch leaves for the server every 30 seconds. Now every watt has a name: GridGuard splits the bill by appliance, flags ghost power in empty rooms — see the red pulse on the bedroom AC — and catches slow leaks early.',
      },
    ][stage];
  }
  return [
    {
      title: 'Two very different buildings, one organization',
      body: 'Tower A is an office with server racks and workstations; Tower B is a cold storage with heavy chillers. Comparing their raw kWh would be misleading — context is everything.',
    },
    {
      title: 'ESP meters at every level',
      body: 'Equipment units clip onto chillers, racks and conveyor lines. Floor meters aggregate their zones, and each building meter rolls up its floors — mirroring how your facilities actually run.',
    },
    {
      title: 'Every ESP reports to its building meter',
      body: 'Equipment meters beam readings up to the building meter, which keeps the per-floor and whole-building totals — org data stays isolated to your team’s roles.',
    },
    {
      title: 'Building meters stream to one cloud',
      body: 'Aggregated batches from both buildings land in a single organization view. GridGuard normalizes each building by floor area (EUI), forecasts demand to dodge peak penalties, and ranks where savings are biggest.',
    },
  ][stage];
}

function stageLogs(tier: Tier, stage: number): string[] {
  const t = (s: number) => `12:0${s}:1${s}`;
  if (tier === 'BASIC') {
    return [
      [`${t(1)}  GG-01 paired · main supply`],
      [`${t(2)}  GG-01 sample · 2,431 W`],
      [`${t(3)}  batch stored · 60 s window · 1 dup rejected`, `${t(3)}  today: 12.4 kWh`],
      [`${t(4)}  kWh = 2.43 kW × (30 s ÷ 3600)`, `${t(4)}  est. bill ₹1,014 · slab ₹6.5/u · no spike`],
    ][stage];
  }
  if (tier === 'PRO') {
    return [
      [`${t(1)}  13 meters discovered on this home`],
      [`${t(2)}  CT-01 Split AC · CT-02 Geyser · … paired`],
      [`${t(2)}  CT-01 → GG-01 · 1,480 W`, `${t(2)}  CT-02 → GG-01 · 2,000 W`, `${t(2)}  GG-01 Σ children = main ✓`],
      [`${t(3)}  GG-01 → cloud · batch stored · 0 lost`, `${t(3)}  Split AC 44% · Geyser 21% · Fridge 10%`, `${t(3)}  ghost: AC 1,035 W in empty bedroom`],
    ][stage];
  }
  return [
    [`${t(1)}  2 buildings · 4 floors · 7 equipment meters`],
    [`${t(2)}  floor meters aggregating zones`],
    [`${t(2)}  chiller → building meter · 12,600 W`, `${t(2)}  racks → building meter · 7,200 W`],
    [`${t(3)}  Tower A + Tower B → cloud · org 16.5 kW`, `${t(3)}  EUI: A 142 · B 98 kWh/m² (30 d)`, `${t(3)}  forecast: Tower A peak 18.2 kW Fri`],
  ][stage];
}

function stageMetrics(tier: Tier, stage: number, watts: number) {
  if (stage < 2) return null;
  const kwh = tier === 'BASIC' ? 12.4 : tier === 'PRO' ? 48.6 : 512.0;
  const cost = Math.round(kwh * 6.5);
  if (stage === 2) {
    if (tier === 'BASIC') {
      return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem' }}>
          <Metric label="Power now" value={watts.toLocaleString()} unit="W" color="var(--brand-primary)" />
          <Metric label="Batches stored" value="142" unit="today" color="var(--signal)" />
          <Metric label="Lost samples" value="0" unit="" color="var(--accent-emerald)" />
        </div>
      );
    }
    const devices = tier === 'PRO' ? '12' : '7';
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem' }}>
        <Metric label="ESP units reporting" value={devices} unit="" color="var(--signal)" />
        <Metric label="Sending to" value="main unit" unit="" color="var(--brand-primary)" />
        <Metric label="Lost readings" value="0" unit="" color="var(--accent-emerald)" />
      </div>
    );
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem' }}>
      <Metric label="Energy today" value={kwh.toFixed(1)} unit="kWh" color="var(--brand-primary)" />
      <Metric label="Est. cost today" value={`₹${cost}`} unit="" color="var(--text-primary)" />
      <Metric label={tier === 'ENTERPRISE' ? 'EUI (30d)' : 'Bill spike'} value={tier === 'ENTERPRISE' ? '142 kWh/m²' : 'No'} unit="" color="var(--signal)" />
    </div>
  );
}

function Metric({ label, value, unit, color }: { label: string; value: string; unit: string; color: string }) {
  return (
    <div className="panel-inset" style={{ padding: '0.65rem 0.8rem' }}>
      <div className="micro-label" style={{ fontSize: '0.5rem' }}>{label}</div>
      <div className="mono-data" style={{ fontSize: '1.05rem', fontWeight: 600, color, marginTop: 3 }}>
        {value} <span style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>{unit}</span>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────
   The tour
   ──────────────────────────────────────────────────────────── */
function Simulation({ tier, onExit }: { tier: Tier; onExit: () => void }) {
  const [stage, setStage] = useState(0);
  const [watts, setWatts] = useState(tier === 'BASIC' ? 2431 : tier === 'PRO' ? 3860 : 16512);
  const [auto, setAuto] = useState(true);

  // A gentle live walk on the main power number
  useEffect(() => {
    if (stage < 2) return;
    const t = setInterval(() => {
      setWatts((w) => Math.max(120, Math.round(w * (1 + (Math.random() - 0.5) * 0.06))));
    }, 1500);
    return () => clearInterval(t);
  }, [stage]);

  // Auto-advance
  useEffect(() => {
    if (!auto || stage >= STAGES.length - 1) return;
    const t = setTimeout(() => setStage((s) => Math.min(STAGES.length - 1, s + 1)), 8000);
    return () => clearTimeout(t);
  }, [stage, auto]);

  const story = stageStory(tier, stage);
  const logs = stageLogs(tier, stage);
  const tierName = tier === 'BASIC' ? 'Basic · 2-floor home' : tier === 'PRO' ? 'Pro · 3-floor home' : 'Enterprise · 2 buildings';
  const done = stage === STAGES.length - 1;

  return (
    <div className="grid-canvas" style={{ minHeight: '100vh' }}>
      {/* Simulation control strip (below the site nav) */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.55rem 1.5rem', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', position: 'sticky', top: 57, zIndex: 40 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
          <button className="btn-ghost" onClick={onExit} style={{ display: 'inline-flex' }}>
            <ArrowLeft size={14} /> All plans
          </button>
          <span className="micro-label">{tierName}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            {STAGES.map((s, i) => (
              <button
                key={s.key}
                onClick={() => { setStage(i); setAuto(false); }}
                title={s.label}
                style={{
                  width: i === stage ? 26 : 10,
                  height: 10,
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  background: i <= stage ? 'var(--brand-primary)' : 'var(--border-muted)',
                  transition: 'all 0.3s ease',
                }}
              />
            ))}
          </div>
          <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.12em' }}>
            {stage + 1} / {STAGES.length}
          </span>
          <Link to="/login?mode=register" className="btn-primary" style={{ textDecoration: 'none', fontSize: '0.75rem', padding: '0.45rem 0.9rem' }}>
            Try it free
          </Link>
        </div>
      </div>

      <div style={{ maxWidth: 1300, margin: '0 auto', padding: '1.8rem 1.5rem 3rem', display: 'grid', gridTemplateColumns: 'minmax(0, 1.55fr) minmax(300px, 1fr)', gap: '1.6rem', alignItems: 'start' }}>
        {/* 3D Twin */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
          <div className="panel-elevated corner-ticks" style={{ padding: '1rem 1rem 0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
              <span className="micro-label">Digital twin · 3D live simulation</span>
              <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>
                SIMULATED DATA
              </span>
            </div>
            <Twin3D buildings={SCENES[tier].buildings} tier={tier} stage={stage} />
          </div>
        </motion.div>

        {/* Narration + console */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', position: 'sticky', top: 84 }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={stage}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35, ease: EASE }}
            >
              <div className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.5rem' }}>
                <Play size={11} color="var(--brand-primary)" />
                Step {stage + 1} of {STAGES.length} · {STAGES[stage].label}
              </div>
              <h2 className="display-title" style={{ fontSize: '1.3rem', margin: 0, lineHeight: 1.2 }}>{story.title}</h2>
              <p style={{ margin: '0.7rem 0 0', fontSize: '0.875rem', lineHeight: 1.7, color: 'var(--text-secondary)' }}>{story.body}</p>
            </motion.div>
          </AnimatePresence>

          {/* Server console */}
          <div className="panel" style={{ padding: '1rem 1.1rem', background: 'var(--bg-inset)' }}>
            <div className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.7rem' }}>
              <Server size={12} color="var(--signal)" />
              Server feed
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <AnimatePresence>
                {logs.map((line, i) => (
                  <motion.div
                    key={line + i}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: i * 0.25, ease: EASE }}
                    className="mono-data"
                    style={{ fontSize: '0.625rem', color: i === logs.length - 1 ? 'var(--text-primary)' : 'var(--text-tertiary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                  >
                    <span style={{ color: 'var(--brand-primary)' }}>›</span> {line}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>

          {/* Metrics */}
          <AnimatePresence mode="wait">
            {stageMetrics(tier, stage, watts) && (
              <motion.div key={stage + '-metrics'} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}>
                {stageMetrics(tier, stage, watts)}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Controls */}
          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button className="btn-secondary" onClick={() => { setStage((s) => Math.max(0, s - 1)); setAuto(false); }} disabled={stage === 0} style={{ flex: 1 }}>
              <ArrowLeft size={13} /> Back
            </button>
            {!done ? (
              <button className="btn-primary" onClick={() => { setStage((s) => Math.min(STAGES.length - 1, s + 1)); setAuto(false); }} style={{ flex: 1 }}>
                Next <ArrowRight size={13} />
              </button>
            ) : (
              <button className="btn-secondary" onClick={() => { setStage(0); setAuto(true); }} style={{ flex: 1 }}>
                <RotateCcw size={13} /> Watch again
              </button>
            )}
          </div>

          {/* Completion CTA */}
          <AnimatePresence>
            {done && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE }}
                className="panel-elevated corner-ticks"
                style={{ padding: '1.2rem 1.3rem', textAlign: 'center' }}
              >
                <ShieldCheck size={22} color="var(--brand-primary)" style={{ marginBottom: '0.5rem' }} />
                <div className="display-title" style={{ fontSize: '1rem', marginBottom: '0.35rem' }}>
                  And this exact cycle runs 24×7 in the real app
                </div>
                <p style={{ margin: '0 0 1rem', fontSize: '0.78125rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  Explore the full console with simulated meters — no hardware needed to look around.
                </p>
                <Link to="/login?mode=register" className="btn-primary" style={{ textDecoration: 'none', width: '100%', justifyContent: 'center' }}>
                  Create a free account <ArrowRight size={14} />
                </Link>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────
   Tier chooser + page shell
   ──────────────────────────────────────────────────────────── */
const CHOOSER = [
  {
    id: 'BASIC' as Tier,
    icon: <Home size={20} />,
    name: 'Basic',
    scene: 'A 2-floor house with one overall meter',
    detail: 'One device, whole-home totals, live bill estimate.',
    rooms: '4 rooms · 8 appliances · 1 meter',
  },
  {
    id: 'PRO' as Tier,
    icon: <Cpu size={20} />,
    name: 'Pro',
    scene: 'A 3-floor home, appliance by appliance',
    detail: 'A meter on every appliance that matters — plus the main unit.',
    rooms: '6 rooms · 12 appliances · 13 meters',
    highlight: true,
  },
  {
    id: 'ENTERPRISE' as Tier,
    icon: <Building2 size={20} />,
    name: 'Enterprise',
    scene: 'Two buildings, floors, zones and equipment',
    detail: 'Chillers, racks and lines — rolled up to one organization view.',
    rooms: '2 buildings · 4 floors · 7 equipment meters',
  },
];

export default function SeeHowPage() {
  const [tier, setTier] = useState<Tier | null>(null);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)' }}>
      <SiteNav />

      {/* Chooser ↔ tour swap is a plain conditional (no exit animation):
          AnimatePresence would unmount the 3D canvas synchronously mid-render,
          which React forbids ("Attempted to synchronously unmount a root…")
          and which also left stale state — re-entering resumed the old slide. */}
      {!tier ? (
          <motion.div
            key="chooser"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="grid-canvas"
            style={{ minHeight: 'calc(100vh - 105px)' }}
          >
            <div style={{ maxWidth: 1000, margin: '0 auto', padding: '3.5rem 1.5rem' }}>
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: EASE }} style={{ textAlign: 'center', marginBottom: '2.6rem' }}>
                <div className="micro-label" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, marginBottom: '0.7rem' }}>
                  <Wifi size={12} color="var(--brand-primary)" />
                  Interactive 3D simulation · no sign-up needed
                </div>
                <h1 className="display-title" style={{ fontSize: 'clamp(1.8rem, 3.6vw, 2.6rem)', margin: 0 }}>
                  See how GridGuard works
                </h1>
                <p style={{ margin: '0.9rem auto 0', fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: 540 }}>
                  Walk through a 3D digital twin of a real property: devices attach, readings stream to the server,
                  and the numbers become savings. Pick a plan to see its world.
                </p>
              </motion.div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '1.1rem' }}>
                {CHOOSER.map((c, i) => (
                  <motion.button
                    key={c.id}
                    onClick={() => { setTier(c.id); window.scrollTo({ top: 0 }); }}
                    initial={{ opacity: 0, y: 22 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, ease: EASE, delay: 0.15 + i * 0.1 }}
                    whileHover={{ y: -4 }}
                    className={c.highlight ? 'panel-elevated corner-ticks' : 'panel-interactive'}
                    style={{
                      padding: '1.5rem 1.4rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                      borderColor: c.highlight ? 'var(--brand-primary)' : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                      fontFamily: 'inherit',
                    }}
                  >
                    <div
                      style={{
                        width: 42, height: 42, borderRadius: 'var(--radius-md)',
                        background: c.highlight ? 'var(--brand-primary-subtle)' : 'var(--bg-inset)',
                        color: c.highlight ? 'var(--brand-primary)' : 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >
                      {c.icon}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span className="display-title" style={{ fontSize: '1.1rem' }}>{c.name}</span>
                      {c.highlight && <span className="tag" style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>popular</span>}
                    </div>
                    <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>{c.scene}</div>
                    <div style={{ fontSize: '0.78125rem', color: 'var(--text-secondary)', lineHeight: 1.55, flex: 1 }}>{c.detail}</div>
                    <div className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>
                      {c.rooms.toUpperCase()}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--brand-primary)', fontSize: '0.8125rem', fontWeight: 600, marginTop: '0.3rem' }}>
                      <Zap size={14} /> Start simulation <ArrowRight size={14} />
                    </div>
                  </motion.button>
                ))}
              </div>

              <p style={{ textAlign: 'center', marginTop: '2.2rem', fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>
                All scenes run on simulated meter data — the same engine that powers the live console.
              </p>
            </div>
          </motion.div>
        ) : (
          <motion.div key={'sim-' + tier} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
            <Simulation tier={tier} onExit={() => { setTier(null); window.scrollTo({ top: 0 }); }} />
          </motion.div>
        )}
    </div>
  );
}
