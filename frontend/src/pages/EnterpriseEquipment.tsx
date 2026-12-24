import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Building2, Cpu } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useRealtimeData } from '../hooks/useRealtimeData';

interface EquipmentItem {
  meter_id: string;
  name: string;
  room: string;
  rated_w: number;
  active_w: number | null;
}

interface BuildingFleet {
  building_id: string;
  building: string;
  equipment: EquipmentItem[];
  total_active_w: number;
}

export default function EnterpriseEquipment() {
  const { readings } = useRealtimeData();
  const [fleets, setFleets] = useState<BuildingFleet[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Single catalog: the enterprise org tree supplies buildings, rooms and
    // each equipment meter's rated power; live draw comes from the feed.
    api.get('/org/tree').then((r) => {
      const blds = (r.data.buildings || []) as any[];
      const fleets: BuildingFleet[] = blds.map((b) => {
        const equipment: EquipmentItem[] = [];
        for (const fl of b.floors || []) {
          for (const rm of fl.rooms || []) {
            for (const ap of rm.appliances || []) {
              equipment.push({
                meter_id: ap.meter_id,
                name: ap.name,
                room: rm.name,
                rated_w: Number(ap.rated_power_w || 0),
                active_w: null,
              });
            }
          }
        }
        return {
          building_id: b.id,
          building: b.name,
          equipment,
          total_active_w: 0,
        };
      });
      setFleets(fleets);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  // attach live draw per equipment meter
  const liveByMeter = new Map(readings.map((r) => [r.meter_id, r.power_w]));
  const fleetsWithLive = fleets.map((f) => {
    const equipment = f.equipment.map((e) => ({
      ...e,
      active_w: liveByMeter.get(e.meter_id) ?? null,
    }));
    return {
      ...f,
      equipment,
      total_active_w: equipment.reduce((s, e) => s + (e.active_w ?? 0), 0),
    };
  });

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · assets"
        title="Heavy Facility Equipment & Machinery Intelligence"
        description="Enterprise Edition — rated vs live draw for every metered asset in the portfolio, from the shared building catalog."
        accentIcon={<Cpu size={14} />}
      />

      {loading && (
        <div className="panel" style={{ padding: '1.5rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
          Loading your equipment fleet…
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {fleetsWithLive.map((fac) => (
          <motion.div key={fac.building_id} variants={itemVariants} className="panel" style={{ padding: '1.5rem' }}>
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
                  {fac.total_active_w > 0 ? `${(fac.total_active_w / 1000).toFixed(1)} kW` : '—'}
                </span>
                <span className="micro-label" style={{ display: 'block' }}>Total live draw</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
              {fac.equipment.map((eq) => {
                const utilization = eq.rated_w > 0 && eq.active_w != null ? eq.active_w / eq.rated_w : null;
                const eqColor = utilization != null && utilization > 0.9 ? 'var(--accent-rose)' : 'var(--brand-primary)';
                return (
                  <div key={eq.meter_id} className="panel-elevated" style={{ padding: '1.1rem', borderLeft: `3px solid ${eqColor}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.6rem', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.78125rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {eq.name}
                      </span>
                      {utilization != null && (
                        <span className="mono-data" style={{ fontSize: '0.6875rem', color: utilization > 0.9 ? 'var(--accent-rose)' : 'var(--text-tertiary)' }}>
                          {Math.round(utilization * 100)}% of rated
                        </span>
                      )}
                    </div>
                    <div className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.06em', marginBottom: '0.6rem' }}>
                      {eq.room.toUpperCase()}
                    </div>
                    <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', padding: '0.6rem 0.8rem' }}>
                      <div>
                        <span className="metric-label" style={{ display: 'block' }}>Rated</span>
                        <span className="mono-data" style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {(eq.rated_w / 1000).toFixed(1)} kW
                        </span>
                      </div>
                      <div>
                        <span className="metric-label" style={{ display: 'block' }}>Live draw</span>
                        <span className="mono-data" style={{ fontSize: '1rem', fontWeight: 600, color: eqColor }}>
                          {eq.active_w != null ? `${(eq.active_w / 1000).toFixed(2)} kW` : '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {fac.equipment.length === 0 && (
              <div style={{ padding: '0.8rem', color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>
                No metered equipment registered under this building yet.
              </div>
            )}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
