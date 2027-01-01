"""
Cozy Room — Phase 4 P4-7a: `broken_window_planks` (Boarded Window Planks)
Secondary Tier Asset:
  - Footprint: 4x1 cells (1.00m x 0.25m x 1.00m), mountType='wall_north', removableWith='crowbar'
  - Coordinate & Pivot Standard (wall_north):
      * Blender Z-up, front facing -Y -> glTF 2.0 (export_yup=True) maps to Y-up, front +Z.
      * Back face flush at Y_max = 0.000m (glTF z_min = 0.000m), centered in X and Z.
      * Bounds: ~0.975m W x 0.056m D x 0.940m H -> ModelAssetMesh uniformScale ~1.026.
  - Budget: 1,000–4,000 tris, 1 draw call, 1 UV channel, <= 65 KB Draco+WebP
  - 3-Layer Craft:
      * 3 weathered splintered attic-pine boards (2 crooked horizontal slats + 1 angled diagonal brace)
      * Jagged splintered board ends, grain bow, bevels, dusty cobweb patina along upper plank shoulders
      * 10 forged blackened-iron nails with subtle rust patina (2 slightly bent/protruding for crowbar affordance)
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
ASSET_ID = "broken_window_planks"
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


def make_weathered_pine_material(name: str, base_hex: str, grain_hex: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.6, 12.0, 12.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 9.0
    grain.inputs["Detail"].default_value = 7.0
    grain.inputs["Distortion"].default_value = 1.4
    nt.links.new(mp.outputs["Vector"], grain.inputs["Vector"])

    dust = nt.nodes.new("ShaderNodeTexNoise")
    dust.inputs["Scale"].default_value = 6.5
    dust.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], dust.inputs["Vector"])

    mix1 = nt.nodes.new("ShaderNodeMix")
    mix1.data_type = "RGBA"
    mix1.inputs["A"].default_value = kit.hex_to_linear(grain_hex)
    mix1.inputs["B"].default_value = kit.hex_to_linear(base_hex)
    nt.links.new(grain.outputs["Fac"], mix1.inputs["Factor"])

    # Subtle dusty attic weathering along board tops
    sep_n = nt.nodes.new("ShaderNodeNewGeometry")
    sep_xyz = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(sep_n.outputs["Normal"], sep_xyz.inputs["Vector"])
    top_m = nt.nodes.new("ShaderNodeMapRange")
    top_m.clamp = True
    top_m.inputs["From Min"].default_value = 0.25
    top_m.inputs["From Max"].default_value = 0.85
    top_m.inputs["To Min"].default_value = 0.0
    top_m.inputs["To Max"].default_value = 0.34
    nt.links.new(sep_xyz.outputs["Z"], top_m.inputs["Value"])

    mix2 = nt.nodes.new("ShaderNodeMix")
    mix2.data_type = "RGBA"
    nt.links.new(top_m.outputs["Result"], mix2.inputs["Factor"])
    nt.links.new(mix1.outputs["Result"], mix2.inputs["A"])
    mix2.inputs["B"].default_value = kit.hex_to_linear("#C4B7A4")

    col_out = kit._add_subtle_edge_lift(nt, mix2.outputs["Result"], "#B59472", 0.12)
    nt.links.new(col_out, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.78
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.26
    bump.inputs["Distance"].default_value = 0.003
    nt.links.new(grain.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_rusty_nail_material() -> bpy.types.Material:
    return kit.make_metal_material(
        "Mat_Rusty_Iron_Nail",
        light_hex="#6A4D3E",
        dark_hex="#3A2E29",
        metallic=0.76,
        roughness=0.50,
    )


def build_splintered_plank(
    name: str,
    length: float,
    height: float,
    thick: float,
    center: tuple[float, float, float],
    rot_y_deg: float,
    seed: int,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Rough-sawn weathered attic plank with jagged splintered ends & gentle wood warp."""
    rng = random.Random(seed)
    bm = bmesh.new()

    nx = 12
    nz = 5
    half_l = length * 0.5
    half_h = height * 0.5
    half_t = thick * 0.5

    front_grid: list[list[bmesh.types.BMVert]] = []
    back_grid: list[list[bmesh.types.BMVert]] = []

    end_jag_l = [rng.uniform(-0.022, 0.018) for _ in range(nz + 1)]
    end_jag_r = [rng.uniform(-0.018, 0.022) for _ in range(nz + 1)]

    for ix in range(nx + 1):
        u = ix / nx
        f_row = []
        b_row = []
        for iz in range(nz + 1):
            v = iz / nz
            x = (u - 0.5) * length
            z = (v - 0.5) * height

            # Jagged splintered left & right board ends
            if ix == 0:
                x += end_jag_l[iz]
            elif ix == nx:
                x += end_jag_r[iz]

            # Subtle edge wear undulation along top & bottom edges
            if iz == 0 or iz == nz:
                z += rng.uniform(-0.004, 0.004)

            # Slight natural attic warp bowing slightly forward toward -Y at center
            bow_y = -0.0045 * math.sin(u * math.pi)
            vf = bm.verts.new((x, bow_y - half_t, z))
            vb = bm.verts.new((x, bow_y + half_t, z))
            f_row.append(vf)
            b_row.append(vb)
        front_grid.append(f_row)
        back_grid.append(b_row)

    # Front (-Y) and Back (+Y) faces
    for ix in range(nx):
        for iz in range(nz):
            f1 = bm.faces.new((
                front_grid[ix][iz],
                front_grid[ix + 1][iz],
                front_grid[ix + 1][iz + 1],
                front_grid[ix][iz + 1],
            ))
            f1.smooth = True
            f2 = bm.faces.new((
                back_grid[ix][iz],
                back_grid[ix][iz + 1],
                back_grid[ix + 1][iz + 1],
                back_grid[ix + 1][iz],
            ))
            f2.smooth = True

    # Perimeter thickness walls
    for ix in range(nx):
        # Bottom edge (iz = 0)
        bm.faces.new((front_grid[ix][0], back_grid[ix][0], back_grid[ix + 1][0], front_grid[ix + 1][0])).smooth = True
        # Top edge (iz = nz)
        bm.faces.new((front_grid[ix][nz], front_grid[ix + 1][nz], back_grid[ix + 1][nz], back_grid[ix][nz])).smooth = True
    for iz in range(nz):
        # Left jagged end (ix = 0)
        bm.faces.new((front_grid[0][iz], front_grid[0][iz + 1], back_grid[0][iz + 1], back_grid[0][iz])).smooth = True
        # Right jagged end (ix = nx)
        bm.faces.new((front_grid[nx][iz], back_grid[nx][iz], back_grid[nx][iz + 1], front_grid[nx][iz + 1])).smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    # Chamfer sharp edges cleanly
    sharp = [e for e in bm.edges if e.calc_face_angle(0.0) > math.radians(48.0)]
    if sharp:
        bmesh.ops.bevel(bm, geom=sharp, offset=0.0032, segments=1, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    # Transform in Blender space (rotate around Y = wall face normal!)
    xform = Matrix.Translation(center) @ Euler((0.0, math.radians(rot_y_deg), 0.0), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=xform, verts=list(bm.verts))

    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    kit.stamp_local_art_uv(obj, "xz_front")
    kit.set_smooth_by_angle(obj, 42.0)
    return obj


def build_rusted_nails(
    plank_xforms: dict[str, Matrix],
    mat_nail: bpy.types.Material,
) -> bpy.types.Object:
    """
    10 forged iron nail heads placed strictly in each parent plank's local space
    so EVERY nail sits embedded solidly in wood with ZERO floating nails!
    """
    bm = bmesh.new()
    # (plank_key, local_x, local_y_face, local_z, protrude_m, tilt_x_deg, tilt_z_deg)
    nail_specs = [
        ("top", -0.37, -0.012, 0.032, 0.006, 5.0, -7.0),
        ("top", -0.34, -0.012, -0.038, 0.015, -13.0, 10.0),   # loosened crowbar nail!
        ("top", 0.36, -0.012, 0.036, 0.006, 3.0, 6.0),
        ("top", 0.38, -0.012, -0.032, 0.008, -6.0, -5.0),
        ("bottom", -0.37, -0.012, 0.035, 0.007, 4.0, 6.0),
        ("bottom", -0.33, -0.012, -0.036, 0.006, -3.0, -4.0),
        ("bottom", 0.35, -0.012, 0.034, 0.016, 12.0, -13.0),  # loosened crowbar nail!
        ("bottom", 0.38, -0.012, -0.034, 0.006, -4.0, 5.0),
        ("diag", -0.33, -0.012, 0.004, 0.007, 4.0, -6.0),
        ("diag", 0.33, -0.012, -0.004, 0.007, -5.0, 4.0),
    ]

    for key, lx, ly, lz, prot, tx, tz in nail_specs:
        pxf = plank_xforms[key]
        local_rot = Euler((math.radians(90.0 + tx), 0.0, math.radians(tz)), "XYZ").to_matrix().to_4x4()
        shaft_m = pxf @ Matrix.Translation((lx, ly - prot * 0.45, lz)) @ local_rot
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=7,
            radius1=0.0044, radius2=0.0040, depth=prot + 0.014,
            matrix=shaft_m,
        )
        head_m = pxf @ Matrix.Translation((lx, ly - prot - 0.002, lz)) @ local_rot
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=8,
            radius1=0.0120, radius2=0.0098, depth=0.0054,
            matrix=head_m,
        )

    for f in bm.faces:
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new("RustyNailsMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("RustyNails", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_nail)
    kit.stamp_local_art_uv(obj, "xz_front")
    kit.set_smooth_by_angle(obj, 48.0)
    return obj


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    mat_pine_a = make_weathered_pine_material("Mat_AtticPine_A", "#775234", "#4D321D")
    mat_pine_b = make_weathered_pine_material("Mat_AtticPine_B", "#69472C", "#422A18")
    mat_pine_c = make_weathered_pine_material("Mat_AtticPine_C", "#835C3C", "#573921")
    mat_nail = make_rusty_nail_material()

    # Exact plank specs so nails derive mathematically from the EXACT same plank transforms!
    p_top = ((0.005, -0.014, 0.340), -3.2)
    p_bot = ((-0.008, -0.014, -0.335), 2.8)
    p_mid = ((0.010, -0.013, 0.008), -1.4)
    p_diag = ((0.000, -0.036, 0.004), 34.0)

    plank_xforms = {
        "top": Matrix.Translation(p_top[0]) @ Euler((0.0, math.radians(p_top[1]), 0.0), "XYZ").to_matrix().to_4x4(),
        "bottom": Matrix.Translation(p_bot[0]) @ Euler((0.0, math.radians(p_bot[1]), 0.0), "XYZ").to_matrix().to_4x4(),
        "mid": Matrix.Translation(p_mid[0]) @ Euler((0.0, math.radians(p_mid[1]), 0.0), "XYZ").to_matrix().to_4x4(),
        "diag": Matrix.Translation(p_diag[0]) @ Euler((0.0, math.radians(p_diag[1]), 0.0), "XYZ").to_matrix().to_4x4(),
    }

    parts: list[bpy.types.Object] = [
        build_splintered_plank("PlankTop", 0.945, 0.172, 0.022, p_top[0], p_top[1], 7031, mat_pine_a),
        build_splintered_plank("PlankBottom", 0.955, 0.176, 0.022, p_bot[0], p_bot[1], 7032, mat_pine_b),
        build_splintered_plank("PlankMid", 0.915, 0.145, 0.020, p_mid[0], p_mid[1], 7033, mat_pine_c),
        build_splintered_plank("PlankDiagonal", 1.120, 0.152, 0.022, p_diag[0], p_diag[1], 7034, mat_pine_a),
        build_rusted_nails(plank_xforms, mat_nail),
    ]

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "BoardedWindowPlanks"

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=list(bm.edges))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    # Wall-mount pivot alignment: centered in X and Z, back flush at Y_max = 0.000m (glTF z_min = 0.000m)!
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    coords = [v.co for v in obj.data.vertices]
    min_x, max_x = min(c.x for c in coords), max(c.x for c in coords)
    max_y = max(c.y for c in coords)
    min_z, max_z = min(c.z for c in coords), max(c.z for c in coords)
    cx = (min_x + max_x) * 0.5
    cz = (min_z + max_z) * 0.5

    # Keep inside 0.98m width & 0.94m height cleanly
    cur_w = max(max_x - min_x, 1e-5)
    cur_h = max(max_z - min_z, 1e-5)
    sc = min(0.975 / cur_w, 0.920 / cur_h)

    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - max_y) * sc
        v.co.z = (v.co.z - cz) * sc
    obj.data.update()

    kit.unwrap_smart_with_priority(obj, priority_vgroup=None, island_margin=0.006)

    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        obj, asset_id=ASSET_ID, tex_dir=TEX_DIR,
        bake_res=1024, base_res=512, orm_res=256, normal_res=256,
        ao_distance=0.25, ao_samples=48, strip_local_art_uv=True,
    )
    kit.assign_single_orm_material(
        obj, asset_id=ASSET_ID, img_base=img_base, img_orm=img_orm, img_norm=img_norm, normal_strength=0.65
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    chosen_q, size_kb = kit.export_budget_draco_glb(obj, glb_path=GLB_PATH, max_kb=62.0)
    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")

    rep = validator.validate_blender_object(
        obj, tier="secondary", cells=(4, 1), height_m=1.0, mount="wall_north", glb_path=GLB_PATH
    )
    rep.print_summary()

    paths = audit.render_audit_views(
        target_objects=[obj], render_dir=RENDER_DIR,
        engine="CYCLES", samples=32, resolution=768, include_silhouette=True,
        closeup_focus=(0.24, -0.04, 0.16),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
