import { useState } from 'react';
import { motion } from 'motion/react';
import { Layers, Building2, Cpu } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

export default function EnterpriseFloorZones() {
  const [activeSite, setActiveSite] = useState<string>('apex');
  const [selectedFloor, setSelectedFloor] = useState<number>(2);

  const siteStructures: Record<string, any> = {
    apex: {
      name: 'Apex Corporate Tower',
      floors: [
        {
          number: 1,
          name: 'Ground Floor & Executive Hub',
          total_kw: 48.5,
          zones: [
            {
              name: 'Executive Boardroom Suite',
              category: 'Conference & Events',
              area_sqm: 220,
              demand_kw: 16.2,
              equipment: [
                { name: 'Central Chiller AHU Branch 01', type: 'Primary HVAC', kw: 14.5, status: 'Normal' },
                { name: 'Conference AV & Display Array', type: 'Electronics', kw: 0.85, status: 'Standby' },
                { name: 'Smart Dimming Lighting Bus', type: 'Lighting', kw: 0.85, status: 'Active' },
              ]
            },
            {
              name: 'Employee Cafeteria & Dining Hub',
              category: 'Dining & Kitchen',
              area_sqm: 380,
              demand_kw: 32.3,
              equipment: [
                { name: 'Commercial Induction Array', type: 'Kitchen Load', kw: 18.5, status: 'Normal' },
                { name: 'Walk-in Cold Storage Chiller', type: 'Refrigeration', kw: 8.2, status: 'Continuous' },
                { name: 'Dining Ventilation Exhaust System', type: 'Ventilation', kw: 5.6, status: 'Active' },
              ]
            }
          ]
        },
        {
          number: 2,
          name: 'Floor 2 - Engineering & Network Core',
          total_kw: 76.0,
          zones: [
            {
              name: 'Engineering Pods & Workstation Bay',
              category: 'High-Density Office',
              area_sqm: 680,
              demand_kw: 38.0,
              equipment: [
                { name: 'Variable Refrigerant Volume (VRV-02)', type: 'Multi-split HVAC', kw: 18.5, status: 'Normal' },
                { name: 'Workstation circuits A', type: 'Computing', kw: 9.2, status: 'Normal' },
                { name: 'Workstation circuits B', type: 'Computing', kw: 8.5, status: 'Normal' },
                { name: 'Circadian LED Ceiling Panels', type: 'Lighting', kw: 1.8, status: 'Active' },
              ]
            },
            {
              name: 'Server Room Suite & Network Core',
              category: 'Critical IT Infrastructure',
              area_sqm: 150,
              demand_kw: 38.0,
              isAnomaly: true,
              equipment: [
                { name: 'Server Inrow Precision Chiller 01', type: 'Mission Critical Cooling', kw: 12.0, status: 'Condenser Anomaly', isAnomaly: true },
                { name: 'Core Server Rack Bank PDU-A', type: 'IT Server Load', kw: 16.0, status: 'Continuous' },
                { name: 'Redundant Power Distribution Unit PDU-B', type: 'UPS Secondary', kw: 10.0, status: 'Continuous' },
              ]
            }
          ]
        }
      ]
    },
    nexgen: {
      name: 'NexGen R&D Facility',
      floors: [
        {
          number: 1,
          name: 'Floor 1 - Prototyping & Labs',
          total_kw: 52.6,
          zones: [
            {
              name: 'Precision Cleanroom Bay (ISO Class 5)',
              category: 'Cleanroom Laboratory',
              area_sqm: 450,
              demand_kw: 38.5,
              equipment: [
                { name: 'Cleanroom HEPA Recirculation Blowers', type: 'Continuous Filtration', kw: 22.0, status: 'Continuous' },
                { name: 'Environmental Thermal Chamber', type: 'Testing Bay', kw: 14.0, status: 'Cycle Duty' },
                { name: 'Air Shower Entry Decontamination Airlock', type: 'Pneumatics', kw: 2.5, status: 'Standby' },
              ]
            },
            {
              name: 'Hardware Testing & Assembly Floor',
              category: 'Precision Production',
              area_sqm: 550,
              demand_kw: 14.1,
              equipment: [
                { name: 'SMT Assembly Conveyor Line', type: 'Robotics', kw: 8.5, status: 'Shift Duty' },
                { name: 'Fume Scrubber Extraction Fans', type: 'Safety Exhaust', kw: 5.6, status: 'Active' },
              ]
            }
          ]
        }
      ]
    }
  };

  const currentSite = siteStructures[activeSite] || siteStructures.apex;
  const currentFloor = currentSite.floors.find((f: any) => f.number === selectedFloor) || currentSite.floors[0];

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · spatial"
        title="Floor & Departmental Zone Analytics"
        description="How power is shared across floors, departments and equipment."
        accentIcon={<Layers size={14} />}
      />

      {/* Facility Site Switcher */}
      <motion.div
        variants={itemVariants}
        className="panel-inset"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Building2 size={14} color="var(--brand-primary)" />
          <span className="micro-label">Select Corporate Facility</span>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <button
              onClick={() => { setActiveSite('apex'); setSelectedFloor(2); }}
              className="btn-ghost"
              style={{
                fontSize: '0.75rem',
                padding: '0.3rem 0.75rem',
                borderRadius: 'var(--radius-sm)',
                background: activeSite === 'apex' ? 'var(--bg-surface-elevated)' : 'transparent',
                color: activeSite === 'apex' ? 'var(--brand-primary)' : 'var(--text-secondary)',
                border: activeSite === 'apex' ? '1px solid var(--border-accent)' : '1px solid transparent',
                fontWeight: activeSite === 'apex' ? 700 : 500,
              }}
            >
              Apex Corporate Tower
            </button>
            <button
              onClick={() => { setActiveSite('nexgen'); setSelectedFloor(1); }}
              className="btn-ghost"
              style={{
                fontSize: '0.75rem',
                padding: '0.3rem 0.75rem',
                borderRadius: 'var(--radius-sm)',
                background: activeSite === 'nexgen' ? 'var(--bg-surface-elevated)' : 'transparent',
                color: activeSite === 'nexgen' ? 'var(--brand-primary)' : 'var(--text-secondary)',
                border: activeSite === 'nexgen' ? '1px solid var(--border-accent)' : '1px solid transparent',
                fontWeight: activeSite === 'nexgen' ? 700 : 500,
              }}
            >
              NexGen R&D Facility
            </button>
          </div>
        </div>

        {/* Floor Selection */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span className="micro-label">Floor</span>
          {currentSite.floors.map((f: any) => (
            <button
              key={f.number}
              onClick={() => setSelectedFloor(f.number)}
              className="btn-ghost mono-data"
              style={{
                fontSize: '0.75rem',
                padding: '0.25rem 0.6rem',
                borderRadius: 'var(--radius-sm)',
                background: selectedFloor === f.number ? 'var(--brand-primary-subtle)' : 'transparent',
                color: selectedFloor === f.number ? 'var(--brand-primary)' : 'var(--text-secondary)',
                border: selectedFloor === f.number ? '1px solid var(--border-accent)' : '1px solid transparent',
                fontWeight: selectedFloor === f.number ? 700 : 500,
              }}
            >
              Floor {f.number}
            </button>
          ))}
        </div>
      </motion.div>

      {/* Floor Overview Header Card */}
      <motion.div
        variants={itemVariants}
        className="panel"
        style={{ padding: '1.25rem', marginBottom: '1.5rem', borderLeft: '3px solid var(--signal)' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Layers size={15} color="var(--signal)" />
              <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
                {currentFloor.name}
              </h2>
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2, display: 'block' }}>
              {currentSite.name} • Metered directly — no double counting
            </span>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className="micro-label" style={{ display: 'block', marginBottom: 2 }}>Floor Total Active Demand</span>
            <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--signal)', lineHeight: 1.05 }}>
              {currentFloor.total_kw.toFixed(1)} <span style={{ fontSize: '0.75rem', fontWeight: 500 }}>kW</span>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Departmental Zones & Rooms Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '1.5rem' }}>
        {currentFloor.zones.map((zone: any, zIdx: number) => {
          const loadPct = currentFloor.total_kw > 0 ? Math.min(100, Math.round((zone.demand_kw / currentFloor.total_kw) * 100)) : 0;
          const zoneColor = zone.isAnomaly ? 'var(--accent-rose)' : 'var(--brand-primary)';
          return (
            <motion.div
              key={zIdx}
              variants={itemVariants}
              className="panel-interactive"
              style={{ padding: '1.5rem', borderLeft: `3px solid ${zoneColor}` }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem', gap: '0.75rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <h3 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
                      {zone.name}
                    </h3>
                    {zone.isAnomaly && (
                      <span className="tag" style={{ background: 'var(--accent-rose-subtle)', color: 'var(--accent-rose)', border: '1px solid var(--accent-rose)' }}>
                        Anomaly
                      </span>
                    )}
                  </div>
                  <span className="micro-label" style={{ display: 'block', marginTop: 4 }}>
                    {zone.category} • {zone.area_sqm} m² usable zone
                  </span>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <span className="mono-data" style={{ fontSize: '1.25rem', fontWeight: 700, color: zoneColor }}>
                    {zone.demand_kw.toFixed(1)} <span style={{ fontSize: '0.6875rem', fontWeight: 500 }}>kW</span>
                  </span>
                </div>
              </div>

              {/* Zone load-factor heat strip */}
              <div style={{ marginBottom: '0.9rem' }}>
                <div style={{ height: 5, borderRadius: 'var(--radius-full)', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${loadPct}%`,
                      height: '100%',
                      background: `color-mix(in srgb, ${zoneColor} ${Math.max(18, loadPct)}%, transparent)`,
                    }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                  <span className="micro-label">Zone load factor</span>
                  <span className="micro-label mono-data">{loadPct}% of floor</span>
                </div>
              </div>

              {/* Equipment Feeder List in Zone */}
              <div style={{ marginTop: '0.25rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem' }}>
                <span className="micro-label" style={{ display: 'block', marginBottom: '0.5rem' }}>
                  Equipment in this zone
                </span>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {zone.equipment.map((eq: any, eIdx: number) => {
                    const eqColor = eq.isAnomaly ? 'var(--accent-rose)' : 'var(--brand-primary)';
                    return (
                      <div
                        key={eIdx}
                        className="panel-inset"
                        style={{
                          padding: '0.65rem 0.85rem',
                          borderLeft: `3px solid ${eqColor}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          fontSize: '0.75rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                          <Cpu size={14} color={eqColor} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{eq.name}</div>
                            <span className="micro-label" style={{ display: 'block', marginTop: 2 }}>{eq.type}</span>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <span className="mono-data" style={{ fontWeight: 700, color: eqColor }}>
                            {eq.kw} kW
                          </span>
                          <span className="micro-label" style={{ display: 'block', color: eq.isAnomaly ? 'var(--accent-rose)' : undefined }}>
                            {eq.status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
