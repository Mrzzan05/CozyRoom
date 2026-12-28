import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CC0_AUDIO_SAMPLE_BANK } from '../../src/platform/audio';
import { MAX_LIVE_ANALYTIC_LIGHTS } from '../../src/renderer/LightingRig';
import { computeInspectCameraFraming } from '../../src/renderer/cameraRig';
import {
  QUALITY_TIER_CONFIGS,
  getQualityTierConfig,
  parseQualityTier,
} from '../../src/renderer/qualityPresets';
import {
  SHELL_LM_PAD,
  applyPlaneShellLightmapUv1,
  applyWallWorldShellLightmapUv1,
  getShellLightmapIntensities,
  mapSurfaceToShellAtlasUv,
} from '../../src/renderer/shellLightmaps';

describe('Phase 2 Golden Slice — Lightmaps, 3-Light Cap, Quality Tiers, Inspect Camera & CC0 Audio Assets', () => {
  it('bundles all 4 Cycles-baked Room 01 WebP lightmap & AO atlases under compact size caps', () => {
    const names = [
      'room_01_attic_nook_ao.webp',
      'room_01_attic_nook_morning.webp',
      'room_01_attic_nook_golden_hour.webp',
      'room_01_attic_nook_rainy_night.webp',
    ];

    for (const file of names) {
      const fullPath = resolve(process.cwd(), 'public/textures/lightmaps', file);
      expect(existsSync(fullPath)).toBe(true);
      const buf = readFileSync(fullPath);
      // RIFF....WEBP binary header
      expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
      // Silky denoised 512x512 lightmap WebP must remain super compact (< 32 KB each)
      expect(buf.byteLength).toBeGreaterThan(1024);
      expect(buf.byteLength).toBeLessThan(32 * 1024);
    }
  });

  it('maps floor, wall_north, wall_west, and wall_south/east cleanly into non-overlapping padded quadrants', () => {
    const [fMinU, fMinV] = mapSurfaceToShellAtlasUv('floor', 0, 0);
    const [fMaxU, fMaxV] = mapSurfaceToShellAtlasUv('floor', 1, 1);
    expect(fMinU).toBeCloseTo(SHELL_LM_PAD, 6);
    expect(fMaxU).toBeCloseTo(0.5 - SHELL_LM_PAD, 6);
    expect(fMinV).toBeCloseTo(SHELL_LM_PAD, 6);
    expect(fMaxV).toBeCloseTo(0.5 - SHELL_LM_PAD, 6);

    const [nMinU, nMinV] = mapSurfaceToShellAtlasUv('wall_north', 0, 0);
    const [nMaxU, nMaxV] = mapSurfaceToShellAtlasUv('wall_north', 1, 1);
    expect(nMinU).toBeGreaterThan(0.5);
    expect(nMaxU).toBeLessThan(1.0);
    expect(nMinV).toBeGreaterThan(0);
    expect(nMaxV).toBeLessThan(0.5);

    const [wMinU, wMinV] = mapSurfaceToShellAtlasUv('wall_west', 0, 0);
    const [wMaxU, wMaxV] = mapSurfaceToShellAtlasUv('wall_west', 1, 1);
    expect(wMinU).toBeGreaterThan(0);
    expect(wMaxU).toBeLessThan(0.5);
    expect(wMinV).toBeGreaterThan(0.5);
    expect(wMaxV).toBeLessThan(1.0);

    // Plane UV1 projection for wall_west mirrors horizontal so player paint matches baked wall lightmap
    const plane = new THREE.PlaneGeometry(4, 2.7);
    applyPlaneShellLightmapUv1(plane, 'wall_west', {
      u0: 0,
      v0: 0.035,
      u1: 1,
      v1: 1,
    });
    const uv1 = plane.getAttribute('uv1');
    expect(uv1).toBeDefined();
    expect(uv1.count).toBe(4);
    // Top-left vertex of PlaneGeometry has uv=(0,1); mirrored on wall_west -> su=1 (South end)
    expect(uv1.getX(0)).toBeCloseTo(0.5 - SHELL_LM_PAD, 5);
    expect(uv1.getY(0)).toBeCloseTo(1.0 - SHELL_LM_PAD, 5);
    plane.dispose();

    // World-space wall projection matches the same quadrant bounds
    const box = new THREE.BoxGeometry(4, 2.64, 0.014);
    applyWallWorldShellLightmapUv1(box, 'wall_north', 4, 4, 2.8, [2, 1.48, 0]);
    const boxUv1 = box.getAttribute('uv1');
    expect(boxUv1).toBeDefined();
    for (let i = 0; i < boxUv1.count; i++) {
      expect(boxUv1.getX(i)).toBeGreaterThanOrEqual(0.5 + SHELL_LM_PAD - 1e-5);
      expect(boxUv1.getX(i)).toBeLessThanOrEqual(1.0 - SHELL_LM_PAD + 1e-5);
    }
    box.dispose();

    const morningLm = getShellLightmapIntensities('morning', 1);
    const boardedLm = getShellLightmapIntensities('morning', 0);
    expect(morningLm.lightMapIntensity).toBeGreaterThan(boardedLm.lightMapIntensity);
  });

  it('strictly enforces <= 3 live analytic Three.js lights in LightingRig.tsx', () => {
    expect(MAX_LIVE_ANALYTIC_LIGHTS).toBe(3);
    const source = readFileSync(
      resolve(process.cwd(), 'src/renderer/LightingRig.tsx'),
      'utf8',
    );
    const liveLights = source.match(
      /<(?:hemisphereLight|directionalLight|pointLight|spotLight|ambientLight)\b/g,
    );
    expect(liveLights).not.toBeNull();
    expect(liveLights!.length).toBeLessThanOrEqual(3);
  });

  it('orders configurable Quality Tiers monotonically from low -> medium -> high with safe fallback parsing', () => {
    expect(parseQualityTier('low')).toBe('low');
    expect(parseQualityTier('medium')).toBe('medium');
    expect(parseQualityTier('high')).toBe('high');
    expect(parseQualityTier('ultra')).toBe('medium');
    expect(parseQualityTier(null)).toBe('medium');

    const low = getQualityTierConfig('low');
    const med = getQualityTierConfig('medium');
    const high = getQualityTierConfig('high');

    expect(low.dpr[1]).toBeLessThanOrEqual(med.dpr[1]);
    expect(med.dpr[1]).toBeLessThanOrEqual(high.dpr[1]);
    expect(low.shadowMapSize).toBe(512);
    expect(med.shadowMapSize).toBe(1024);
    expect(low.dustMoteCount).toBeLessThan(med.dustMoteCount);
    expect(med.dustMoteCount).toBeLessThan(high.dustMoteCount);
    expect(low.idleFps).toBeLessThan(med.idleFps);
    expect(med.idleFps).toBeLessThan(high.idleFps);
    expect(Object.keys(QUALITY_TIER_CONFIGS)).toEqual(['low', 'medium', 'high']);
  });

  it('computes clean close-up Hero Inspect camera framing on 360x800 portrait and landscape', () => {
    // Tabletop vinyl_player_retro sitting on desk_oak at y=0.75m
    const portrait = computeInspectCameraFraming(
      1.1,
      0.75,
      0.38,
      0.5,
      0.22,
      0.5,
      0,
      360,
      800,
      43,
    );
    const landscape = computeInspectCameraFraming(
      1.1,
      0.75,
      0.38,
      0.5,
      0.22,
      0.5,
      0,
      800,
      360,
      35,
    );

    const distP = Math.hypot(
      portrait.position[0] - portrait.target[0],
      portrait.position[1] - portrait.target[1],
      portrait.position[2] - portrait.target[2],
    );
    const distL = Math.hypot(
      landscape.position[0] - landscape.target[0],
      landscape.position[1] - landscape.target[1],
      landscape.position[2] - landscape.target[2],
    );

    expect(distP).toBeGreaterThanOrEqual(portrait.minDistance);
    expect(distP).toBeLessThanOrEqual(portrait.maxDistance);
    expect(distL).toBeGreaterThanOrEqual(landscape.minDistance);
    expect(distL).toBeLessThanOrEqual(landscape.maxDistance);
    // Camera faces front (+Z side for rotationDeg=0) and looks slightly down at target
    expect(portrait.position[2]).toBeGreaterThan(portrait.target[2]);
    expect(portrait.position[1]).toBeGreaterThan(portrait.target[1]);
  });

  it('verifies every curated CC0 audio file in CC0_AUDIO_SAMPLE_BANK exists as a valid OggS binary in public/audio/', () => {
    const uniqueFiles = new Set<string>();
    for (const list of Object.values(CC0_AUDIO_SAMPLE_BANK)) {
      for (const f of list) {
        uniqueFiles.add(f);
      }
    }
    expect(uniqueFiles.size).toBeGreaterThanOrEqual(24);

    let totalBytes = 0;
    for (const filename of uniqueFiles) {
      const fullPath = resolve(process.cwd(), 'public/audio', filename);
      expect(existsSync(fullPath)).toBe(true);
      const buf = readFileSync(fullPath);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('OggS');
      totalBytes += buf.byteLength;
    }
    // Keep total offline bundled CC0 audio footprint lean (< 600 KB) for fast Android APK install
    expect(totalBytes).toBeLessThan(600 * 1024);
  });
});
