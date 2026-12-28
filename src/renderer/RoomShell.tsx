import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MOOD_LIGHTING_PRESETS } from '../content';
import type {
  CatalogItem,
  LightingMood,
  RoomDefinition,
  RoomEntitySpawn,
} from '../core';
import {
  FairyLightsStrand,
  SheerWindowCurtains,
  SunroomConservatoryRoof,
} from './CozyRoomDetails';
import { LivingWindowVista } from './WindowVistaLayer';
import { useWallVisibility } from './cutawayContext';
import {
  createRoundedBox,
  mergeColoredGeometries,
  mergeStaticGeometries,
  type ColoredGeometryPart,
  type StaticGeometryPart,
} from './geometryBatch';
import {
  getCachedHerringboneParquetTextures,
  getCachedLimePlasterTextures,
  getCachedTerracottaBrickTextures,
} from './pbrMaterials';
import {
  applyPlaneShellLightmapUv1,
  applyWallWorldShellLightmapUv1,
  getShellLightmapIntensities,
  mapSurfaceToShellAtlasUv,
  useRoomShellLightmaps,
} from './shellLightmaps';
import {
  getRoomWallOpenings,
  getRoomWindowOpenings,
  type WallOpeningLayout,
  type WindowOpening,
} from './windowLayout';

const WALL_THICKNESS = 0.16;
const PLASTER_COAT_THICKNESS = 0.014;
const BRICK_CORE_THICKNESS = WALL_THICKNESS - PLASTER_COAT_THICKNESS;
const CUTAWAY_STUB_HEIGHT = 0.16;
const PLINTH_DEPTH = 0.2;
const BASEBOARD_HEIGHT = 0.11;
const BASEBOARD_THICKNESS = 0.022;
const IVY_LEAF_COUNT = 54;
const SKIP_RAYCAST = () => false;

// Scratch math objects & pre-allocated mood colors for smooth sunbeam alignment (zero per-frame allocations).
const NEG_Y_AXIS = new THREE.Vector3(0, -1, 0);
const scratchSunDir = new THREE.Vector3();
const scratchTargetSunDir = new THREE.Vector3();
const scratchBeamColor = new THREE.Color();
const scratchBeamQuat = new THREE.Quaternion();
const SUNBEAM_MOOD_COLORS: Readonly<Record<LightingMood, THREE.Color>> = {
  morning: new THREE.Color(MOOD_LIGHTING_PRESETS.morning.sunbeamColor),
  golden_hour: new THREE.Color(MOOD_LIGHTING_PRESETS.golden_hour.sunbeamColor),
  rainy_night: new THREE.Color(MOOD_LIGHTING_PRESETS.rainy_night.sunbeamColor),
};

interface RoomShellProps {
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
  readonly entities: readonly RoomEntitySpawn[];
  readonly mood: LightingMood;
  readonly windowOpenRatio?: number;
}

/**
 * Builds a solid extruded interior plaster wall with clean rectangular holes punched
 * out for every architectural opening on that wall, eliminating the 1.36cm air gap
 * between plaster and brick while keeping continuous normalized wall-wide UVs.
 */
function createHoledPlasterGeometry(
  wallWidth: number,
  minY: number,
  maxY: number,
  openings: readonly WallOpeningLayout[],
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, minY);
  shape.lineTo(wallWidth, minY);
  shape.lineTo(wallWidth, maxY);
  shape.lineTo(0, maxY);
  shape.closePath();

  for (const op of openings) {
    const holeMinY = Math.max(minY + 0.002, op.minY);
    const holeMaxY = Math.min(maxY - 0.002, op.maxY);
    if (holeMaxY <= holeMinY) {
      continue;
    }
    const hole = new THREE.Path();
    hole.moveTo(op.minAlong, holeMinY);
    hole.lineTo(op.minAlong, holeMaxY);
    hole.lineTo(op.maxAlong, holeMaxY);
    hole.lineTo(op.maxAlong, holeMinY);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: PLASTER_COAT_THICKNESS,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  // Shift backward so front plaster face sits flush at z = 0 and back face meets brick at z = -PLASTER_COAT_THICKNESS.
  geom.translate(0, 0, -PLASTER_COAT_THICKNESS);

  const posAttr = geom.getAttribute('position');
  const uvAttr = geom.getAttribute('uv');
  const totalHeight = Math.max(0.01, maxY);
  if (posAttr && uvAttr) {
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const py = posAttr.getY(i);
      uvAttr.setXY(i, px / wallWidth, py / totalHeight);
    }
    uvAttr.needsUpdate = true;
  }
  return geom;
}

function createPlinthShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.12,
      size * 0.5,
      size * 0.5,
      size * 0.5,
    );
    grad.addColorStop(0, 'rgba(22, 13, 8, 0.56)');
    grad.addColorStop(0.42, 'rgba(24, 15, 10, 0.36)');
    grad.addColorStop(0.72, 'rgba(24, 16, 12, 0.14)');
    grad.addColorStop(1, 'rgba(24, 16, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function createSunbeamTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const vGrad = ctx.createLinearGradient(0, 0, 0, height);
    vGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    vGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.42)');
    vGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'destination-in';
    const hGrad = ctx.createLinearGradient(0, 0, width, 0);
    hGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    hGrad.addColorStop(0.22, 'rgba(255, 255, 255, 1)');
    hGrad.addColorStop(0.78, 'rgba(255, 255, 255, 1)');
    hGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, width, height);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function createFloorGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.05,
      size * 0.5,
      size * 0.5,
      size * 0.5,
    );
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
    grad.addColorStop(0.58, 'rgba(255, 255, 255, 0.25)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Instanced creeping ivy vines draping organically over the outer top-left brick corner
 * of `wall_west` and `wall_north` (single draw call, hidden when walls cut away).
 */
function ExteriorCornerIvy({
  wallHeight,
  visible,
}: {
  readonly wallHeight: number;
  readonly visible: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = ['#3D6A3E', '#53844E', '#6E9B5E', '#335935'];

    for (let i = 0; i < IVY_LEAF_COUNT; i++) {
      const strand = i % 5;
      const t = Math.floor(i / 5) / 11;
      const onWestSide = strand < 3;

      const x = onWestSide
        ? -WALL_THICKNESS - 0.025 - (i % 2) * 0.018
        : -WALL_THICKNESS + 0.05 + strand * 0.16 + Math.sin(t * 7 + i) * 0.08;
      const z = onWestSide
        ? -WALL_THICKNESS + 0.06 + strand * 0.24 + Math.cos(t * 6 + i) * 0.1
        : -WALL_THICKNESS - 0.025 - (i % 2) * 0.018;
      const y = wallHeight - 0.04 - t * (1.05 + (strand % 2) * 0.35);

      const scale = 0.055 + ((i * 19) % 7) * 0.008;
      dummy.position.set(x, y, z);
      dummy.rotation.set(
        0.3 + ((i * 11) % 5) * 0.22,
        onWestSide ? Math.PI / 2 + (i % 3) * 0.3 : (i % 3) * 0.35,
        -0.25 + (i % 4) * 0.18,
      );
      dummy.scale.set(scale * 1.15, scale * 0.28, scale * 0.9);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      color.set(palette[i % palette.length] ?? '#4D7D49');
      mesh.setColorAt(i, color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [wallHeight]);

  return (
    <instancedMesh
      ref={meshRef}
      visible={visible}
      args={[undefined, undefined, IVY_LEAF_COUNT]}
      frustumCulled={false}
      castShadow
      raycast={() => null}
    >
      <dodecahedronGeometry args={[1, 0]} />
      <meshStandardMaterial roughness={0.78} />
    </instancedMesh>
  );
}

/**
 * Arched recessed North window with batched wooden casing & mullions (1 draw call),
 * living painterly sky/treetops vista, and sun-aligned smooth volumetric sunbeam.
 */
function ArchedRecessedWindow({
  opening,
  roomWidth,
  roomDepth,
  mood,
  isUnboarded,
  sunbeamTexture,
  floorGlowTexture,
}: {
  readonly opening: WindowOpening;
  readonly roomWidth: number;
  readonly roomDepth: number;
  readonly mood: LightingMood;
  readonly isUnboarded: boolean;
  readonly sunbeamTexture: THREE.CanvasTexture;
  readonly floorGlowTexture: THREE.CanvasTexture;
}) {
  const frameBar = 0.052;
  const mullionBar = 0.028;
  const recessZ = -WALL_THICKNESS * 0.5;

  // Merge all 8 window casing, arch, oak sill, and 2x2 mullion parts into ONE single mesh!
  const casingGeometry = useMemo(() => {
    const casingColor = '#F4EFE4';
    const sillColor = '#845938';
    const parts: ColoredGeometryPart[] = [
      // Top, bottom, left, right white-painted wooden frame bars
      {
        geometry: new THREE.BoxGeometry(
          opening.width + 0.06,
          frameBar,
          WALL_THICKNESS + 0.02,
        ),
        position: [0, opening.height * 0.5 - frameBar * 0.5, 0.012],
        color: casingColor,
      },
      {
        geometry: new THREE.TorusGeometry(
          opening.width * 0.5,
          0.042,
          8,
          18,
          Math.PI,
        ),
        position: [0, opening.height * 0.5 + 0.015, WALL_THICKNESS * 0.5 + 0.008],
        scale: [1, 0.24, 1],
        color: casingColor,
      },
      {
        geometry: new THREE.BoxGeometry(
          opening.width + 0.05,
          frameBar,
          WALL_THICKNESS + 0.02,
        ),
        position: [0, -opening.height * 0.5 + frameBar * 0.5, 0.012],
        color: casingColor,
      },
      {
        geometry: new THREE.BoxGeometry(
          frameBar,
          Math.max(0.05, opening.height - frameBar * 2),
          WALL_THICKNESS + 0.02,
        ),
        position: [-opening.width * 0.5 + frameBar * 0.5, 0, 0.012],
        color: casingColor,
      },
      {
        geometry: new THREE.BoxGeometry(
          frameBar,
          Math.max(0.05, opening.height - frameBar * 2),
          WALL_THICKNESS + 0.02,
        ),
        position: [opening.width * 0.5 - frameBar * 0.5, 0, 0.012],
        color: casingColor,
      },
      // Deep warm oak interior window sill
      {
        geometry: new THREE.BoxGeometry(opening.width + 0.14, 0.046, 0.1),
        position: [
          0,
          -opening.height * 0.5 + 0.015,
          WALL_THICKNESS * 0.5 + 0.035,
        ],
        color: sillColor,
      },
      // Crisp white 2x2 wooden casement mullions (cast real window shadows!)
      {
        geometry: new THREE.BoxGeometry(
          mullionBar,
          opening.height - frameBar,
          0.032,
        ),
        position: [0, 0, -0.008],
        color: casingColor,
      },
      {
        geometry: new THREE.BoxGeometry(
          opening.width - frameBar,
          mullionBar,
          0.032,
        ),
        position: [0, 0, -0.008],
        color: casingColor,
      },
    ];
    return mergeColoredGeometries(parts);
  }, [opening.width, opening.height]);

  useEffect(() => {
    return () => {
      casingGeometry.dispose();
    };
  }, [casingGeometry]);

  const beamGroupRef = useRef<THREE.Group>(null);
  const beamShaftRef = useRef<THREE.Group>(null);
  const floorGlowRef = useRef<THREE.Mesh>(null);
  const beamMat1Ref = useRef<THREE.MeshBasicMaterial>(null);
  const glowMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const smoothRevealRef = useRef<number>(isUnboarded ? 1 : 0);
  const smoothDirInitRef = useRef<boolean>(false);
  const smoothDirRef = useRef<THREE.Vector3 | null>(null);
  if (smoothDirRef.current === null) {
    smoothDirRef.current = new THREE.Vector3(-0.12, -0.5, 0.85);
  }
  // Capture mount-time mood/reveal so re-renders never overwrite smooth useFrame lerps!
  const mountInitRef = useRef<{
    readonly preset: (typeof MOOD_LIGHTING_PRESETS)[LightingMood];
    readonly unboarded: boolean;
  } | null>(null);
  if (mountInitRef.current === null) {
    mountInitRef.current = {
      preset: MOOD_LIGHTING_PRESETS[mood],
      unboarded: isUnboarded,
    };
  }
  const mountPreset = mountInitRef.current.preset;
  const mountUnboarded = mountInitRef.current.unboarded;

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const lerp = 1 - Math.exp(-delta * 4.5);
    const preset = MOOD_LIGHTING_PRESETS[mood];
    const smoothDir = smoothDirRef.current!;

    scratchTargetSunDir
      .set(
        roomWidth * 0.5 - preset.keyPosition[0],
        0.9 - preset.keyPosition[1],
        roomDepth * 0.5 - preset.keyPosition[2],
      )
      .normalize();

    if (!smoothDirInitRef.current) {
      smoothDir.copy(scratchTargetSunDir);
      smoothDirInitRef.current = true;
    } else {
      smoothDir.lerp(scratchTargetSunDir, lerp).normalize();
    }

    smoothRevealRef.current +=
      ((isUnboarded ? 1 : 0) - smoothRevealRef.current) * lerp;
    const reveal = smoothRevealRef.current;

    if (beamGroupRef.current) {
      beamGroupRef.current.visible = reveal > 0.01;
    }

    if (reveal > 0.01) {
      scratchSunDir.copy(smoothDir);
      const downComp = Math.max(0.32, -scratchSunDir.y);
      // Keep sunbeam strictly inside the open room interior so it never slices the West wall.
      const maxWestLen =
        scratchSunDir.x < -0.02
          ? Math.max(0.4, (opening.centerAlong - 0.55) / -scratchSunDir.x)
          : 3.1;
      const beamLen = Math.min(3.0, maxWestLen, opening.centerY / downComp);

      if (beamShaftRef.current) {
        beamShaftRef.current.position.set(
          scratchSunDir.x * beamLen * 0.5,
          scratchSunDir.y * beamLen * 0.5,
          scratchSunDir.z * beamLen * 0.5,
        );
        scratchBeamQuat.setFromUnitVectors(NEG_Y_AXIS, scratchSunDir);
        beamShaftRef.current.quaternion.copy(scratchBeamQuat);
        beamShaftRef.current.scale.set(1, beamLen / 2.35, 1);
      }

      if (floorGlowRef.current) {
        const hitX = Math.max(
          -opening.centerAlong + 0.78,
          Math.min(roomWidth - opening.centerAlong - 0.55, scratchSunDir.x * beamLen),
        );
        const hitZ = Math.max(
          0.55,
          Math.min(roomDepth - 0.55, scratchSunDir.z * beamLen),
        );
        floorGlowRef.current.position.set(hitX, -opening.centerY + 0.008, hitZ);
      }

      const targetBeamColor = SUNBEAM_MOOD_COLORS[mood];
      if (beamMat1Ref.current) {
        scratchBeamColor
          .copy(beamMat1Ref.current.color)
          .lerp(targetBeamColor, lerp);
        beamMat1Ref.current.color.copy(scratchBeamColor);
        const targetOp = preset.sunbeamOpacity * reveal;
        beamMat1Ref.current.opacity +=
          (targetOp - beamMat1Ref.current.opacity) * lerp;
      }
      if (glowMatRef.current) {
        glowMatRef.current.color.copy(scratchBeamColor);
        const targetGlow = preset.sunbeamOpacity * 1.05 * reveal;
        glowMatRef.current.opacity +=
          (targetGlow - glowMatRef.current.opacity) * lerp;
      }
    }
  });

  return (
    <group position={[opening.centerAlong, opening.centerY, recessZ]}>
      <LivingWindowVista
        width={opening.width - frameBar * 0.6}
        height={opening.height - frameBar * 0.6}
        mood={mood}
        isUnboarded={isUnboarded}
      />

      {/* Single merged window casing + arched header + oak sill + 2x2 mullions */}
      <mesh geometry={casingGeometry} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.62} />
      </mesh>

      {/* Sun-aligned soft translucent sunbeam / moonbeam shaft */}
      <group
        ref={beamGroupRef}
        position={[0, 0, WALL_THICKNESS * 0.5 + 0.02]}
        visible={mountUnboarded}
      >
        <group ref={beamShaftRef}>
          <mesh raycast={() => null}>
            <planeGeometry args={[opening.width * 1.24, 2.38]} />
            <meshBasicMaterial
              ref={beamMat1Ref}
              map={sunbeamTexture}
              color={mountPreset.sunbeamColor}
              transparent
              opacity={mountUnboarded ? mountPreset.sunbeamOpacity : 0}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>

        <mesh
          ref={floorGlowRef}
          position={[-0.25, -opening.centerY + 0.008, 1.85]}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={() => null}
        >
          <planeGeometry args={[1.65, 1.4]} />
          <meshBasicMaterial
            ref={glowMatRef}
            map={floorGlowTexture}
            color={mountPreset.sunbeamColor}
            transparent
            opacity={mountUnboarded ? mountPreset.sunbeamOpacity * 1.05 : 0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Batched sloped terracotta-tiled attic roof overhang & cozy skylight dormer
 * for `attic_eaves` rooms (only 2-3 draw calls instead of 12!).
 */
function AtticRoofOverhang({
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
  const preset = MOOD_LIGHTING_PRESETS[mood];
  const roofPitch = 0.44;

  const { solidRoofGeometry, skylightGlassPosition } = useMemo(() => {
    const outerWidth = roomWidth + WALL_THICKNESS * 2 + 0.16;
    const tileRows = [
      { offsetZ: -0.36, color: '#B4563B' },
      { offsetZ: -0.18, color: '#C26346' },
      { offsetZ: 0.0, color: '#A94F36' },
      { offsetZ: 0.18, color: '#BC5D41' },
      { offsetZ: 0.36, color: '#B05338' },
    ];

    const mat = new THREE.Matrix4();
    mat.compose(
      new THREE.Vector3(roomWidth * 0.5, wallHeight + 0.11, 0.02),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-roofPitch, 0, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const glassWorld = new THREE.Vector3(
      -roomWidth * 0.5 + 1.0,
      0.091,
      0.06,
    ).applyMatrix4(mat);

    const finalParts: ColoredGeometryPart[] = [
      {
        geometry: new THREE.BoxGeometry(
          roomWidth + WALL_THICKNESS * 2 + 0.04,
          0.075,
          WALL_THICKNESS + 0.04,
        ),
        position: [roomWidth * 0.5, wallHeight + 0.035, -WALL_THICKNESS * 0.5],
        color: '#6A492E',
      },
    ];
    const tmpPos = new THREE.Vector3();
    const pitchedWorldParts: ColoredGeometryPart[] = [
      {
        geometry: new THREE.BoxGeometry(outerWidth, 0.045, 0.96),
        position: [0, -0.025, 0],
        color: '#7C5638',
      },
      ...tileRows.map((row, idx) => ({
        geometry: new THREE.BoxGeometry(outerWidth + 0.02, 0.036, 0.21),
        position: [0, 0.022 + idx * 0.004, row.offsetZ] as const,
        color: row.color,
      })),
      {
        geometry: new THREE.BoxGeometry(outerWidth + 0.04, 0.055, 0.09),
        position: [0, 0.06, 0.46],
        color: '#8F432D',
      },
      {
        geometry: new THREE.BoxGeometry(0.88, 0.065, 0.54),
        position: [-roomWidth * 0.5 + 1.0, 0.055, 0.06],
        color: '#F2ECE0',
      },
      {
        geometry: new THREE.BoxGeometry(0.032, 0.018, 0.44),
        position: [-roomWidth * 0.5 + 1.0, 0.097, 0.06],
        color: '#F2ECE0',
      },
    ];
    for (const pp of pitchedWorldParts) {
      tmpPos.set(
        pp.position ? pp.position[0] : 0,
        pp.position ? pp.position[1] : 0,
        pp.position ? pp.position[2] : 0,
      );
      tmpPos.applyMatrix4(mat);
      finalParts.push({
        geometry: pp.geometry,
        position: [tmpPos.x, tmpPos.y, tmpPos.z],
        rotation: [-roofPitch, 0, 0],
        color: pp.color,
      });
    }

    return {
      solidRoofGeometry: mergeColoredGeometries(finalParts),
      skylightGlassPosition: [glassWorld.x, glassWorld.y, glassWorld.z] as const,
    };
  }, [roomWidth, wallHeight]);

  useEffect(() => {
    return () => {
      solidRoofGeometry.dispose();
    };
  }, [solidRoofGeometry]);

  return (
    <group name="attic-roof-overhang" visible={visible} raycast={SKIP_RAYCAST}>
      <mesh
        geometry={solidRoofGeometry}
        castShadow
        receiveShadow
        raycast={SKIP_RAYCAST}
      >
        <meshStandardMaterial vertexColors roughness={0.82} />
      </mesh>

      {/* Glowing skylight glass pane (exterior dormer only — no sourceless interior wall streak) */}
      <mesh
        position={[
          skylightGlassPosition[0],
          skylightGlassPosition[1],
          skylightGlassPosition[2],
        ]}
        rotation={[-Math.PI / 2 - roofPitch, 0, 0]}
        raycast={SKIP_RAYCAST}
      >
        <planeGeometry args={[0.76, 0.42]} />
        <meshStandardMaterial
          color={preset.windowGlowColor}
          emissive={preset.windowGlowColor}
          emissiveIntensity={preset.windowGlowIntensity * 1.1}
          roughness={0.2}
        />
      </mesh>
    </group>
  );
}

/**
 * Handcrafted Hozy-style diorama shell with batched low-draw-call static architecture,
 * bespoke per-room roofs (`attic_eaves` vs `sunroom_conservatory`), seamless holed
 * plaster walls, sheer curtains, warm fairy lights, and living window vistas.
 */
export const RoomShell = memo(function RoomShell({
  room,
  catalog,
  entities,
  mood,
  windowOpenRatio = 1,
}: RoomShellProps) {
  const visibleWalls = useWallVisibility();
  const shellLightmaps = useRoomShellLightmaps(room, mood);
  const lmIntensities = getShellLightmapIntensities(mood, windowOpenRatio);

  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;
  const wallHeight = room.wallHeightMeters;
  const upperHeight = Math.max(0.01, wallHeight - CUTAWAY_STUB_HEIGHT);
  const upperCenterY = CUTAWAY_STUB_HEIGHT + upperHeight * 0.5;
  const outerWidth = roomWidth + WALL_THICKNESS * 2;
  const outerDepth = roomDepth + WALL_THICKNESS * 2;

  const northSurface = room.surfaces.find((s) => s.id === 'wall_north');
  const westSurface = room.surfaces.find((s) => s.id === 'wall_west');
  const plasterBaseHex =
    northSurface?.baseColor ?? westSurface?.baseColor ?? '#DDD3C5';

  // Shared cached PBR textures -> instantaneous 0ms room switching!
  const parquetPbr = useMemo(() => getCachedHerringboneParquetTextures(), []);
  const plasterPbr = useMemo(
    () => getCachedLimePlasterTextures(plasterBaseHex),
    [plasterBaseHex],
  );
  const brickPbr = useMemo(() => getCachedTerracottaBrickTextures(), []);
  const plinthShadowTexture = useMemo(() => createPlinthShadowTexture(), []);
  const sunbeamTexture = useMemo(() => createSunbeamTexture(), []);
  const floorGlowTexture = useMemo(() => createFloorGlowTexture(), []);

  // Share single brick & plaster MeshStandardMaterial instances across all 4 walls (cuts 10 -> 2 materials!).
  // Plaster material binds Cycles baked AO + 3-mood lightmap via uv1 (zero shader recompiles on mood switch!).
  const sharedWallMaterials = useMemo(() => {
    const brick = new THREE.MeshStandardMaterial({
      map: brickPbr.map,
      bumpMap: brickPbr.bumpMap,
      bumpScale: 0.015,
      roughnessMap: brickPbr.roughnessMap,
      roughness: 1,
    });
    const plaster = new THREE.MeshStandardMaterial({
      map: plasterPbr.map,
      bumpMap: plasterPbr.bumpMap,
      bumpScale: 0.008,
      roughnessMap: plasterPbr.roughnessMap,
      roughness: 1,
      aoMap: shellLightmaps.aoMap,
      aoMapIntensity: lmIntensities.aoMapIntensity,
      lightMap: shellLightmaps.lightMap,
      lightMapIntensity: lmIntensities.lightMapIntensity,
    });
    return { brick, plaster };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brickPbr, plasterPbr]);

  // Imperatively swap baked lightmap/AO & mood intensities without re-creating wall materials.
  useEffect(() => {
    const mat = sharedWallMaterials.plaster;
    mat.aoMap = shellLightmaps.aoMap;
    mat.aoMapIntensity = lmIntensities.aoMapIntensity;
    mat.lightMap = shellLightmaps.lightMap;
    mat.lightMapIntensity = lmIntensities.lightMapIntensity;
  }, [
    sharedWallMaterials.plaster,
    shellLightmaps.aoMap,
    shellLightmaps.lightMap,
    lmIntensities.aoMapIntensity,
    lmIntensities.lightMapIntensity,
  ]);

  useEffect(() => {
    return () => {
      for (const tex of [
        plinthShadowTexture,
        sunbeamTexture,
        floorGlowTexture,
      ]) {
        tex.dispose();
        if (tex.image instanceof HTMLCanvasElement) {
          tex.image.width = 0;
          tex.image.height = 0;
        }
      }
    };
  }, [plinthShadowTexture, sunbeamTexture, floorGlowTexture]);

  useEffect(() => {
    return () => {
      sharedWallMaterials.brick.dispose();
      sharedWallMaterials.plaster.dispose();
    };
  }, [sharedWallMaterials]);

  const wallOpenings = useMemo(
    () => getRoomWallOpenings(room, catalog),
    [room, catalog],
  );
  const windowOpenings = useMemo(
    () => getRoomWindowOpenings(room, catalog),
    [room, catalog],
  );
  // Punch interior plaster holes for ALL architectural openings (window, doorway, archway).
  const northOpenings = useMemo(
    () => wallOpenings.filter((o) => o.wallId === 'wall_north'),
    [wallOpenings],
  );
  const northWindow = useMemo(
    () => windowOpenings.find((w) => w.wallId === 'wall_north'),
    [windowOpenings],
  );
  const northPrimaryCutout = northWindow ?? northOpenings[0];

  // Batched static geometries (cuts ~40 draw calls down to 6!).
  const batchedShell = useMemo(() => {
    // 1. Beveled 3-tier walnut dollhouse plinth (top recessed -0.003m below y=0 parquet to eliminate floor Z-fighting!)
    //    + chamfered walnut collar + espresso stepped moulding lip + 16 beveled oak joists + 4 baseboards -> 1 draw call!
    const innerBaseboardDepth = Math.max(0.1, roomDepth - BASEBOARD_THICKNESS * 2);
    const plinthParts: ColoredGeometryPart[] = [
      // Upper chamfered walnut body
      {
        geometry: createRoundedBox(outerWidth, PLINTH_DEPTH, outerDepth, 0.032, 2),
        position: [roomWidth * 0.5, -PLINTH_DEPTH * 0.5 - 0.003, roomDepth * 0.5],
        color: '#63442C',
      },
      // Mid decorative warm walnut bevel trim band
      {
        geometry: createRoundedBox(outerWidth + 0.038, 0.034, outerDepth + 0.038, 0.014, 2),
        position: [roomWidth * 0.5, -PLINTH_DEPTH + 0.012, roomDepth * 0.5],
        color: '#4E3421',
      },
      // Lower stepped espresso dollhouse plinth lip
      {
        geometry: createRoundedBox(outerWidth + 0.088, 0.05, outerDepth + 0.088, 0.02, 2),
        position: [roomWidth * 0.5, -PLINTH_DEPTH - 0.028, roomDepth * 0.5],
        color: '#372316',
      },
      // 4 interior baseboards (West/East trimmed by 2*BASEBOARD_THICKNESS -> zero corner Z-fighting!)
      {
        geometry: new THREE.BoxGeometry(roomWidth, BASEBOARD_HEIGHT, BASEBOARD_THICKNESS),
        position: [roomWidth * 0.5, BASEBOARD_HEIGHT * 0.5, BASEBOARD_THICKNESS * 0.5],
        color: '#F0E9DC',
      },
      {
        geometry: new THREE.BoxGeometry(BASEBOARD_THICKNESS, BASEBOARD_HEIGHT, innerBaseboardDepth),
        position: [BASEBOARD_THICKNESS * 0.5, BASEBOARD_HEIGHT * 0.5, roomDepth * 0.5],
        color: '#F0E9DC',
      },
      {
        geometry: new THREE.BoxGeometry(roomWidth, BASEBOARD_HEIGHT, BASEBOARD_THICKNESS),
        position: [
          roomWidth * 0.5,
          BASEBOARD_HEIGHT * 0.5,
          roomDepth - BASEBOARD_THICKNESS * 0.5,
        ],
        color: '#F0E9DC',
      },
      {
        geometry: new THREE.BoxGeometry(BASEBOARD_THICKNESS, BASEBOARD_HEIGHT, innerBaseboardDepth),
        position: [
          roomWidth - BASEBOARD_THICKNESS * 0.5,
          BASEBOARD_HEIGHT * 0.5,
          roomDepth * 0.5,
        ],
        color: '#F0E9DC',
      },
    ];
    const joistCount = 8;
    for (let i = 0; i < joistCount; i++) {
      const posX = ((i + 0.5) / joistCount) * roomWidth;
      const posZ = ((i + 0.5) / joistCount) * roomDepth;
      plinthParts.push(
        {
          geometry: createRoundedBox(0.11, 0.09, 0.08, 0.014, 1),
          position: [posX, -0.104, roomDepth + WALL_THICKNESS + 0.026],
          color: '#966840',
        },
        {
          geometry: createRoundedBox(0.08, 0.09, 0.11, 0.014, 1),
          position: [roomWidth + WALL_THICKNESS + 0.026, -0.104, posZ],
          color: '#966840',
        },
      );
    }

    // 2. Always-visible 4 cutaway brick stubs -> 1 draw call!
    const brickStubs = mergeStaticGeometries([
      {
        geometry: new THREE.BoxGeometry(
          outerWidth,
          CUTAWAY_STUB_HEIGHT,
          BRICK_CORE_THICKNESS,
        ),
        position: [
          roomWidth * 0.5,
          CUTAWAY_STUB_HEIGHT * 0.5,
          -PLASTER_COAT_THICKNESS - BRICK_CORE_THICKNESS * 0.5,
        ],
      },
      {
        geometry: new THREE.BoxGeometry(
          BRICK_CORE_THICKNESS,
          CUTAWAY_STUB_HEIGHT,
          roomDepth,
        ),
        position: [
          -PLASTER_COAT_THICKNESS - BRICK_CORE_THICKNESS * 0.5,
          CUTAWAY_STUB_HEIGHT * 0.5,
          roomDepth * 0.5,
        ],
      },
      {
        geometry: new THREE.BoxGeometry(
          outerWidth,
          CUTAWAY_STUB_HEIGHT,
          BRICK_CORE_THICKNESS,
        ),
        position: [
          roomWidth * 0.5,
          CUTAWAY_STUB_HEIGHT * 0.5,
          roomDepth + PLASTER_COAT_THICKNESS + BRICK_CORE_THICKNESS * 0.5,
        ],
      },
      {
        geometry: new THREE.BoxGeometry(
          BRICK_CORE_THICKNESS,
          CUTAWAY_STUB_HEIGHT,
          roomDepth,
        ),
        position: [
          roomWidth + PLASTER_COAT_THICKNESS + BRICK_CORE_THICKNESS * 0.5,
          CUTAWAY_STUB_HEIGHT * 0.5,
          roomDepth * 0.5,
        ],
      },
    ]);

    // 3. Always-visible 4 cutaway plaster stubs -> 1 draw call!
    const plasterStubs = mergeStaticGeometries([
      {
        geometry: new THREE.BoxGeometry(
          roomWidth,
          CUTAWAY_STUB_HEIGHT,
          PLASTER_COAT_THICKNESS,
        ),
        position: [
          roomWidth * 0.5,
          CUTAWAY_STUB_HEIGHT * 0.5,
          -PLASTER_COAT_THICKNESS * 0.5,
        ],
      },
      {
        geometry: new THREE.BoxGeometry(
          PLASTER_COAT_THICKNESS,
          CUTAWAY_STUB_HEIGHT,
          roomDepth,
        ),
        position: [
          -PLASTER_COAT_THICKNESS * 0.5,
          CUTAWAY_STUB_HEIGHT * 0.5,
          roomDepth * 0.5,
        ],
      },
      {
        geometry: new THREE.BoxGeometry(
          roomWidth,
          CUTAWAY_STUB_HEIGHT,
          PLASTER_COAT_THICKNESS,
        ),
        position: [
          roomWidth * 0.5,
          CUTAWAY_STUB_HEIGHT * 0.5,
          roomDepth + PLASTER_COAT_THICKNESS * 0.5,
        ],
      },
      {
        geometry: new THREE.BoxGeometry(
          PLASTER_COAT_THICKNESS,
          CUTAWAY_STUB_HEIGHT,
          roomDepth,
        ),
        position: [
          roomWidth + PLASTER_COAT_THICKNESS * 0.5,
          CUTAWAY_STUB_HEIGHT * 0.5,
          roomDepth * 0.5,
        ],
      },
    ]);

    // 4. Upper North wall brick core (all 4 opening-surround blocks + brick reveals) -> 1 draw call!
    const northBrickParts: StaticGeometryPart[] = [];
    if (northPrimaryCutout) {
      northBrickParts.push(
        {
          geometry: new THREE.BoxGeometry(
            northPrimaryCutout.minAlong + WALL_THICKNESS,
            upperHeight,
            BRICK_CORE_THICKNESS,
          ),
          position: [
            (northPrimaryCutout.minAlong - WALL_THICKNESS) * 0.5,
            upperCenterY,
            -PLASTER_COAT_THICKNESS - BRICK_CORE_THICKNESS * 0.5,
          ],
        },
        {
          geometry: new THREE.BoxGeometry(
            roomWidth + WALL_THICKNESS - northPrimaryCutout.maxAlong,
            upperHeight,
            BRICK_CORE_THICKNESS,
          ),
          position: [
            northPrimaryCutout.maxAlong +
              (roomWidth + WALL_THICKNESS - northPrimaryCutout.maxAlong) * 0.5,
            upperCenterY,
            -PLASTER_COAT_THICKNESS - BRICK_CORE_THICKNESS * 0.5,
          ],
        },
        // Deep brick reveals lining left & right edges of opening
        {
          geometry: new THREE.BoxGeometry(
            0.022,
            northPrimaryCutout.height,
            WALL_THICKNESS,
          ),
          position: [
            northPrimaryCutout.minAlong + 0.01,
            northPrimaryCutout.centerY,
            -WALL_THICKNESS * 0.5,
          ],
        },
        {
          geometry: new THREE.BoxGeometry(
            0.022,
            northPrimaryCutout.height,
            WALL_THICKNESS,
          ),
          position: [
            northPrimaryCutout.maxAlong - 0.01,
            northPrimaryCutout.centerY,
            -WALL_THICKNESS * 0.5,
          ],
        },
      );
      if (northPrimaryCutout.minY > CUTAWAY_STUB_HEIGHT) {
        northBrickParts.push({
          geometry: new THREE.BoxGeometry(
            northPrimaryCutout.width,
            northPrimaryCutout.minY - CUTAWAY_STUB_HEIGHT,
            BRICK_CORE_THICKNESS,
          ),
          position: [
            northPrimaryCutout.centerAlong,
            (CUTAWAY_STUB_HEIGHT + northPrimaryCutout.minY) * 0.5,
            -PLASTER_COAT_THICKNESS - BRICK_CORE_THICKNESS * 0.5,
          ],
        });
      }
      if (wallHeight > northPrimaryCutout.maxY) {
        northBrickParts.push({
          geometry: new THREE.BoxGeometry(
            northPrimaryCutout.width,
            wallHeight - northPrimaryCutout.maxY,
            BRICK_CORE_THICKNESS,
          ),
          position: [
            northPrimaryCutout.centerAlong,
            (northPrimaryCutout.maxY + wallHeight) * 0.5,
            -PLASTER_COAT_THICKNESS - BRICK_CORE_THICKNESS * 0.5,
          ],
        });
      }
    } else {
      northBrickParts.push({
        geometry: new THREE.BoxGeometry(
          outerWidth,
          upperHeight,
          BRICK_CORE_THICKNESS,
        ),
        position: [
          roomWidth * 0.5,
          upperCenterY,
          -PLASTER_COAT_THICKNESS - BRICK_CORE_THICKNESS * 0.5,
        ],
      });
    }

    // 5. Upper West brick core + optional stepped parapet bricks -> 1 draw call!
    const westBrickParts: StaticGeometryPart[] = [
      {
        geometry: new THREE.BoxGeometry(
          BRICK_CORE_THICKNESS,
          upperHeight,
          roomDepth,
        ),
        position: [
          -PLASTER_COAT_THICKNESS - BRICK_CORE_THICKNESS * 0.5,
          upperCenterY,
          roomDepth * 0.5,
        ],
      },
    ];
    if (room.architectureStyle === 'attic_eaves') {
      const stepped: readonly [number, number][] = [
        [0.22, 0.38],
        [0.72, 0.3],
        [roomDepth - 0.38, 0.34],
      ];
      for (const [bz, len] of stepped) {
        westBrickParts.push({
          geometry: new THREE.BoxGeometry(WALL_THICKNESS + 0.01, 0.085, len),
          position: [-WALL_THICKNESS * 0.5, wallHeight + 0.045, bz],
        });
      }
    }

    // Assign shell lightmap uv1 onto merged cutaway plaster stubs by wall face position.
    const stubPos = plasterStubs.getAttribute('position');
    if (stubPos) {
      const stubUv1 = new Float32Array(stubPos.count * 2);
      for (let i = 0; i < stubPos.count; i++) {
        const wx = stubPos.getX(i);
        const wy = stubPos.getY(i);
        const wz = stubPos.getZ(i);
        const sv = wy / Math.max(0.01, wallHeight);
        let au: number;
        let av: number;
        if (wz <= 0.02) {
          [au, av] = mapSurfaceToShellAtlasUv('wall_north', wx / roomWidth, sv);
        } else if (wx <= 0.02) {
          [au, av] = mapSurfaceToShellAtlasUv('wall_west', wz / roomDepth, sv);
        } else if (wz >= roomDepth - 0.02) {
          [au, av] = mapSurfaceToShellAtlasUv('wall_south', wx / roomWidth, sv);
        } else {
          [au, av] = mapSurfaceToShellAtlasUv('wall_east', wz / roomDepth, sv);
        }
        stubUv1[i * 2] = au;
        stubUv1[i * 2 + 1] = av;
      }
      plasterStubs.setAttribute('uv1', new THREE.BufferAttribute(stubUv1, 2));
    }

    const northPlaster =
      northOpenings.length > 0
        ? createHoledPlasterGeometry(
            roomWidth,
            CUTAWAY_STUB_HEIGHT,
            wallHeight,
            northOpenings,
          )
        : new THREE.BoxGeometry(roomWidth, upperHeight, PLASTER_COAT_THICKNESS);
    applyWallWorldShellLightmapUv1(
      northPlaster,
      'wall_north',
      roomWidth,
      roomDepth,
      wallHeight,
      northOpenings.length > 0
        ? [0, 0, 0]
        : [roomWidth * 0.5, upperCenterY, -PLASTER_COAT_THICKNESS * 0.5],
    );

    const floorGeometry = new THREE.PlaneGeometry(roomWidth, roomDepth);
    applyPlaneShellLightmapUv1(floorGeometry, 'floor');

    const westPlaster = new THREE.BoxGeometry(
      PLASTER_COAT_THICKNESS,
      upperHeight,
      roomDepth,
    );
    applyWallWorldShellLightmapUv1(
      westPlaster,
      'wall_west',
      roomWidth,
      roomDepth,
      wallHeight,
      [-PLASTER_COAT_THICKNESS * 0.5, upperCenterY, roomDepth * 0.5],
    );

    const southPlaster = new THREE.BoxGeometry(
      roomWidth,
      upperHeight,
      PLASTER_COAT_THICKNESS,
    );
    applyWallWorldShellLightmapUv1(
      southPlaster,
      'wall_south',
      roomWidth,
      roomDepth,
      wallHeight,
      [roomWidth * 0.5, upperCenterY, roomDepth + PLASTER_COAT_THICKNESS * 0.5],
    );

    const eastPlaster = new THREE.BoxGeometry(
      PLASTER_COAT_THICKNESS,
      upperHeight,
      roomDepth,
    );
    applyWallWorldShellLightmapUv1(
      eastPlaster,
      'wall_east',
      roomWidth,
      roomDepth,
      wallHeight,
      [roomWidth + PLASTER_COAT_THICKNESS * 0.5, upperCenterY, roomDepth * 0.5],
    );

    return {
      plinthAndTrim: mergeColoredGeometries(plinthParts),
      brickStubs,
      plasterStubs,
      northBrick: mergeStaticGeometries(northBrickParts),
      westBrick: mergeStaticGeometries(westBrickParts),
      northPlaster,
      northPlasterIsHoled: northOpenings.length > 0,
      floorGeometry,
      westPlaster,
      southPlaster,
      eastPlaster,
    };
  }, [
    roomWidth,
    roomDepth,
    outerWidth,
    outerDepth,
    wallHeight,
    upperHeight,
    upperCenterY,
    northPrimaryCutout,
    northOpenings,
    room.architectureStyle,
  ]);

  useEffect(() => {
    return () => {
      batchedShell.plinthAndTrim.dispose();
      batchedShell.brickStubs.dispose();
      batchedShell.plasterStubs.dispose();
      batchedShell.northBrick.dispose();
      batchedShell.westBrick.dispose();
      batchedShell.northPlaster.dispose();
      batchedShell.floorGeometry.dispose();
      batchedShell.westPlaster.dispose();
      batchedShell.southPlaster.dispose();
      batchedShell.eastPlaster.dispose();
    };
  }, [batchedShell]);

  const isNorthWindowBoarded = entities.some((e) => {
    if (e.mountType !== 'wall_north') {
      return false;
    }
    const item = Object.prototype.hasOwnProperty.call(catalog, e.catalogItemId)
      ? catalog[e.catalogItemId]
      : undefined;
    return item?.category === 'broken_fixture';
  });

  return (
    <group name="room-shell">
      {/* Grounded radial studio shadow beneath the floating wooden plinth */}
      <mesh
        position={[roomWidth * 0.5, -PLINTH_DEPTH - 0.07, roomDepth * 0.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        raycast={() => null}
      >
        <planeGeometry args={[outerWidth + 2.0, outerDepth + 2.0]} />
        <meshBasicMaterial
          map={plinthShadowTexture}
          transparent
          opacity={mood === 'rainy_night' ? 0.58 : 0.84}
          depthWrite={false}
        />
      </mesh>

      {/* Batched Wooden Plinth + Rim + 16 Floor Joists + 4 Baseboards (1 draw call!) */}
      <mesh
        geometry={batchedShell.plinthAndTrim}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial vertexColors roughness={0.78} />
      </mesh>

      {/* Batched Cutaway Stubs (all 4 walls: 2 draw calls total, sharing wall PBR materials!) */}
      <mesh
        geometry={batchedShell.brickStubs}
        material={sharedWallMaterials.brick}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={batchedShell.plasterStubs}
        material={sharedWallMaterials.plaster}
        receiveShadow
      />

      {/* Herringbone Oak Parquet Floor Plane at exact y = 0.0 with Cycles baked AO + 3-mood lightmap */}
      <mesh
        name="surface-floor"
        geometry={batchedShell.floorGeometry}
        position={[roomWidth * 0.5, 0, roomDepth * 0.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          map={parquetPbr.map}
          bumpMap={parquetPbr.bumpMap}
          bumpScale={0.016}
          roughnessMap={parquetPbr.roughnessMap}
          roughness={1}
          metalness={0.04}
          aoMap={shellLightmaps.aoMap}
          aoMapIntensity={lmIntensities.aoMapIntensity}
          lightMap={shellLightmaps.lightMap}
          lightMapIntensity={lmIntensities.lightMapIntensity}
        />
      </mesh>

      {/* --- NORTH WALL (z = 0, inward normal +Z) --- */}
      <group name="wall-north" visible={visibleWalls.wall_north}>
        <mesh
          geometry={batchedShell.northBrick}
          material={sharedWallMaterials.brick}
          castShadow
          receiveShadow
        />

        <mesh
          geometry={batchedShell.northPlaster}
          position={
            batchedShell.northPlasterIsHoled
              ? [0, 0, 0]
              : [roomWidth * 0.5, upperCenterY, -PLASTER_COAT_THICKNESS * 0.5]
          }
          material={sharedWallMaterials.plaster}
          receiveShadow
        />

        {northWindow && (
          <>
            <ArchedRecessedWindow
              opening={northWindow}
              roomWidth={roomWidth}
              roomDepth={roomDepth}
              mood={mood}
              isUnboarded={!isNorthWindowBoarded}
              sunbeamTexture={sunbeamTexture}
              floorGlowTexture={floorGlowTexture}
            />
            <SheerWindowCurtains
              opening={northWindow}
              isUnboarded={!isNorthWindowBoarded}
              mood={mood}
              visible={visibleWalls.wall_north}
            />
          </>
        )}

        <FairyLightsStrand
          roomWidth={roomWidth}
          wallHeight={wallHeight}
          mood={mood}
          visible={visibleWalls.wall_north}
        />
      </group>

      {/* --- BESPOKE PER-ROOM ROOF ARCHITECTURE --- */}
      {room.architectureStyle === 'sunroom_conservatory' ? (
        <SunroomConservatoryRoof
          roomWidth={roomWidth}
          roomDepth={roomDepth}
          wallHeight={wallHeight}
          mood={mood}
          visibleNorth={visibleWalls.wall_north}
          visibleWest={visibleWalls.wall_west}
        />
      ) : (
        <AtticRoofOverhang
          roomWidth={roomWidth}
          wallHeight={wallHeight}
          mood={mood}
          visible={visibleWalls.wall_north}
        />
      )}

      {/* --- WEST WALL (x = 0, inward normal +X) --- */}
      <group name="wall-west" visible={visibleWalls.wall_west}>
        <mesh
          geometry={batchedShell.westBrick}
          material={sharedWallMaterials.brick}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={batchedShell.westPlaster}
          position={[
            -PLASTER_COAT_THICKNESS * 0.5,
            upperCenterY,
            roomDepth * 0.5,
          ]}
          material={sharedWallMaterials.plaster}
          receiveShadow
        />
      </group>

      {/* Creeping exterior ivy draping over the top-left West/North brick corner */}
      <ExteriorCornerIvy
        wallHeight={wallHeight}
        visible={visibleWalls.wall_west && visibleWalls.wall_north}
      />

      {/* --- SOUTH WALL (z = roomDepth, inward normal -Z) --- */}
      <group name="wall-south" visible={visibleWalls.wall_south}>
        <mesh
          position={[
            roomWidth * 0.5,
            upperCenterY,
            roomDepth + PLASTER_COAT_THICKNESS + BRICK_CORE_THICKNESS * 0.5,
          ]}
          material={sharedWallMaterials.brick}
          castShadow
          receiveShadow
        >
          <boxGeometry
            args={[outerWidth, upperHeight, BRICK_CORE_THICKNESS]}
          />
        </mesh>
        <mesh
          geometry={batchedShell.southPlaster}
          position={[
            roomWidth * 0.5,
            upperCenterY,
            roomDepth + PLASTER_COAT_THICKNESS * 0.5,
          ]}
          material={sharedWallMaterials.plaster}
          receiveShadow
        />
      </group>

      {/* --- EAST WALL (x = roomWidth, inward normal -X) --- */}
      <group name="wall-east" visible={visibleWalls.wall_east}>
        <mesh
          position={[
            roomWidth + PLASTER_COAT_THICKNESS + BRICK_CORE_THICKNESS * 0.5,
            upperCenterY,
            roomDepth * 0.5,
          ]}
          material={sharedWallMaterials.brick}
          castShadow
          receiveShadow
        >
          <boxGeometry
            args={[BRICK_CORE_THICKNESS, upperHeight, roomDepth]}
          />
        </mesh>
        <mesh
          geometry={batchedShell.eastPlaster}
          position={[
            roomWidth + PLASTER_COAT_THICKNESS * 0.5,
            upperCenterY,
            roomDepth * 0.5,
          ]}
          material={sharedWallMaterials.plaster}
          receiveShadow
        />
      </group>
    </group>
  );
});
