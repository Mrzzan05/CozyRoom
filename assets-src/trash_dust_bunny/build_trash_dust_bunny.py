"""
Cozy Room — Phase 4 P4-7a: `trash_dust_bunny` (Attic Dust Bunny)
Filler Tier Asset:
  - Footprint: 1x1 cell (0.25m x 0.25m x 0.10m), mountType='floor', removableWith='trash_bag'
  - Exact bounds: ~0.215m x 0.195m x 0.095m, Z_min = 0.000m
  - Budget: <= 1,000 tris, 1 draw call, 1 UV channel, <= 30 KB Draco+WebP
  - Craft:
      * Soft multi-lobe organic attic wool-lint tuft cluster (5 displaced fluffy cloudlets, NOT a sphere!)
      * Warm cozy taupe-oatmeal lint tones with wispy fiber bump
      * Charming story detail: stray coiled rust-terracotta yarn thread & tiny dried amber leaf fleck
"""

from __future__ import annotations

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = r"E:\game"
ASSET_ID = "trash_dust_bunny"
SRC_DIR = os.path.join(ROOT, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT, "public", "models", f"{ASSET_ID}.glb")

sys.path.insert(0, os.path.join(ROOT, ".agents", "skills", "stylized-pbr-and-baking", "scripts"))
sys.path.insert(0, os.path.join(ROOT, ".agents", "skills", "blender-visual-critique-loop", "scripts"))
sys.path.insert(0, os.path.join(ROOT, ".agents", "skills", "blender-asset-pipeline", "scripts"))

import cozy_pbr_kit as kit
import render_turntable_audit as audit
import validate_asset as validator


def make_lint_material(name: str, base_hex: str, shadow_hex: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    fuzz = nt.nodes.new("ShaderNodeTexNoise")
    fuzz.inputs["Scale"].default_value = 42.0
    fuzz.inputs["Detail"].default_value = 8.0
    fuzz.inputs["Roughness"].default_value = 0.78
    nt.links.new(tc.outputs["Object"], fuzz.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = kit.hex_to_linear(shadow_hex)
    mix.inputs["B"].default_value = kit.hex_to_linear(base_hex)
    nt.links.new(fuzz.outputs["Fac"], mix.inputs["Factor"])

    col_out = kit._add_subtle_edge_lift(nt, mix.outputs["Result"], "#DDD5C9", 0.14)
    nt.links.new(col_out, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.96
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.38
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(fuzz.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def build_fluffy_tuft(
    name: str,
    center: tuple[float, float, float],
    scale: tuple[float, float, float],
    seed: int,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        p = v.co.copy()
        n = (
            0.22 * math.sin(p.x * 5.2 + seed) * math.cos(p.y * 4.8 - seed * 0.5)
            + 0.16 * math.sin((p.y + p.z) * 7.5 + seed * 1.3)
            + rng.uniform(-0.10, 0.10)
        )
        p *= (1.0 + n)
        p.x *= scale[0]
        p.y *= scale[1]
        p.z *= scale[2]
        if p.z < -scale[2] * 0.55:
            p.z = -scale[2] * 0.55 + (p.z + scale[2] * 0.55) * 0.25
        v.co = p + Vector(center)

    for f in bm.faces:
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    kit.stamp_local_art_uv(obj, "xy_top")
    return obj


def build_stray_yarn_curl(mat_yarn: bpy.types.Material) -> bpy.types.Object:
    """Tiny cozy stray terracotta yarn thread curling out of the attic lint clump!"""
    bm = bmesh.new()
    pts = []
    for i in range(14):
        t = i / 13.0
        ang = t * math.pi * 2.4 - 0.5
        rad = 0.018 + t * 0.036
        x = 0.042 + math.cos(ang) * rad
        y = -0.025 + math.sin(ang) * rad * 0.78
        z = 0.010 + 0.022 * math.sin(t * math.pi)
        pts.append(Vector((x, y, z)))

    segs = 5
    r_yarn = 0.0042
    rings = []
    for i, p in enumerate(pts):
        p0 = pts[max(0, i - 1)]
        p1 = pts[min(len(pts) - 1, i + 1)]
        tang = (p1 - p0).normalized()
        up = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
        side = tang.cross(up).normalized()
        binorm = tang.cross(side).normalized()
        ring = []
        for k in range(segs):
            a = (2.0 * math.pi * k) / segs
            ring.append(bm.verts.new(p + side * math.cos(a) * r_yarn + binorm * math.sin(a) * r_yarn))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for k in range(segs):
            kn = (k + 1) % segs
            f = bm.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))
            f.smooth = True
    bm.faces.new(list(reversed(rings[0]))).smooth = True
    bm.faces.new(rings[-1]).smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new("StrayYarnMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("StrayYarn", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_yarn)
    kit.stamp_local_art_uv(obj, "xy_top")
    return obj


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    mat_lint_a = make_lint_material("Mat_DustLint_Main", "#B6AEA3", "#888076")
    mat_lint_b = make_lint_material("Mat_DustLint_Light", "#C8C0B4", "#989085")
    mat_yarn = kit.make_fabric_material("Mat_StrayYarn_Rust", base_hex="#C4664A", weave_scale=80.0, roughness=0.92, bump_strength=0.22)
    mat_leaf = kit.make_fabric_material("Mat_DryLeaf_Amber", base_hex="#9C6A3B", weave_scale=40.0, roughness=0.82, bump_strength=0.14)

    parts: list[bpy.types.Object] = [
        # 4 organic interlocking wool-lint cloud puffs (<= 640 tris total)
        build_fluffy_tuft("LintMain", (-0.015, 0.005, 0.042), (0.068, 0.056, 0.048), 7061, mat_lint_a),
        build_fluffy_tuft("LintLeft", (-0.064, -0.024, 0.028), (0.044, 0.038, 0.031), 7062, mat_lint_b),
        build_fluffy_tuft("LintBack", (0.036, 0.038, 0.032), (0.048, 0.042, 0.034), 7063, mat_lint_b),
        build_fluffy_tuft("LintFront", (0.028, -0.036, 0.022), (0.036, 0.032, 0.024), 7064, mat_lint_a),
        build_stray_yarn_curl(mat_yarn),
    ]

    # Tiny dried curled autumn leaf fleck tucked into left fluff
    kit.add_beveled_box(
        parts, "DryLeafFleck",
        center=(-0.055, 0.026, 0.046),
        size=(0.034, 0.018, 0.004),
        bevel_width=0.001, segments=1, mat=mat_leaf,
        rotation=(math.radians(18.0), math.radians(-22.0), math.radians(32.0)),
    )

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "AtticDustBunny"

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=list(bm.edges))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    coords = [v.co for v in obj.data.vertices]
    cx = (min(c.x for c in coords) + max(c.x for c in coords)) * 0.5
    cy = (min(c.y for c in coords) + max(c.y for c in coords)) * 0.5
    min_z = min(c.z for c in coords)
    cur_w = max(max(c.x for c in coords) - min(c.x for c in coords), 1e-5)
    cur_d = max(max(c.y for c in coords) - min(c.y for c in coords), 1e-5)
    cur_h = max(max(c.z for c in coords) - min_z, 1e-5)
    sc = min(0.215 / cur_w, 0.195 / cur_d, 0.095 / cur_h)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    kit.unwrap_smart_with_priority(obj, priority_vgroup=None, island_margin=0.008)

    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        obj, asset_id=ASSET_ID, tex_dir=TEX_DIR,
        bake_res=512, base_res=256, orm_res=128, normal_res=128,
        ao_distance=0.12, ao_samples=32, strip_local_art_uv=True,
    )
    kit.assign_single_orm_material(
        obj, asset_id=ASSET_ID, img_base=img_base, img_orm=img_orm, img_norm=img_norm, normal_strength=0.65
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    chosen_q, size_kb = kit.export_budget_draco_glb(obj, glb_path=GLB_PATH, max_kb=28.0)
    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")

    rep = validator.validate_blender_object(
        obj, tier="filler", cells=(1, 1), height_m=0.10, mount="floor", glb_path=GLB_PATH
    )
    rep.print_summary()

    paths = audit.render_audit_views(
        target_objects=[obj], render_dir=RENDER_DIR,
        engine="CYCLES", samples=32, resolution=768, include_silhouette=True,
        closeup_focus=(0.02, -0.01, 0.03),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
