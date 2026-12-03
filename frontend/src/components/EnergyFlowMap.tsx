import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Layers, Cpu, ShieldCheck, PlugZap } from 'lucide-react';
import { useChartTokens } from '../hooks/useChartTokens';
import { itemVariants } from './ui/PageTransition';
import { friendlyAppliance } from '../utils/labels';
import type { LiveReading } from '../hooks/useRealtimeData';

export interface HierarchyNode {
  id: string;
  name: string;
  type: 'grid' | 'main' | 'building' | 'floor' | 'room' | 'appliance';
  power_w: number;
  status: 'normal' | 'anomaly' | 'idle';
  children?: HierarchyNode[];
}

/** Minimal shape of an org meter as returned by GET /api/meters. */
export interface MeterLike {
  id: string;
  label: string;
  meter_type: string;
  parent_meter_id: string | null;
  is_active?: boolean;
}

interface Props {
  readings: LiveReading[];
  tier?: string;
  /** The signed-in org's real meters — the map is built from these, never invented. */
  meters?: MeterLike[];
  /** Real building name from /org/buildings, when available. */
  buildingName?: string | null;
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

export default function EnergyFlowMap({ readings, tier = 'PRO', meters, buildingName }: Props) {
  const chartTokens = useChartTokens();
  const [selectedNode, setSelectedNode] = useState<HierarchyNode | null>(null);
  const [activeFloor, setActiveFloor] = useState<string | null>(null);

  // Live power per meter id — the only source of truth for every number shown here.
  const powerById = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of readings) map.set(r.meter_id, r.power_w);
    return map;
  }, [readings]);

  const mainNode = useMemo<HierarchyNode | null>(() => {
    if (!meters || meters.length === 0) return null;
    const active = meters.filter((m) => m.is_active !== false);
    const byParent = new Map<string, MeterLike[]>();
    for (const m of active) {
      const key = m.parent_meter_id || '__root__';
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(m);
    }

    const build = (m: MeterLike): HierarchyNode => {
      const children = (byParent.get(m.id) || []).map(build);
      const type =
        m.meter_type === 'main' ? 'main'
        : m.meter_type === 'floor' ? 'floor'
        : m.meter_type === 'room' ? 'room'
        : m.meter_type === 'appliance' ? 'appliance'
        : 'main';
      return {
        id: m.id,
        name: type === 'appliance' ? friendlyAppliance(m.label) : m.label,
        type,
        // 0 until the live feed reports this meter — never an invented value.
        power_w: powerById.get(m.id) ?? 0,
        status: 'normal',
        children: children.length > 0 ? children : undefined,
      };
    };

    const mains = active.filter((m) => m.meter_type === 'main' && !m.parent_meter_id);
    const chosen = mains[0] || active[0];
    return chosen ? build(chosen) : null;
  }, [meters, powerById]);

  const mainPower = mainNode?.power_w ?? 0;

  // Zones = real floor meters; a home without sub-meters has none.
  const floorNodes = useMemo<HierarchyNode[]>(() => {
    if (!mainNode) return [];
    const floors = (mainNode.children || []).filter((c) => c.type === 'floor');
    if (floors.length > 0) return floors;
    // Rooms directly under the main meter: the main acts as the single zone.
    if ((mainNode.children || []).some((c) => c.type === 'room')) return [mainNode];
    return [];
  }, [mainNode]);

  const currentFloorNode = floorNodes.find((f) => f.id === activeFloor) ?? floorNodes[0] ?? null;
  const hasSubMeters = floorNodes.length > 0;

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
            How power travels through your own meters, updated every 30 seconds
          </span>
        </div>

        {/* Zone switcher — one button per real floor meter */}
        {hasSubMeters && floorNodes.length > 1 && (
          <div style={{ display: 'flex', gap: '0.25rem', background: 'var(--bg-inset)', padding: '0.2rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
            {floorNodes.map((flr) => (
              <button
                key={flr.id}
                onClick={() => setActiveFloor(flr.id)}
                className="btn-ghost"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.65625rem',
                  fontWeight: currentFloorNode?.id === flr.id ? 600 : 500,
                  letterSpacing: '0.04em',
                  padding: '0.28rem 0.7rem',
                  borderRadius: 'var(--radius-sm)',
                  background: currentFloorNode?.id === flr.id ? 'var(--bg-surface)' : 'transparent',
                  color: currentFloorNode?.id === flr.id ? 'var(--brand-primary)' : 'var(--text-secondary)',
                  border: currentFloorNode?.id === flr.id ? '1px solid var(--border-muted)' : '1px solid transparent',
                }}
              >
                {flr.name.split('•')[0]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Flow canvas */}
      <div className="panel-inset" style={{ padding: '1rem', overflowX: 'auto', position: 'relative', zIndex: 2 }}>
        {!mainNode ? (
          <div style={{ padding: '1.5rem 1rem', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
            The live flow appears here once your meters report in.
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', minWidth: 640 }}>
            {/* Main supply */}
            <motion.div whileHover={{ y: -2 }} onClick={() => setSelectedNode(mainNode)} style={{ ...nodeShell(selectedNode?.id === mainNode.id), width: 128 }}>
              <div className="micro-label" style={{ marginBottom: 4 }}>Power use right now</div>
              <div className="mono-data" style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--brand-primary)' }}>
                {(mainPower / 1000).toFixed(1)} kW
              </div>
              <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>MAIN SUPPLY</span>
            </motion.div>

            <Conduit />

            {/* Main meter */}
            <motion.div whileHover={{ y: -2 }} onClick={() => setSelectedNode(mainNode)} style={{ ...nodeShell(selectedNode?.id === mainNode.id), width: 138 }}>
              <div className="micro-label" style={{ marginBottom: 4 }}>Main meter</div>
              <div className="mono-data" style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                {Math.round(mainPower).toLocaleString()} W
              </div>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.5625rem', fontFamily: 'var(--font-mono)', letterSpacing: '0.1em', color: 'var(--accent-emerald)' }}>
                <span className="live-dot" style={{ width: 5, height: 5 }} /> LIVE · 30S
              </span>
            </motion.div>

            <Conduit tone="var(--signal)" />

            {/* Zones / rooms of the active floor — real meters only */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.55rem', minWidth: 0 }}>
              {hasSubMeters && currentFloorNode ? (
                (currentFloorNode.children || []).filter((c) => c.type === 'room').map((room) => (
                  <motion.div
                    key={room.id}
                    whileHover={{ x: 3 }}
                    onClick={() => setSelectedNode(room)}
                    style={{
                      background: selectedNode?.id === room.id ? 'var(--brand-primary-subtle)' : 'var(--bg-surface)',
                      border: `1px solid ${selectedNode?.id === room.id ? chartTokens.primary : 'var(--border-subtle)'}`,
                      borderLeftWidth: 3,
                      borderLeftColor: 'var(--brand-primary)',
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
                      <span style={{ fontSize: '0.78125rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{room.name}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: 2, flexWrap: 'wrap' }}>
                        <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.06em' }}>
                          {(room.children?.length ?? 0)} appliance meters
                        </span>
                      </div>
                    </div>
                    <span className="mono-data" style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--brand-primary)', flexShrink: 0 }}>
                      {Math.round(room.power_w).toLocaleString()} W
                    </span>
                  </motion.div>
                ))
              ) : (
                <div style={{ padding: '0.85rem 0.9rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-surface)', border: '1px dashed var(--border-muted)', display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
                  <PlugZap size={14} color="var(--text-tertiary)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    {tier === 'BASIC'
                      ? 'Your plan watches the whole home through one meter. Pro adds per-appliance units to reveal each room and appliance here.'
                      : 'Sub-meters appear here as soon as they are installed under this main meter.'}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Appliance leaf strip */}
        {selectedNode?.children && selectedNode.type === 'room' && (
          <div className="rise-in" style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px dashed var(--border-muted)' }}>
            <div className="micro-label" style={{ marginBottom: '0.5rem' }}>
              Appliances in {selectedNode.name}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.5rem' }}>
              {selectedNode.children.filter((c) => c.type === 'appliance').map((app) => (
                <div
                  key={app.id}
                  onClick={() => setSelectedNode(app)}
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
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
                    <Cpu size={12} color="var(--signal)" style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: '0.6875rem', fontWeight: 500, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {app.name}
                    </span>
                  </div>
                  <span className="mono-data" style={{ fontSize: '0.6875rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {Math.round(app.power_w).toLocaleString()} W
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
            <div className="micro-label" style={{ marginBottom: 4 }}>Where these numbers come from</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.71875rem', color: 'var(--text-secondary)' }}>
              <ShieldCheck size={13} color="var(--accent-emerald)" />
              Every value is read from your own meters — nothing is estimated or shared between homes.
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
                <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--brand-primary)', marginBottom: '0.7rem' }}>
                  {selectedNode.power_w.toLocaleString()} W
                </div>
                <p style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  {selectedNode.type === 'main'
                    ? `The main supply for ${buildingName || (tier === 'BASIC' ? 'your home' : 'your building')}. Updated every 30 seconds.`
                    : selectedNode.type === 'floor'
                    ? 'Sub-meter covering this zone. Its reading includes everything metered beneath it.'
                    : selectedNode.type === 'room'
                    ? 'Room meter. It sums the appliance meters below it, plus the unmetered base load in the room.'
                    : selectedNode.type === 'appliance'
                    ? 'Per-appliance meter attached to this unit.'
                    : 'Live reading from your meter, updated every 30 seconds.'}
                </p>
              </div>
            ) : (
              <p style={{ fontSize: '0.71875rem', color: 'var(--text-tertiary)', margin: 0 }}>
                Click any part of the flow to see its live reading.
              </p>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.6rem', marginTop: '0.8rem' }}>
            <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
              {buildingName ? buildingName.toUpperCase() : tier === 'BASIC' ? 'YOUR HOME' : 'YOUR BUILDING'} · LIVE 30S FEED
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
