"""
Cozy Room — Phase 4 P4-7a: `broken_loose_floorboard` (Loose Cracked Floorboard)
Secondary Tier Asset:
  - Footprint: 3x1 cells (0.75m x 0.25m x 0.08m), mountType='floor', removableWith='crowbar'
  - Exact bounds: ~0.720m W x 0.215m D x 0.078m H, Z_min = 0.000m -> uniformScale ~1.02
  - Budget: 1,000–4,000 tris, 1 draw call, 1 UV channel, <= 65 KB Draco+WebP
  - 3-Layer Craft:
      * Aged dark-oak floorboard fractured cleanly across a jagged diagonal wood split
      * Left anchored half with tongue-and-groove edge lip + right warped/lifted splintered half
        angled upward ~8.5 deg casting a crisp cozy gap shadow on the floor!
      * Detached broken oak splinter shard resting beside the fracture
      * 4 crooked protruding rusted iron floor nails begging to be pried loose with the crowbar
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
ASSET_ID = "broken_loose_floorboard"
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

TARGET_H = 0.078


def make_aged_oak_material(name: str, base_hex: str, grain_hex: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.8, 14.0, 14.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 9.5
    grain.inputs["Detail"].default_value = 7.0
    grain.inputs["Distortion"].default_value = 1.6
    nt.links.new(mp.outputs["Vector"], grain.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = kit.hex_to_linear(grain_hex)
    mix.inputs["B"].default_value = kit.hex_to_linear(base_hex)
    nt.links.new(grain.outputs["Fac"], mix.inputs["Factor"])

    col_out = kit._add_subtle_edge_lift(nt, mix.outputs["Result"], "#BD9162", 0.14)
    nt.links.new(col_out, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.64
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.0028
    nt.links.new(grain.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def build_board_half(
    name: str,
    x_start: float,
    x_end: float,
    width_y: float,
    thick_z: float,
    jagged_side: str,  # "right" or "left"
    lift_angle_deg: float,
    twist_x_deg: float,
    z_base: float,
    seed: int,
    mat_oak: bpy.types.Material,
    mat_splinter: bpy.types.Material,
) -> bpy.types.Object:
    rng = random.Random(seed)
    bm = bmesh.new()
    nx = 10
    ny = 7
    half_y = width_y * 0.5
    jag = [rng.uniform(-0.026, 0.032) for _ in range(ny + 1)]
    # Add diagonal fracture trend
    for iy in range(ny + 1):
        jag[iy] += ((iy / ny) - 0.5) * 0.052

    top_g: list[list[bmesh.types.BMVert]] = []
    bot_g: list[list[bmesh.types.BMVert]] = []

    for ix in range(nx + 1):
        u = ix / nx
        tr = []
        br = []
        for iy in range(ny + 1):
            v = iy / ny
            x = x_start + u * (x_end - x_start)
            y = (v - 0.5) * width_y
            if jagged_side == "right" and ix == nx:
                x += jag[iy]
            elif jagged_side == "left" and ix == 0:
                x += jag[iy]

            # Subtle cup warp across plank width
            cup = 0.0026 * ((v - 0.5) * 2.0) ** 2
            vt = bm.verts.new((x, y, thick_z + cup))
            vb = bm.verts.new((x, y, cup))
            tr.append(vt)
            br.append(vb)
        top_g.append(tr)
        bot_g.append(br)

    for ix in range(nx):
        for iy in range(ny):
            f_t = bm.faces.new((top_g[ix][iy], top_g[ix + 1][iy], top_g[ix + 1][iy + 1], top_g[ix][iy + 1]))
            f_t.material_index = 0
            f_t.smooth = True
            f_b = bm.faces.new((bot_g[ix][iy], bot_g[ix][iy + 1], bot_g[ix + 1][iy + 1], bot_g[ix + 1][iy]))
            f_b.material_index = 0
            f_b.smooth = True

    for ix in range(nx):
        f_f = bm.faces.new((top_g[ix][0], bot_g[ix][0], bot_g[ix + 1][0], top_g[ix + 1][0]))
        f_f.material_index = 0
        f_f.smooth = True
        f_bk = bm.faces.new((top_g[ix][ny], top_g[ix + 1][ny], bot_g[ix + 1][ny], bot_g[ix][ny]))
        f_bk.material_index = 0
        f_bk.smooth = True

    for iy in range(ny):
        f_l = bm.faces.new((top_g[0][iy], top_g[0][iy + 1], bot_g[0][iy + 1], bot_g[0][iy]))
        f_l.material_index = 1 if jagged_side == "left" else 0
        f_l.smooth = True
        f_r = bm.faces.new((top_g[nx][iy], bot_g[nx][iy], bot_g[nx][iy + 1], top_g[nx][iy + 1]))
        f_r.material_index = 1 if jagged_side == "right" else 0
        f_r.smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    sharp = [e for e in bm.edges if e.calc_face_angle(0.0) > math.radians(48.0)]
    if sharp:
        bmesh.ops.bevel(bm, geom=sharp, offset=0.0024, segments=1, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    # Pivot lifted half cleanly near its seated inner end
    pivot_x = x_start if lift_angle_deg < 0 else x_end
    rot_m = Euler((math.radians(twist_x_deg), math.radians(lift_angle_deg), 0.0), "XYZ").to_matrix().to_4x4()
    xform = Matrix.Translation((pivot_x, 0.0, z_base)) @ rot_m @ Matrix.Translation((-pivot_x, 0.0, 0.0))
    bmesh.ops.transform(bm, matrix=xform, verts=list(bm.verts))

    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_oak)
    obj.data.materials.append(mat_splinter)
    kit.stamp_local_art_uv(obj, "xy_top")
    kit.set_smooth_by_angle(obj, 42.0)
    return obj


def build_bent_floor_nails(mat_nail: bpy.types.Material) -> bpy.types.Object:
    bm = bmesh.new()
    # (x, y, z_base, height, tilt_x, tilt_y)
    specs = [
        (-0.29, -0.055, 0.018, 0.022, 6.0, -14.0),
        (-0.27, 0.052, 0.018, 0.016, -8.0, 8.0),
        (0.24, -0.048, 0.048, 0.026, -15.0, 22.0),  # protruding crooked nail on lifted plank!
        (0.29, 0.045, 0.055, 0.020, 10.0, -12.0),
    ]
    for nx, ny, nz, h, tx, ty in specs:
        rot = Euler((math.radians(tx), math.radians(ty), 0.0), "XYZ").to_matrix().to_4x4()
        shaft_m = Matrix.Translation((nx, ny, nz + h * 0.4)) @ rot
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=7,
            radius1=0.0038, radius2=0.0034, depth=h, matrix=shaft_m,
        )
        head_offset = (rot @ Vector((0.0, 0.0, h * 0.90)))
        head_m = Matrix.Translation((nx + head_offset.x, ny + head_offset.y, nz + head_offset.z)) @ rot
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=8,
            radius1=0.0105, radius2=0.0088, depth=0.0046, matrix=head_m,
        )
    for f in bm.faces:
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new("FloorNailsMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("FloorNails", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_nail)
    kit.stamp_local_art_uv(obj, "xy_top")
    kit.set_smooth_by_angle(obj, 48.0)
    return obj


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    mat_oak = make_aged_oak_material("Mat_DarkOak_Floor", "#875C36", "#583A1F")
    mat_splinter = make_aged_oak_material("Mat_FreshSplinter", "#B88A5B", "#8D643D")
    mat_nail = kit.make_metal_material("Mat_FloorNail_Rust", light_hex="#6A4E3E", dark_hex="#3B2F2A", metallic=0.76, roughness=0.50)

    parts: list[bpy.types.Object] = [
        # Left seated broken half
        build_board_half(
            "BoardLeft", -0.355, -0.010, 0.195, 0.022,
            jagged_side="right", lift_angle_deg=1.4, twist_x_deg=-1.5, z_base=0.000,
            seed=7041, mat_oak=mat_oak, mat_splinter=mat_splinter,
        ),
        # Right warped & lifted splintered half (angled upward so light & shadow reveal the loose board!)
        build_board_half(
            "BoardRightLifted", 0.005, 0.355, 0.195, 0.022,
            jagged_side="left", lift_angle_deg=-8.2, twist_x_deg=3.5, z_base=0.003,
            seed=7042, mat_oak=mat_oak, mat_splinter=mat_splinter,
        ),
        build_bent_floor_nails(mat_nail),
    ]

    # Small loose detached wood splinter chip resting near front crack
    kit.add_beveled_box(
        parts, "LooseSplinterShard",
        center=(0.045, -0.105, 0.006),
        size=(0.115, 0.022, 0.009),
        bevel_width=0.002, segments=1, mat=mat_splinter,
        rotation=(0.0, math.radians(-3.0), math.radians(-16.0)),
    )

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "LooseCrackedFloorboard"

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
    cur_h = max(max(c.z for c in coords) - min_z, 1e-5)
    cur_w = max(max(c.x for c in coords) - min(c.x for c in coords), 1e-5)
    # Uniformly fit inside 0.725m x 0.225m x 0.078m
    sc = min(0.725 / cur_w, TARGET_H / cur_h)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    kit.unwrap_smart_with_priority(obj, priority_vgroup=None, island_margin=0.006)

    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        obj, asset_id=ASSET_ID, tex_dir=TEX_DIR,
        bake_res=1024, base_res=512, orm_res=256, normal_res=256,
        ao_distance=0.18, ao_samples=48, strip_local_art_uv=True,
    )
    kit.assign_single_orm_material(
        obj, asset_id=ASSET_ID, img_base=img_base, img_orm=img_orm, img_norm=img_norm, normal_strength=0.65
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    chosen_q, size_kb = kit.export_budget_draco_glb(obj, glb_path=GLB_PATH, max_kb=62.0)
    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")

    rep = validator.validate_blender_object(
        obj, tier="secondary", cells=(3, 1), height_m=0.08, mount="floor", glb_path=GLB_PATH
    )
    rep.print_summary()

    paths = audit.render_audit_views(
        target_objects=[obj], render_dir=RENDER_DIR,
        engine="CYCLES", samples=32, resolution=768, include_silhouette=True,
        closeup_focus=(0.10, -0.02, 0.032),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
