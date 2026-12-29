#!/usr/bin/env python3
"""
Cozy Room — Automated 3D Asset Budget, Pivot & GLB Hygiene Validator

Works in TWO modes:
  1. Standalone CLI (Python 3.10+, NO Blender required) — parses glTF 2.0 `.glb`
     binary + JSON chunk directly to audit file size, primitives/draw calls,
     Draco compression, WebP textures, UV channel count, triangle counts (when
     present in accessor metadata), and Y-up bounding-box footprint / pivot.
  2. Inside Blender (`import validate_asset`) — audits live `bpy` mesh topology
     (exact triangle count, non-manifold edges, loose verts, applied transforms,
     material count, UV count, Blender Z-up pivot & grid bounds) AND validates
     the exported `.glb` file.

CLI Example:
  python .agents/skills/blender-asset-pipeline/scripts/validate_asset.py \
      --glb public/models/bookshelf_tall.glb \
      --tier hero --cells 4x2 --height 1.85 --mount floor
"""

from __future__ import annotations

import argparse
import json
import os
import struct
import sys
from dataclasses import dataclass, field
from typing import Any, Optional

CELL_SIZE_M = 0.25

TIER_BUDGETS = {
    "hero": {
        "min_tris": 500,
        "max_tris": 15000,
        "max_primitives": 2,
        "max_glb_kb": 100.0,
    },
    "secondary": {
        "min_tris": 100,
        "max_tris": 4000,
        "max_primitives": 2,
        "max_glb_kb": 65.0,
    },
    "filler": {
        "min_tris": 12,
        "max_tris": 1000,
        "max_primitives": 1,
        "max_glb_kb": 30.0,
    },
}


@dataclass
class ValidationReport:
    target: str
    tier: str
    passes: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    failures: list[str] = field(default_factory=list)
    metrics: dict[str, Any] = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return len(self.failures) == 0

    def print_summary(self) -> None:
        status = "PASS" if self.ok else "FAIL"
        print(f"=== COZY ROOM ASSET VALIDATION [{status}] ===")
        print(f"Target: {self.target}  |  Tier: {self.tier}")
        for k, v in self.metrics.items():
            print(f"  {k}: {v}")
        for msg in self.passes:
            print(f"  [PASS] {msg}")
        for msg in self.warnings:
            print(f"  [WARN] {msg}")
        for msg in self.failures:
            print(f"  [FAIL] {msg}")


def parse_cells(cells_str: Optional[str]) -> Optional[tuple[int, int]]:
    if not cells_str:
        return None
    parts = cells_str.lower().replace("*", "x").split("x")
    if len(parts) != 2:
        raise ValueError(f"Expected WxD cells format like '4x2', got '{cells_str}'")
    return int(parts[0]), int(parts[1])


def _read_glb_json(glb_path: str) -> dict[str, Any]:
    with open(glb_path, "rb") as f:
        header = f.read(12)
        if len(header) < 12:
            raise ValueError("File too small to be a valid GLB")
        magic, version, _length = struct.unpack("<4sII", header)
        if magic != b"glTF":
            raise ValueError(f"Invalid GLB magic: {magic!r}")
        if version != 2:
            raise ValueError(f"Unsupported glTF version: {version}")

        chunk_header = f.read(8)
        if len(chunk_header) < 8:
            raise ValueError("Missing GLB JSON chunk header")
        chunk_len, chunk_type = struct.unpack("<I4s", chunk_header)
        if chunk_type != b"JSON":
            raise ValueError(f"First GLB chunk is not JSON (got {chunk_type!r})")
        json_bytes = f.read(chunk_len)
        return json.loads(json_bytes.decode("utf-8"))


def validate_glb_file(
    glb_path: str,
    tier: str = "hero",
    cells: Optional[tuple[int, int]] = None,
    height_m: Optional[float] = None,
    mount: str = "floor",
    tolerance_m: float = 0.015,
) -> ValidationReport:
    tier_key = tier.lower()
    if tier_key not in TIER_BUDGETS:
        raise ValueError(f"Unknown tier '{tier}'. Choose hero, secondary, or filler.")
    budget = TIER_BUDGETS[tier_key]
    report = ValidationReport(target=glb_path, tier=tier_key)

    if not os.path.isfile(glb_path):
        report.failures.append(f"GLB file does not exist: {glb_path}")
        return report

    size_kb = os.path.getsize(glb_path) / 1024.0
    report.metrics["glb_size_kb"] = round(size_kb, 2)
    if size_kb <= budget["max_glb_kb"]:
        report.passes.append(
            f"GLB size {size_kb:.1f} KB <= {budget['max_glb_kb']:.0f} KB ({tier_key} cap)"
        )
    else:
        report.failures.append(
            f"GLB size {size_kb:.1f} KB exceeds {budget['max_glb_kb']:.0f} KB ({tier_key} cap)"
        )

    gltf = _read_glb_json(glb_path)
    extensions_used = set(gltf.get("extensionsUsed", []))
    report.metrics["extensions"] = sorted(extensions_used)

    # 1. Draco compression check
    if "KHR_draco_mesh_compression" in extensions_used:
        report.passes.append("Draco mesh compression enabled (KHR_draco_mesh_compression)")
    else:
        report.failures.append(
            "Missing KHR_draco_mesh_compression (required for offline Android builds)"
        )

    # 2. Textures & WebP check
    images = gltf.get("images", [])
    report.metrics["image_count"] = len(images)
    non_webp = [
        img.get("mimeType", "unknown")
        for img in images
        if img.get("mimeType") != "image/webp"
    ]
    if images and not non_webp:
        report.passes.append(f"All {len(images)} embedded texture(s) use WebP")
    elif not images:
        report.warnings.append("GLB has 0 embedded textures (untextured / vertex-only?)")
    else:
        report.failures.append(
            f"Non-WebP texture MIME type(s) found: {non_webp} (AGENTS.md requires WebP)"
        )

    # 3. Primitives (draw calls), triangle count, UV channels, and world Y-up bounds
    meshes = gltf.get("meshes", [])
    nodes = gltf.get("nodes", [])
    accessors = gltf.get("accessors", [])
    materials = gltf.get("materials", [])
    report.metrics["mesh_count"] = len(meshes)
    report.metrics["material_count"] = len(materials)

    def _mat4_mul(a: list[float], b: list[float]) -> list[float]:
        # Column-major 4x4 multiplication matching glTF 2.0 specification
        out = [0.0] * 16
        for col in range(4):
            for row in range(4):
                out[col * 4 + row] = (
                    a[0 * 4 + row] * b[col * 4 + 0]
                    + a[1 * 4 + row] * b[col * 4 + 1]
                    + a[2 * 4 + row] * b[col * 4 + 2]
                    + a[3 * 4 + row] * b[col * 4 + 3]
                )
        return out

    def _node_local_matrix(node: dict[str, Any]) -> list[float]:
        if "matrix" in node and len(node["matrix"]) == 16:
            return [float(v) for v in node["matrix"]]
        tx, ty, tz = [float(v) for v in node.get("translation", [0.0, 0.0, 0.0])]
        qx, qy, qz, qw = [float(v) for v in node.get("rotation", [0.0, 0.0, 0.0, 1.0])]
        sx, sy, sz = [float(v) for v in node.get("scale", [1.0, 1.0, 1.0])]
        xx, yy, zz = qx * qx, qy * qy, qz * qz
        xy, xz, yz = qx * qy, qx * qz, qy * qz
        wx, wy, wz = qw * qx, qw * qy, qw * qz
        return [
            (1.0 - 2.0 * (yy + zz)) * sx,
            (2.0 * (xy + wz)) * sx,
            (2.0 * (xz - wy)) * sx,
            0.0,
            (2.0 * (xy - wz)) * sy,
            (1.0 - 2.0 * (xx + zz)) * sy,
            (2.0 * (yz + wx)) * sy,
            0.0,
            (2.0 * (xz + wy)) * sz,
            (2.0 * (yz - wx)) * sz,
            (1.0 - 2.0 * (xx + yy)) * sz,
            0.0,
            tx,
            ty,
            tz,
            1.0,
        ]

    def _transform_point(m: list[float], p: tuple[float, float, float]) -> tuple[float, float, float]:
        x, y, z = p
        return (
            m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14],
        )

    # Compute world matrix per node (supports pivoted multi-mesh splits like plant_monstera)
    parent_map: dict[int, int] = {}
    for idx, node in enumerate(nodes):
        for child_idx in node.get("children", []):
            parent_map[child_idx] = idx

    world_cache: dict[int, list[float]] = {}

    def _node_world_matrix(idx: int) -> list[float]:
        if idx in world_cache:
            return world_cache[idx]
        local = _node_local_matrix(nodes[idx])
        if idx in parent_map:
            world = _mat4_mul(_node_world_matrix(parent_map[idx]), local)
        else:
            world = local
        world_cache[idx] = world
        return world

    mesh_world_matrices: dict[int, list[list[float]]] = {}
    for idx, node in enumerate(nodes):
        if "mesh" in node:
            mesh_world_matrices.setdefault(int(node["mesh"]), []).append(
                _node_world_matrix(idx)
            )

    identity = [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]

    primitive_count = 0
    total_tris = 0
    tris_known = True
    max_uv_channels = 0
    pos_min = [float("inf"), float("inf"), float("inf")]
    pos_max = [float("-inf"), float("-inf"), float("-inf")]
    has_bounds = False

    for mesh_idx, mesh in enumerate(meshes):
        matrices = mesh_world_matrices.get(mesh_idx, [identity])
        for prim in mesh.get("primitives", []):
            primitive_count += 1
            attrs = prim.get("attributes", {})
            uv_keys = [k for k in attrs.keys() if k.startswith("TEXCOORD_")]
            max_uv_channels = max(max_uv_channels, len(uv_keys))

            pos_idx = attrs.get("POSITION")
            if pos_idx is not None and pos_idx < len(accessors):
                acc = accessors[pos_idx]
                amin = acc.get("min")
                amax = acc.get("max")
                if amin and amax and len(amin) == 3 and len(amax) == 3:
                    has_bounds = True
                    corners = [
                        (cx, cy, cz)
                        for cx in (float(amin[0]), float(amax[0]))
                        for cy in (float(amin[1]), float(amax[1]))
                        for cz in (float(amin[2]), float(amax[2]))
                    ]
                    for m in matrices:
                        for c in corners:
                            wx, wy, wz = _transform_point(m, c)
                            pos_min[0] = min(pos_min[0], wx)
                            pos_min[1] = min(pos_min[1], wy)
                            pos_min[2] = min(pos_min[2], wz)
                            pos_max[0] = max(pos_max[0], wx)
                            pos_max[1] = max(pos_max[1], wy)
                            pos_max[2] = max(pos_max[2], wz)

            idx_acc_id = prim.get("indices")
            mode = prim.get("mode", 4)  # 4 == TRIANGLES
            if idx_acc_id is not None and idx_acc_id < len(accessors) and mode == 4:
                total_tris += int(accessors[idx_acc_id].get("count", 0)) // 3
            elif pos_idx is not None and pos_idx < len(accessors) and mode == 4:
                total_tris += int(accessors[pos_idx].get("count", 0)) // 3
            else:
                tris_known = False

    report.metrics["primitives_draw_calls"] = primitive_count
    if primitive_count == 0:
        report.failures.append("GLB contains 0 mesh primitives")
    elif primitive_count <= budget["max_primitives"]:
        report.passes.append(
            f"Primitives/draw calls: {primitive_count} <= {budget['max_primitives']} ({tier_key} cap)"
        )
    else:
        report.failures.append(
            f"Primitives/draw calls: {primitive_count} exceeds {budget['max_primitives']} ({tier_key} cap)"
        )

    if max_uv_channels == 1:
        report.passes.append("Clean single UV channel (TEXCOORD_0 only)")
    elif max_uv_channels > 1:
        report.warnings.append(
            f"Found {max_uv_channels} UV channels — remove auxiliary UV layers (e.g. LocalArt) before export to save Draco bytes"
        )
    elif images:
        report.failures.append("GLB embeds textures but mesh has 0 UV channels")

    if tris_known and total_tris > 0:
        report.metrics["triangles"] = total_tris
        if total_tris > budget["max_tris"]:
            report.failures.append(
                f"Triangle count {total_tris:,} exceeds {budget['max_tris']:,} ({tier_key} cap)"
            )
        elif total_tris < budget["min_tris"]:
            report.warnings.append(
                f"Triangle count {total_tris:,} is unusually low for {tier_key} tier (< {budget['min_tris']:,}) — verify bevels & silhouette craft"
            )
        else:
            report.passes.append(
                f"Triangle count {total_tris:,} within {tier_key} budget (<= {budget['max_tris']:,})"
            )
    else:
        report.warnings.append(
            "Triangle count unavailable from accessor metadata — validate inside Blender via validate_blender_object()"
        )

    # 4. Bounding box, pivot & footprint checks (glTF Y-up space)
    if has_bounds:
        sx = pos_max[0] - pos_min[0]
        sy = pos_max[1] - pos_min[1]
        sz = pos_max[2] - pos_min[2]
        report.metrics["gltf_bbox_yup_m"] = {
            "x_width": round(sx, 4),
            "y_height": round(sy, 4),
            "z_depth": round(sz, 4),
            "min": [round(v, 4) for v in pos_min],
            "max": [round(v, 4) for v in pos_max],
        }

        if mount in ("floor", "surface_top"):
            if abs(pos_min[1]) <= tolerance_m:
                report.passes.append(
                    f"Bottom pivot aligned at y = {pos_min[1]:.4f}m (tolerance ±{tolerance_m}m)"
                )
            else:
                report.failures.append(
                    f"Bottom pivot misaligned: y_min = {pos_min[1]:.4f}m (expected 0.000m for {mount})"
                )
        elif mount in ("wall_north", "wall_west", "wall"):
            if abs(pos_min[2]) <= tolerance_m:
                report.passes.append(
                    f"Wall back pivot aligned at z_min = {pos_min[2]:.4f}m"
                )
            else:
                report.warnings.append(
                    f"Wall back pivot z_min = {pos_min[2]:.4f}m (expected ~0.000m flush against wall)"
                )

        if cells:
            target_w = cells[0] * CELL_SIZE_M
            target_d = cells[1] * CELL_SIZE_M
            if sx <= target_w + tolerance_m and sz <= target_d + tolerance_m:
                report.passes.append(
                    f"Footprint {sx:.3f}m × {sz:.3f}m fits {cells[0]}×{cells[1]} cells ({target_w:.2f}m × {target_d:.2f}m)"
                )
            else:
                report.failures.append(
                    f"Footprint {sx:.3f}m × {sz:.3f}m exceeds {cells[0]}×{cells[1]} cells ({target_w:.2f}m × {target_d:.2f}m)"
                )

        if height_m is not None:
            ratio = sy / max(height_m, 1e-6)
            if 0.85 <= ratio <= 1.10:
                report.passes.append(
                    f"Height {sy:.3f}m matches spec {height_m:.3f}m (scale ratio {ratio:.3f})"
                )
            else:
                report.warnings.append(
                    f"Height {sy:.3f}m diverges from spec {height_m:.3f}m (ratio {ratio:.3f}) — check ModelAssetMesh uniformScale"
                )

    return report


def validate_blender_object(
    obj: Any,
    tier: str = "hero",
    cells: Optional[tuple[int, int]] = None,
    height_m: Optional[float] = None,
    mount: str = "floor",
    glb_path: Optional[str] = None,
    tolerance_m: float = 0.015,
) -> ValidationReport:
    """
    Deep topology + transform + Blender Z-up pivot validator for use inside Blender (`bpy`).
    Optionally also runs `validate_glb_file` if `glb_path` is provided.
    """
    import bmesh  # type: ignore

    tier_key = tier.lower()
    if tier_key not in TIER_BUDGETS:
        raise ValueError(f"Unknown tier '{tier}'")
    budget = TIER_BUDGETS[tier_key]
    report = ValidationReport(target=f"bpy.objects['{obj.name}']", tier=tier_key)

    # 1. Transforms applied?
    loc_err = max(abs(c) for c in obj.location)
    rot_err = max(abs(c) for c in obj.rotation_euler)
    scl_err = max(abs(c - 1.0) for c in obj.scale)
    if loc_err < 1e-4 and rot_err < 1e-4 and scl_err < 1e-4:
        report.passes.append("Object transforms cleanly applied (loc=0, rot=0, scale=1)")
    else:
        report.failures.append(
            f"Unapplied transforms: loc={tuple(round(v, 4) for v in obj.location)}, "
            f"rot={tuple(round(v, 4) for v in obj.rotation_euler)}, "
            f"scale={tuple(round(v, 4) for v in obj.scale)}"
        )

    # 2. Material & UV count
    mat_count = len(obj.data.materials)
    uv_count = len(obj.data.uv_layers)
    report.metrics["material_slots"] = mat_count
    report.metrics["uv_layers"] = uv_count
    if 1 <= mat_count <= budget["max_primitives"]:
        report.passes.append(f"Material slots: {mat_count} <= {budget['max_primitives']}")
    else:
        report.failures.append(
            f"Material slots: {mat_count} (expected 1..{budget['max_primitives']})"
        )
    if uv_count == 1:
        report.passes.append("Exactly 1 UV layer present (no leftover auxiliary channels)")
    else:
        report.warnings.append(f"Found {uv_count} UV layers (expected 1 for clean GLB export)")

    # 3. Topology & Bounds via bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    tri_count = sum(max(0, len(f.verts) - 2) for f in bm.faces)
    loose_verts = sum(1 for v in bm.verts if not v.link_edges)
    non_manifold_edges = sum(1 for e in bm.edges if not e.is_manifold and not e.is_boundary)
    zero_area_faces = sum(1 for f in bm.faces if f.calc_area() < 1e-9)

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    bm.free()

    report.metrics["triangles"] = tri_count
    report.metrics["loose_verts"] = loose_verts
    report.metrics["non_manifold_edges"] = non_manifold_edges
    report.metrics["zero_area_faces"] = zero_area_faces

    if tri_count <= budget["max_tris"]:
        report.passes.append(
            f"Triangles: {tri_count:,} <= {budget['max_tris']:,} ({tier_key} cap)"
        )
    else:
        report.failures.append(
            f"Triangles: {tri_count:,} exceeds {budget['max_tris']:,} ({tier_key} cap)"
        )

    if loose_verts == 0:
        report.passes.append("0 loose vertices")
    else:
        report.warnings.append(f"{loose_verts} loose vertices detected — run bmesh cleanup")

    if non_manifold_edges == 0:
        report.passes.append("0 interior non-manifold edges")
    else:
        report.warnings.append(
            f"{non_manifold_edges} non-manifold edges (>2 linked faces) — inspect shading"
        )

    if zero_area_faces > 0:
        report.warnings.append(f"{zero_area_faces} degenerate zero-area faces detected")

    if xs and ys and zs:
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        min_z, max_z = min(zs), max(zs)
        w, d, h = max_x - min_x, max_y - min_y, max_z - min_z
        report.metrics["blender_bbox_zup_m"] = {
            "x_width": round(w, 4),
            "y_depth": round(d, 4),
            "z_height": round(h, 4),
            "z_min": round(min_z, 4),
            "y_max": round(max_y, 4),
        }

        if mount in ("floor", "surface_top"):
            if abs(min_z) <= 0.002:
                report.passes.append(f"Floor/tabletop pivot sits cleanly at Z_min = {min_z:.4f}m")
            else:
                report.failures.append(
                    f"Z_min = {min_z:.4f}m (must sit at 0.000m for {mount})"
                )
        elif mount in ("wall_north", "wall_west", "wall"):
            if abs(max_y) <= 0.002:
                report.passes.append(f"Wall back plane sits cleanly at Y_max = {max_y:.4f}m")
            else:
                report.failures.append(
                    f"Wall Y_max = {max_y:.4f}m (back face must sit at 0.000m)"
                )

        if cells:
            target_w = cells[0] * CELL_SIZE_M
            target_d = cells[1] * CELL_SIZE_M
            if w <= target_w + tolerance_m and d <= target_d + tolerance_m:
                report.passes.append(
                    f"Footprint {w:.3f}m × {d:.3f}m fits {cells[0]}×{cells[1]} cells ({target_w:.2f}m × {target_d:.2f}m)"
                )
            else:
                report.failures.append(
                    f"Footprint {w:.3f}m × {d:.3f}m exceeds {cells[0]}×{cells[1]} cells ({target_w:.2f}m × {target_d:.2f}m)"
                )

        if height_m is not None and abs(h - height_m) > max(0.05, height_m * 0.12):
            report.warnings.append(
                f"Height {h:.3f}m differs noticeably from spec {height_m:.3f}m"
            )

    if glb_path:
        glb_rep = validate_glb_file(
            glb_path, tier=tier_key, cells=cells, height_m=height_m, mount=mount
        )
        report.metrics["glb"] = glb_rep.metrics
        report.passes.extend([f"[GLB] {m}" for m in glb_rep.passes])
        report.warnings.extend([f"[GLB] {m}" for m in glb_rep.warnings])
        report.failures.extend([f"[GLB] {m}" for m in glb_rep.failures])

    return report


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate Cozy Room GLB asset budgets, compression, UVs, and pivot."
    )
    parser.add_argument("--glb", required=True, help="Path to exported .glb file")
    parser.add_argument(
        "--tier",
        choices=("hero", "secondary", "filler"),
        default="hero",
        help="Asset budget tier (default: hero)",
    )
    parser.add_argument(
        "--cells",
        default=None,
        help="Grid footprint in 0.25m cells, e.g. '4x2' or '5x3'",
    )
    parser.add_argument(
        "--height",
        type=float,
        default=None,
        help="Target height in meters from baseCatalog.ts",
    )
    parser.add_argument(
        "--mount",
        choices=("floor", "surface_top", "wall_north", "wall_west", "wall"),
        default="floor",
        help="Mount type for pivot verification (default: floor)",
    )
    args = parser.parse_args(argv)

    cells = parse_cells(args.cells)
    report = validate_glb_file(
        args.glb,
        tier=args.tier,
        cells=cells,
        height_m=args.height,
        mount=args.mount,
    )
    report.print_summary()
    return 0 if report.ok else 1


if __name__ == "__main__":
    sys.exit(main())
