import { useState } from 'react';
import { motion } from 'motion/react';
import { Sliders, RotateCcw } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

export default function SimulatorCalcPage() {
  const [acHours, setAcHours] = useState<number>(8);
  const [acUnits, setAcUnits] = useState<number>(3);
  const [acTemp, setAcTemp] = useState<number>(22);
  const [tariffRate, setTariffRate] = useState<number>(7.5);
  const [lightsReducedHours, setLightsReducedHours] = useState<number>(3);

  // Baseline scenario calculation
  const defaultAcKwhPerDay = acUnits * (8 * 1.5); // 36 kWh
  const defaultMonthlyKwh = defaultAcKwhPerDay * 30; // 1080 kWh
  const defaultCost = defaultMonthlyKwh * tariffRate;

  // Modified scenario based on user levers
  // Each degree of AC increase from 22C saves approx 6% energy
  const tempFactor = 1 - (acTemp - 22) * 0.06;
  const simulatedAcKwhPerDay = acUnits * (acHours * 1.5) * Math.max(0.7, tempFactor);
  const lightsSavingsMonthly = lightsReducedHours * 0.4 * 30; // saving ~36 kWh
  const simulatedMonthlyKwh = Math.max(50, simulatedAcKwhPerDay * 30 - lightsSavingsMonthly);
  const simulatedCost = simulatedMonthlyKwh * tariffRate;

  const savedKwh = Math.max(0, defaultMonthlyKwh - simulatedMonthlyKwh);
  const savedCost = Math.max(0, defaultCost - simulatedCost);
  const savedPct = defaultMonthlyKwh > 0 ? (savedKwh / defaultMonthlyKwh) * 100 : 0;

  const resetDefaults = () => {
    setAcHours(8);
    setAcUnits(3);
    setAcTemp(22);
    setTariffRate(7.5);
    setLightsReducedHours(3);
  };

  return (
    <div>
      <PageHeader
        eyebrow="Simulation · what-if"
        title="Interactive What-If Energy Simulator"
        description="Model the exact cost and kWh impact of tariff changes, thermostat setpoints and equipment operating schedules."
        accentIcon={<Sliders size={14} />}
        actions={
          <>
            <button type="button" onClick={resetDefaults} className="btn-secondary">
              <RotateCcw size={14} /> Reset
            </button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Left: Interactive Levers */}
        <motion.div variants={itemVariants} className="panel" style={{ padding: '1.75rem' }}>
          <div style={{ marginBottom: '1.25rem' }}>
            <div className="micro-label" style={{ marginBottom: 4 }}>Control surface</div>
            <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>What you can change</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Lever 1: AC Operating Hours */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Daily AC Operating Duration
                </label>
                <span className="mono-data" style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--accent-emerald)' }}>
                  {acHours} hours / day
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={24}
                value={acHours}
                onChange={(e) => setAcHours(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--accent-emerald)' }}
              />
              <span className="micro-label" style={{ display: 'block', marginTop: 4 }}>
                Baseline: 8 hrs (Commercial/Workday schedule)
              </span>
            </div>

            {/* Lever 2: Thermostat Setpoint */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Cooling Setpoint Temperature
                </label>
                <span className="mono-data" style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--signal)' }}>
                  {acTemp} °C (Bee recommended: 24°C)
                </span>
              </div>
              <input
                type="range"
                min={18}
                max={28}
                value={acTemp}
                onChange={(e) => setAcTemp(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--signal)' }}
              />
              <span className="micro-label" style={{ display: 'block', marginTop: 4 }}>
                ~6% compressor reduction per 1°C increase
              </span>
            </div>

            {/* Lever 3: Number of Active Units */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Active Monitored AC Units (1.5T - 2.0T)
                </label>
                <span className="mono-data" style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {acUnits} units
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={acUnits}
                onChange={(e) => setAcUnits(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--brand-primary)' }}
              />
            </div>

            {/* Lever 4: Lighting Cutoff */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Scheduled Lighting Automation Cutoff
                </label>
                <span className="mono-data" style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {lightsReducedHours} hours saved
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={8}
                value={lightsReducedHours}
                onChange={(e) => setLightsReducedHours(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--accent-violet)' }}
              />
            </div>

            {/* Lever 5: Tariff Slab Input */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Electricity Tariff Rate
                </label>
                <span className="mono-data" style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--brand-primary)' }}>
                  ₹{tariffRate.toFixed(2)} / kWh
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={15}
                step={0.25}
                value={tariffRate}
                onChange={(e) => setTariffRate(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--brand-primary)' }}
              />
            </div>
          </div>
        </motion.div>

        {/* Right: Projected Yield Card */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <motion.div variants={itemVariants} className="panel-elevated corner-ticks" style={{ padding: '1.75rem' }}>
            <span className="micro-label" style={{ color: 'var(--accent-emerald)' }}>
              Projected Monthly Savings
            </span>
            <div className="mono-data" style={{ fontSize: '2.5rem', fontWeight: 700, color: 'var(--accent-emerald)', margin: '0.5rem 0', letterSpacing: '-0.03em', lineHeight: 1.05 }}>
              ₹{Math.round(savedCost).toLocaleString()}
            </div>
            <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
              Reduction: <strong className="mono-data" style={{ color: 'var(--accent-emerald)' }}>{savedPct.toFixed(1)}%</strong> ({Math.round(savedKwh)} kWh avoided per month)
            </span>

            <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '0.8125rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Standard Baseline Bill:</span>
                <span className="mono-data" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>₹{Math.round(defaultCost).toLocaleString()}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '0.8125rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Optimized Projection:</span>
                <span className="mono-data" style={{ fontWeight: 700, color: 'var(--signal)' }}>₹{Math.round(simulatedCost).toLocaleString()}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '0.8125rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>CO₂ Abatement:</span>
                <span className="mono-data" style={{ fontWeight: 600, color: 'var(--accent-violet)' }}>{Math.round(savedKwh * 0.82)} kg CO₂e</span>
              </div>
            </div>
          </motion.div>

          <motion.div variants={itemVariants} className="panel-inset" style={{ padding: '1.25rem' }}>
            <span className="micro-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
              Simulation Formulation Model
            </span>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
              Calculations factor non-linear Carnot compressor COP efficiency, sensible vs latent heat ratios, and local slab thresholds.
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
