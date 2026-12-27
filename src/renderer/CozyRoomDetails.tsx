import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MOOD_LIGHTING_PRESETS } from '../content';
import type { LightingMood } from '../core';
import {
  mergeColoredGeometries,
  type ColoredGeometryPart,
} from './geometryBatch';
import type { WindowOpening } from './windowLayout';

const FAIRY_BULB_COUNT = 22;
const SKIP_RAYCAST = () => false;
const scratchDummy = new THREE.Object3D();

/**
 * Graceful draped catenary strand of warm amber fairy lights across the upper North wall
 * (only 2 draw calls: 1 merged copper wire tube + 1 InstancedMesh of softly breathing bulbs).
 */
export const FairyLightsStrand = memo(function FairyLightsStrand({
  roomWidth,
  wallHeight,
  mood,
  visible,
}: {
  readonly roomWidth: number;
  readonly wallHeight: number;
  readonly mood: LightingMood;
  readonly visible: boolean;
}) {
  const bulbsRef = useRef<THREE.InstancedMesh>(null);
  const bulbMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const mountEmissiveRef = useRef<number>(
    mood === 'rainy_night' ? 3.2 : mood === 'golden_hour' ? 1.85 : 0.75,
  );

  const { wireGeometry, bulbPoints } = useMemo(() => {
    const startX = 0.22;
    const endX = roomWidth - 0.22;
    const topY = wallHeight - 0.14;
    const sag = 0.2;
    const zPos = 0.03;

    // 3 gentle catenary scallops draped cleanly above window height.
    const scallops = 3;
    const controlPts: THREE.Vector3[] = [];
    for (let s = 0; s < scallops; s++) {
      const x0 = startX + (s / scallops) * (endX - startX);
      const x1 = startX + ((s + 1) / scallops) * (endX - startX);
      const xm = (x0 + x1) * 0.5;
      if (s === 0) {
        controlPts.push(new THREE.Vector3(x0, topY, zPos));
      }
      controlPts.push(
        new THREE.Vector3(
          x0 + (x1 - x0) * 0.25,
          topY - sag * 0.72,
          zPos + 0.008,
        ),
      );
      controlPts.push(new THREE.Vector3(xm, topY - sag, zPos + 0.014));
      controlPts.push(
        new THREE.Vector3(
          x0 + (x1 - x0) * 0.75,
          topY - sag * 0.72,
          zPos + 0.008,
        ),
      );
      controlPts.push(new THREE.Vector3(x1, topY, zPos));
    }

    const curve = new THREE.CatmullRomCurve3(controlPts);
    const tube = new THREE.TubeGeometry(curve, 54, 0.0045, 5, false);

    const pts: Array<{ x: number; y: number; z: number; phase: number }> = [];
    for (let i = 0; i < FAIRY_BULB_COUNT; i++) {
      const t = (i + 0.5) / FAIRY_BULB_COUNT;
      const p = curve.getPointAt(t);
      pts.push({
        x: p.x,
        y: p.y - 0.022,
        z: p.z + 0.006,
        phase: i * 0.93,
      });
    }

    return { wireGeometry: tube, bulbPoints: pts };
  }, [roomWidth, wallHeight]);

  useEffect(() => {
    return () => {
      wireGeometry.dispose();
    };
  }, [wireGeometry]);

  useFrame(({ clock }, rawDelta) => {
    const mesh = bulbsRef.current;
    if (!mesh || !visible) {
      return;
    }
    const t = clock.elapsedTime;
    const delta = Math.min(rawDelta, 0.05);

    if (bulbMatRef.current) {
      const targetEmissive =
        mood === 'rainy_night' ? 3.2 : mood === 'golden_hour' ? 1.85 : 0.75;
      bulbMatRef.current.emissiveIntensity +=
        (targetEmissive - bulbMatRef.current.emissiveIntensity) *
        (1 - Math.exp(-delta * 4.5));
    }

    for (let i = 0; i < bulbPoints.length; i++) {
      const pt = bulbPoints[i];
      if (!pt) {
        continue;
      }
      const pulse = 0.88 + 0.18 * Math.sin(t * 2.2 + pt.phase);
      scratchDummy.position.set(pt.x, pt.y, pt.z);
      scratchDummy.rotation.set(0, 0, 0);
      scratchDummy.scale.set(0.015 * pulse, 0.021 * pulse, 0.015 * pulse);
      scratchDummy.updateMatrix();
      mesh.setMatrixAt(i, scratchDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="fairy-lights-strand" visible={visible} raycast={SKIP_RAYCAST}>
      <mesh geometry={wireGeometry} raycast={SKIP_RAYCAST}>
        <meshStandardMaterial
          color="#4A392B"
          roughness={0.75}
          metalness={0.35}
        />
      </mesh>
      <instancedMesh
        ref={bulbsRef}
        args={[undefined, undefined, FAIRY_BULB_COUNT]}
        frustumCulled={false}
        raycast={SKIP_RAYCAST}
      >
        <octahedronGeometry args={[1, 1]} />
        <meshStandardMaterial
          ref={bulbMatRef}
          color="#FFF3C8"
          emissive="#FFB44A"
          emissiveIntensity={mountEmissiveRef.current}
          roughness={0.22}
        />
      </instancedMesh>
    </group>
  );
});

/**
 * Generates a softly pleated, gathered sheer curtain panel BufferGeometry.
 */
function createPleatedCurtainPanel(
  panelWidth: number,
  panelHeight: number,
  side: -1 | 1,
): THREE.BufferGeometry {
  const segX = 12;
  const segY = 10;
  const geom = new THREE.PlaneGeometry(panelWidth, panelHeight, segX, segY);
  const pos = geom.getAttribute('position');

  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i); // [-w/2, +w/2]
      const y = pos.getY(i); // [-h/2, +h/2]
      const u = (x + panelWidth * 0.5) / panelWidth; // 0..1 across panel
      const v = (panelHeight * 0.5 - y) / panelHeight; // 0 = top rod, 1 = bottom hem

      // Soft pinch-gather inward toward the outer wall side around 62% height (tie-back waist!)
      const waist = Math.exp(-((v - 0.62) ** 2) / 0.055);
      const gatherShift = side * waist * panelWidth * 0.28;
      const pinchScale = 1 - waist * 0.34;
      const pleatZ =
        Math.sin(u * Math.PI * 5) * 0.018 * (1 - waist * 0.4) +
        Math.sin(v * Math.PI) * 0.012;

      pos.setXYZ(i, x * pinchScale + gatherShift, y, pleatZ);
    }
    pos.needsUpdate = true;
    geom.computeVertexNormals();
  }
  return geom;
}

/**
 * Brass rod + softly gathered translucent cream-linen curtains framing the North window
 * with gentle ambient breeze sway (only 2 draw calls total, zero paint raycast blocking).
 */
export const SheerWindowCurtains = memo(function SheerWindowCurtains({
  opening,
  isUnboarded,
  mood,
  visible,
}: {
  readonly opening: WindowOpening;
  readonly isUnboarded: boolean;
  readonly mood: LightingMood;
  readonly visible: boolean;
}) {
  const draperyRef = useRef<THREE.Mesh>(null);
  const rodY = opening.maxY + 0.085;
  const rodZ = 0.058;
  const panelH = opening.height + 0.24;
  const panelCenterY = rodY - panelH * 0.5 - 0.012;
  const baseDrapeZ = rodZ + 0.008;

  const { hardwareGeometry, draperyGeometry } = useMemo(() => {
    const rodWidth = opening.width + 0.42;

    const hardwareParts: ColoredGeometryPart[] = [
      // Slender warm brass rod
      {
        geometry: new THREE.CylinderGeometry(0.01, 0.01, rodWidth, 10),
        position: [opening.centerAlong, rodY, rodZ],
        rotation: [0, 0, Math.PI / 2],
        color: '#C59B43',
      },
      // Left & right spherical brass finials
      {
        geometry: new THREE.SphereGeometry(0.022, 10, 8),
        position: [opening.centerAlong - rodWidth * 0.5, rodY, rodZ],
        color: '#D4AF4E',
      },
      {
        geometry: new THREE.SphereGeometry(0.022, 10, 8),
        position: [opening.centerAlong + rodWidth * 0.5, rodY, rodZ],
        color: '#D4AF4E',
      },
      // Left & right wall mounting brackets
      {
        geometry: new THREE.BoxGeometry(0.022, 0.036, 0.065),
        position: [opening.minAlong - 0.14, rodY, rodZ * 0.5],
        color: '#9C7632',
      },
      {
        geometry: new THREE.BoxGeometry(0.022, 0.036, 0.065),
        position: [opening.maxAlong + 0.14, rodY, rodZ * 0.5],
        color: '#9C7632',
      },
    ];

    // Build both pleated panels in local space centered on the window so breeze rotation pivots cleanly!
    const panelW = 0.28;
    const halfSpan = opening.width * 0.5 + 0.04;
    const draperyParts: ColoredGeometryPart[] = [
      {
        geometry: createPleatedCurtainPanel(panelW, panelH, -1),
        position: [-halfSpan, 0, 0],
        color: '#FBF4E6',
      },
      {
        geometry: createPleatedCurtainPanel(panelW, panelH, 1),
        position: [halfSpan, 0, 0],
        color: '#FBF4E6',
      },
    ];

    return {
      hardwareGeometry: mergeColoredGeometries(hardwareParts),
      draperyGeometry: mergeColoredGeometries(draperyParts),
    };
  }, [opening, rodY, rodZ, panelH]);

  useEffect(() => {
    return () => {
      hardwareGeometry.dispose();
      draperyGeometry.dispose();
    };
  }, [hardwareGeometry, draperyGeometry]);

  useFrame(({ clock }) => {
    const mesh = draperyRef.current;
    if (!mesh || !visible) {
      return;
    }
    const t = clock.elapsedTime;
    const amp = isUnboarded ? 0.011 : 0.003;
    mesh.position.z = baseDrapeZ + Math.sin(t * 1.1) * amp;
    mesh.rotation.y = Math.cos(t * 0.85) * (amp * 0.65);
  });

  const tint =
    mood === 'golden_hour'
      ? '#FFF0D4'
      : mood === 'rainy_night'
        ? '#CFD8E8'
        : '#FFFBF2';

  return (
    <group name="sheer-window-curtains" visible={visible} raycast={SKIP_RAYCAST}>
      <mesh geometry={hardwareGeometry} castShadow raycast={SKIP_RAYCAST}>
        <meshStandardMaterial
          vertexColors
          roughness={0.35}
          metalness={0.68}
        />
      </mesh>
      <mesh
        ref={draperyRef}
        position={[opening.centerAlong, panelCenterY, baseDrapeZ]}
        geometry={draperyGeometry}
        raycast={SKIP_RAYCAST}
      >
        <meshStandardMaterial
          vertexColors
          color={tint}
          transparent
          opacity={0.76}
          roughness={0.94}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
});

/**
 * Bespoke glass-and-timber botanical conservatory roof for Room 02 (`sunroom_conservatory`)
 * — splits North canopy and West cap beam cleanly so cutaway walls never leave floating roofs!
 */
export const SunroomConservatoryRoof = memo(function SunroomConservatoryRoof({
  roomWidth,
  roomDepth,
  wallHeight,
  mood,
  visibleNorth,
  visibleWest,
}: {
  readonly roomWidth: number;
  readonly roomDepth: number;
  readonly wallHeight: number;
  readonly mood: LightingMood;
  readonly visibleNorth: boolean;
  readonly visibleWest: boolean;
}) {
  const preset = MOOD_LIGHTING_PRESETS[mood];
  const wallT = 0.16;

  const { northFrameGeometry, westCapGeometry, glassGeometry } = useMemo(() => {
    const northFrameParts: ColoredGeometryPart[] = [];
    const glassParts: ColoredGeometryPart[] = [];
    const outerW = roomWidth + wallT * 2 + 0.08;
    const canopyDepth = 1.08;
    const roofPitch = -0.24; // gentle botanical greenhouse glass pitch
    const sageWood = '#556B57';
    const warmCedar = '#8C623D';

    // North crest conservatory header beam
    northFrameParts.push({
      geometry: new THREE.BoxGeometry(outerW, 0.085, wallT + 0.06),
      position: [roomWidth * 0.5, wallHeight + 0.04, -wallT * 0.5],
      color: sageWood,
    });

    // West upper conservatory cap beam (starts flush behind North header to eliminate corner Z-fighting!)
    const westCapParts: ColoredGeometryPart[] = [
      {
        geometry: new THREE.BoxGeometry(wallT + 0.05, 0.075, roomDepth - 0.02),
        position: [-wallT * 0.5, wallHeight + 0.036, roomDepth * 0.5 + 0.02],
        color: sageWood,
      },
    ];

    // Pitched greenhouse glass rafters + front purlin
    const rafterCount = 6;
    const baseCenterY = wallHeight + 0.16;
    const baseCenterZ = 0.34;
    const cosP = Math.cos(roofPitch);
    const sinP = Math.sin(roofPitch);

    for (let i = 0; i < rafterCount; i++) {
      const rx = -wallT * 0.5 + (i / (rafterCount - 1)) * (roomWidth + wallT);
      northFrameParts.push({
        geometry: new THREE.BoxGeometry(0.052, 0.064, canopyDepth),
        position: [rx, baseCenterY, baseCenterZ],
        rotation: [roofPitch, 0, 0],
        color: i === 0 || i === rafterCount - 1 ? sageWood : warmCedar,
      });
    }

    // Front and rear horizontal conservatory purlins (slightly inset from rafters to avoid coplanar fights)
    for (const localZ of [-canopyDepth * 0.48, 0, canopyDepth * 0.48]) {
      northFrameParts.push({
        geometry: new THREE.BoxGeometry(outerW, 0.048, 0.048),
        position: [
          roomWidth * 0.5,
          baseCenterY - localZ * sinP + 0.002,
          baseCenterZ + localZ * cosP,
        ],
        rotation: [roofPitch, 0, 0],
        color: sageWood,
      });
    }

    // Subtle hanging botanical vine clusters tucked along the front cedar purlin
    const leafShades = ['#4E7D4E', '#67975E', '#3F6B43'];
    for (let i = 0; i < 8; i++) {
      const lx = 0.45 + (i / 7) * (roomWidth - 0.9);
      const drop = 0.07 + (i % 3) * 0.035;
      northFrameParts.push({
        geometry: new THREE.DodecahedronGeometry(0.055 + (i % 2) * 0.015, 0),
        position: [
          lx,
          baseCenterY - canopyDepth * 0.48 * sinP - drop,
          baseCenterZ + canopyDepth * 0.48 * cosP,
        ],
        scale: [1.2, 0.75, 0.9],
        color: leafShades[i % leafShades.length] ?? '#548252',
      });
    }

    // Translucent glass conservatory roof pane
    glassParts.push({
      geometry: new THREE.BoxGeometry(outerW - 0.08, 0.014, canopyDepth - 0.06),
      position: [roomWidth * 0.5, baseCenterY + 0.036, baseCenterZ],
      rotation: [roofPitch, 0, 0],
      color: '#FFFFFF',
    });

    return {
      northFrameGeometry: mergeColoredGeometries(northFrameParts),
      westCapGeometry: mergeColoredGeometries(westCapParts),
      glassGeometry: mergeColoredGeometries(glassParts),
    };
  }, [roomWidth, roomDepth, wallHeight]);

  useEffect(() => {
    return () => {
      northFrameGeometry.dispose();
      westCapGeometry.dispose();
      glassGeometry.dispose();
    };
  }, [northFrameGeometry, westCapGeometry, glassGeometry]);

  return (
    <group name="sunroom-conservatory-roof" raycast={SKIP_RAYCAST}>
      <group visible={visibleNorth}>
        <mesh
          geometry={northFrameGeometry}
          castShadow
          receiveShadow
          raycast={SKIP_RAYCAST}
        >
          <meshStandardMaterial vertexColors roughness={0.74} />
        </mesh>
        {/* MeshStandardMaterial avoids MeshPhysicalMaterial shader overhead on mobile WebViews */}
        <mesh geometry={glassGeometry} raycast={SKIP_RAYCAST}>
          <meshStandardMaterial
            color={preset.windowGlowColor}
            emissive={preset.windowGlowColor}
            emissiveIntensity={mood === 'rainy_night' ? 0.25 : 0.45}
            transparent
            opacity={mood === 'rainy_night' ? 0.34 : 0.26}
            roughness={0.14}
            metalness={0.08}
            depthWrite={false}
          />
        </mesh>
      </group>
      <mesh
        visible={visibleWest}
        geometry={westCapGeometry}
        castShadow
        receiveShadow
        raycast={SKIP_RAYCAST}
      >
        <meshStandardMaterial vertexColors roughness={0.74} />
      </mesh>
    </group>
  );
});
