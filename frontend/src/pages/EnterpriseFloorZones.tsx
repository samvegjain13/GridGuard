import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Layers, Building2, Cpu } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useRealtimeData } from '../hooks/useRealtimeData';

interface FloorNode {
  id: string;
  name: string;
  rooms: {
    id: string;
    name: string;
    area_sqm: number | null;
    meters: { id: string; label: string; power_w: number | null }[];
  }[];
}

/**
 * Floors & Zones — rendered from the enterprise org tree (the same catalog as
 * Command Center, Portfolio and Equipment Load). No fixture hierarchy.
 */
export default function EnterpriseFloorZones() {
  const { readings } = useRealtimeData();
  const [buildings, setBuildings] = useState<{
    id: string;
    name: string;
    address: string;
    floors: FloorNode[];
  }[]>([]);
  const [activeBuilding, setActiveBuilding] = useState<string | null>(null);
  const [activeFloor, setActiveFloor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/org/tree').then((r) => {
      const blds = (r.data.buildings || []).map((b: any) => ({
        id: b.id,
        name: b.name,
        address: b.address || '',
        floors: (b.floors || []).map((fl: any) => ({
          id: fl.id,
          name: fl.name || `Floor ${fl.floor_number ?? ''}`,
          rooms: (fl.rooms || []).map((rm: any) => ({
            id: rm.id,
            name: rm.name,
            area_sqm: rm.area_sqm ?? null,
            meters: (rm.meters || []).map((mm: any) => ({
              id: mm.id ?? mm.meter_id,
              label: mm.label || mm.name || 'Meter',
              power_w: null,
            })),
          })),
        })),
      }));
      setBuildings(blds);
      if (blds.length > 0) {
        setActiveBuilding(blds[0].id);
        if (blds[0].floors.length > 0) setActiveFloor(blds[0].floors[0].id);
      }
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  // attach live readings to the deepest meters
  const liveByMeter = new Map(readings.map((r) => [r.meter_id, r.power_w]));

  const activeBuildingObj = buildings.find((b) => b.id === activeBuilding) || buildings[0] || null;
  const floors = activeBuildingObj?.floors || [];
  // floor selection: a building's floors, keyed by floor id
  const currentFloor = floors.find((f) => f.id === activeFloor) || floors[0] || null;

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · floors & zones"
        title="Floors & Zones"
        description="How power is shared across the floors, zones and equipment of your buildings — from your own meters."
        accentIcon={<Layers size={14} />}
      />

      {/* Facility Site Switcher — derived from the shared catalog */}
      <motion.div
        variants={itemVariants}
        className="panel-inset"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Building2 size={14} color="var(--brand-primary)" />
          <span className="micro-label">Select Corporate Facility</span>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {buildings.map((b) => (
              <button
                key={b.id}
                onClick={() => { setActiveBuilding(b.id); setActiveFloor(b.floors[0]?.id ?? null); }}
                className="btn-ghost"
                style={{
                  fontSize: '0.75rem',
                  padding: '0.3rem 0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  background: activeBuilding === b.id ? 'var(--bg-surface-elevated)' : 'transparent',
                  color: activeBuilding === b.id ? 'var(--brand-primary)' : 'var(--text-secondary)',
                  border: activeBuilding === b.id ? '1px solid var(--border-accent)' : '1px solid transparent',
                  fontWeight: activeBuilding === b.id ? 700 : 500,
                }}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>

        {floors.length > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className="micro-label">Floor</span>
            {floors.map((f) => (
              <button
                key={f.id}
                onClick={() => setActiveFloor(f.id)}
                className="btn-ghost mono-data"
                style={{
                  fontSize: '0.75rem',
                  padding: '0.25rem 0.6rem',
                  borderRadius: 'var(--radius-sm)',
                  background: currentFloor?.id === f.id ? 'var(--brand-primary-subtle)' : 'transparent',
                  color: currentFloor?.id === f.id ? 'var(--brand-primary)' : 'var(--text-secondary)',
                  border: currentFloor?.id === f.id ? '1px solid var(--border-accent)' : '1px solid transparent',
                }}
              >
                {f.name.replace(/^Floor /, '')}
              </button>
            ))}
          </div>
        )}
      </motion.div>

      {/* Zone Cards — the real rooms of the selected floor */}
      {loading ? (
        <div className="panel" style={{ padding: '1.5rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
          Loading your building hierarchy…
        </div>
      ) : !activeBuildingObj ? (
        <div className="panel" style={{ padding: '1.5rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
          No buildings found for this organization.
        </div>
      ) : (
        <motion.div variants={itemVariants}>
          {currentFloor && (
            <div style={{ marginBottom: '1.1rem' }}>
              <div className="micro-label" style={{ marginBottom: 3 }}>Selected floor</div>
              <h2 className="display-title" style={{ fontSize: '1rem', margin: 0 }}>{currentFloor.name}</h2>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            {(currentFloor?.rooms || []).map((room) => {
              const roomMeters = room.meters;
              const liveSum = roomMeters.reduce((s, m) => s + (liveByMeter.get(m.id) ?? 0), 0);
              return (
                <div key={room.id} className="panel-interactive" style={{ padding: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.9rem', gap: '0.5rem' }}>
                    <div>
                      <h3 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>{room.name}</h3>
                      {room.area_sqm != null && (
                        <span style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>{room.area_sqm} m² zone</span>
                      )}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span className="metric-label" style={{ display: 'block', marginBottom: 2 }}>Live draw</span>
                      <span className="mono-data" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--brand-primary)' }}>
                        {Math.round(liveSum).toLocaleString()} W
                      </span>
                    </div>
                  </div>

                  {roomMeters.length > 0 ? (
                    <div className="panel-inset" style={{ padding: '0.7rem 0.9rem' }}>
                      <span className="metric-label" style={{ display: 'block', marginBottom: 6 }}>Metered equipment in this zone</span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        {roomMeters.map((m) => {
                          const live = liveByMeter.get(m.id);
                          return (
                            <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78125rem' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)' }}>
                                <Cpu size={12} color="var(--signal)" /> {m.label}
                              </span>
                              <span className="mono-data" style={{ color: 'var(--text-secondary)' }}>
                                {live != null ? `${Math.round(live).toLocaleString()} W` : '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)', paddingTop: '0.4rem' }}>
                      No sub-metered equipment in this zone yet.
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {(currentFloor?.rooms || []).length === 0 && (
            <div style={{ padding: '1rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
              This floor has no metered zones yet.
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
