import { motion } from 'motion/react';
import { Building2, Cpu } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

export default function EnterpriseEquipment() {
  const facilities = [
    {
      building: 'HQ Tower A (Corporate Main)',
      total_kw: 124.5,
      equipment: [
        { name: 'Central Chiller Plant A (Screw Compressor)', floor: 'Basement Mechanical', rated_kw: 65.0, active_kw: 48.2, status: 'Normal Load', powerFactor: 0.94 },
        { name: 'Primary Air Handling Units (AHU Loop 1-4)', floor: 'Floor 1-4 Service Mezzanine', rated_kw: 28.0, active_kw: 21.4, status: 'Normal Load', powerFactor: 0.91 },
        { name: 'Dual Passenger Elevator Bank (x4)', floor: 'Core Lift Shaft', rated_kw: 32.0, active_kw: 14.8, status: 'Peak Morning Duty', powerFactor: 0.88 },
        { name: 'Core Server Room Inrow Precision Cooling', floor: 'Floor 2 Server Suite', rated_kw: 12.0, active_kw: 9.8, status: 'Secondary Compressor Alert', isAnomaly: true, powerFactor: 0.86 },
      ]
    },
    {
      building: 'Innovation Hub (R&D Laboratories)',
      total_kw: 78.2,
      equipment: [
        { name: 'Cleanroom HVAC & HEPA Filter Arrays', floor: 'Level 1 Labs', rated_kw: 45.0, active_kw: 38.6, status: 'Continuous Duty', powerFactor: 0.96 },
        { name: 'Precision Environmental Test Chambers', floor: 'Level 2 Testing Bay', rated_kw: 30.0, active_kw: 18.2, status: 'Normal Load', powerFactor: 0.92 },
        { name: 'Exhaust Fume Scrubber Fans', floor: 'Rooftop Plant', rated_kw: 18.0, active_kw: 14.1, status: 'Normal Load', powerFactor: 0.89 },
      ]
    },
    {
      building: 'Regional Logistics Center',
      total_kw: 42.0,
      equipment: [
        { name: 'High-Bay Automated Sorting Conveyor Grid', floor: 'Main Warehouse Hall', rated_kw: 35.0, active_kw: 22.4, status: 'Shift Operation', powerFactor: 0.93 },
        { name: 'Dock Levelers & Cold Inbound Buffer', floor: 'Loading Bay 1-6', rated_kw: 20.0, active_kw: 12.8, status: 'Normal Load', powerFactor: 0.87 },
      ]
    }
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · assets"
        title="Heavy Facility Equipment & Machinery Intelligence"
        description="Enterprise Edition — Chiller plants, primary AHUs, elevator banks, cleanrooms and warehouse motor loads."
        accentIcon={<Cpu size={14} />}
      />

      {/* Facilities Equipment Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {facilities.map((fac, idx) => (
          <motion.div key={idx} variants={itemVariants} className="panel" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.125rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.875rem', gap: '1rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Building2 size={15} color="var(--brand-primary)" />
                <div>
                  <div className="micro-label" style={{ marginBottom: 2 }}>Machinery fleet</div>
                  <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
                    {fac.building}
                  </h2>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--brand-primary)' }}>
                  {fac.total_kw.toFixed(1)} kW
                </span>
                <span className="micro-label" style={{ display: 'block' }}>Total Active Machinery</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
              {fac.equipment.map((eq, eIdx) => {
                const eqColor = eq.isAnomaly ? 'var(--accent-rose)' : 'var(--brand-primary)';
                return (
                  <div
                    key={eIdx}
                    className="panel-interactive"
                    style={{
                      padding: '1.125rem',
                      borderLeft: `3px solid ${eqColor}`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {eq.name}
                        </span>
                      </div>

                      <span className="micro-label" style={{ display: 'block', marginBottom: '0.75rem' }}>
                        {eq.floor}
                      </span>

                      <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', padding: '0.5rem 0.75rem' }}>
                        <div>
                          <span className="metric-label" style={{ display: 'block' }}>Active kW</span>
                          <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 700, color: eqColor }}>
                            {eq.active_kw} <span style={{ fontSize: '0.6875rem', fontWeight: 500 }}>kW</span>
                          </div>
                        </div>
                        <div>
                          <span className="metric-label" style={{ display: 'block' }}>Rated Capacity</span>
                          <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                            {eq.rated_kw} <span style={{ fontSize: '0.6875rem', fontWeight: 500 }}>kW</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div style={{ marginTop: '0.75rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', fontSize: '0.6875rem' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Power Factor: <span className="mono-data" style={{ fontWeight: 600 }}>{eq.powerFactor}</span></span>
                      <span className="tag" style={{ background: eq.isAnomaly ? 'var(--accent-rose-subtle)' : 'var(--accent-amber-subtle)', color: eqColor, border: `1px solid ${eqColor}` }}>
                        {eq.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
