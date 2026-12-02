import { useState } from 'react';
import { motion } from 'motion/react';
import { Flame, Users, AlertOctagon } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import GhostPowerCard from '../components/GhostPowerCard';

interface ZoneFlow {
  zone: string;
  room_name: string;
  sensor_id: string;
  status: 'occupied' | 'vacant_with_waste' | 'vacant_clean';
  occupancy_pct: number;
  power_w: number;
  avoidable_w: number;
  active_appliances: string[];
  vacant_duration_mins: number;
  potential_savings_day_kwh: number;
}

export default function OccupancyFlowPage() {
  const [selectedZone, setSelectedZone] = useState<string>('zone-conf-a');

  const zones: ZoneFlow[] = [
    {
      zone: 'zone-conf-a',
      room_name: 'Executive Boardroom B',
      sensor_id: 'HLK-LD2410-09A',
      status: 'vacant_with_waste',
      occupancy_pct: 0,
      power_w: 2450,
      avoidable_w: 2200,
      active_appliances: ['Split AC 2.0T (Cooling mode)', 'Conference Display 85"', 'Ceiling Downlights (x12)'],
      vacant_duration_mins: 142,
      potential_savings_day_kwh: 5.2,
    },
    {
      zone: 'zone-open-eng',
      room_name: 'Engineering Workspace Floor 2',
      sensor_id: 'HLK-LD2410-04F',
      status: 'occupied',
      occupancy_pct: 78,
      power_w: 4800,
      avoidable_w: 0,
      active_appliances: ['Central VRF Unit', 'Task Lighting Loop', 'Workstation Pods'],
      vacant_duration_mins: 0,
      potential_savings_day_kwh: 0,
    },
    {
      zone: 'zone-cafeteria',
      room_name: 'Cafeteria & Pantry Hub',
      sensor_id: 'HLK-LD2410-12C',
      status: 'vacant_clean',
      occupancy_pct: 0,
      power_w: 320,
      avoidable_w: 0,
      active_appliances: ['Visi-Cooler (Essential Base)', 'Emergency Exit Illumination'],
      vacant_duration_mins: 210,
      potential_savings_day_kwh: 0,
    },
    {
      zone: 'zone-conf-c',
      room_name: 'Meeting Room Delta',
      sensor_id: 'HLK-LD2410-02A',
      status: 'vacant_with_waste',
      occupancy_pct: 0,
      power_w: 1250,
      avoidable_w: 1100,
      active_appliances: ['Cassette AC 1.5T', 'AV Rack Standby'],
      vacant_duration_mins: 85,
      potential_savings_day_kwh: 1.8,
    },
  ];

  const current = zones.find((z) => z.zone === selectedZone) || zones[0];

  return (
    <div>
      <PageHeader
        eyebrow="Pro suite · occupancy"
        title="Occupancy Intelligence"
        description="Room presence matched against power use — find what's running in empty rooms."
        accentIcon={<Flame size={14} />}
      />

      {/* Ghost power: appliances running in empty rooms */}
      <GhostPowerCard />

      {/* Grid of Monitored Zones */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        {zones.map((z) => {
          const isSelected = z.zone === selectedZone;
          const isWaste = z.status === 'vacant_with_waste';
          const isClean = z.status === 'vacant_clean';
          const statusColor = isWaste ? 'var(--accent-rose)' : isClean ? 'var(--text-tertiary)' : 'var(--accent-emerald)';

          return (
            <div
              key={z.zone}
              onClick={() => setSelectedZone(z.zone)}
              className={isSelected ? 'panel-elevated' : 'panel-interactive'}
              style={{
                padding: '1.25rem',
                cursor: 'pointer',
                borderColor: isSelected ? statusColor : undefined,
                borderTop: `3px solid ${statusColor}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.78125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {z.room_name}
                </span>
                <span
                  className="tag"
                  style={{
                    background: isWaste ? 'var(--accent-rose-subtle)' : isClean ? 'var(--bg-inset)' : 'var(--accent-emerald-subtle)',
                    color: isWaste ? 'var(--accent-rose)' : isClean ? 'var(--text-tertiary)' : 'var(--accent-emerald)',
                    flexShrink: 0,
                  }}
                >
                  {isWaste ? 'Wastage Active' : isClean ? 'Idle Optimal' : 'Active In-Use'}
                </span>
              </div>

              <div className="mono-data" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.625rem', letterSpacing: '0.08em', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Users size={13} /> {z.occupancy_pct}% PRESENCE
                </span>
                <span>•</span>
                <span>{z.power_w} W</span>
              </div>

              {isWaste && (
                <div style={{ fontSize: '0.75rem', color: 'var(--accent-rose)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <AlertOctagon size={13} /> Vacant for {z.vacant_duration_mins}m ({z.avoidable_w}W avoidable)
                </div>
              )}
            </div>
          );
        })}
      </motion.div>

      {/* Deep Correlation Explorer */}
      <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '1.25rem', borderBottom: '1px solid var(--border-subtle)', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>Timeline</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.65rem', flexWrap: 'wrap' }}>
              <h2 className="display-title" style={{ fontSize: '1.05rem', margin: 0 }}>
                {current.room_name}
              </h2>
              <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
                SENSOR NODE: {current.sensor_id}
              </span>
            </div>
            <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
              Room presence matched against power use over time
            </p>
          </div>

          <div style={{ textAlign: 'right' }}>
            <span className="metric-label" style={{ display: 'block' }}>Estimated Avoidable Consumption</span>
            <span className="mono-data" style={{ fontSize: '1.35rem', fontWeight: 600, color: current.avoidable_w > 0 ? 'var(--accent-rose)' : 'var(--accent-emerald)' }}>
              {current.avoidable_w} <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>Watts avoidable</span>
            </span>
          </div>
        </div>

        {/* Chrono Bar Visualization */}
        <div style={{ marginBottom: '1.75rem' }}>
          <div className="mono-data" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.625rem', letterSpacing: '0.08em', color: 'var(--text-secondary)', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.35rem' }}>
            <span>LAST 4 HOURS TIMELINE</span>
            <span>CURRENT SNAPSHOT: {current.vacant_duration_mins > 0 ? `UNOCCUPIED SINCE ${current.vacant_duration_mins} MINS AGO` : 'OCCUPIED BY TEAM'}</span>
          </div>

          {/* Timeline segments representation */}
          <div style={{ display: 'flex', height: 42, borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
            <div style={{ flex: 3, background: 'var(--accent-emerald-subtle)', borderRight: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', color: 'var(--accent-emerald)', fontWeight: 600 }}>
              09:00 - 12:30 • In-Session (Legitimate Load)
            </div>
            <div style={{ flex: 1.5, background: 'var(--accent-rose-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', color: 'var(--accent-rose)', fontWeight: 700 }}>
              12:30 - Present • Zero Occupancy Detected (Wastage Active)
            </div>
          </div>
        </div>

        {/* Active Appliances list & automated rule dispatch */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '1.5rem' }}>
          <div>
            <span className="micro-label" style={{ display: 'block', marginBottom: '0.75rem' }}>
              Active Appliances in Vacant Zone
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {current.active_appliances.map((app, idx) => (
                <div
                  key={idx}
                  className="panel-inset"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.75rem',
                    fontSize: '0.8125rem',
                  }}
                >
                  <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{app}</span>
                  <span className="mono-data" style={{ fontSize: '0.625rem', letterSpacing: '0.08em', color: current.avoidable_w > 0 ? 'var(--accent-rose)' : 'var(--accent-emerald)', fontWeight: 600, textTransform: 'uppercase' }}>
                    {current.avoidable_w > 0 ? 'Requires Cutoff' : 'Standby Normal'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel-inset" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <span className="micro-label" style={{ color: 'var(--accent-emerald)', display: 'block', marginBottom: '0.35rem' }}>
                Automated Mitigation Policy
              </span>
              <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                Enforce a 15-minute continuous zero-occupancy cutoff trigger to power down cooling & auxiliary presentation monitors automatically.
              </p>
            </div>

            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', marginTop: '1rem' }}
              onClick={() => alert(`Automation profile applied to ${current.room_name}. Simulated relay trigger configured.`)}
            >
              Enforce 15-Min Auto-Cutoff Rule
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
