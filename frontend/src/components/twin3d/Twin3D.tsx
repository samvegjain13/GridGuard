import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useTheme } from '../../context/ThemeContext';

export interface ApplianceT { name: string; w: number; alwaysOn?: boolean }
export interface RoomT { name: string; appliances: ApplianceT[] }
export interface FloorT { name: string; rooms: RoomT[] }
export interface BuildingT { name: string; floors: FloorT[] }

const FLOOR_H = 1.3;
const ROOM_W = 2.0;
const ROOM_D = 1.8;
const ROOM_H3 = 0.95;
const ROOM_GAP = 0.18;

/* Smooth scale-in helper (staggered by delay) */
function Appear({ show, delay = 0, children }: { show: boolean; delay?: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const target = useRef(0.001);
  useEffect(() => {
    const id = setTimeout(() => { target.current = show ? 1 : 0.001; }, delay);
    return () => clearTimeout(id);
  }, [show, delay]);
  useFrame(() => {
    if (ref.current) {
      const s = THREE.MathUtils.lerp(ref.current.scale.x, target.current, 0.14);
      ref.current.scale.setScalar(Math.max(0.001, s));
    }
  });
  return <group ref={ref} scale={0.001}>{children}</group>;
}

/* Bobbing + pulsing helpers */
function Bob({ children, speed = 1.4, amount = 0.12 }: { children: React.ReactNode; speed?: number; amount?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = Math.sin(clock.getElapsedTime() * speed) * amount;
  });
  return <group ref={ref}>{children}</group>;
}

/* Data packets flying along an arc */
function Stream({ from, to, active, color, count = 3, speed = 0.5 }: {
  from: [number, number, number]; to: [number, number, number]; active: boolean; color: string; count?: number; speed?: number;
}) {
  const group = useRef<THREE.Group>(null);
  const vFrom = useMemo(() => new THREE.Vector3(...from), [from[0], from[1], from[2]]);
  const vTo = useMemo(() => new THREE.Vector3(...to), [to[0], to[1], to[2]]);
  useFrame(({ clock }) => {
    if (!group.current) return;
    group.current.visible = active;
    if (!active) return;
    const t = clock.getElapsedTime();
    group.current.children.forEach((child, i) => {
      const p = (t * speed + i / count) % 1;
      child.position.lerpVectors(vFrom, vTo, p);
      child.position.y += Math.sin(p * Math.PI) * 0.9;
      const s = 1 - Math.abs(p - 0.5) * 0.6;
      child.scale.setScalar(s);
    });
  });
  return (
    <group ref={group} visible={false}>
      {Array.from({ length: count }).map((_, i) => (
        <mesh key={i}><sphereGeometry args={[0.07, 10, 10]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.8} /></mesh>
      ))}
    </group>
  );
}

/* One room: glass box + appliances inside */
function Room3D({ room, x, z, dark, stage, tier, show }: {
  room: RoomT; x: number; z: number; dark: boolean; stage: number; tier: string; show: boolean;
}) {
  const isPro = tier === 'PRO';
  const glass = dark ? 0.12 : 0.26;
  const edge = dark ? '#4a5468' : '#9a9478';
  return (
    <group position={[x, 0, z]}>
      {/* Glass shell */}
      <Appear show={show}>
        <mesh>
          <boxGeometry args={[ROOM_W, ROOM_H3, ROOM_D]} />
          <meshStandardMaterial color={dark ? '#3fc1cf' : '#0e7c94'} transparent opacity={glass} depthWrite={false} />
        </mesh>
        <lineSegments>
          <edgesGeometry args={[new THREE.BoxGeometry(ROOM_W, ROOM_H3, ROOM_D)]} />
          <lineBasicMaterial color={edge} />
        </lineSegments>
        {/* floor stripe */}
        <mesh position={[0, -ROOM_H3 / 2 + 0.02, 0]}>
          <boxGeometry args={[ROOM_W, 0.04, ROOM_D]} />
          <meshStandardMaterial color={dark ? '#161a22' : '#e6e2d4'} />
        </mesh>
      </Appear>

      {/* Appliances */}
      {room.appliances.map((a, i) => {
        const n = room.appliances.length;
        const ax = (i - (n - 1) / 2) * 0.72;
        const az = 0.25;
        const color = a.alwaysOn ? (dark ? '#4cc38a' : '#1e8a5a') : dark ? '#3fc1cf' : '#0e7c94';
        const isGhost = isPro && stage >= 3 && i === 0 && !a.alwaysOn && room.name.toLowerCase().includes('master');
        return (
          <group key={a.name} position={[ax, 0, az]}>
            <Appear show={show} delay={200 + i * 120}>
              <mesh position={[0, -ROOM_H3 / 2 + 0.28, 0]}>
                <boxGeometry args={[0.34, 0.5, 0.26]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={stage >= 2 ? 0.55 : 0.15} />
              </mesh>
              {/* CT device badge */}
              {tier !== 'BASIC' && stage >= 1 && (
                <Appear show={stage >= 1} delay={i * 100}>
                  <mesh position={[0.16, -ROOM_H3 / 2 + 0.62, 0.05]}>
                    <boxGeometry args={[0.13, 0.13, 0.13]} />
                    <meshStandardMaterial color={dark ? '#ffb020' : '#b4690e'} emissive={dark ? '#ffb020' : '#b4690e'} emissiveIntensity={0.7} />
                  </mesh>
                </Appear>
              )}
              {/* Ghost pulse ring */}
              {isGhost && (
                <mesh position={[0, -ROOM_H3 / 2 + 0.32, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.36, 0.022, 8, 32]} />
                  <meshStandardMaterial color={dark ? '#ff6166' : '#c93a44'} emissive={dark ? '#ff6166' : '#c93a44'} emissiveIntensity={0.9} transparent opacity={0.85} />
                </mesh>
              )}
            </Appear>
          </group>
        );
      })}

      {/* One compact chip per room: name + appliance list */}
      <Appear show={show} delay={350}>
        <Html position={[0, 0, ROOM_D / 2 + 0.12]} center distanceFactor={6} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              background: dark ? 'rgba(16, 19, 26, 0.93)' : 'rgba(251, 250, 246, 0.95)',
              border: `1px solid ${dark ? '#2a3140' : '#cfcbB6'}`,
              borderRadius: 7,
              padding: '5px 9px',
              minWidth: 148,
              fontFamily: 'Inter, sans-serif',
              boxShadow: '0 3px 10px rgba(0,0,0,0.28)',
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: dark ? '#e9ecf2' : '#191c22', marginBottom: 2 }}>{room.name}</div>
            {room.appliances.map((a) => (
              <div key={a.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 8.5, color: dark ? '#9aa3b2' : '#4e5561', lineHeight: 1.5 }}>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}{a.alwaysOn ? ' •' : ''}</span>
                <span style={{ fontFamily: 'IBM Plex Mono, monospace', color: dark ? '#66707f' : '#7e8593', flexShrink: 0 }}>{a.w} W</span>
              </div>
            ))}
          </div>
        </Html>
      </Appear>
    </group>
  );
}

/* One building: stacked floors of rooms + meter box */
function Building3D({ building, offsetX, dark, stage, tier, show }: {
  building: BuildingT; offsetX: number; dark: boolean; stage: number; tier: string; show: boolean;
}) {
  const maxRooms = Math.max(...building.floors.map((f) => f.rooms.length));
  const bW = maxRooms * ROOM_W + (maxRooms - 1) * ROOM_GAP + 0.5;
  const bD = ROOM_D + 0.6;
  const bH = building.floors.length * FLOOR_H + 0.35;

  const meterX = bW / 2 + 0.75;
  const meterPos: [number, number, number] = [meterX, 0.45, bD / 2 - 0.2];

  return (
    <group position={[offsetX, 0, 0]}>
      {/* Base slab */}
      <Appear show={show}>
        <mesh position={[0, -0.06, 0]}>
          <boxGeometry args={[bW + 0.5, 0.12, bD + 0.6]} />
          <meshStandardMaterial color={dark ? '#12151c' : '#ddd8c6'} />
        </mesh>
      </Appear>

      {/* Floors — config lists top-down, so reverse for stacking */}
      {building.floors.map((floor, fi) => {
        const y = (building.floors.length - 1 - fi) * FLOOR_H;
        const n = floor.rooms.length;
        return (
          <group key={floor.name}>
            {/* Slab */}
            <Appear show={show} delay={fi * 220}>
              <mesh position={[0, y - FLOOR_H / 2 + 0.05, 0]}>
                <boxGeometry args={[bW, 0.1, bD]} />
                <meshStandardMaterial color={dark ? '#1a212b' : '#efece2'} />
              </mesh>
            </Appear>
            {floor.rooms.map((room, ri) => {
              const rx = (ri - (n - 1) / 2) * (ROOM_W + ROOM_GAP);
              return (
                <group key={room.name} position={[rx, y, 0]}>
                  <Room3D room={room} x={0} z={0} dark={dark} stage={stage} tier={tier} show={show} />
                </group>
              );
            })}
            {/* Floor label (enterprise) */}
            {tier === 'ENTERPRISE' && (
              <Appear show={show} delay={fi * 220 + 150}>
                <Html position={[-bW / 2 - 0.05, y + 0.15, bD / 2]} center distanceFactor={11} zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
                  <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: 8, letterSpacing: 1.2, color: dark ? '#66707f' : '#7e8593', whiteSpace: 'nowrap' }}>
                    {floor.name.toUpperCase()}
                  </div>
                </Html>
              </Appear>
            )}
          </group>
        );
      })}

      {/* Roof slab */}
      <Appear show={show} delay={building.floors.length * 220}>
        <mesh position={[0, bH - FLOOR_H / 2 - 0.02, 0]}>
          <boxGeometry args={[bW, 0.1, bD]} />
          <meshStandardMaterial color={dark ? '#1a212b' : '#efece2'} />
        </mesh>
      </Appear>

      {/* Building name */}
      <Appear show={show} delay={350}>
        <Html position={[0, bH + 0.32, 0]} center distanceFactor={11} zIndexRange={[18, 0]} style={{ pointerEvents: 'none' }}>
          <div style={{
            fontFamily: 'Archivo, sans-serif', fontSize: 11.5, fontWeight: 700,
            color: dark ? '#e9ecf2' : '#191c22', whiteSpace: 'nowrap',
          }}>
            {building.name}
          </div>
        </Html>
      </Appear>

      {/* Main/building meter — the GridGuard device */}
      <Appear show={show} delay={500}>
        <group position={meterPos}>
          <mesh>
            <boxGeometry args={[0.62, 0.8, 0.42]} />
            <meshStandardMaterial
              color={dark ? '#ffb020' : '#b4690e'}
              emissive={dark ? '#ffb020' : '#b4690e'}
              emissiveIntensity={stage >= 1 ? 0.45 : 0.12}
            />
          </mesh>
          {stage >= 1 && (
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.68, 0.86, 0.48]} />
              <meshBasicMaterial color={dark ? '#ffb020' : '#b4690e'} transparent opacity={0.14} />
            </mesh>
          )}
          <Html position={[0, 0.62, 0]} center distanceFactor={10} zIndexRange={[18, 0]} style={{ pointerEvents: 'none' }}>
            <div style={{
              fontFamily: 'IBM Plex Mono, monospace', fontSize: 8.5, fontWeight: 600, letterSpacing: 0.5,
              color: dark ? '#ffb020' : '#a85f0b', whiteSpace: 'nowrap',
              background: dark ? 'rgba(16,19,26,0.9)' : 'rgba(251,250,246,0.94)',
              border: `1px solid ${dark ? '#2a3140' : '#cfcbB6'}`,
              borderRadius: 5, padding: '3px 8px',
            }}>
              {tier === 'ENTERPRISE' ? 'BUILDING METER' : 'GRIDGUARD UNIT'}
              {stage >= 1 ? ' · 30s' : ''}
            </div>
          </Html>
        </group>
      </Appear>

      {/* ESP devices → main/building meter (stage 3 of tour: aggregation) */}
      {tier !== 'BASIC' &&
        building.floors.map((floor, fi) => {
          const fy = (building.floors.length - 1 - fi) * FLOOR_H;
          return floor.rooms.map((room, ri) => {
            const n = floor.rooms.length;
            const rx = (ri - (n - 1) / 2) * (ROOM_W + ROOM_GAP);
            return (
              <Stream
                key={'esp-' + room.name}
                from={[rx, fy + 0.45, 0.35]}
                to={[meterX, 0.5, meterPos[2]]}
                active={stage >= 2}
                color={dark ? '#3fc1cf' : '#0e7c94'}
                count={1}
                speed={0.8}
              />
            );
          });
        })}
    </group>
  );
}

/* The full 3D scene */
export default function Twin3D({ buildings, tier, stage }: { buildings: BuildingT[]; tier: string; stage: number }) {
  const { isDark } = useTheme();
  const dark = isDark;

  // Layout: spread buildings along x, centered on the origin
  const layout = useMemo(() => {
    const widths = buildings.map((b) => {
      const maxRooms = Math.max(...b.floors.map((f) => f.rooms.length));
      return maxRooms * ROOM_W + (maxRooms - 1) * ROOM_GAP + 0.5;
    });
    const totalW = widths.reduce((s, w) => s + w, 0) + 2.6 * (buildings.length - 1);
    let cursor = -totalW / 2;
    const placed = buildings.map((b, i) => {
      const out = { building: b, x: cursor + widths[i] / 2, w: widths[i] };
      cursor += widths[i] + 2.6;
      return out;
    });
    return { placed, totalW };
  }, [buildings]);

  const serverPos: [number, number, number] = [0, 4.6, 0.4];
  const cam: Record<string, [number, number, number]> = {
    BASIC: [5.8, 5.4, 7.8],
    PRO: [6.8, 5.9, 9.4],
    ENTERPRISE: [10.5, 6.6, 13],
  };

  // Meter world positions for streams (building meter → server)
  const streams = layout.placed.map(({ x, building }) => {
    const maxRooms = Math.max(...building.floors.map((f) => f.rooms.length));
    const meterX = x + (maxRooms * ROOM_W + (maxRooms - 1) * ROOM_GAP + 0.5) / 2 + 0.75;
    return { from: [meterX, 1.0, 0.7] as [number, number, number], to: serverPos };
  });

  return (
    <div style={{ height: 480, borderRadius: 10, overflow: 'hidden', position: 'relative' }}>
      <Canvas camera={{ position: cam[tier] || [8, 6, 10], fov: 42 }} dpr={[1, 2]} gl={{ alpha: true, antialias: true }}>
        <ambientLight intensity={dark ? 0.85 : 1.05} />
        <directionalLight position={[6, 10, 5]} intensity={dark ? 1.1 : 1.35} />
        <directionalLight position={[-6, 6, -4]} intensity={0.35} />

        {layout.placed.map(({ building, x }) => (
          <Building3D key={building.name} building={building} offsetX={x} dark={dark} stage={stage} tier={tier} show={true} />
        ))}

        {/* Ground grid */}
        <gridHelper args={[26, 26, dark ? '#1e2430' : '#d8d3c0', dark ? '#141821' : '#e8e4d6']} position={[0, -0.13, 0]} />

        {/* Server node */}
        <Appear show={stage >= 2} delay={200}>
          <Bob>
            <group position={serverPos}>
              <mesh>
                <boxGeometry args={[0.85, 0.85, 0.85]} />
                <meshStandardMaterial color={dark ? '#ffb020' : '#b4690e'} emissive={dark ? '#ffb020' : '#b4690e'} emissiveIntensity={0.5} />
              </mesh>
              <mesh>
                <boxGeometry args={[1.05, 1.05, 1.05]} />
                <meshBasicMaterial color={dark ? '#ffb020' : '#b4690e'} transparent opacity={0.12} />
              </mesh>
              {stage >= 2 && (
                <Html position={[0, 0.95, 0]} center distanceFactor={10} zIndexRange={[25, 0]} style={{ pointerEvents: 'none' }}>
                  <div style={{
                    fontFamily: 'IBM Plex Mono, monospace', fontSize: 9, fontWeight: 600,
                    color: dark ? (stage >= 3 ? '#ffb020' : '#9aa3b2') : (stage >= 3 ? '#a85f0b' : '#7e8593'),
                    whiteSpace: 'nowrap',
                    background: dark ? 'rgba(16,19,26,0.92)' : 'rgba(251,250,246,0.95)',
                    border: `1px solid ${dark ? '#2a3140' : '#cfcbB6'}`,
                    borderRadius: 5, padding: '4px 9px',
                  }}>
                    {stage >= 3 ? 'GRIDGUARD CLOUD · LIVE' : 'GRIDGUARD CLOUD · WAITING'}
                  </div>
                </Html>
              )}
            </group>
          </Bob>
        </Appear>

        {/* Meter → cloud wires + packets (world coordinates so they land on the server) */}
        {streams.map((s, i) => {
          const active = tier === 'BASIC' ? stage >= 2 : stage >= 3;
          return (
            <group key={i}>
              <Line
                points={[s.from, [(s.from[0] + s.to[0]) / 2, 3.2, (s.from[2] + s.to[2]) / 2], s.to]}
                color={dark ? '#ffb020' : '#b4690e'}
                lineWidth={1.4}
                dashed
                dashSize={0.18}
                gapSize={0.12}
                transparent
                opacity={active ? 0.85 : stage >= 2 ? 0.35 : 0}
              />
              <Stream from={s.from} to={s.to} active={active} color={dark ? '#ffb020' : '#b4690e'} count={4} speed={0.42} />
            </group>
          );
        })}

        <OrbitControls
          target={[0, 1.35, 0]}
          minDistance={4}
          maxDistance={24}
          maxPolarAngle={Math.PI / 2.05}
          enablePan={false}
          zoomSpeed={0.45}
          enableDamping
          dampingFactor={0.08}
        />
      </Canvas>

      {/* Hint */}
      <div
        className="mono-data"
        style={{
          position: 'absolute', bottom: 10, left: 12,
          fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.12em',
          pointerEvents: 'none',
        }}
      >
        DRAG TO ROTATE · SCROLL TO ZOOM
      </div>
    </div>
  );
}
