import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createRoundedBox,
  mergeColoredGeometries,
  mergeStaticGeometries,
} from '../../src/renderer/geometryBatch';

describe('Renderer geometry batching utilities', () => {
  it('merges multi-color rounded furniture parts into a single vertex-colored BufferGeometry with normals and UVs', () => {
    const merged = mergeColoredGeometries([
      {
        geometry: createRoundedBox(1.0, 0.2, 0.8, 0.04, 2),
        position: [0, 0.2, 0],
        color: '#D9A441',
      },
      {
        geometry: new THREE.CylinderGeometry(0.03, 0.02, 0.2, 8),
        position: [-0.35, 0.1, -0.25],
        color: '#7A5434',
      },
      {
        geometry: new THREE.SphereGeometry(0.12, 10, 8),
        position: [0.1, 0.35, 0],
        scale: [1.1, 0.8, 1.0],
        color: '#F5EDE2',
      },
    ]);

    const pos = merged.getAttribute('position');
    const normal = merged.getAttribute('normal');
    const uv = merged.getAttribute('uv');
    const color = merged.getAttribute('color');

    expect(pos).toBeDefined();
    expect(normal).toBeDefined();
    expect(uv).toBeDefined();
    expect(color).toBeDefined();
    expect(pos.count).toBeGreaterThan(100);
    expect(color.count).toBe(pos.count);

    // Every triangle vertex count must remain mobile-friendly (well below 40k room budget).
    const triCount = pos.count / 3;
    expect(triCount).toBeLessThan(2000);

    // Verify linear color values are strictly in [0, 1] and non-zero.
    let nonZero = 0;
    for (let i = 0; i < color.count; i++) {
      const r = color.getX(i);
      const g = color.getY(i);
      const b = color.getZ(i);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
      if (r + g + b > 0) {
        nonZero++;
      }
    }
    expect(nonZero).toBe(color.count);

    merged.dispose();
  });

  it('merges static single-material architectural blocks into one clean BufferGeometry', () => {
    const merged = mergeStaticGeometries([
      {
        geometry: new THREE.BoxGeometry(1.5, 2.6, 0.14),
        position: [0.75, 1.4, -0.08],
      },
      {
        geometry: new THREE.BoxGeometry(1.2, 2.6, 0.14),
        position: [3.4, 1.4, -0.08],
      },
    ]);

    const pos = merged.getAttribute('position');
    expect(pos).toBeDefined();
    // 2 boxes * 12 triangles * 3 vertices = 72 vertices
    expect(pos.count).toBe(72);
    merged.dispose();
  });
});
