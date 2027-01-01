"""
Cozy Room — Phase 4 Asset P4-4b: `frame_photo_small` (Small Attic Postcard Frame)
Reproducible Blender 5.3+ builder using Cozy Room stylized PBR kit,
original procedural numpy watercolor attic dusk rooftop postcard, Cycles OptiX
2x SSAA ORM bake, Draco+WebP GLB export, automated validation, and 5-view studio critique.

Coordinate & Pivot Standard (wall_north):
  - Blender Z-up, front facing -Y -> glTF 2.0 (export_yup=True) maps to Y-up, front +Z.
  - Back face flush at Y_max = 0.000m (glTF z_min = 0.000m).
  - Centered in X and Z (glTF centered in X and Y).
  - Catalog footprint: 2x1 cells (0.50m x 0.25m), heightMeters = 0.45m, mountType = wall_north.
  - Physical cottage landscape size: 0.482m W x 0.406m H x 0.030m D -> uniformScale = 1.037.

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() (preserves live Blender MCP).
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector

ROOT_DIR = r"E:\game"
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "stylized-pbr-and-baking", "scripts"))
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-asset-pipeline", "scripts"))
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-visual-critique-loop", "scripts"))

import cozy_pbr_kit as kit
import render_turntable_audit as audit
import validate_asset as validator

ASSET_ID = "frame_photo_small"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

FRAME_W = 0.482
FRAME_H = 0.406
FRAME_D = 0.030
MOULDING_W = 0.036

os.makedirs(SRC_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


# ==============================================================================
# ORIGINAL WATERCOLOR ATTIC ROOFTOP DUSK POSTCARD (NUMPY, 100% ORIGINAL)
# ==============================================================================


def _blend(canvas: np.ndarray, mask: np.ndarray, rgb: tuple[float, float, float], alpha: float = 1.0) -> None:
    a = np.clip(mask * alpha, 0.0, 1.0)[:, :, None]
    col = np.array(rgb, dtype=np.float32)[None, None, :]
    canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - a) + col * a


def _srgb_to_linear_np(arr: np.ndarray) -> np.ndarray:
    c = np.clip(arr, 0.0, 1.0).astype(np.float32)
    return np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4)).astype(np.float32)


def generate_attic_dusk_postcard_image(filepath: str, size: int = 1024) -> bpy.types.Image:
    """
    Paints an original cozy watercolor postcard of sunlit-dusk attic rooftops,
    a warm glowing golden dormer window, terracotta gables, crescent moon, starry
    twilight mist, and a tiny curled rooftop cat silhouette, framed by a clean
    cream deckle postcard margin.
    """
    rng = np.random.default_rng(4042)
    y_lin = np.linspace(0.0, 1.0, size, dtype=np.float32)  # 0=bottom, 1=top
    x_lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(x_lin, y_lin)

    canvas = np.ones((size, size, 4), dtype=np.float32)
    # Warm cream postcard paper border
    canvas[:, :, :3] = np.array([0.962, 0.930, 0.865], dtype=np.float32)

    # Smooth watercolor noise
    fine = rng.normal(0.0, 0.011, (size, size)).astype(np.float32)
    cg = rng.normal(0.0, 1.0, (28, 28)).astype(np.float32)
    gy = np.linspace(0, 27, size)
    gx = np.linspace(0, 27, size)
    iy0, ix0 = np.floor(gy).astype(int), np.floor(gx).astype(int)
    iy1, ix1 = np.minimum(iy0 + 1, 27), np.minimum(ix0 + 1, 27)
    fy, fx = (gy - iy0)[:, None], (gx - ix0)[None, :]
    coarse = (
        cg[iy0[:, None], ix0[None, :]] * (1 - fy) * (1 - fx)
        + cg[iy0[:, None], ix1[None, :]] * (1 - fy) * fx
        + cg[iy1[:, None], ix0[None, :]] * fy * (1 - fx)
        + cg[iy1[:, None], ix1[None, :]] * fy * fx
    ).astype(np.float32)

    # Inner painted postcard window (clean 6.5% cream deckle margin)
    in_art = (xx >= 0.065) & (xx <= 0.935) & (yy >= 0.085) & (yy <= 0.925)
    art_m = in_art.astype(np.float32)

    # 1. Layered Apricot -> Dusty Rose -> Twilight Indigo Watercolor Dusk Sky
    sy = np.clip((yy - 0.24) / 0.68, 0.0, 1.0)
    # Organic watercolor horizon ripple
    sy_w = np.clip(sy + 0.032 * coarse, 0.0, 1.0)

    c_bot = np.array([0.96, 0.75, 0.49], dtype=np.float32)  # Warm golden-hour apricot
    c_mid = np.array([0.79, 0.49, 0.47], dtype=np.float32)  # Dusty rose dusk
    c_top = np.array([0.22, 0.30, 0.46], dtype=np.float32)  # Cozy rainy-twilight indigo

    t1 = np.clip(sy_w / 0.48, 0.0, 1.0)[:, :, None]
    t2 = np.clip((sy_w - 0.44) / 0.56, 0.0, 1.0)[:, :, None]
    sky = c_bot[None, None, :] * (1.0 - t1) + c_mid[None, None, :] * t1
    sky = sky * (1.0 - t2) + c_top[None, None, :] * t2

    # Soft peach clouds sweeping across mid-sky
    for (cx, cy, rx, ry, col_c, alp) in [
        (0.32, 0.62, 0.24, 0.048, (0.95, 0.77, 0.61), 0.42),
        (0.68, 0.54, 0.26, 0.052, (0.97, 0.80, 0.59), 0.46),
        (0.52, 0.73, 0.22, 0.036, (0.76, 0.56, 0.60), 0.30),
    ]:
        d_cl = np.hypot((xx - cx) / rx, (yy - cy) / ry) + 0.16 * coarse
        cl_m = np.clip(1.0 - d_cl, 0.0, 1.0) ** 1.4
        sky = sky * (1.0 - cl_m[:, :, None] * alp) + np.array(col_c)[None, None, :] * (cl_m[:, :, None] * alp)

    canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - art_m[:, :, None]) + sky * art_m[:, :, None]

    # 2. Luminous Pale-Cream Crescent Moon & Soft Twinkling Evening Stars
    mx, my = 0.74, 0.79
    r_m1 = np.hypot(xx - mx, yy - my)
    r_m2 = np.hypot(xx - (mx + 0.024), yy - (my + 0.012))
    # Soft moon halo
    halo_m = np.clip(1.0 - r_m1 / 0.14, 0.0, 1.0) ** 2.2 * art_m
    _blend(canvas, halo_m, (1.0, 0.93, 0.74), alpha=0.28)
    # Crisp crescent
    cres = np.clip((0.052 - r_m1) / 0.004, 0.0, 1.0) * np.clip((r_m2 - 0.044) / 0.004, 0.0, 1.0) * art_m
    _blend(canvas, cres, (0.99, 0.96, 0.85), alpha=0.98)

    # Gentle twilight stars
    for (stx, sty, strad) in [
        (0.22, 0.82, 0.008),
        (0.36, 0.86, 0.006),
        (0.55, 0.83, 0.007),
        (0.84, 0.84, 0.006),
        (0.62, 0.76, 0.005),
    ]:
        sr = np.hypot(xx - stx, yy - sty)
        _blend(canvas, np.clip((strad - sr) / 0.003, 0.0, 1.0) * art_m, (1.0, 0.96, 0.86), alpha=0.88)

    # 3. Distant Misty Ridge Rooflines (soft mauve-terracotta silhouette)
    dist_y = 0.34 + 0.045 * np.sin(xx * 9.0 + 0.5) + 0.03 * np.abs(((xx * 3.2) % 1.0) - 0.5)
    dist_m = np.clip((dist_y - yy) / 0.006, 0.0, 1.0) * art_m
    _blend(canvas, dist_m, (0.45, 0.33, 0.39), alpha=0.85)

    # 4. Midground Left Pitched Terracotta Attic Roof & Chimney Stack
    # Left roof slope rising toward x=0.27 peak at y=0.51
    roof_l_y = 0.50 - 0.78 * np.abs(xx - 0.25)
    roof_l = np.clip((roof_l_y - yy) / 0.005, 0.0, 1.0) * (xx < 0.52).astype(np.float32) * art_m
    _blend(canvas, roof_l, (0.52, 0.27, 0.24), alpha=0.96)
    # Warm sunset edge highlight along left roof ridge
    ridge_l = np.clip((0.012 - np.abs(yy - roof_l_y)) / 0.005, 0.0, 1.0) * (xx > 0.25) * (xx < 0.48) * art_m
    _blend(canvas, ridge_l, (0.86, 0.54, 0.35), alpha=0.65)

    # Brick chimney on left roof + tiny curled cat silhouette!
    chim = ((xx >= 0.145) & (xx <= 0.205) & (yy >= 0.38) & (yy <= 0.535)).astype(np.float32) * art_m
    chim_cap = ((xx >= 0.138) & (xx <= 0.212) & (yy >= 0.532) & (yy <= 0.548)).astype(np.float32) * art_m
    _blend(canvas, np.maximum(chim, chim_cap), (0.33, 0.20, 0.21), alpha=0.96)
    # Tiny rooftop cat sitting on chimney cap looking at moon
    cat_body = np.clip((0.019 - np.hypot((xx - 0.174) * 1.1, (yy - 0.562) * 0.9)) / 0.003, 0.0, 1.0) * art_m
    cat_head = np.clip((0.012 - np.hypot(xx - 0.181, yy - 0.583)) / 0.0025, 0.0, 1.0) * art_m
    _blend(canvas, np.maximum(cat_body, cat_head), (0.20, 0.14, 0.17), alpha=0.95)

    # 5. Hero Right Attic Gable Roof + Warm Glowing Golden Dormer Window!
    roof_r_y = 0.58 - 0.86 * np.abs(xx - 0.68)
    roof_r = np.clip((roof_r_y - yy) / 0.005, 0.0, 1.0) * (xx > 0.34).astype(np.float32) * art_m
    _blend(canvas, roof_r, (0.36, 0.22, 0.23), alpha=0.98)

    # Subtle terracotta tile shingle texture stripes on hero roof
    tile_wave = (0.5 + 0.5 * np.sin(yy * 185.0)) * roof_r
    _blend(canvas, tile_wave, (0.48, 0.28, 0.24), alpha=0.22)

    # Warm apricot-gold dormer eave highlight
    ridge_r = np.clip((0.013 - np.abs(yy - roof_r_y)) / 0.005, 0.0, 1.0) * (xx >= 0.38) * (xx <= 0.69) * art_m
    _blend(canvas, ridge_r, (0.88, 0.58, 0.38), alpha=0.62)

    # Foreground dark eaves wall below roofs
    wall_fg = (yy < 0.24).astype(np.float32) * art_m
    _blend(canvas, wall_fg, (0.23, 0.16, 0.18), alpha=0.96)

    # Hero Glowing Attic Dormer Window (warm cozy lantern beacon!)
    wx0, wx1, wy0, wy1 = 0.585, 0.725, 0.255, 0.425
    # Warm golden window glow aura spilling onto dark roof tiles!
    w_aura = np.clip(1.0 - np.hypot((xx - 0.655) / 0.22, (yy - 0.340) / 0.20), 0.0, 1.0) ** 1.9 * art_m
    _blend(canvas, w_aura, (0.98, 0.76, 0.38), alpha=0.36)

    # Dormer timber frame
    dorm_frame = ((xx >= wx0 - 0.014) & (xx <= wx1 + 0.014) & (yy >= wy0 - 0.012) & (yy <= wy1 + 0.016)).astype(np.float32) * art_m
    _blend(canvas, dorm_frame, (0.22, 0.14, 0.14), alpha=0.98)
    # Dormer gable cap
    dorm_cap_y = wy1 + 0.068 - 0.65 * np.abs(xx - 0.655)
    dorm_cap = (yy >= wy1 + 0.012) & (yy <= dorm_cap_y) & (xx >= wx0 - 0.025) & (xx <= wx1 + 0.025)
    _blend(canvas, dorm_cap.astype(np.float32) * art_m, (0.28, 0.17, 0.17), alpha=0.98)

    # Glowing amber-cream window glass panes
    glass = ((xx >= wx0) & (xx <= wx1) & (yy >= wy0) & (yy <= wy1)).astype(np.float32) * art_m
    # Bright warm lamp center inside window
    lamp_c = np.clip(1.0 - np.hypot((xx - 0.640) / 0.11, (yy - 0.315) / 0.12), 0.0, 1.0)
    _blend(canvas, glass, (0.96, 0.74, 0.36), alpha=0.98)
    _blend(canvas, glass * lamp_c, (1.00, 0.94, 0.74), alpha=0.92)

    # Dark window cross muntins
    munt_v = (np.abs(xx - 0.655) < 0.0075) & (glass > 0.5)
    munt_h = (np.abs(yy - 0.340) < 0.0075) & (glass > 0.5)
    _blend(canvas, np.maximum(munt_v, munt_h).astype(np.float32), (0.25, 0.16, 0.15), alpha=0.96)

    # Second distant warm mini window on left house
    w2 = ((xx >= 0.255) & (xx <= 0.305) & (yy >= 0.165) & (yy <= 0.235)).astype(np.float32) * art_m
    _blend(canvas, w2, (0.98, 0.80, 0.44), alpha=0.92)

    # 6. Delicate Warm Watercolor Paper Tooth across whole postcard (convert sRGB -> Blender linear!)
    grain_mod = 1.0 + fine + coarse * 0.015
    canvas[:, :, :3] = np.clip(canvas[:, :, :3] * grain_mod[:, :, None], 0.0, 1.0)
    canvas[:, :, :3] = _srgb_to_linear_np(canvas[:, :, :3])
    canvas[:, :, 3] = 1.0

    img = bpy.data.images.new(f"_{ASSET_ID}_PostcardArtSrc", width=size, height=size, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(canvas.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


# ==============================================================================
# MATERIALS & GEOMETRY
# ==============================================================================


def make_postcard_material(art_img: bpy.types.Image) -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_PostcardWatercolor")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "LocalArt"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = art_img
    tex.extension = "EXTEND"
    nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    # Subtle matte-satin postcard glass finish
    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def build_mitered_frame_ring(
    name: str,
    outer_w: float,
    outer_h: float,
    profile_pts: list[tuple[float, float]],
    mat: bpy.types.Material,
    smooth_angle: float = 38.0,
) -> bpy.types.Object:
    hw, hh = outer_w * 0.5, outer_h * 0.5
    corners_sign = [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)]
    bm = bmesh.new()
    rings = []
    for sx, sz in corners_sign:
        ring = [bm.verts.new((sx * (hw - inset), y_val, sz * (hh - inset))) for inset, y_val in profile_pts]
        rings.append(ring)
    n_p = len(profile_pts)
    for c_idx in range(4):
        r0, r1 = rings[c_idx], rings[(c_idx + 1) % 4]
        for p_idx in range(n_p):
            pn = (p_idx + 1) % n_p
            bm.faces.new((r0[p_idx], r1[p_idx], r1[pn], r0[pn]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=0.0014,
        offset_type="OFFSET",
        segments=1,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
    )
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    kit.set_smooth_by_angle(obj, smooth_angle)
    return obj


def build() -> None:
    kit.clear_scene()

    art_src_path = os.path.join(TEX_DIR, f"{ASSET_ID}_postcard_src.png")
    art_img = generate_attic_dusk_postcard_image(art_src_path, size=1024)

    # Warm honey-pine cottage frame + oatmeal linen backing + masking tape corners + brass sawtooth back
    mat_pine = kit.make_wood_material(
        "Mat_HoneyPine_Frame",
        col_light_hex="#A47040",
        col_dark_hex="#6D4624",
        grain_axis="X",
        rough_base=0.50,
        edge_lift_hex="#D6A570",
        edge_lift_strength=0.16,
        plank_seed=7.2,
    )
    mat_linen_mat = kit.make_fabric_material(
        "Mat_OatmealLinen_Mat",
        base_hex="#ECE1CE",
        weave_scale=110.0,
        roughness=0.92,
        bump_strength=0.08,
    )
    mat_tape = kit.make_paper_material(
        "Mat_MaskingTape_Corner",
        base_hex="#D8C28C",
        roughness=0.83,
    )
    mat_backboard = kit.make_wood_material(
        "Mat_WalnutHardboard_Back",
        col_light_hex="#6D4C35",
        col_dark_hex="#4C3322",
        grain_axis="X",
        rough_base=0.68,
        edge_lift_strength=0.05,
        plank_seed=2.1,
    )
    mat_brass = kit.make_metal_material(
        "Mat_BrassSawtooth",
        light_hex="#D9B55B",
        dark_hex="#9B7932",
        metallic=0.84,
        roughness=0.36,
    )
    mat_iron = kit.make_metal_material(
        "Mat_IronClips",
        light_hex="#4C4744",
        dark_hex="#2F2B28",
        metallic=0.80,
        roughness=0.45,
    )
    mat_postcard = make_postcard_material(art_img)

    parts: list[bpy.types.Object] = []

    # 1. Warm Honey-Pine Mitered Cottage Frame (flush back at Y_max = 0.000!)
    pine_profile = [
        (0.000, 0.000),
        (0.000, -0.025),
        (0.005, -0.0295),
        (0.014, -0.030),
        (0.026, -0.028),
        (0.034, -0.024),
        (0.036, -0.014),
        (0.026, -0.014),
        (0.026, -0.004),
        (0.016, 0.000),
    ]
    parts.append(
        build_mitered_frame_ring(
            "HoneyPineFrame", FRAME_W, FRAME_H, pine_profile, mat_pine, smooth_angle=40.0
        )
    )

    # 2. Recessed Oatmeal-Linen Backing Board inside frame
    inner_w = FRAME_W - 2.0 * (MOULDING_W - 0.003)
    inner_h = FRAME_H - 2.0 * (MOULDING_W - 0.003)
    kit.add_beveled_box(
        parts,
        "OatmealLinenBoard",
        center=(0.0, -0.0135, 0.0),
        size=(inner_w, 0.004, inner_h),
        bevel_width=0.0008,
        segments=1,
        mat=mat_linen_mat,
    )

    # 3. Hand-Mounted Slightly Tilted Watercolor Attic Postcard (+1.7 deg natural warmth!)
    card_w = inner_w - 0.068
    card_h = inner_h - 0.062
    bm_card = bmesh.new()
    v0 = bm_card.verts.new((-card_w * 0.5, -0.0172, -card_h * 0.5))
    v1 = bm_card.verts.new((card_w * 0.5, -0.0172, -card_h * 0.5))
    v2 = bm_card.verts.new((card_w * 0.5, -0.0172, card_h * 0.5))
    v3 = bm_card.verts.new((-card_w * 0.5, -0.0172, card_h * 0.5))
    f_card = bm_card.faces.new((v0, v1, v2, v3))
    f_card.normal_update()
    if f_card.normal.y > 0:
        f_card.normal_flip()
    # Slight cardstock thickness behind the front face so it casts crisp micro-shadow onto linen!
    extr = bmesh.ops.extrude_face_region(bm_card, geom=[f_card])
    back_verts = [e for e in extr["geom"] if isinstance(e, bmesh.types.BMVert)]
    for bv in back_verts:
        bv.co.y += 0.0018
    bmesh.ops.recalc_face_normals(bm_card, faces=list(bm_card.faces))

    card_mesh = bpy.data.meshes.new("AtticPostcard")
    bm_card.to_mesh(card_mesh)
    bm_card.free()
    card_obj = bpy.data.objects.new("AtticPostcard", card_mesh)
    bpy.context.scene.collection.objects.link(card_obj)
    card_obj.data.materials.append(mat_postcard)
    kit.stamp_local_art_uv(card_obj, mode="xz_norm")
    # Apply gentle handmade tilt AFTER stamping LocalArt UV so painting tilts with the cardstock!
    card_obj.rotation_euler = Euler((0.0, math.radians(1.6), 0.0), "XYZ")
    vg_art = card_obj.vertex_groups.new(name="UV_BOOST_ART")
    vg_art.add([v.index for v in card_obj.data.vertices], 1.0, "REPLACE")
    parts.append(card_obj)

    # 4. Story Detail — Two Angled Cream Masking-Tape Strips Holding Postcard Corners!
    # Top-left and bottom-right echoing the Cozy Room Renovation Notebook washi-tape aesthetic
    kit.add_beveled_box(
        parts,
        "MaskingTape_TopLeft",
        center=(-card_w * 0.45, -0.0182, card_h * 0.45),
        size=(0.056, 0.0014, 0.016),
        bevel_width=0.0004,
        segments=1,
        mat=mat_tape,
        rotation=(0.0, math.radians(-38.0), 0.0),
    )
    kit.add_beveled_box(
        parts,
        "MaskingTape_BotRight",
        center=(card_w * 0.45, -0.0182, -card_h * 0.45),
        size=(0.054, 0.0014, 0.016),
        bevel_width=0.0004,
        segments=1,
        mat=mat_tape,
        rotation=(0.0, math.radians(-34.0), 0.0),
    )

    # 5. 360-Degree Rear Craft (Walnut Hardboard Back, Brass Sawtooth Hanger, Clips, Folded Easel Strut)
    back_w = FRAME_W - 0.048
    back_h = FRAME_H - 0.048
    kit.add_beveled_box(
        parts,
        "WalnutBackboard",
        center=(0.0, -0.0082, 0.0),
        size=(back_w, 0.007, back_h),
        bevel_width=0.0012,
        segments=1,
        mat=mat_backboard,
    )
    # Recessed folded tabletop easel stand leg on the back (gives authentic frame silhouette from rear!)
    kit.add_beveled_box(
        parts,
        "FoldedEaselLeg",
        center=(0.0, -0.0036, -0.045),
        size=(0.068, 0.0026, 0.165),
        bevel_width=0.0008,
        segments=1,
        mat=mat_backboard,
    )
    # Brass hinge bar at top of easel leg
    kit.add_beveled_box(
        parts,
        "EaselBrassHinge",
        center=(0.0, -0.0025, 0.036),
        size=(0.064, 0.0022, 0.010),
        bevel_width=0.0006,
        segments=1,
        mat=mat_brass,
    )
    # Stamped brass sawtooth wall hanger at top center (flush inside Y <= 0.000)
    kit.add_beveled_box(
        parts,
        "BrassSawtoothHanger",
        center=(0.0, -0.0028, back_h * 0.42),
        size=(0.062, 0.0032, 0.012),
        bevel_width=0.0008,
        segments=1,
        mat=mat_brass,
    )
    # 4 iron corner retaining clips
    for idx_c, (cx, cz, ang) in enumerate([
        (-back_w * 0.46, 0.08, 0.25),
        (back_w * 0.46, 0.08, -0.25),
        (-back_w * 0.46, -0.08, -0.20),
        (back_w * 0.46, -0.08, 0.22),
    ]):
        kit.add_beveled_box(
            parts,
            f"BackClip_{idx_c}",
            center=(cx, -0.0034, cz),
            size=(0.019, 0.0024, 0.008),
            bevel_width=0.0006,
            segments=1,
            mat=mat_iron,
            rotation=(0.0, ang, 0.0),
        )

    # 6. Join into 1 mesh & align back plane to exact Y_max = 0.000m
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()

    asset = bpy.context.active_object
    asset.name = "AtticPostcardFrame"
    asset.data.name = "AtticPostcardFrameMesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    xs = [v.co.x for v in asset.data.vertices]
    ys = [v.co.y for v in asset.data.vertices]
    zs = [v.co.z for v in asset.data.vertices]
    cx = 0.5 * (min(xs) + max(xs))
    cz = 0.5 * (min(zs) + max(zs))
    ymax = max(ys)
    for v in asset.data.vertices:
        v.co.x -= cx
        v.co.y -= ymax
        v.co.z -= cz
    asset.data.update()

    # 7. Clean UV unwrap + 2.6x texel priority on the watercolor postcard face!
    bake_uv = asset.data.uv_layers.new(name="BakeUV")
    asset.data.uv_layers.active = bake_uv
    bake_uv.active_render = True

    bpy.ops.object.select_all(action="DESELECT")
    asset.select_set(True)
    bpy.context.view_layer.objects.active = asset
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(58.0), island_margin=0.005, area_weight=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")

    vg_idx = asset.vertex_groups["UV_BOOST_ART"].index
    art_verts = {
        v.index for v in asset.data.vertices if any(g.group == vg_idx for g in v.groups)
    }
    bm = bmesh.new()
    bm.from_mesh(asset.data)
    uv_lay = bm.loops.layers.uv["BakeUV"]
    art_loops = [
        lp for f in bm.faces if all(v.index in art_verts for v in f.verts) for lp in f.loops
    ]
    if art_loops:
        cu = sum(lp[uv_lay].uv.x for lp in art_loops) / len(art_loops)
        cv = sum(lp[uv_lay].uv.y for lp in art_loops) / len(art_loops)
        for lp in art_loops:
            lp[uv_lay].uv.x = cu + (lp[uv_lay].uv.x - cu) * 2.65
            lp[uv_lay].uv.y = cv + (lp[uv_lay].uv.y - cv) * 2.65
    bm.to_mesh(asset.data)
    bm.free()
    asset.data.update()

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.006)
    bpy.ops.object.mode_set(mode="OBJECT")
    asset.vertex_groups.clear()

    # 8. 2x Supersampled Cycles OptiX ORM Bake
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        asset,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=256,
        ao_distance=0.20,
        ao_samples=48,
        warm_ao_floor=(0.74, 0.70, 0.66),
        orm_ao_floor=0.60,
        strip_local_art_uv=True,
    )

    if art_img.name in bpy.data.images:
        bpy.data.images.remove(art_img, do_unlink=True)

    kit.assign_single_orm_material(
        asset,
        asset_id=ASSET_ID,
        img_base=img_base,
        img_orm=img_orm,
        img_norm=img_norm,
        normal_strength=0.45,
    )

    # 9. Export Draco + WebP GLB (Secondary budget <= 65 KB!) and save .blend
    chosen_q, size_kb = kit.export_budget_draco_glb(
        asset,
        glb_path=GLB_PATH,
        max_kb=60.0,
        qualities=(84, 78, 72, 66, 60, 54, 48),
    )
    print(f"[{ASSET_ID}] Exported {GLB_PATH} (WebP q={chosen_q}, {size_kb:.1f} KB)")

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[{ASSET_ID}] Saved {BLEND_PATH}")

    # 10. Validate Blender mesh + GLB budgets (Secondary tier!)
    rep = validator.validate_blender_object(
        asset,
        tier="secondary",
        cells=(2, 1),
        height_m=0.45,
        mount="wall_north",
        glb_path=GLB_PATH,
    )
    rep.print_summary()
    if not rep.ok:
        raise RuntimeError(f"Validation failed for {ASSET_ID}: {rep.failures}")

    # 11. Render 5 studio critique views (4 angles + silhouette check)
    paths = audit.render_audit_views(
        target_objects=[asset],
        render_dir=RENDER_DIR,
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
        closeup_focus=(0.0, -0.02, 0.0),
    )
    print(f"[{ASSET_ID}] Rendered audit views: {paths}")


if __name__ == "__main__":
    build()
