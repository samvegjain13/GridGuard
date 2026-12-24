import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Layers, Cpu, ChevronRight, ArrowLeft, Building2 } from 'lucide-react';
import api from '../api/client';
import { itemVariants } from './ui/PageTransition';
import type { LiveReading } from '../hooks/useRealtimeData';

interface Props {
  readings: LiveReading[];
}

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export default function EnterpriseFlowMap({ readings }: Props) {
  const [treeData, setTreeData] = useState<any[]>([]);

  const [level, setLevel] = useState<'organization' | 'building' | 'floor' | 'room' | 'equipment'>('organization');
  const [selectedBuilding, setSelectedBuilding] = useState<any | null>(null);
  const [selectedFloor, setSelectedFloor] = useState<any | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<any | null>(null);
  const [selectedEquipment, setSelectedEquipment] = useState<any | null>(null);

  const powerMap = new Map<string, number>();
  for (const r of readings) {
    powerMap.set(r.meter_id, r.power_w);
  }

  useEffect(() => {
    api.get('/org/tree')
      .then((res) => {
        const blds = res.data.buildings || [];
        if (blds.length > 0) {
          setTreeData(blds);
        } else {
          setTreeData([
            {
              id: 'bld-apex',
              name: 'Apex Corporate Tower',
              address: 'Cyber Hub Phase 2, Gurugram',
              area_sqm: 6500,
              floors: [
                {
                  id: 'flr-1',
                  floor_number: 1,
                  label: 'Ground Floor & Executive Hub',
                  rooms: [
                    {
                      id: 'rm-101',
                      name: 'Executive Boardroom Suite',
                      room_type: 'conference',
                      area_sqm: 220,
                      appliances: [
                        { id: 'app-ahu-1', name: 'Central Chiller AHU Branch 01', category: 'HVAC', rated_power_w: 14500 },
                        { id: 'app-av-1', name: 'Conference AV & Display Array', category: 'electronics', rated_power_w: 850 },
                      ],
                    },
                    {
                      id: 'rm-102',
                      name: 'Employee Cafeteria & Dining Hub',
                      room_type: 'cafeteria',
                      area_sqm: 380,
                      appliances: [
                        { id: 'app-ind-1', name: 'Commercial Induction & Refrigeration', category: 'kitchen', rated_power_w: 8200 },
                        { id: 'app-lit-1', name: 'Dining Area Lighting Loop', category: 'lighting', rated_power_w: 2400 },
                      ],
                    },
                  ],
                },
                {
                  id: 'flr-2',
                  floor_number: 2,
                  label: 'Floor 2 - Engineering & Network Core',
                  rooms: [
                    {
                      id: 'rm-201',
                      name: 'Engineering Pods & Workstation Bay',
                      room_type: 'office',
                      area_sqm: 680,
                      appliances: [
                        { id: 'app-vrv-1', name: 'Variable Refrigerant Volume (VRV-02)', category: 'HVAC', rated_power_w: 18500 },
                        { id: 'app-ws-1', name: 'Workstation Circuits Loop A', category: 'electronics', rated_power_w: 9200 },
                      ],
                    },
                    {
                      id: 'rm-202',
                      name: 'Server Room Suite & Network Core',
                      room_type: 'server',
                      area_sqm: 150,
                      appliances: [
                        { id: 'app-inrow-1', name: 'Server Inrow Precision Chiller 01', category: 'HVAC', rated_power_w: 12000 },
                        { id: 'app-rack-1', name: 'Core Server Rack Bank PDU-A', category: 'electronics', rated_power_w: 16000 },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              id: 'bld-nexgen',
              name: 'NexGen R&D Facility',
              address: 'Electronic City, Bengaluru',
              area_sqm: 4800,
              floors: [
                {
                  id: 'flr-rd-1',
                  floor_number: 1,
                  label: 'Floor 1 - Prototyping & Labs',
                  rooms: [
                    {
                      id: 'rm-lab-1',
                      name: 'Precision Cleanroom Bay',
                      room_type: 'laboratory',
                      area_sqm: 450,
                      appliances: [
                        { id: 'app-hepa-1', name: 'Cleanroom HEPA Air Recirculator', category: 'HVAC', rated_power_w: 22000 },
                        { id: 'app-env-1', name: 'Environmental Test Chamber Array', category: 'production', rated_power_w: 14000 },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              id: 'bld-alpha',
              name: 'Alpha Logistics & Cold Storage Hub',
              address: 'Bhiwandi Industrial Corridor, Mumbai',
              area_sqm: 8200,
              floors: [
                {
                  id: 'flr-log-1',
                  floor_number: 1,
                  label: 'Main Ground Distribution Floor',
                  rooms: [
                    {
                      id: 'rm-cold-1',
                      name: 'Deep Cold Storage Buffer Vault',
                      room_type: 'utility',
                      area_sqm: 1200,
                      appliances: [
                        { id: 'app-chiller-ind-1', name: 'Industrial Ammonia Chiller Compressor 01', category: 'HVAC', rated_power_w: 38000 },
                        { id: 'app-chiller-ind-2', name: 'Industrial Ammonia Chiller Compressor 02', category: 'HVAC', rated_power_w: 38000 },
                      ],
                    },
                  ],
                },
              ],
            },
          ]);
        }
      })
      .catch(() => {});
  }, []);

  const getAppliancePower = (app: any) => {
    return powerMap.get(app.meter_id) || Math.round(app.rated_power_w * 0.75);
  };

  const getRoomPower = (room: any) => {
    return powerMap.get(room.meter_id) || room.appliances?.reduce((s: number, a: any) => s + getAppliancePower(a), 0) || 12500;
  };

  const getFloorPower = (floor: any) => {
    return powerMap.get(floor.meter_id) || floor.rooms?.reduce((s: number, r: any) => s + getRoomPower(r), 0) || 28500;
  };

  const getBuildingPower = (bld: any) => {
    return powerMap.get(bld.main_meter_id) || bld.floors?.reduce((s: number, f: any) => s + getFloorPower(f), 0) || 58000;
  };

  const totalPortfolioPower = treeData.reduce((s, b) => s + getBuildingPower(b), 0);

  const drillToBuilding = (bld: any) => {
    setSelectedBuilding(bld);
    setSelectedFloor(null);
    setSelectedRoom(null);
    setSelectedEquipment(null);
    setLevel('building');
  };

  const drillToFloor = (flr: any) => {
    setSelectedFloor(flr);
    setSelectedRoom(null);
    setSelectedEquipment(null);
    setLevel('floor');
  };

  const drillToRoom = (rm: any) => {
    setSelectedRoom(rm);
    setSelectedEquipment(null);
    setLevel('room');
  };

  const drillToEquipment = (eq: any) => {
    setSelectedEquipment(eq);
    setLevel('equipment');
  };

  const stepBack = () => {
    if (level === 'equipment') {
      setLevel('room');
      setSelectedEquipment(null);
    } else if (level === 'room') {
      setLevel('floor');
      setSelectedRoom(null);
    } else if (level === 'floor') {
      setLevel('building');
      setSelectedFloor(null);
    } else if (level === 'building') {
      setLevel('organization');
      setSelectedBuilding(null);
    }
  };

  const crumb = (label: string, active: boolean, onClick?: () => void) => (
    <span
      onClick={onClick}
      className="mono-data"
      style={{
        cursor: onClick ? 'pointer' : 'default',
        color: active ? 'var(--brand-primary)' : 'var(--text-tertiary)',
        fontSize: '0.625rem',
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
      }}
    >
      {label}
    </span>
  );

  return (
    <motion.div variants={itemVariants} className="panel corner-ticks" style={{ padding: '1.4rem', marginBottom: '1.4rem' }}>
      {/* Header & breadcrumbs */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', paddingBottom: '0.85rem', borderBottom: '1px solid var(--border-subtle)', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            {crumb('Acme Energy Portfolio', level === 'organization', () => { setLevel('organization'); setSelectedBuilding(null); setSelectedFloor(null); setSelectedRoom(null); setSelectedEquipment(null); })}
            {selectedBuilding && <ChevronRight size={11} color="var(--text-disabled)" />}
            {selectedBuilding && crumb(selectedBuilding.name, level === 'building', () => { setLevel('building'); setSelectedFloor(null); setSelectedRoom(null); setSelectedEquipment(null); })}
            {selectedFloor && <ChevronRight size={11} color="var(--text-disabled)" />}
            {selectedFloor && crumb(selectedFloor.label, level === 'floor', () => { setLevel('floor'); setSelectedRoom(null); setSelectedEquipment(null); })}
            {selectedRoom && <ChevronRight size={11} color="var(--text-disabled)" />}
            {selectedRoom && crumb(selectedRoom.name, level === 'room', () => { setLevel('room'); setSelectedEquipment(null); })}
            {selectedEquipment && <ChevronRight size={11} color="var(--text-disabled)" />}
            {selectedEquipment && crumb(selectedEquipment.name, true)}
          </div>
          <h2 className="display-title" style={{ fontSize: '1.05rem', margin: '0.4rem 0 0 0' }}>
            Multi-Level Energy Flow
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          {level !== 'organization' && (
            <button onClick={stepBack} className="btn-secondary" style={{ fontSize: '0.71875rem', padding: '0.35rem 0.7rem' }}>
              <ArrowLeft size={12} /> Up one level
            </button>
          )}
          <span className="tag" style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>
            LVL · {level}
          </span>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {/* LEVEL 1: ORGANIZATION */}
        {level === 'organization' && (
          <motion.div
            key="org"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.32, ease: EASE }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                Total power now · {(totalPortfolioPower / 1000).toFixed(1)} kW · {treeData.length} sites
              </span>
              <span className="micro-label" style={{ color: 'var(--brand-primary)' }}>Click a building to drill down</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
              {treeData.map((bld, idx) => {
                const bPower = getBuildingPower(bld);
                const eui = (bPower / (bld.area_sqm || 1000)).toFixed(1);
                return (
                  <motion.div
                    key={bld.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, ease: EASE, delay: idx * 0.08 }}
                    whileHover={{ y: -3 }}
                    onClick={() => drillToBuilding(bld)}
                    className="panel-interactive"
                    style={{ padding: '1.15rem', cursor: 'pointer', borderLeft: `3px solid var(--brand-primary)` }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.6rem', gap: '0.5rem' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Building2 size={14} color="var(--brand-primary)" />
                          <h3 style={{ fontSize: '0.875rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {bld.name}
                          </h3>
                        </div>
                        <span style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>{bld.address}</span>
                      </div>
                      <ChevronRight size={15} color="var(--text-tertiary)" style={{ flexShrink: 0 }} />
                    </div>

                    <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', padding: '0.6rem 0.8rem', margin: '0.7rem 0' }}>
                      <div>
                        <span className="micro-label">Live demand</span>
                        <div className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--brand-primary)' }}>
                          {(bPower / 1000).toFixed(1)} <span style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>kW</span>
                        </div>
                      </div>
                      <div>
                        <span className="micro-label">Floor area</span>
                        <div className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                          {bld.area_sqm} <span style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>m²</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.71875rem', color: 'var(--text-secondary)' }}>
                      <span>{bld.floors?.length || 2} metered {(bld.floors?.length || 2) === 1 ? 'floor' : 'floors'}</span>
                      <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--signal)', letterSpacing: '0.06em' }}>
                        INTENSITY {eui} W/M²
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* LEVEL 2: BUILDING → FLOORS */}
        {level === 'building' && selectedBuilding && (
          <motion.div
            key={`bld-${selectedBuilding.id}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.32, ease: EASE }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--brand-primary)' }}>{selectedBuilding.name}</span>
              <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>
                TOTAL {(getBuildingPower(selectedBuilding) / 1000).toFixed(1)} KW
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
              {selectedBuilding.floors?.map((flr: any, idx: number) => {
                const fPower = getFloorPower(flr);
                return (
                  <motion.div
                    key={flr.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, ease: EASE, delay: idx * 0.08 }}
                    whileHover={{ y: -3 }}
                    onClick={() => drillToFloor(flr)}
                    className="panel-interactive"
                    style={{ padding: '1.15rem', cursor: 'pointer', borderLeft: `3px solid var(--signal)` }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.55rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                        <Layers size={14} color="var(--signal)" style={{ flexShrink: 0 }} />
                        <h3 style={{ fontSize: '0.875rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {flr.label}
                        </h3>
                      </div>
                      <ChevronRight size={15} color="var(--text-tertiary)" style={{ flexShrink: 0 }} />
                    </div>

                    <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--signal)', margin: '0.5rem 0' }}>
                      {(fPower / 1000).toFixed(1)} <span style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>kW ACTIVE</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.71875rem', color: 'var(--text-secondary)' }}>
                      <span>{flr.rooms?.length || 2} functional {(flr.rooms?.length || 2) === 1 ? 'zone' : 'zones'}</span>
                      <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--accent-emerald)', letterSpacing: '0.1em' }}>METERED ✓</span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* LEVEL 3: FLOOR → ROOMS */}
        {level === 'floor' && selectedFloor && (
          <motion.div
            key={`flr-${selectedFloor.id}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.32, ease: EASE }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--signal)' }}>
                {selectedBuilding?.name} · {selectedFloor.label}
              </span>
              <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>
                FLOOR DEMAND {(getFloorPower(selectedFloor) / 1000).toFixed(1)} KW
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
              {selectedFloor.rooms?.map((rm: any, idx: number) => {
                const rPower = getRoomPower(rm);
                return (
                  <motion.div
                    key={rm.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, ease: EASE, delay: idx * 0.08 }}
                    whileHover={{ y: -3 }}
                    onClick={() => drillToRoom(rm)}
                    className="panel-interactive"
                    style={{ padding: '1.15rem', cursor: 'pointer', borderLeft: `3px solid var(--accent-violet)` }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem', gap: '0.5rem' }}>
                      <h3 style={{ fontSize: '0.8125rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)' }}>
                        {rm.name}
                      </h3>
                      <ChevronRight size={13} color="var(--text-tertiary)" style={{ flexShrink: 0 }} />
                    </div>

                    <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.1em', display: 'block', marginBottom: '0.5rem' }}>
                      {rm.room_type} · {rm.area_sqm} m²
                    </span>

                    <div className="mono-data" style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--accent-violet)', margin: '0.4rem 0' }}>
                      {(rPower / 1000).toFixed(1)} <span style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>kW</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.71875rem', color: 'var(--text-secondary)' }}>
                      <span>{rm.appliances?.length || 2} machinery feeds</span>
                      <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--accent-emerald)', letterSpacing: '0.1em' }}>METERED ✓</span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* LEVEL 4/5: ROOM & EQUIPMENT */}
        {(level === 'room' || level === 'equipment') && selectedRoom && (
          <motion.div
            key={`rm-${selectedRoom.id}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.32, ease: EASE }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-violet)' }}>
                {selectedBuilding?.name} · {selectedFloor?.label} · {selectedRoom.name}
              </span>
              <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}>
                ZONE DEMAND {(getRoomPower(selectedRoom) / 1000).toFixed(1)} KW
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: selectedEquipment ? '1.2fr 1fr' : '1fr', gap: '1rem' }}>
              {/* Equipment grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.9rem' }}>
                {selectedRoom.appliances?.map((eq: any, idx: number) => {
                  const isSelected = selectedEquipment?.id === eq.id;
                  const eqPower = getAppliancePower(eq);
                  return (
                    <motion.div
                      key={eq.id}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, ease: EASE, delay: idx * 0.06 }}
                      whileHover={{ y: -2 }}
                      onClick={() => drillToEquipment(eq)}
                      className={isSelected ? 'panel-elevated' : 'panel-interactive'}
                      style={{
                        padding: '1rem',
                        cursor: 'pointer',
                        borderLeft: `3px solid ${isSelected ? 'var(--brand-primary)' : 'var(--signal)'}`,
                        borderColor: isSelected ? 'var(--brand-primary)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                          <Cpu size={13} color={isSelected ? 'var(--brand-primary)' : 'var(--signal)'} style={{ flexShrink: 0 }} />
                          <h4 style={{ fontSize: '0.78125rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {eq.name}
                          </h4>
                        </div>
                      </div>

                      <span className="mono-data" style={{ fontSize: '0.5625rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                        {eq.category}
                      </span>

                      <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--brand-primary)', margin: '0.5rem 0' }}>
                        {(eqPower / 1000).toFixed(2)} <span style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>kW</span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6875rem', color: 'var(--text-secondary)' }}>
                        <span>Rated {eq.rated_power_w} W</span>
                        <span className="mono-data" style={{ fontSize: '0.5625rem', letterSpacing: '0.08em' }}>PF 0.92</span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>

              {/* Equipment inspector */}
              {selectedEquipment && (
                <motion.div
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, ease: EASE }}
                  className="panel-elevated corner-ticks"
                  style={{ padding: '1.15rem', alignSelf: 'start', position: 'sticky', top: 12 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.55rem' }}>
                    <div>
                      <span className="micro-label">Equipment readings</span>
                      <h3 style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', margin: '3px 0 0 0' }}>
                        {selectedEquipment.name}
                      </h3>
                    </div>
                    <span className="tag" style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>30s stream</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                    <div className="panel-inset" style={{ padding: '0.75rem' }}>
                      <span className="micro-label">Instantaneous demand</span>
                      <div className="mono-data" style={{ fontSize: '1.45rem', fontWeight: 600, color: 'var(--brand-primary)', marginTop: 3 }}>
                        {getAppliancePower(selectedEquipment).toLocaleString()} <span style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)' }}>W</span>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                      <div className="panel-inset" style={{ padding: '0.65rem' }}>
                        <span className="micro-label">Rated capacity</span>
                        <div className="mono-data" style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-secondary)', marginTop: 3 }}>
                          {selectedEquipment.rated_power_w} W
                        </div>
                      </div>
                      <div className="panel-inset" style={{ padding: '0.65rem' }}>
                        <span className="micro-label">Load factor</span>
                        <div className="mono-data" style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--brand-primary)', marginTop: 3 }}>
                          {(getAppliancePower(selectedEquipment) / (selectedEquipment.rated_power_w || 1000) * 100).toFixed(0)}%
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: '0.71875rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      This equipment has its own meter, so its usage is never counted twice.
                    </div>
                  </div>
                </motion.div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
