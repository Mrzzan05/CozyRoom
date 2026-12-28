import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CatalogItem, LightingMood, RoomDefinition } from '../core';
import { useWallVisibility } from './cutawayContext';
import { getRoomWindowOpenings } from './windowLayout';

const MOTE_COUNT = 46;
const RAINDROP_COUNT = 26;

interface DustMotesLayerProps {
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
  readonly mood: LightingMood;
  readonly moteCount?: number;
  readonly raindropCount?: number;
  readonly reducedMotion?: boolean;
}

interface MoteSeed {
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly phase: number;
  readonly speed: number;
  readonly radius: number;
  readonly scale: number;
}

interface RaindropSeed {
  readonly u: number;
  readonly phase: number;
  readonly speed: number;
  readonly length: number;
}

// Module-scoped scratch dummy object (zero per-frame heap allocations).
const scratchDummy = new THREE.Object3D();

function hash1d(i: number, salt: number): number {
  let n = Math.imul(i + 1, 374761393) + Math.imul(salt, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Ambient cozy floating dust motes during `morning` & `golden_hour`, plus subtle
 * animated raindrop streaks outside the recessed North window during `rainy_night`.
 */
export const DustMotesLayer = memo(function DustMotesLayer({
  room,
  catalog,
  mood,
  moteCount = MOTE_COUNT,
  raindropCount = RAINDROP_COUNT,
  reducedMotion = false,
}: DustMotesLayerProps) {
  const visibleWalls = useWallVisibility();
  const moteMeshRef = useRef<THREE.InstancedMesh>(null);
  const rainMeshRef = useRef<THREE.InstancedMesh>(null);
  const activeMoteCount = Math.max(
    0,
    Math.min(MOTE_COUNT, reducedMotion ? Math.round(moteCount * 0.5) : moteCount),
  );
  const activeRainCount = Math.max(
    0,
    Math.min(
      RAINDROP_COUNT,
      reducedMotion ? Math.round(raindropCount * 0.55) : raindropCount,
    ),
  );

  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;

  const northWindow = useMemo(() => {
    const openings = getRoomWindowOpenings(room, catalog);
    return openings.find((o) => o.wallId === 'wall_north');
  }, [room, catalog]);

  const motes = useMemo<readonly MoteSeed[]>(() => {
    return Array.from({ length: MOTE_COUNT }, (_, i) => {
      // Cluster ~half of motes warmly near the North window & sunbeam volume.
      const nearWindow = i < MOTE_COUNT * 0.5 && northWindow !== undefined;
      const baseX = nearWindow
        ? northWindow.centerAlong + (hash1d(i, 1) - 0.5) * 1.8
        : 0.4 + hash1d(i, 2) * (roomWidth - 0.8);
      const baseY = nearWindow
        ? 0.4 + hash1d(i, 3) * 1.75
        : 0.35 + hash1d(i, 4) * 2.05;
      const baseZ = nearWindow
        ? 0.3 + hash1d(i, 5) * 2.2
        : 0.35 + hash1d(i, 6) * (roomDepth - 0.7);

      return {
        baseX,
        baseY,
        baseZ,
        phase: hash1d(i, 7) * Math.PI * 2,
        speed: 0.28 + hash1d(i, 8) * 0.36,
        radius: 0.08 + hash1d(i, 9) * 0.14,
        scale: 0.008 + hash1d(i, 10) * 0.011,
      };
    });
  }, [northWindow, roomWidth, roomDepth]);

  const raindrops = useMemo<readonly RaindropSeed[]>(() => {
    return Array.from({ length: RAINDROP_COUNT }, (_, i) => ({
      u: 0.08 + hash1d(i, 21) * 0.84,
      phase: hash1d(i, 22),
      speed: 1.35 + hash1d(i, 23) * 0.85,
      length: 0.075 + hash1d(i, 24) * 0.065,
    }));
  }, []);

  const showMotes = mood === 'morning' || mood === 'golden_hour';
  const showRain =
    mood === 'rainy_night' &&
    visibleWalls.wall_north &&
    northWindow !== undefined;

  useEffect(() => {
    const moteMesh = moteMeshRef.current;
    if (moteMesh && !showMotes) {
      scratchDummy.scale.set(0, 0, 0);
      scratchDummy.updateMatrix();
      for (let i = 0; i < MOTE_COUNT; i++) {
        moteMesh.setMatrixAt(i, scratchDummy.matrix);
      }
      moteMesh.instanceMatrix.needsUpdate = true;
    }
  }, [showMotes]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime * (reducedMotion ? 0.35 : 1.0);

    if (showMotes && moteMeshRef.current) {
      const mesh = moteMeshRef.current;
      mesh.count = activeMoteCount;
      for (let i = 0; i < activeMoteCount; i++) {
        const m = motes[i];
        if (!m) {
          continue;
        }
        const x = m.baseX + Math.sin(t * m.speed + m.phase) * m.radius;
        const y =
          m.baseY + Math.cos(t * m.speed * 0.72 + m.phase * 1.3) * (m.radius * 0.75);
        const z = m.baseZ + Math.cos(t * m.speed * 0.85 + m.phase) * m.radius;
        const twinkle = 0.65 + 0.35 * Math.sin(t * 1.8 + m.phase * 2.1);
        const s = m.scale * twinkle;

        scratchDummy.position.set(x, y, z);
        scratchDummy.rotation.set(0, 0, 0);
        scratchDummy.scale.set(s, s, s);
        scratchDummy.updateMatrix();
        mesh.setMatrixAt(i, scratchDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    if (showRain && rainMeshRef.current && northWindow) {
      const mesh = rainMeshRef.current;
      mesh.count = activeRainCount;
      const winLeft = northWindow.minAlong + 0.06;
      const winSpan = Math.max(0.1, northWindow.width - 0.12);
      const winBottom = northWindow.minY + 0.06;
      const winHeight = Math.max(0.1, northWindow.height - 0.12);

      for (let i = 0; i < activeRainCount; i++) {
        const drop = raindrops[i];
        if (!drop) {
          continue;
        }
        const progress = (t * drop.speed + drop.phase) % 1;
        const x = winLeft + drop.u * winSpan - progress * 0.07;
        const y = winBottom + (1 - progress) * winHeight;

        scratchDummy.position.set(x, y, -0.112);
        scratchDummy.rotation.set(0, 0, -0.12);
        scratchDummy.scale.set(0.0055, drop.length, 0.004);
        scratchDummy.updateMatrix();
        mesh.setMatrixAt(i, scratchDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="ambient-atmosphere-layer">
      {/* Gentle floating sunlit dust motes */}
      <instancedMesh
        ref={moteMeshRef}
        visible={showMotes}
        args={[undefined, undefined, MOTE_COUNT]}
        frustumCulled={false}
        raycast={() => null}
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshBasicMaterial
          color={mood === 'golden_hour' ? '#FFE29E' : '#FFF8DC'}
          transparent
          opacity={mood === 'golden_hour' ? 0.52 : 0.36}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>

      {/* Cozy rainy-night streaks sliding down outside the North window glass */}
      <instancedMesh
        ref={rainMeshRef}
        visible={showRain}
        args={[undefined, undefined, RAINDROP_COUNT]}
        frustumCulled={false}
        raycast={() => null}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          color="#BBD4FF"
          transparent
          opacity={0.48}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>
    </group>
  );
});
