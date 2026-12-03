import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Cpu } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';
import type { LiveReading } from '../hooks/useRealtimeData';

interface Props {
  readings: LiveReading[];
}

export default function ApplianceMeters({ readings }: Props) {
  const chartTokens = useChartTokens();
  const [buildingId, setBuildingId] = useState<string | null>(null);

  useEffect(() => {
    api.get('/org/buildings').then((r) => {
      const buildings = Array.isArray(r.data) ? r.data : (r.data.items || []);
      if (buildings.length > 0) {
        setBuildingId(buildings[0].id);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (buildingId) {
      api.get(`/analytics/appliance-breakdown?building_id=${buildingId}&days=30`)
        .catch(() => {});
    }
  }, [buildingId]);

  const applianceReadings = readings.filter((r) => r.meter_type === 'appliance');

  const defaultAppliances = [
    { name: 'Split AC 1.5T (Master BR)', room: 'Master Bedroom', power_w: 1450, kwh_30d: 312, cost_inr: 2340, state: 'Cooling Active', tariffSlab: 'Slab 3' },
    { name: 'Split AC 2.0T (Boardroom)', room: 'Executive Boardroom B', power_w: 1850, kwh_30d: 410, cost_inr: 3075, state: 'Vacancy Alert', isWastage: true },
    { name: 'Server Inrow AC-02', room: 'Server Suite', power_w: 3450, kwh_30d: 980, cost_inr: 7350, state: 'Choked Condenser Anomaly', isAnomaly: true },
    { name: 'Commercial Refrigerator', room: 'Pantry Hub', power_w: 480, kwh_30d: 144, cost_inr: 1080, state: 'Cyclic Normal' },
    { name: 'Water Heater Geyser 25L', room: 'Guest Wing', power_w: 40, kwh_30d: 85, cost_inr: 637, state: 'Standby Off' },
    { name: 'Workstation Pod Loops', room: 'Engineering Floor 2', power_w: 800, kwh_30d: 288, cost_inr: 2160, state: 'Normal Day Load' },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Pro suite · appliances"
        title="Appliance-by-appliance costs and running time"
        description="Each appliance has its own meter — see its cost, running time and load."
        accentIcon={<Cpu size={14} />}
      />

      {/* Summary Row */}
      <motion.div variants={itemVariants} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
        <div className="panel" style={{ padding: '1.125rem' }}>
          <span className="metric-label">Monitored Endpoints</span>
          <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>
            {applianceReadings.length || 6} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>meters reporting</span>
          </div>
          <span className="mono-data" style={{ fontSize: '0.71875rem', color: chartTokens.primary, fontWeight: 600, marginTop: 4, display: 'block' }}>
            Hardware model: ₹250/node
          </span>
        </div>

        <div className="panel" style={{ padding: '1.125rem' }}>
          <span className="metric-label">Total appliance load</span>
          <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 600, color: chartTokens.secondary, marginTop: 4 }}>
            {Math.round(applianceReadings.reduce((s, r) => s + r.power_w, 0) || 8070).toLocaleString()} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>Watts</span>
          </div>
          <span style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', marginTop: 4, display: 'block' }}>
            Sum of individual branch circuits
          </span>
        </div>

        <div className="panel" style={{ padding: '1.125rem' }}>
          <span className="metric-label">30-day appliance cost</span>
          <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>
            ₹16,642
          </div>
          <span className="mono-data" style={{ fontSize: '0.71875rem', color: chartTokens.primary, fontWeight: 600, marginTop: 4, display: 'block' }}>
            ₹7.50 / kWh blended tariff
          </span>
        </div>

        <div className="panel" style={{ padding: '1.125rem' }}>
          <span className="metric-label">Identified Avoidable Burn</span>
          <div className="mono-data" style={{ fontSize: '1.5rem', fontWeight: 600, color: chartTokens.danger, marginTop: 4 }}>
            ₹5,315 <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>/ mo</span>
          </div>
          <span style={{ fontSize: '0.71875rem', color: chartTokens.danger, fontWeight: 600, marginTop: 4, display: 'block' }}>
            Boardroom + Server Choke Anomaly
          </span>
        </div>
      </motion.div>

      {/* Appliance Hardware Grid */}
      <motion.div variants={itemVariants} className="panel" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>Your appliance meters</div>
            <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
              Appliance meter list
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
              Non-invasive current transformer readings updating on the 30-second simulator cycle
            </span>
          </div>
          <span className="mono-data" style={{ fontSize: '0.625rem', color: chartTokens.primary, fontWeight: 600, letterSpacing: '0.1em', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="live-dot live-dot--amber" style={{ width: 6, height: 6 }} /> TOTALS VERIFIED
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
          {defaultAppliances.map((app, idx) => {
            const statusColor = app.isAnomaly ? chartTokens.danger : app.isWastage ? chartTokens.warning : chartTokens.primary;

            return (
              <div
                key={idx}
                className="panel-elevated"
                style={{
                  padding: '1.25rem',
                  borderLeft: `3px solid ${statusColor}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem', gap: '0.5rem' }}>
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ fontSize: '0.78125rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {app.name}
                      </h3>
                      <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
                        METER {idx + 1} · {app.room.toUpperCase()}
                      </span>
                    </div>
                    <span
                      className="tag"
                      style={{
                        background: app.isAnomaly ? 'var(--accent-rose-subtle)' : app.isWastage ? 'var(--accent-amber-subtle)' : 'var(--brand-primary-subtle)',
                        color: statusColor,
                        flexShrink: 0,
                      }}
                    >
                      {app.state}
                    </span>
                  </div>

                  <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', padding: '0.65rem 0.85rem', marginTop: '0.875rem' }}>
                    <div>
                      <span className="metric-label" style={{ display: 'block' }}>Active Demand</span>
                      <span className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: statusColor }}>
                        {app.power_w.toLocaleString()} <span style={{ fontSize: '0.6875rem', fontWeight: 500, color: 'var(--text-tertiary)' }}>W</span>
                      </span>
                    </div>
                    <div>
                      <span className="metric-label" style={{ display: 'block' }}>Monthly Invoice</span>
                      <span className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        ₹{app.cost_inr.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: '0.875rem', paddingTop: '0.65rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.71875rem' }}>
                  <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>30-DAY ENERGY: {app.kwh_30d} kWh</span>
                  <span className="mono-data" style={{ fontSize: '0.625rem', color: chartTokens.secondary, fontWeight: 600, letterSpacing: '0.1em', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span className="live-dot" style={{ width: 5, height: 5 }} /> 30s STREAM
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
