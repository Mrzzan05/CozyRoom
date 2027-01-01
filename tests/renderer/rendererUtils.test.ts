import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BASE_CATALOG, BASE_CATALOG_ITEMS, ROOM_01_ATTIC_NOOK } from '../../src/content';
import { RoomDefinitionSchema, type SurfaceId } from '../../src/core';
import {
  computeFoliageBreezeSwayX,
  computeFoliageBreezeSwayZ,
  computeNormalizedModelTransform,
  getLightingModelEmissiveIntensity,
  resolveAssetUrl,
  shouldModelCastShadow,
  stepVinylPlatterRotationY,
  VINYL_PLATTER_SPIN_RAD_PER_SEC,
} from '../../src/renderer/ModelAssetMesh';
import {
  createRoundedBox,
  mergeColoredGeometries,
  mergeStaticGeometries,
} from '../../src/renderer/geometryBatch';
import {
  surfaceUvToWorldPoint,
  worldPointToSurfaceUv,
} from '../../src/renderer/surfaceCoords';
import {
  getRoomWallOpenings,
  getRoomWindowOpenings,
} from '../../src/renderer/windowLayout';

describe('Renderer utilities (surfaceCoords, windowLayout, geometryBatch, ModelAssetMesh)', () => {
  it('round-trips surfaceUvToWorldPoint and worldPointToSurfaceUv accurately across all 5 surfaces and clamps out-of-bounds points', () => {
    const surfaces: readonly SurfaceId[] = [
      'floor',
      'wall_north',
      'wall_south',
      'wall_west',
      'wall_east',
    ];

    for (const surfaceId of surfaces) {
      const world = surfaceUvToWorldPoint(
        surfaceId,
        0.35,
        0.62,
        ROOM_01_ATTIC_NOOK,
        0.02,
      );
      const back = worldPointToSurfaceUv(
        surfaceId,
        { x: world[0], y: world[1], z: world[2] },
        ROOM_01_ATTIC_NOOK,
      );
      expect(back.u).toBeCloseTo(0.35, 6);
      expect(back.v).toBeCloseTo(0.62, 6);
    }

    // Out-of-bounds world points clamp strictly to [0, 1].
    expect(
      worldPointToSurfaceUv('floor', { x: -2, y: 0, z: 99 }, ROOM_01_ATTIC_NOOK),
    ).toEqual({ u: 0, v: 1 });
    expect(
      worldPointToSurfaceUv(
        'wall_west',
        { x: 0, y: -1, z: 10 },
        ROOM_01_ATTIC_NOOK,
      ),
    ).toEqual({ u: 1, v: 0 });
  });

  it('falls back to inferring window openings from wall broken_fixture entities when wallOpenings is empty', () => {
    const legacyRoom = RoomDefinitionSchema.parse({
      ...ROOM_01_ATTIC_NOOK,
      id: 'room_legacy_openings',
      wallOpenings: [],
    });

    const inferredAll = getRoomWallOpenings(legacyRoom, BASE_CATALOG);
    const inferredWindows = getRoomWindowOpenings(legacyRoom, BASE_CATALOG);
    expect(inferredAll).toHaveLength(1);
    expect(inferredWindows).toHaveLength(1);
    expect(inferredWindows[0]).toMatchObject({
      wallId: 'wall_north',
      kind: 'window',
      minAlong: 7 * 0.25,
      width: 4 * 0.25,
      minY: 1.1,
      height: 1.0,
    });
  });

  it('handles empty geometry arrays, clamps tiny rounded box radii, and disposes all geometries if a merge throws midway', () => {
    const emptyStatic = mergeStaticGeometries([]);
    expect(emptyStatic.getAttribute('position')).toBeUndefined();
    emptyStatic.dispose();

    const emptyColored = mergeColoredGeometries([]);
    expect(emptyColored.getAttribute('position')).toBeUndefined();
    emptyColored.dispose();

    const tinyRounded = createRoundedBox(0.01, 0.01, 0.01, 0.5, 1);
    expect(tinyRounded.getAttribute('position').count).toBeGreaterThan(0);
    tinyRounded.dispose();

    // Exception-safe disposal: if part 0 throws during transform, remaining part 1 MUST still be disposed!
    const badGeom = new THREE.BoxGeometry(1, 1, 1);
    vi.spyOn(badGeom, 'clone').mockImplementation(() => {
      throw new Error('simulated transform failure');
    });
    const badDispose = vi.spyOn(badGeom, 'dispose');
    // Force non-indexed path so clone() is invoked
    badGeom.setIndex(null);

    const untouchedGeom = new THREE.BoxGeometry(1, 1, 1);
    const untouchedDispose = vi.spyOn(untouchedGeom, 'dispose');

    expect(() =>
      mergeStaticGeometries([
        { geometry: badGeom },
        { geometry: untouchedGeom },
      ]),
    ).toThrow(/simulated transform failure/i);

    expect(untouchedDispose).toHaveBeenCalledTimes(1);
    // Clean up badGeom in case clone threw before dispose inside transformPartGeometry
    if (badDispose.mock.calls.length === 0) {
      badGeom.dispose();
    }
  });

  it('resolves asset URLs cleanly across root, relative, and subpath bases', () => {
    expect(resolveAssetUrl('models/armchair.glb', '/')).toBe(
      '/models/armchair.glb',
    );
    expect(resolveAssetUrl('./models/armchair.glb', '/')).toBe(
      '/models/armchair.glb',
    );
    expect(resolveAssetUrl('/models/armchair.glb', './')).toBe(
      './models/armchair.glb',
    );
    expect(resolveAssetUrl('draco/', '/cozy-room')).toBe('/cozy-room/draco/');
    expect(resolveAssetUrl('https://cdn.example.com/a.glb', '/')).toBe(
      'https://cdn.example.com/a.glb',
    );
  });

  it('normalizes GLTF transforms for empty scenes, nested child meshes, floor bases, and wall mounts', () => {
    const footprint = { width: 3, depth: 3, heightMeters: 0.85 };

    // 1. Empty Group must NOT produce Infinity or NaN!
    const emptyGroup = new THREE.Group();
    const emptyTransform = computeNormalizedModelTransform(
      emptyGroup,
      { footprint },
      'floor',
      0.25,
    );
    expect(emptyTransform).toEqual({ scale: 1, position: [0, 0, 0] });

    // 2. Nested child translated off-origin must update world matrices and sit flush at y = 0.
    const root = new THREE.Group();
    const child = new THREE.Group();
    child.position.set(10, 5, -4);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    child.add(mesh);
    root.add(child);

    const floorNorm = computeNormalizedModelTransform(
      root,
      { footprint },
      'floor',
      0.25,
    );
    // Target box is 0.75 x 0.85 x 0.75 -> uniformScale = 0.75 / 2 = 0.375
    expect(floorNorm.scale).toBeCloseTo(0.375, 6);
    // World box is x:[9..11], y:[4..6], z:[-5..-3]; after scaling & offset, base minY = 4*0.375 + offsetY === 0!
    expect(4 * floorNorm.scale + floorNorm.position[1]).toBeCloseTo(0, 6);
    expect(10 * floorNorm.scale + floorNorm.position[0]).toBeCloseTo(0, 6);
    expect(-4 * floorNorm.scale + floorNorm.position[2]).toBeCloseTo(0, 6);

    // 3. Wall mount aligns back face (minZ) to z = 0 and centers Y.
    const wallNorm = computeNormalizedModelTransform(
      root,
      { footprint: { width: 2, depth: 1, heightMeters: 0.5 } },
      'wall_north',
      0.25,
    );
    expect(-5 * wallNorm.scale + wallNorm.position[2]).toBeCloseTo(0, 6);
    expect(5 * wallNorm.scale + wallNorm.position[1]).toBeCloseTo(0, 6);

    mesh.geometry.dispose();
  });

  it('verifies every catalog modelUrl points to a valid Draco-compressed glTF 2.0 .glb binary with <= 2 draw-call primitives', () => {
    const withModels = BASE_CATALOG_ITEMS.filter(
      (item) => item.visual.modelUrl !== undefined,
    );
    expect(withModels.length).toBeGreaterThanOrEqual(3);

    for (const item of withModels) {
      const rel = item.visual.modelUrl!.replace(/^\.?\//, '');
      const absPath = resolve(process.cwd(), 'public', rel);
      const buf = readFileSync(absPath);

      // glTF 2.0 binary header: magic "glTF", version 2, JSON chunk 0x4E4F534A
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(buf.readUInt32LE(4)).toBe(2);
      const jsonChunkLen = buf.readUInt32LE(12);
      expect(buf.readUInt32LE(16)).toBe(0x4e4f534a);
      const gltfJson = JSON.parse(
        buf.subarray(20, 20 + jsonChunkLen).toString('utf8'),
      ) as {
        extensionsUsed?: string[];
        meshes?: Array<{ primitives?: unknown[] }>;
      };

      // AGENTS.md budget: Draco-compressed .glb only, compact file size, <= 2 primitives (draw calls)!
      expect(gltfJson.extensionsUsed).toContain('KHR_draco_mesh_compression');
      expect(buf.byteLength).toBeLessThan(100 * 1024);
      const totalPrimitives = (gltfJson.meshes ?? []).reduce(
        (sum, m) => sum + (m.primitives?.length ?? 0),
        0,
      );
      expect(totalPrimitives).toBeGreaterThan(0);
      expect(totalPrimitives).toBeLessThanOrEqual(2);
    }
  });

  it('keeps WASM-only offline Draco decoders and excludes dev docs from public/', () => {
    expect(existsSync(resolve(process.cwd(), 'public/draco/draco_decoder.wasm'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'public/draco/draco_wasm_wrapper.js'))).toBe(true);
    // 512 KB asm.js fallback is unused on WebAssembly-capable Android WebView (API 26+).
    expect(existsSync(resolve(process.cwd(), 'public/draco/draco_decoder.js'))).toBe(false);
    // Developer documentation lives in docs/MODELS.md, never shipped inside dist/ or APK.
    expect(existsSync(resolve(process.cwd(), 'public/models/README.md'))).toBe(false);
    expect(existsSync(resolve(process.cwd(), 'docs/MODELS.md'))).toBe(true);
  });

  it('scales lighting GLB emissive intensity monotonically from morning -> golden_hour -> rainy_night', () => {
    const morning = getLightingModelEmissiveIntensity('morning');
    const golden = getLightingModelEmissiveIntensity('golden_hour');
    const night = getLightingModelEmissiveIntensity('rainy_night');
    expect(morning).toBeGreaterThan(0);
    expect(golden).toBeGreaterThan(morning);
    expect(night).toBeGreaterThan(golden);
  });

  it('keeps botanical foliage breeze sway gentle, bounded, and non-zero across time', () => {
    let maxAbsX = 0;
    let maxAbsZ = 0;
    for (let s = 0; s <= 120; s++) {
      const t = s * 0.25;
      const rx = computeFoliageBreezeSwayX(t);
      const rz = computeFoliageBreezeSwayZ(t);
      expect(Number.isFinite(rx)).toBe(true);
      expect(Number.isFinite(rz)).toBe(true);
      maxAbsX = Math.max(maxAbsX, Math.abs(rx));
      maxAbsZ = Math.max(maxAbsZ, Math.abs(rz));
    }
    expect(maxAbsX).toBeGreaterThan(0.008);
    expect(maxAbsX).toBeLessThan(0.025);
    expect(maxAbsZ).toBeGreaterThan(0.006);
    expect(maxAbsZ).toBeLessThan(0.025);
  });

  it('steps turntable platter rotation clockwise with clamped frame delta and wrap-around', () => {
    const step1 = stepVinylPlatterRotationY(0, 0.02);
    expect(step1).toBeCloseTo(-0.02 * VINYL_PLATTER_SPIN_RAD_PER_SEC, 6);
    // Clamps large tab-resume deltas to 50ms
    const clamped = stepVinylPlatterRotationY(0, 2.5);
    expect(clamped).toBeCloseTo(-0.05 * VINYL_PLATTER_SPIN_RAD_PER_SEC, 6);
    // Wraps cleanly past -2*PI so float precision stays crisp during long sessions
    const wrapped = stepVinylPlatterRotationY(-Math.PI * 2 + 0.01, 0.05);
    expect(wrapped).toBeGreaterThan(-Math.PI * 2);
    expect(wrapped).toBeLessThan(0);
  });

  it('keeps directional shadow casting on major furniture/boxes while skipping redundant passes on rugs, wall art, trash, and 1x1 tabletop filler', () => {
    expect(shouldModelCastShadow(BASE_CATALOG['desk_oak']!, false)).toBe(true);
    expect(shouldModelCastShadow(BASE_CATALOG['armchair_mustard']!, false)).toBe(true);
    expect(shouldModelCastShadow(BASE_CATALOG['box_decor_small']!, false)).toBe(true);
    expect(shouldModelCastShadow(BASE_CATALOG['vinyl_player_retro']!, false)).toBe(true);
    expect(shouldModelCastShadow(BASE_CATALOG['desk_oak']!, true)).toBe(false);

    expect(shouldModelCastShadow(BASE_CATALOG['rug_woven_warm']!, false)).toBe(false);
    expect(shouldModelCastShadow(BASE_CATALOG['frame_art_large']!, false)).toBe(false);
    expect(shouldModelCastShadow(BASE_CATALOG['trash_soda_cans']!, false)).toBe(false);
    expect(shouldModelCastShadow(BASE_CATALOG['mug_ceramic']!, false)).toBe(false);
    expect(shouldModelCastShadow(BASE_CATALOG['plant_pothos_small']!, false)).toBe(false);
  });
});
