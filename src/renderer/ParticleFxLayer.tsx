import { memo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore, type FxBurst } from '../store/useGameStore';

const MAX_PARTICLES = 120;

interface ParticleSlot {
  active: boolean;
  age: number;
  lifetime: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  baseScale: number;
  spinSpeed: number;
  rotX: number;
  rotY: number;
}

// Reusable scratch objects outside useFrame (zero per-frame heap allocations).
const scratchDummy = new THREE.Object3D();
const scratchColor = new THREE.Color();

const BURST_PALETTES: Readonly<Record<FxBurst['kind'], readonly string[]>> = {
  trash_pop: ['#E7DEC8', '#CFC4B0', '#F5EFE6'],
  broom_dust: ['#EFE4CE', '#DFC9A1', '#C8B08A'],
  wood_pry: ['#9C6B40', '#7D512D', '#C59B6D'],
  box_unpack: ['#FDE68A', '#FBBF24', '#FDBA74', '#FEF3C7'],
  place_puff: ['#FFF8E7', '#F2E5CF', '#E4D2B5'],
  soap_suds: ['#FFFFFF', '#ECFEFF', '#E0F2FE', '#F8FAFC'],
  paint_splatter: ['#FFFBEB', '#F5EFE6', '#FDE68A'],
  zone_sparkle: ['#FEF08A', '#FDE047', '#FFFFFF', '#A7F3D0'],
  room_celebrate: ['#FDE047', '#F9A8D4', '#86EFAC', '#93C5FD', '#FDBA74'],
};

function createEmptyPool(): ParticleSlot[] {
  return Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    age: 0,
    lifetime: 1,
    x: 0,
    y: -10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    gravity: 0,
    baseScale: 0.05,
    spinSpeed: 2,
    rotX: 0,
    rotY: 0,
  }));
}

/**
 * Lightweight single-draw-call InstancedMesh particle pool (<= 120 particles)
 * driven by transient `fxQueue` bursts from the Zustand bridge.
 */
export const ParticleFxLayer = memo(function ParticleFxLayer({
  particleMultiplier = 1,
  reducedMotion = false,
}: {
  readonly particleMultiplier?: number;
  readonly reducedMotion?: boolean;
}) {
  const fxQueue = useGameStore((s) => s.fxQueue);
  const consumeFxBursts = useGameStore((s) => s.consumeFxBursts);

  const meshRef = useRef<THREE.InstancedMesh>(null);
  const poolRef = useRef<ParticleSlot[] | null>(null);
  if (poolRef.current === null) {
    poolRef.current = createEmptyPool();
  }
  const activeCountRef = useRef<number>(0);
  const cursorRef = useRef<number>(0);
  const lastConsumedIdRef = useRef<number>(0);

  // Initialize every particle slot hidden at zero scale.
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }
    scratchDummy.position.set(0, -10, 0);
    scratchDummy.scale.set(0, 0, 0);
    scratchDummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      mesh.setMatrixAt(i, scratchDummy.matrix);
      scratchColor.set('#FFFBEB');
      mesh.setColorAt(i, scratchColor);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, []);

  // Spawn newly queued FX bursts deterministically from burst ID.
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || fxQueue.length === 0) {
      return;
    }

    let highestId = lastConsumedIdRef.current;
    let colorChanged = false;
    const pool = poolRef.current!;

    for (const burst of fxQueue) {
      if (burst.id <= lastConsumedIdRef.current) {
        continue;
      }
      highestId = Math.max(highestId, burst.id);

      const palette = BURST_PALETTES[burst.kind];
      const baseCount =
        burst.kind === 'room_celebrate'
          ? 34
          : burst.kind === 'zone_sparkle'
            ? 20
            : burst.kind === 'box_unpack'
              ? 18
              : burst.kind === 'soap_suds'
                ? 6
                : burst.kind === 'paint_splatter'
                  ? 5
                  : burst.kind === 'broom_dust'
                    ? 4
                    : burst.kind === 'place_puff'
                      ? 8
                      : 12;
      const scaleMult =
        Math.max(0.25, particleMultiplier) * (reducedMotion ? 0.45 : 1);
      const count = Math.max(2, Math.round(baseCount * scaleMult));

      for (let i = 0; i < count; i++) {
        const slotIndex = cursorRef.current % MAX_PARTICLES;
        cursorRef.current++;
        const slot = pool[slotIndex];
        if (!slot) {
          continue;
        }

        // Golden-angle deterministic spread per particle.
        const angle = i * 2.39996 + burst.id * 0.73;
        const ring = (i + 0.5) / count;
        const speedBase =
          burst.kind === 'room_celebrate'
            ? 1.55
            : burst.kind === 'wood_pry'
              ? 1.25
              : burst.kind === 'soap_suds'
                ? 0.42
                : burst.kind === 'paint_splatter'
                  ? 0.65
                  : burst.kind === 'broom_dust'
                    ? 0.48
                    : 0.95;
        const radial = speedBase * (0.35 + ring * 0.65);

        if (!slot.active) {
          activeCountRef.current++;
        }
        slot.active = true;
        slot.age = 0;
        slot.lifetime =
          burst.kind === 'room_celebrate'
            ? 1.45 + (i % 4) * 0.14
            : burst.kind === 'soap_suds'
              ? 0.72 + (i % 3) * 0.14
              : burst.kind === 'paint_splatter'
                ? 0.38 + (i % 3) * 0.08
                : burst.kind === 'broom_dust'
                  ? 0.44 + (i % 3) * 0.09
                  : 0.65 + (i % 4) * 0.1;

        slot.x = burst.position[0] + Math.cos(angle) * (burst.kind === 'soap_suds' ? 0.12 : 0.08);
        slot.y = burst.position[1] + (i % 3) * 0.03;
        slot.z = burst.position[2] + Math.sin(angle) * (burst.kind === 'soap_suds' ? 0.12 : 0.08);

        slot.vx = Math.cos(angle) * radial;
        slot.vz = Math.sin(angle) * radial;
        slot.vy =
          burst.kind === 'soap_suds'
            ? 0.34 + ring * 0.35
            : burst.kind === 'paint_splatter'
              ? 0.42 + ring * 0.38
              : burst.kind === 'broom_dust'
                ? 0.28 + ring * 0.26
                : burst.kind === 'zone_sparkle'
                ? 0.8 + ring * 0.9
                : burst.kind === 'room_celebrate'
                  ? 1.8 + ring * 1.4
                  : 0.9 + ring * 0.8;

        slot.gravity =
          burst.kind === 'soap_suds'
            ? -0.22
            : burst.kind === 'paint_splatter'
              ? -2.8
              : burst.kind === 'zone_sparkle'
                ? -0.35
                : burst.kind === 'trash_pop' || burst.kind === 'broom_dust'
                  ? -1.1
                  : -3.2;

        slot.baseScale =
          burst.kind === 'soap_suds'
            ? 0.028 + (i % 3) * 0.009
            : burst.kind === 'paint_splatter'
              ? 0.018 + (i % 2) * 0.007
              : burst.kind === 'broom_dust'
                ? 0.022 + (i % 2) * 0.008
                : burst.kind === 'wood_pry'
                ? 0.048
                : burst.kind === 'room_celebrate'
                  ? 0.055
                  : 0.042;
        slot.spinSpeed = burst.kind === 'soap_suds' ? 1.4 : 3.5 + (i % 5) * 1.1;
        slot.rotX = angle;
        slot.rotY = angle * 0.6;

        const colorHex =
          burst.colorHex ?? palette[i % palette.length] ?? '#FFFBEB';
        scratchColor.set(colorHex);
        mesh.setColorAt(slotIndex, scratchColor);
        colorChanged = true;
      }
    }

    if (colorChanged) {
      mesh.visible = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }

    if (highestId > lastConsumedIdRef.current) {
      lastConsumedIdRef.current = highestId;
      consumeFxBursts(highestId);
    }
  }, [fxQueue, consumeFxBursts, particleMultiplier, reducedMotion]);

  useFrame((_, rawDelta) => {
    const mesh = meshRef.current;
    if (!mesh || activeCountRef.current <= 0) {
      return;
    }
    const delta = Math.min(rawDelta, 0.05);
    const pool = poolRef.current!;
    let dirty = false;
    let stillActive = 0;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const slot = pool[i];
      if (!slot || !slot.active) {
        continue;
      }

      slot.age += delta;
      dirty = true;

      if (slot.age >= slot.lifetime) {
        slot.active = false;
        scratchDummy.position.set(0, -10, 0);
        scratchDummy.scale.set(0, 0, 0);
        scratchDummy.updateMatrix();
        mesh.setMatrixAt(i, scratchDummy.matrix);
        continue;
      }

      stillActive++;
      slot.vy += slot.gravity * delta;
      slot.x += slot.vx * delta;
      slot.y = Math.max(0.02, slot.y + slot.vy * delta);
      slot.z += slot.vz * delta;
      slot.vx *= 1 - Math.min(0.9, delta * 2.2);
      slot.vz *= 1 - Math.min(0.9, delta * 2.2);
      slot.rotX += slot.spinSpeed * delta;
      slot.rotY += slot.spinSpeed * 0.7 * delta;

      const t = slot.age / slot.lifetime;
      const pop = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
      const s = Math.max(0.001, slot.baseScale * pop);

      scratchDummy.position.set(slot.x, slot.y, slot.z);
      scratchDummy.rotation.set(slot.rotX, slot.rotY, 0);
      scratchDummy.scale.set(s, s, s);
      scratchDummy.updateMatrix();
      mesh.setMatrixAt(i, scratchDummy.matrix);
    }

    activeCountRef.current = stillActive;
    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (stillActive === 0) {
      mesh.visible = false;
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      visible={false}
      args={[undefined, undefined, MAX_PARTICLES]}
      frustumCulled={false}
      raycast={() => null}
    >
      <octahedronGeometry args={[1, 0]} />
      <meshStandardMaterial
        roughness={0.35}
        metalness={0.1}
        emissive="#FFF3C4"
        emissiveIntensity={0.35}
      />
    </instancedMesh>
  );
});
