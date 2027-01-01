"""
Cozy Room — Phase 4 P4-7a: `trash_soda_cans` (Empty Vintage Soda Cans)
Filler Tier Asset:
  - Footprint: 1x1 cell (0.25m x 0.25m x 0.14m), mountType='floor', removableWith='trash_bag'
  - Exact bounds: ~0.220m x 0.205m x 0.130m, Z_min = 0.000m
  - Budget: <= 1,000 tris, 1 draw call, 1 UV channel, <= 30 KB Draco+WebP
  - Craft:
      * Pair of charming retro crushed aluminum soda cans (one upright-leaning dented vintage coral-red
        can with cream stripe band, recessed metallic lid, sip notch & lifted pull-tab; one crushed
        sideways sage-mint can deeply pinched in the waist resting beside it)
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = r"E:\game"
ASSET_ID = "trash_soda_cans"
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


def make_can_label_material(name: str, body_hex: str, stripe_hex: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "LocalArt"
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv.outputs["UV"], sep.inputs["Vector"])

    # Horizontal retro cream wraparound band in middle third (Y in 0.36..0.64)
    def _mr(sock, a, b, t0=0.0, t1=1.0):
        n = nt.nodes.new("ShaderNodeMapRange")
        n.clamp = True
        n.inputs["From Min"].default_value = a
        n.inputs["From Max"].default_value = b
        n.inputs["To Min"].default_value = t0
        n.inputs["To Max"].default_value = t1
        nt.links.new(sock, n.inputs["Value"])
        return n.outputs["Result"]

    m_lo = _mr(sep.outputs["Y"], 0.35, 0.38, 0.0, 1.0)
    m_hi = _mr(sep.outputs["Y"], 0.62, 0.65, 1.0, 0.0)
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    nt.links.new(m_lo, mul.inputs[0])
    nt.links.new(m_hi, mul.inputs[1])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    nt.links.new(mul.outputs["Value"], mix.inputs["Factor"])
    mix.inputs["A"].default_value = kit.hex_to_linear(body_hex)
    mix.inputs["B"].default_value = kit.hex_to_linear(stripe_hex)

    col_out = kit._add_subtle_edge_lift(nt, mix.outputs["Result"], "#F3E5D2", 0.10)
    nt.links.new(col_out, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.36
    bsdf.inputs["Metallic"].default_value = 0.55
    return mat


def make_aluminum_material() -> bpy.types.Material:
    return kit.make_metal_material("Mat_Brushed_Aluminum", light_hex="#D2D6DA", dark_hex="#A4AAB0", metallic=0.86, roughness=0.34)


def make_sip_dark_material() -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Sip_Dark")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = kit.hex_to_linear("#261E1B")
    bsdf.inputs["Roughness"].default_value = 0.85
    return mat


def build_dented_can(
    name: str,
    mat_body: bpy.types.Material,
    mat_alu: bpy.types.Material,
    mat_dark: bpy.types.Material,
    crush_strength: float,
    xform: Matrix,
) -> bpy.types.Object:
    """Lean ~260-tri dented aluminum soda can with beveled shoulders, recessed lid & pull-tab."""
    bm = bmesh.new()
    segs = 12
    # Profile rings: (z, radius, mat_slot)
    profile = [
        (0.000, 0.026, 1),   # bottom foot
        (0.010, 0.033, 0),   # bottom shoulder
        (0.034, 0.033, 0),
        (0.062, 0.033, 0),   # waist dent zone
        (0.090, 0.033, 0),
        (0.114, 0.032, 0),   # top shoulder
        (0.124, 0.027, 1),   # aluminum top rim
        (0.120, 0.024, 1),   # recessed lid floor
    ]

    rings: list[list[bmesh.types.BMVert]] = []
    for rz, rad, _ in profile:
        z_norm = rz / 0.124
        # Smooth bell-curve waist pinch/dent
        waist = math.sin(min(1.0, max(0.0, (z_norm - 0.12) / 0.76)) * math.pi)
        ring = []
        for k in range(segs):
            ang = (2.0 * math.pi * k) / segs
            # Asymmetric crush dent along +Y / -Y
            dent_dir = (math.cos(ang - 0.4) ** 2)
            r_eff = rad * (1.0 - crush_strength * waist * (0.48 * dent_dir + 0.12 * math.sin(ang * 3.0)))
            x = math.cos(ang) * r_eff
            y = math.sin(ang) * r_eff * (1.0 + crush_strength * 0.22 * waist)
            ring.append(bm.verts.new((x, y, rz)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        m_idx = profile[i][2]
        for k in range(segs):
            kn = (k + 1) % segs
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.material_index = m_idx
            f.smooth = True

    # Bottom cap & top recessed lid cap
    f_bot = bm.faces.new(list(reversed(rings[0])))
    f_bot.material_index = 1
    f_top = bm.faces.new(rings[-1])
    f_top.material_index = 1

    # Small dark sip opening + lifted aluminum pull-tab on recessed lid
    sip_m = Matrix.Translation((0.0, -0.010, 0.1205))
    ret_sip = bmesh.ops.create_cube(bm, size=1.0, matrix=sip_m @ Matrix.Diagonal((0.013, 0.011, 0.002, 1.0)))
    for v in ret_sip["verts"]:
        for f in v.link_faces:
            f.material_index = 2

    tab_m = (
        Matrix.Translation((0.0, 0.006, 0.1245))
        @ Euler((math.radians(-18.0), 0.0, 0.0), "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((0.014, 0.022, 0.0024, 1.0))
    )
    ret_tab = bmesh.ops.create_cube(bm, size=1.0, matrix=tab_m)
    for v in ret_tab["verts"]:
        for f in v.link_faces:
            f.material_index = 1

    # Stamp LocalArt cylindrical-Y UV BEFORE world transform so horizontal stripe wraps cleanly!
    art_uv = bm.loops.layers.uv.new("LocalArt")
    for f in bm.faces:
        for loop in f.loops:
            u = (math.atan2(loop.vert.co.y, loop.vert.co.x) / (2.0 * math.pi)) + 0.5
            v = min(1.0, max(0.0, loop.vert.co.z / 0.124))
            loop[art_uv].uv = (u, v)

    bmesh.ops.transform(bm, matrix=xform, verts=list(bm.verts))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_body)
    obj.data.materials.append(mat_alu)
    obj.data.materials.append(mat_dark)
    kit.set_smooth_by_angle(obj, 48.0)
    return obj


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    mat_coral = make_can_label_material("Mat_Soda_Coral", "#C9554A", "#F2E6D2")
    mat_mint = make_can_label_material("Mat_Soda_Mint", "#659887", "#EFE3CE")
    mat_alu = make_aluminum_material()
    mat_dark = make_sip_dark_material()

    # Can 1: Upright slightly dented vintage coral soda can
    m1 = Matrix.Translation((-0.044, 0.022, 0.000)) @ Euler((math.radians(4.5), math.radians(-5.0), math.radians(24.0)), "XYZ").to_matrix().to_4x4()
    can1 = build_dented_can("CanCoral", mat_coral, mat_alu, mat_dark, crush_strength=0.32, xform=m1)

    # Can 2: Crushed sideways vintage mint soda can resting on the floor
    m2 = Matrix.Translation((0.036, -0.028, 0.028)) @ Euler((math.radians(88.0), math.radians(14.0), math.radians(-38.0)), "XYZ").to_matrix().to_4x4()
    can2 = build_dented_can("CanMintCrushed", mat_mint, mat_alu, mat_dark, crush_strength=0.68, xform=m2)

    parts = [can1, can2]
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "EmptySodaCans"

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
    sc = min(0.220 / cur_w, 0.210 / cur_d, 0.132 / cur_h)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    kit.unwrap_smart_with_priority(obj, priority_vgroup=None, island_margin=0.008)

    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        obj, asset_id=ASSET_ID, tex_dir=TEX_DIR,
        bake_res=512, base_res=256, orm_res=128, normal_res=128,
        ao_distance=0.14, ao_samples=32, strip_local_art_uv=True,
    )
    kit.assign_single_orm_material(
        obj, asset_id=ASSET_ID, img_base=img_base, img_orm=img_orm, img_norm=img_norm, normal_strength=0.55
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    chosen_q, size_kb = kit.export_budget_draco_glb(obj, glb_path=GLB_PATH, max_kb=28.0)
    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")

    rep = validator.validate_blender_object(
        obj, tier="filler", cells=(1, 1), height_m=0.14, mount="floor", glb_path=GLB_PATH
    )
    rep.print_summary()

    paths = audit.render_audit_views(
        target_objects=[obj], render_dir=RENDER_DIR,
        engine="CYCLES", samples=32, resolution=768, include_silhouette=True,
        closeup_focus=(0.0, 0.0, 0.05),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
