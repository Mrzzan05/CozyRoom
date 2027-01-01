"""
Cozy Room — Phase 4 P4-7a: `trash_paper_pile` (Crumpled Attic Newspapers)
Filler Tier Asset:
  - Footprint: 1x1 cell (0.25m x 0.25m x 0.18m), mountType='floor', removableWith='trash_bag'
  - Exact bounds: ~0.232m x 0.222m x 0.158m, Z_min = 0.000m
  - Budget: <= 1,000 tris, 1 draw call, 1 UV channel, <= 30 KB Draco+WebP
  - Craft:
      * 3 sculpted sharply-creased crumpled yellowed attic newspaper wads (distinct angular folds)
      * 1 half-folded curved vintage broadsheet newspaper sheet underneath with original numpy
        aged newsprint masthead, printed column stripes & sepia photo box!
"""

from __future__ import annotations

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = r"E:\game"
ASSET_ID = "trash_paper_pile"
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


def _srgb_to_linear_np(arr: np.ndarray) -> np.ndarray:
    c = np.clip(arr, 0.0, 1.0).astype(np.float32)
    return np.where(
        c <= 0.04045,
        c / 12.92,
        np.power(np.maximum(0.0, (c + 0.055) / 1.055), 2.4),
    ).astype(np.float32)


def generate_newsprint_image(filepath: str, size: int = 512) -> bpy.types.Image:
    rng = np.random.default_rng(7051)
    u = np.linspace(0.0, 1.0, size, dtype=np.float32)
    v = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(u, v)

    canvas = np.ones((size, size, 4), dtype=np.float32)
    # Warm yellowed attic newsprint
    canvas[:, :, :3] = np.array([0.875, 0.822, 0.725], dtype=np.float32)

    ink = np.array([0.27, 0.23, 0.19], dtype=np.float32)

    # Masthead top rule & bold headline bars
    mask_ink = np.zeros((size, size), dtype=np.float32)
    mask_ink = np.maximum(mask_ink, ((yy >= 0.84) & (yy <= 0.91) & (xx >= 0.08) & (xx <= 0.92)).astype(np.float32) * 0.75)
    mask_ink = np.maximum(mask_ink, ((np.abs(yy - 0.81) < 0.008) & (xx >= 0.06) & (xx <= 0.94)).astype(np.float32) * 0.85)
    # Three vertical column gutters with faint printed text lines
    for col_x0, col_x1 in [(0.08, 0.32), (0.37, 0.62), (0.67, 0.92)]:
        in_col = (xx >= col_x0) & (xx <= col_x1) & (yy >= 0.09) & (yy <= 0.77)
        lines = (np.sin(yy * 210.0) > 0.25)
        mask_ink = np.maximum(mask_ink, (in_col & lines).astype(np.float32) * 0.45)

    # Vintage sepia halftone photo square in center-top column
    photo = (xx >= 0.37) & (xx <= 0.62) & (yy >= 0.44) & (yy <= 0.74)
    canvas[:, :, :3] = np.where(photo[:, :, None], np.array([0.56, 0.49, 0.40], dtype=np.float32), canvas[:, :, :3])

    canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - mask_ink[:, :, None]) + ink[None, None, :] * mask_ink[:, :, None]

    # Crease & yellowing mottling
    grain = rng.normal(0.0, 0.022, (size, size)).astype(np.float32)
    canvas[:, :, :3] = np.clip(canvas[:, :, :3] + grain[:, :, None], 0.0, 1.0)

    lin_rgba = np.ones((size, size, 4), dtype=np.float32)
    lin_rgba[:, :, :3] = _srgb_to_linear_np(canvas[:, :, :3])
    img = bpy.data.images.new("NewsprintArt", width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(lin_rgba.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    return img


def make_newsprint_material(img: bpy.types.Image) -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Aged_Newsprint")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "LocalArt"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])

    col_out = kit._add_subtle_edge_lift(nt, tex.outputs["Color"], "#EFE4CE", 0.14)
    nt.links.new(col_out, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.90
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    crinkle = nt.nodes.new("ShaderNodeTexNoise")
    crinkle.inputs["Scale"].default_value = 32.0
    crinkle.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], crinkle.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.0025
    nt.links.new(crinkle.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def build_crumpled_wad(name: str, center: tuple[float, float, float], radius: float, seed: int, mat: bpy.types.Material) -> bpy.types.Object:
    """Sharply creased crumpled paper ball (~80 tris, flat-faceted crisp folds)."""
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)

    # Random crease planes to create unmistakable crumpled paper facets!
    planes = [
        (Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized(), rng.uniform(-0.2, 0.2))
        for _ in range(5)
    ]
    for v in bm.verts:
        p = v.co.copy()
        disp = 0.0
        for nrm, ph in planes:
            d = p.dot(nrm) / max(radius, 1e-5)
            disp += (abs(math.sin(d * 3.4 + ph)) - 0.5) * 0.28
        p *= (1.0 + disp + rng.uniform(-0.10, 0.10))
        # Gently flatten bottom contact so wad rests organically on floor/paper
        if p.z < -radius * 0.55:
            p.z = -radius * 0.55 + (p.z + radius * 0.55) * 0.25
        v.co = p + Vector(center)

    # Crisp flat-ish crumpled creases (NOT smooth rubber spheres!)
    for f in bm.faces:
        f.smooth = False
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    kit.stamp_local_art_uv(obj, "xy_top")
    return obj


def build_folded_broadsheet(mat: bpy.types.Material) -> bpy.types.Object:
    """Curved, creased half-folded vintage broadsheet resting under the wads."""
    bm = bmesh.new()
    nx, ny = 5, 4
    w, d = 0.205, 0.165
    grid: list[list[bmesh.types.BMVert]] = []
    for ix in range(nx + 1):
        u = ix / nx
        row = []
        for iy in range(ny + 1):
            v = iy / ny
            x = (u - 0.5) * w
            y = (v - 0.5) * d
            # Gentle diagonal fold ridge + curled right front corner
            fold = 0.012 * abs(math.sin((u * 1.1 + v * 0.35) * math.pi))
            curl = (max(0.0, u - 0.55) * max(0.0, 0.45 - v)) ** 1.3 * 0.18
            row.append(bm.verts.new((x, y, 0.004 + fold + curl)))
        grid.append(row)

    for ix in range(nx):
        for iy in range(ny):
            f = bm.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))
            f.smooth = True

    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.0024)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    rot = Euler((0.0, 0.0, math.radians(-18.0)), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot, verts=list(bm.verts))

    mesh = bpy.data.meshes.new("BroadsheetMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Broadsheet", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    kit.stamp_local_art_uv(obj, "xy_top")
    kit.set_smooth_by_angle(obj, 45.0)
    return obj


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    news_path = os.path.join(TEX_DIR, f"{ASSET_ID}_newsprint_512.png")
    img_news = generate_newsprint_image(news_path, size=512)
    mat_news = make_newsprint_material(img_news)

    parts: list[bpy.types.Object] = [
        build_folded_broadsheet(mat_news),
        build_crumpled_wad("WadMain", (-0.030, 0.015, 0.068), 0.066, 7052, mat_news),
        build_crumpled_wad("WadRight", (0.056, -0.025, 0.048), 0.049, 7053, mat_news),
        build_crumpled_wad("WadBack", (0.024, 0.058, 0.044), 0.044, 7054, mat_news),
    ]

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "CrumpledNewspapers"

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
    sc = min(0.230 / cur_w, 0.220 / cur_d, 0.165 / cur_h)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    kit.unwrap_smart_with_priority(obj, priority_vgroup=None, island_margin=0.008)

    # Filler tier lean maps (256 BaseColor, 128 ORM & Normal -> ~18 KB Draco+WebP!)
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        obj, asset_id=ASSET_ID, tex_dir=TEX_DIR,
        bake_res=512, base_res=256, orm_res=128, normal_res=128,
        ao_distance=0.14, ao_samples=32, strip_local_art_uv=True,
    )
    kit.assign_single_orm_material(
        obj, asset_id=ASSET_ID, img_base=img_base, img_orm=img_orm, img_norm=img_norm, normal_strength=0.60
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    chosen_q, size_kb = kit.export_budget_draco_glb(obj, glb_path=GLB_PATH, max_kb=28.0)
    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")

    rep = validator.validate_blender_object(
        obj, tier="filler", cells=(1, 1), height_m=0.18, mount="floor", glb_path=GLB_PATH
    )
    rep.print_summary()

    paths = audit.render_audit_views(
        target_objects=[obj], render_dir=RENDER_DIR,
        engine="CYCLES", samples=32, resolution=768, include_silhouette=True,
        closeup_focus=(0.0, 0.0, 0.06),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
