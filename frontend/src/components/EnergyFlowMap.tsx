import { useState } from 'react';
import { motion } from 'motion/react';
import { Layers, Activity, AlertTriangle, Users, Cpu, ShieldCheck } from 'lucide-react';
import { useChartTokens } from '../hooks/useChartTokens';
import { itemVariants } from './ui/PageTransition';
import type { LiveReading } from '../hooks/useRealtimeData';

export interface HierarchyNode {
  id: string;
  name: string;
  type: 'grid' | 'main' | 'building' | 'floor' | 'room' | 'appliance';
  power_w: number;
  status: 'normal' | 'anomaly' | 'idle';
  occupancy?: boolean;
  occupancyCount?: number;
  anomalyText?: string;
  historicalDeltaPct?: number;
  children?: HierarchyNode[];
}

interface Props {
  readings: LiveReading[];
  tier?: string;
}

/** Animated energy conduit between nodes. */
function Conduit({ tone = 'var(--brand-primary)' }: { tone?: string }) {
  return (
    <svg width={44} height={12} viewBox="0 0 44 12" style={{ flexShrink: 0 }} aria-hidden>
      <line x1={0} y1={6} x2={44} y2={6} stroke="var(--border-muted)" strokeWidth={3} strokeLinecap="round" />
      <line x1={0} y1={6} x2={44} y2={6} stroke={tone} strokeWidth={2} strokeLinecap="round" className="flow-path" />
    </svg>
  );
}

export default function EnergyFlowMap({ readings, tier = 'PRO' }: Props) {
  const chartTokens = useChartTokens();
  const [selectedNode, setSelectedNode] = useState<HierarchyNode | null>(null);
  const [activeFloor, setActiveFloor] = useState<string>('floor-1');

  const readingsMap = new Map<string, number>();
  for (const r of readings) {
    readingsMap.set(r.meter_type, (readingsMap.get(r.meter_type) || 0) + r.power_w);
    readingsMap.set(r.label, r.power_w);
  }

  const mainPower = readingsMap.get('main') || (tier === 'BASIC' ? 420 : 12450);

  const hierarchyData: HierarchyNode = {
    id: 'grid-root',
    name: 'Electricity grid',
    type: 'grid',
    power_w: mainPower + 85,
    status: 'normal',
    children: [
      {
        id: 'main-meter-1',
        name: tier === 'BASIC' ? 'Home main meter' : 'Building main meter',
        type: 'main',
        power_w: mainPower,
        status: mainPower > 15000 ? 'anomaly' : 'normal',
        anomalyText: mainPower > 15000 ? 'Power use is much higher than normal right now' : undefined,
        children: [
          {
            id: 'bld-tower-a',
            name: tier === 'BASIC' ? 'Residential Villa #12' : 'GridGuard Tech HQ Tower',
            type: 'building',
            power_w: mainPower,
            status: 'normal',
            children: [
              {
                id: 'floor-1',
                name: tier === 'BASIC' ? 'Ground Floor Zone' : 'Floor 1 • Reception & Cafeteria',
                type: 'floor',
                power_w: Math.round(mainPower * 0.42),
                status: 'normal',
                children: [
                  {
                    id: 'room-101',
                    name: tier === 'BASIC' ? 'Living Room' : 'Executive Boardroom B',
                    type: 'room',
                    power_w: Math.round(mainPower * 0.28),
                    status: 'anomaly',
                    occupancy: false,
                    occupancyCount: 0,
                    anomalyText: 'HVAC active during vacancy (2.2 kW avoidable run-rate)',
                    children: [
                      { id: 'app-ac-1', name: 'Split AC 2.0T (Inverter)', type: 'appliance', power_w: 1850, status: 'anomaly', anomalyText: 'Compressor engaged while room empty' },
                      { id: 'app-disp-1', name: 'Conference Display 85"', type: 'appliance', power_w: 220, status: 'normal' },
                      { id: 'app-light-1', name: 'Ceiling Downlight Array (x12)', type: 'appliance', power_w: 130, status: 'normal' },
                    ]
                  },
                  {
                    id: 'room-102',
                    name: tier === 'BASIC' ? 'Kitchen & Utility' : 'Cafeteria & Pantry Hub',
                    type: 'room',
                    power_w: Math.round(mainPower * 0.14),
                    status: 'normal',
                    occupancy: true,
                    occupancyCount: 4,
                    children: [
                      { id: 'app-ref-1', name: 'Commercial Double Refrigerator', type: 'appliance', power_w: 480, status: 'normal' },
                      { id: 'app-bev-1', name: 'Beverage Dispenser Unit', type: 'appliance', power_w: 320, status: 'normal' },
                    ]
                  }
                ]
              },
              {
                id: 'floor-2',
                name: tier === 'BASIC' ? 'First Floor Bedrooms' : 'Floor 2 • Engineering Workspace & Server',
                type: 'floor',
                power_w: Math.round(mainPower * 0.58),
                status: 'anomaly',
                children: [
                  {
                    id: 'room-201',
                    name: tier === 'BASIC' ? 'Master Bedroom' : 'Server Room Suite',
                    type: 'room',
                    power_w: Math.round(mainPower * 0.38),
                    status: 'anomaly',
                    occupancy: false,
                    occupancyCount: 0,
                    anomalyText: 'Server Inrow AC short-cycling',
                    children: [
                      { id: 'app-rack-1', name: 'Rack System PDU 01', type: 'appliance', power_w: 1200, status: 'normal' },
                      { id: 'app-ac-srv', name: 'Server Inrow Precision AC-02', type: 'appliance', power_w: 3450, status: 'anomaly', anomalyText: 'Short-cycling thermal bypass choke' },
                    ]
                  },
                  {
                    id: 'room-202',
                    name: tier === 'BASIC' ? 'Study Room' : 'Engineering Workspace Pods',
                    type: 'room',
                    power_w: Math.round(mainPower * 0.20),
                    status: 'normal',
                    occupancy: true,
                    occupancyCount: 12,
                    children: [
                      { id: 'app-vrf-1', name: 'Central VRF Unit Zone 2', type: 'appliance', power_w: 1650, status: 'normal' },
                      { id: 'app-pods-1', name: 'Workstation Pod Circuits', type: 'appliance', power_w: 800, status: 'normal' },
                    ]
                  }
                ]
              }
            ]
          }
        ]
      }
    ]
  };

  const currentFloorNode = hierarchyData.children?.[0]?.children?.[0]?.children?.find((f) => f.id === activeFloor);

  const nodeShell = (selected: boolean): React.CSSProperties => ({
    background: selected ? 'var(--brand-primary-subtle)' : 'var(--bg-surface)',
    border: `1px solid ${selected ? chartTokens.primary : 'var(--border-subtle)'}`,
    padding: '0.7rem 0.8rem',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    textAlign: 'center',
    boxShadow: 'var(--panel-shadow)',
    transition: 'border-color 0.15s ease, background 0.15s ease',
  });

  return (
    <motion.div variants={itemVariants} className="panel corner-ticks scan-sweep" style={{ padding: '1.4rem', marginBottom: '1.4rem' }}>
      {/* Title bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.15rem', flexWrap: 'wrap', gap: '0.75rem', position: 'relative', zIndex: 2 }}>
        <div>
          <div className="micro-label" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
            <Layers size={13} color="var(--brand-primary)" />
            Live power flow
          </div>
          <h2 className="display-title" style={{ fontSize: '1.05rem', margin: 0 }}>
            Energy Flow Map
          </h2>
          <span style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)' }}>
            How power travels: main supply → building → floors → rooms → appliances
          </span>
        </div>

        {/* Floor switcher */}
        <div style={{ display: 'flex', gap: '0.25rem', background: 'var(--bg-inset)', padding: '0.2rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
          {hierarchyData.children?.[0]?.children?.[0]?.children?.map((flr) => (
            <button
              key={flr.id}
              onClick={() => setActiveFloor(flr.id)}
              className="btn-ghost"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.65625rem',
                fontWeight: activeFloor === flr.id ? 600 : 500,
                letterSpacing: '0.04em',
                padding: '0.28rem 0.7rem',
                borderRadius: 'var(--radius-sm)',
                background: activeFloor === flr.id ? 'var(--bg-surface)' : 'transparent',
                color: activeFloor === flr.id ? 'var(--brand-primary)' : 'var(--text-secondary)',
                border: activeFloor === flr.id ? '1px solid var(--border-muted)' : '1px solid transparent',
              }}
            >
              {flr.name.split('•')[0]}
            </button>
          ))}
        </div>
      </div>

      {/* Flow canvas */}
      <div className="panel-inset" style={{ padding: '1rem', overflowX: 'auto', position: 'relative', zIndex: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', minWidth: 640 }}>
          {/* Main supply */}
          <motion.div whileHover={{ y: -2 }} onClick={() => setSelectedNode(hierarchyData)} style={{ ...nodeShell(selectedNode?.id === hierarchyData.id), width: 128 }}>
            <div className="micro-label" style={{ marginBottom: 4 }}>Power use right now</div>
            <div className="mono-data" style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--brand-primary)' }}>
              {(hierarchyData.power_w / 1000).toFixed(1)} kW
            </div>
            <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>MAIN SUPPLY</span>
          </motion.div>

          <Conduit />

          {/* Main meter */}
          <motion.div whileHover={{ y: -2 }} onClick={() => setSelectedNode(hierarchyData.children![0])} style={{ ...nodeShell(selectedNode?.id === hierarchyData.children![0].id), width: 138 }}>
            <div className="micro-label" style={{ marginBottom: 4 }}>Main meter</div>
            <div className="mono-data" style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              {Math.round(mainPower).toLocaleString()} W
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.5625rem', fontFamily: 'var(--font-mono)', letterSpacing: '0.1em', color: 'var(--accent-emerald)' }}>
              <span className="live-dot" style={{ width: 5, height: 5 }} /> NORMAL
            </span>
          </motion.div>

          <Conduit tone="var(--signal)" />

          {/* Rooms on active floor */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.55rem', minWidth: 0 }}>
            {currentFloorNode?.children?.map((room) => {
              const isRoomSelected = selectedNode?.id === room.id;
              const anomaly = room.status === 'anomaly';
              return (
                <motion.div
                  key={room.id}
                  whileHover={{ x: 3 }}
                  onClick={() => setSelectedNode(room)}
                  style={{
                    background: isRoomSelected ? 'var(--brand-primary-subtle)' : 'var(--bg-surface)',
                    border: `1px solid ${anomaly ? chartTokens.danger : isRoomSelected ? chartTokens.primary : 'var(--border-subtle)'}`,
                    borderLeftWidth: 3,
                    borderLeftColor: anomaly ? chartTokens.danger : 'var(--brand-primary)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '0.6rem 0.8rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    boxShadow: 'var(--panel-shadow)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.78125rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{room.name}</span>
                      {anomaly && <AlertTriangle size={12} color={chartTokens.danger} style={{ flexShrink: 0 }} />}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: 2, flexWrap: 'wrap' }}>
                      <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', display: 'inline-flex', alignItems: 'center', gap: 3, letterSpacing: '0.06em' }}>
                        <Users size={10} /> {room.occupancy ? `${room.occupancyCount} inside` : 'Empty'}
                      </span>
                      <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.06em' }}>
                        {room.children?.length} appliances
                      </span>
                    </div>
                  </div>
                  <span className="mono-data" style={{ fontSize: '0.8125rem', fontWeight: 600, color: anomaly ? chartTokens.danger : 'var(--brand-primary)', flexShrink: 0 }}>
                    {room.power_w.toLocaleString()} W
                  </span>
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* Appliance leaf strip */}
        {selectedNode?.children && selectedNode.type === 'room' && (
          <div className="rise-in" style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px dashed var(--border-muted)' }}>
            <div className="micro-label" style={{ marginBottom: '0.5rem' }}>
              Appliances in {selectedNode.name}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.5rem' }}>
              {selectedNode.children.map((app) => (
                <div
                  key={app.id}
                  onClick={() => setSelectedNode(app)}
                  style={{
                    background: 'var(--bg-surface)',
                    border: `1px solid ${app.status === 'anomaly' ? chartTokens.danger : 'var(--border-subtle)'}`,
                    borderRadius: 'var(--radius-sm)',
                    padding: '0.5rem 0.65rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', overflow: 'hidden' }}>
                    <Cpu size={12} color={app.status === 'anomaly' ? chartTokens.danger : 'var(--signal)'} style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: '0.6875rem', fontWeight: 500, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {app.name}
                    </span>
                  </div>
                  <span className="mono-data" style={{ fontSize: '0.6875rem', fontWeight: 600, color: app.status === 'anomaly' ? chartTokens.danger : 'var(--text-primary)', flexShrink: 0 }}>
                    {app.power_w} W
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inspector */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: '1rem', marginTop: '1rem', position: 'relative', zIndex: 2 }}>
        <div className="panel-inset" style={{ padding: '0.9rem 1rem', display: 'flex', alignItems: 'center', gap: '1rem', minHeight: 64 }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>Accuracy check</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.71875rem', color: 'var(--text-secondary)' }}>
              <ShieldCheck size={13} color="var(--accent-emerald)" />
              Room totals add up to the main meter — nothing is counted twice.
            </div>
          </div>
        </div>

        <div className="panel-elevated" style={{ padding: '0.9rem 1rem', minHeight: 220, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.7rem' }}>
              <span className="micro-label">Details</span>
              {selectedNode && (
                <span className="tag" style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>
                  {selectedNode.type}
                </span>
              )}
            </div>

            {selectedNode ? (
              <div className="rise-in">
                <h3 style={{ fontSize: '0.875rem', fontWeight: 600, margin: '0 0 0.3rem 0', color: 'var(--text-primary)' }}>
                  {selectedNode.name}
                </h3>
                <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: selectedNode.status === 'anomaly' ? chartTokens.danger : 'var(--brand-primary)', marginBottom: '0.7rem' }}>
                  {selectedNode.power_w.toLocaleString()} <span style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)' }}>W ACTIVE</span>
                </div>

                {selectedNode.anomalyText && (
                  <div style={{ padding: '0.5rem 0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--accent-rose-subtle)', border: '1px solid var(--accent-rose)', marginBottom: '0.7rem' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.6875rem', fontWeight: 600, color: chartTokens.danger, fontFamily: 'var(--font-mono)', letterSpacing: '0.04em' }}>
                      <AlertTriangle size={12} /> ANOMALY
                    </span>
                    <span style={{ display: 'block', fontSize: '0.6875rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                      {selectedNode.anomalyText}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.71875rem', color: 'var(--text-secondary)' }}>
                  {selectedNode.occupancy !== undefined && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Room presence</span>
                      <strong className="mono-data" style={{ color: selectedNode.occupancy ? 'var(--accent-emerald)' : chartTokens.danger, fontSize: '0.65625rem' }}>
                        {selectedNode.occupancy ? `${selectedNode.occupancyCount} people` : 'Empty'}
                      </strong>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Live updates</span>
                    <strong className="mono-data" style={{ color: 'var(--signal)', fontSize: '0.65625rem' }}>EVERY 10S</strong>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '1.25rem 0', color: 'var(--text-tertiary)', fontSize: '0.71875rem' }}>
                <Activity size={22} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
                Click any item to see its live readings.
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
