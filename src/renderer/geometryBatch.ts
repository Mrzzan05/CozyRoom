import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface StaticGeometryPart {
  readonly geometry: THREE.BufferGeometry;
  readonly position?: readonly [number, number, number];
  readonly rotation?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
}

export interface ColoredGeometryPart extends StaticGeometryPart {
  readonly color: string;
}

const scratchPos = new THREE.Vector3();
const scratchEuler = new THREE.Euler();
const scratchQuat = new THREE.Quaternion();
const scratchScale = new THREE.Vector3();
const scratchMatrix = new THREE.Matrix4();
const scratchColor = new THREE.Color();

function transformPartGeometry(part: StaticGeometryPart): THREE.BufferGeometry {
  const source = part.geometry;
  const nonIndexed = source.index ? source.toNonIndexed() : source.clone();
  source.dispose();

  const p = part.position;
  const r = part.rotation;
  const s = part.scale;
  if (p || r || s) {
    scratchPos.set(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0);
    scratchEuler.set(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0, 'XYZ');
    scratchQuat.setFromEuler(scratchEuler);
    scratchScale.set(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1);
    scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
    nonIndexed.applyMatrix4(scratchMatrix);
  }

  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }

  // Ensure uniform attribute set across every primitive before merging.
  const posAttr = nonIndexed.getAttribute('position');
  if (posAttr && !nonIndexed.getAttribute('uv')) {
    nonIndexed.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2),
    );
  }
  for (const attrName of Object.keys(nonIndexed.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      nonIndexed.deleteAttribute(attrName);
    }
  }

  return nonIndexed;
}

/**
 * Merges multiple transformed primitives into a single BufferGeometry sharing one
 * material (e.g., textured brick cores or trim), disposing all temporary input
 * geometries deterministically even if an error is thrown mid-loop.
 */
export function mergeStaticGeometries(
  parts: readonly StaticGeometryPart[],
): THREE.BufferGeometry {
  if (parts.length === 0) {
    return new THREE.BufferGeometry();
  }

  const prepared: THREE.BufferGeometry[] = [];
  let consumedCount = 0;
  try {
    for (const part of parts) {
      consumedCount++;
      prepared.push(transformPartGeometry(part));
    }
    const merged = mergeGeometries(prepared, false);
    if (!merged) {
      throw new Error('Failed to merge static geometries.');
    }
    merged.computeBoundingSphere();
    return merged;
  } finally {
    for (let i = consumedCount; i < parts.length; i++) {
      parts[i]?.geometry.dispose();
    }
    for (const geom of prepared) {
      geom.dispose();
    }
  }
}

/**
 * Merges multiple transformed primitives with per-part hex colors baked into a
 * linear-space vertex `color` attribute, enabling multi-color furniture and
 * architectural props to render in a single draw call with `vertexColors: true`.
 * Exception-safe: always disposes both consumed and remaining input geometries.
 */
export function mergeColoredGeometries(
  parts: readonly ColoredGeometryPart[],
): THREE.BufferGeometry {
  if (parts.length === 0) {
    return new THREE.BufferGeometry();
  }

  const prepared: THREE.BufferGeometry[] = [];
  let consumedCount = 0;
  try {
    for (const part of parts) {
      consumedCount++;
      const geom = transformPartGeometry(part);
      const posAttr = geom.getAttribute('position');
      const count = posAttr ? posAttr.count : 0;
      const colors = new Float32Array(count * 3);
      scratchColor.set(part.color);
      for (let i = 0; i < count; i++) {
        const o = i * 3;
        colors[o] = scratchColor.r;
        colors[o + 1] = scratchColor.g;
        colors[o + 2] = scratchColor.b;
      }
      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      prepared.push(geom);
    }

    const merged = mergeGeometries(prepared, false);
    if (!merged) {
      throw new Error('Failed to merge colored geometries.');
    }
    merged.computeBoundingSphere();
    return merged;
  } finally {
    for (let i = consumedCount; i < parts.length; i++) {
      parts[i]?.geometry.dispose();
    }
    for (const geom of prepared) {
      geom.dispose();
    }
  }
}

/**
 * Creates a low-poly beveled rounded box ideal for cozy cushions, oak tabletops,
 * and plush furniture without exceeding Android triangle budgets.
 */
export function createRoundedBox(
  width: number,
  height: number,
  depth: number,
  radius = 0.024,
  segments = 2,
): THREE.BufferGeometry {
  const safeRadius = Math.min(
    radius,
    width * 0.45,
    height * 0.45,
    depth * 0.45,
  );
  return new RoundedBoxGeometry(
    width,
    height,
    depth,
    segments,
    Math.max(0.002, safeRadius),
  );
}
