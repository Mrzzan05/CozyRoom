"""
Cozy Room — Phase 4 Asset P4-4a: `frame_art_large` (Botanical Wall Print)
Reproducible Blender 5.3+ builder using Cozy Room stylized PBR kit,
original procedural numpy botanical herbarium plate, Cycles OptiX 2x SSAA ORM bake,
Draco+WebP GLB export, automated validation, and 5-view studio critique renders.

Coordinate & Pivot Standard (wall_west / wall_north):
  - Blender Z-up, front facing -Y -> glTF 2.0 (export_yup=True) maps to Y-up, front +Z.
  - Back face flush at Y_max = 0.000m (glTF z_min = 0.000m).
  - Centered in X and Z (glTF centered in X and Y).
  - Catalog footprint: 3x1 cells (0.75m x 0.25m), heightMeters = 0.75m, mountType = wall_west.
  - Physical gallery portrait size: 0.620m W x 0.740m H x 0.038m D -> ModelAssetMesh uniformScale = 1.013.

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

ASSET_ID = "frame_art_large"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

FRAME_W = 0.620
FRAME_H = 0.740
FRAME_D = 0.038
MOULDING_W = 0.044
MAT_W = 0.056

os.makedirs(SRC_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


# ==============================================================================
# ORIGINAL PROCEDURAL BOTANICAL HERBARIUM ILLUSTRATION (NUMPY, 100% ORIGINAL)
# ==============================================================================


def _dist_seg(px: np.ndarray, py: np.ndarray, x0: float, y0: float, x1: float, y1: float) -> tuple[np.ndarray, np.ndarray]:
    vx, vy = x1 - x0, y1 - y0
    l2 = max(vx * vx + vy * vy, 1e-9)
    t = np.clip(((px - x0) * vx + (py - y0) * vy) / l2, 0.0, 1.0)
    cx = x0 + t * vx
    cy = y0 + t * vy
    return np.hypot(px - cx, py - cy), t


def _paint_blend(canvas: np.ndarray, mask: np.ndarray, color_rgb: tuple[float, float, float], alpha: float = 1.0) -> None:
    a = np.clip(mask * alpha, 0.0, 1.0)[:, :, None]
    col = np.array(color_rgb, dtype=np.float32)[None, None, :]
    canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - a) + col * a


def _srgb_to_linear_np(arr: np.ndarray) -> np.ndarray:
    c = np.clip(arr, 0.0, 1.0).astype(np.float32)
    return np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4)).astype(np.float32)


def generate_botanical_herbarium_image(filepath: str, size: int = 1024) -> bpy.types.Image:
    """
    Paints an original vintage herbarium pressed-fern & wildflower botanical plate
    with warm deckle cotton paper grain, arched fern frond, golden chamomile sprig,
    linen herbarium mounting strips, hairline specimen border, and archival foxing.
    """
    rng = np.random.default_rng(4041)
    y_lin = np.linspace(0.0, 1.0, size, dtype=np.float32)  # 0 = bottom, 1 = top (Blender UV V)
    x_lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(x_lin, y_lin)

    # 1. Warm archival cotton rag paper base with layered fiber grain & soft aged vignette
    canvas = np.ones((size, size, 4), dtype=np.float32)
    base_paper = np.array([0.945, 0.902, 0.816], dtype=np.float32)
    canvas[:, :, :3] = base_paper

    # Multi-frequency paper tooth & gentle tonal wash
    fine = rng.normal(0.0, 0.012, (size, size)).astype(np.float32)
    coarse_grid = rng.normal(0.0, 1.0, (32, 32)).astype(np.float32)
    # Bilinear upsample coarse noise
    gy = np.linspace(0, 31, size)
    gx = np.linspace(0, 31, size)
    iy0 = np.floor(gy).astype(int)
    ix0 = np.floor(gx).astype(int)
    iy1 = np.minimum(iy0 + 1, 31)
    ix1 = np.minimum(ix0 + 1, 31)
    fy = (gy - iy0)[:, None]
    fx = (gx - ix0)[None, :]
    coarse = (
        coarse_grid[iy0[:, None], ix0[None, :]] * (1 - fy) * (1 - fx)
        + coarse_grid[iy0[:, None], ix1[None, :]] * (1 - fy) * fx
        + coarse_grid[iy1[:, None], ix0[None, :]] * fy * (1 - fx)
        + coarse_grid[iy1[:, None], ix1[None, :]] * fy * fx
    ).astype(np.float32)

    # Subtle watercolor wash glow behind botanical specimen
    glow_r = np.hypot((xx - 0.50) * 1.15, (yy - 0.52) * 0.95)
    soft_wash = np.clip(1.0 - glow_r / 0.44, 0.0, 1.0) ** 1.8
    _paint_blend(canvas, soft_wash, (0.910, 0.892, 0.810), alpha=0.35)

    # Aged antique foxing & edge warmth
    edge_d = np.maximum(np.abs(xx - 0.5) * 2.0, np.abs(yy - 0.5) * 2.0)
    vign = np.clip((edge_d - 0.64) / 0.36, 0.0, 1.0) ** 1.7
    _paint_blend(canvas, vign, (0.835, 0.755, 0.635), alpha=0.45)

    # Subtle organic corner foxing freckles
    for _ in range(18):
        fx_c = float(rng.uniform(0.06, 0.94))
        fy_c = float(rng.uniform(0.06, 0.94))
        if abs(fx_c - 0.5) < 0.28 and abs(fy_c - 0.5) < 0.28:
            continue
        fr = float(rng.uniform(0.004, 0.014))
        spot = np.clip(1.0 - np.hypot(xx - fx_c, yy - fy_c) / fr, 0.0, 1.0) ** 1.8
        _paint_blend(canvas, spot, (0.72, 0.56, 0.39), alpha=0.26)

    # 2. Hairline double sepia botanical plate border
    border_outer = (
        ((np.abs(xx - 0.055) < 0.0032) | (np.abs(xx - 0.945) < 0.0032)) & (yy >= 0.055) & (yy <= 0.945)
    ) | (
        ((np.abs(yy - 0.055) < 0.0032) | (np.abs(yy - 0.945) < 0.0032)) & (xx >= 0.055) & (xx <= 0.945)
    )
    border_inner = (
        ((np.abs(xx - 0.072) < 0.0018) | (np.abs(xx - 0.928) < 0.0018)) & (yy >= 0.072) & (yy <= 0.928)
    ) | (
        ((np.abs(yy - 0.072) < 0.0018) | (np.abs(yy - 0.928) < 0.0018)) & (xx >= 0.072) & (xx <= 0.928)
    )
    _paint_blend(canvas, border_outer.astype(np.float32), (0.43, 0.33, 0.23), alpha=0.68)
    _paint_blend(canvas, border_inner.astype(np.float32), (0.50, 0.39, 0.28), alpha=0.45)

    # 3. Main Specimen — Gracefully Arched Woodland Fern Frond
    # Soft pressed drop shadow behind fern for tactile herbarium depth
    def _fern_spine(s: float) -> tuple[float, float]:
        # Sweeps gracefully from lower-left (0.31, 0.16) up-right to (0.64, 0.85)
        x = 0.31 + 0.33 * (s ** 1.05) - 0.055 * math.sin(s * math.pi * 1.15)
        y = 0.16 + 0.69 * s + 0.025 * math.sin(s * math.pi)
        return x, y

    n_spine = 26
    spine_pts = [_fern_spine(i / n_spine) for i in range(n_spine + 1)]

    # Draw paired fern pinnae leaflets along the spine
    n_pairs = 15
    for idx in range(n_pairs):
        s = 0.19 + (idx / (n_pairs - 1)) * 0.77
        px0, py0 = _fern_spine(s)
        px1, py1 = _fern_spine(min(1.0, s + 0.02))
        tang = math.atan2(py1 - py0, px1 - px0)

        # Classic elliptical-lanceolate frond silhouette envelope
        env = math.sin(((s - 0.14) / 0.86) * math.pi) ** 0.78
        leaf_len = 0.038 + 0.175 * env
        leaf_w = 0.011 + 0.022 * env

        for side in (-1, +1):
            ang = tang + side * (1.12 - 0.36 * s) + 0.06 * math.sin(idx * 1.9 + side)
            ca, sa = math.cos(ang), math.sin(ang)

            # Tip curve subtly forward along frond growth direction
            lx = px0 + ca * leaf_len + math.cos(tang) * leaf_len * 0.18
            ly = py0 + sa * leaf_len + math.sin(tang) * leaf_len * 0.18

            # Soft shadow offset
            d_sh, t_sh = _dist_seg(xx - 0.005, yy + 0.005, px0, py0, lx, ly)
            w_sh = leaf_w * (np.maximum(0.0, np.sin(np.clip(t_sh, 0.0, 1.0) * math.pi)) ** 0.65)
            sh_m = np.clip((w_sh - d_sh) / 0.009, 0.0, 1.0)
            _paint_blend(canvas, sh_m, (0.64, 0.56, 0.45), alpha=0.14)

            # Scalloped botanical leaflet blade
            d_lf, t_lf = _dist_seg(xx, yy, px0, py0, lx, ly)
            scallop = 1.0 + 0.14 * np.sin(t_lf * math.pi * 6.0)
            w_prof = leaf_w * scallop * (np.maximum(0.0, np.sin(np.clip(t_lf, 0.001, 0.999) * math.pi)) ** 0.62)
            # Taper base softly into stem
            w_prof *= np.clip(t_lf * 4.5 + 0.18, 0.0, 1.0)
            blade_m = np.clip((w_prof - d_lf) / 0.0035, 0.0, 1.0)

            # Botanical sage-to-olive tonal shift from base to sunlit tip
            hue_shift = 0.06 * (idx / n_pairs) + 0.03 * side
            col_dark = (0.17 + hue_shift * 0.35, 0.35 + hue_shift * 0.45, 0.21)
            col_tip = (0.37 + hue_shift * 0.35, 0.54 + hue_shift * 0.25, 0.28)

            grad = np.clip(t_lf * 0.85 + 0.15 * coarse, 0.0, 1.0)[:, :, None]
            leaf_rgb = np.array(col_dark)[None, None, :] * (1.0 - grad) + np.array(col_tip)[None, None, :] * grad
            a = blade_m[:, :, None] * 0.94
            canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - a) + leaf_rgb * a

            # Delicate pale leaf mid-vein
            vein_m = np.clip((0.0022 - d_lf) / 0.0015, 0.0, 1.0) * blade_m * (1.0 - t_lf * 0.65)
            _paint_blend(canvas, vein_m, (0.58, 0.68, 0.46), alpha=0.52)

    # Terminal tip leaflet
    tx0, ty0 = _fern_spine(0.95)
    tx1, ty1 = _fern_spine(1.0)
    d_t, t_t = _dist_seg(xx, yy, tx0, ty0, tx1 + 0.025, ty1 + 0.035)
    w_t = 0.014 * (np.maximum(0.0, np.sin(np.clip(t_t, 0.0, 1.0) * math.pi)) ** 0.7)
    _paint_blend(canvas, np.clip((w_t - d_t) / 0.003, 0.0, 1.0), (0.36, 0.52, 0.30), alpha=0.92)

    # Draw central fern rachis stem cleanly on top
    for i in range(n_spine):
        x0, y0 = spine_pts[i]
        x1, y1 = spine_pts[i + 1]
        s = i / n_spine
        r_stem = 0.0068 * (1.0 - 0.62 * s)
        d_s, _ = _dist_seg(xx, yy, x0, y0, x1, y1)
        m_s = np.clip((r_stem - d_s) / 0.0022, 0.0, 1.0)
        _paint_blend(canvas, m_s, (0.29, 0.33, 0.19), alpha=0.95)

    # 4. Companion Wildflower Sprig (Golden Chamomile & Terracotta Buds)
    def _wild_stem(s: float) -> tuple[float, float]:
        x = 0.58 - 0.14 * s + 0.065 * math.sin(s * math.pi * 1.35)
        y = 0.17 + 0.54 * s
        return x, y

    wild_pts = [_wild_stem(i / 18) for i in range(19)]
    for i in range(18):
        x0, y0 = wild_pts[i]
        x1, y1 = wild_pts[i + 1]
        d_w, _ = _dist_seg(xx, yy, x0, y0, x1, y1)
        _paint_blend(canvas, np.clip((0.0042 - d_w) / 0.0018, 0.0, 1.0), (0.40, 0.44, 0.25), alpha=0.92)

    # Branching flower twigs + multi-petal golden ochre blossoms
    blossoms = [
        ((0.49, 0.48), (0.31, 0.58), 0.056, (0.87, 0.64, 0.24), (0.56, 0.25, 0.14)),
        ((0.52, 0.60), (0.68, 0.66), 0.050, (0.91, 0.72, 0.32), (0.59, 0.28, 0.16)),
        ((0.45, 0.70), (0.42, 0.78), 0.044, (0.83, 0.52, 0.33), (0.44, 0.21, 0.13)),
    ]
    for (bx0, by0), (bx1, by1), rad, petal_col, center_col in blossoms:
        d_tw, _ = _dist_seg(xx, yy, bx0, by0, bx1, by1)
        _paint_blend(canvas, np.clip((0.0034 - d_tw) / 0.0016, 0.0, 1.0), (0.41, 0.45, 0.25), alpha=0.90)

        # Paint 9 warm overlapping botanical petals
        dx = xx - bx1
        dy = yy - by1
        ang_p = np.arctan2(dy, dx)
        r_p = np.hypot(dx, dy)
        petal_wave = 0.58 + 0.42 * np.cos(ang_p * 9.0 + bx1 * 12.0)
        petal_r = rad * (0.42 + 0.58 * np.clip(petal_wave, 0.0, 1.0) ** 0.75)
        pet_m = np.clip((petal_r - r_p) / 0.004, 0.0, 1.0)
        _paint_blend(canvas, pet_m, petal_col, alpha=0.95)

        # Subtle bright petal highlight ring
        hi_m = pet_m * np.clip(1.0 - np.abs(r_p - rad * 0.58) / (rad * 0.24), 0.0, 1.0)
        _paint_blend(canvas, hi_m, (0.98, 0.90, 0.68), alpha=0.35)

        # Warm sienna pollen center
        c_m = np.clip((rad * 0.30 - r_p) / 0.003, 0.0, 1.0)
        _paint_blend(canvas, c_m, center_col, alpha=0.96)
        c_hi = np.clip((rad * 0.14 - np.hypot(dx + rad * 0.06, dy - rad * 0.06)) / 0.003, 0.0, 1.0)
        _paint_blend(canvas, c_hi, (0.86, 0.61, 0.32), alpha=0.55)

    # Small terracotta berry/bud accents along lower right twig
    buds = [((0.55, 0.34), (0.69, 0.39)), ((0.61, 0.36), (0.72, 0.46)), ((0.59, 0.35), (0.66, 0.32))]
    for (u0, v0), (u1, v1) in buds:
        d_b, _ = _dist_seg(xx, yy, u0, v0, u1, v1)
        _paint_blend(canvas, np.clip((0.0030 - d_b) / 0.0014, 0.0, 1.0), (0.43, 0.36, 0.22), alpha=0.88)
        bm_r = np.hypot(xx - u1, yy - v1)
        _paint_blend(canvas, np.clip((0.017 - bm_r) / 0.003, 0.0, 1.0), (0.76, 0.37, 0.25), alpha=0.94)
        _paint_blend(canvas, np.clip((0.007 - np.hypot(xx - (u1 - 0.004), yy - (v1 + 0.004))) / 0.0025, 0.0, 1.0), (0.93, 0.66, 0.48), alpha=0.55)

    # 5. Two Miniature Archival Linen Herbarium Mounting Tape Strips across lower stems
    for (tcx, tcy, tang, tlen, twid) in [
        (0.355, 0.245, -0.38, 0.095, 0.019),
        (0.555, 0.265, 0.26, 0.085, 0.017),
    ]:
        ct, st = math.cos(tang), math.sin(tang)
        rx = (xx - tcx) * ct + (yy - tcy) * st
        ry = -(xx - tcx) * st + (yy - tcy) * ct
        tape_m = (
            np.clip((tlen * 0.5 - np.abs(rx)) / 0.003, 0.0, 1.0)
            * np.clip((twid * 0.5 - np.abs(ry)) / 0.0025, 0.0, 1.0)
        )
        # Subtle shadow under strip
        sh_t = (
            np.clip((tlen * 0.5 - np.abs(rx - 0.003)) / 0.004, 0.0, 1.0)
            * np.clip((twid * 0.5 - np.abs(ry + 0.003)) / 0.004, 0.0, 1.0)
        )
        _paint_blend(canvas, sh_t, (0.58, 0.49, 0.38), alpha=0.22)
        _paint_blend(canvas, tape_m, (0.91, 0.86, 0.74), alpha=0.82)

    # 6. Museum Archival Title Cartouche & Calligraphic Rule at Bottom Margin
    rule_m = (np.abs(yy - 0.125) < 0.0020) & (xx > 0.26) & (xx < 0.74)
    _paint_blend(canvas, rule_m.astype(np.float32), (0.42, 0.31, 0.22), alpha=0.62)
    # Stylized museum specimen label dashes (clean even after 512px WebP compression!)
    for (x0, x1, y_c, h_c, a_c) in [
        (0.32, 0.47, 0.104, 0.0055, 0.60),
        (0.49, 0.52, 0.104, 0.0055, 0.45),
        (0.54, 0.68, 0.104, 0.0055, 0.60),
        (0.40, 0.60, 0.088, 0.0035, 0.44),
    ]:
        bar_m = (xx >= x0) & (xx <= x1) & (np.abs(yy - y_c) <= h_c)
        # Fine calligraphic rhythm modulation
        rhythm = 0.62 + 0.38 * np.sin((xx - x0) * 190.0)
        _paint_blend(canvas, bar_m.astype(np.float32) * rhythm, (0.34, 0.25, 0.18), alpha=a_c)

    # Corner archival plate stamp dot (top-right inside border)
    st_r = np.hypot(xx - 0.865, yy - 0.885)
    ring_m = np.clip((0.0035 - np.abs(st_r - 0.022)) / 0.0018, 0.0, 1.0)
    dot_m = np.clip((0.006 - st_r) / 0.002, 0.0, 1.0)
    _paint_blend(canvas, np.maximum(ring_m, dot_m), (0.66, 0.30, 0.21), alpha=0.58)

    # Apply subtle paper tooth uniformly over ink + paper so everything feels printed into cotton rag
    grain_mod = 1.0 + fine + coarse * 0.014
    canvas[:, :, :3] = np.clip(canvas[:, :, :3] * grain_mod[:, :, None], 0.0, 1.0)
    canvas[:, :, :3] = _srgb_to_linear_np(canvas[:, :, :3])
    canvas[:, :, 3] = 1.0

    # Save sRGB PNG via Blender Image (pixels API expects scene-linear floats!)
    img = bpy.data.images.new(f"_{ASSET_ID}_BotanicalArtSrc", width=size, height=size, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(canvas.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


# ==============================================================================
# MATERIALS
# ==============================================================================


def make_artwork_material(art_img: bpy.types.Image) -> bpy.types.Material:
    """Botanical plate behind low-glare museum satin glass (subtle satin sheen over crisp paper art)."""
    mat = bpy.data.materials.new("Mat_BotanicalPrint_Glass")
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

    # Gentle museum anti-glare glass satin roughness (0.28..0.35) so Golden Hour catches soft diagonal glint!
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.0
    noise.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.clamp = True
    rmap.inputs["To Min"].default_value = 0.27
    rmap.inputs["To Max"].default_value = 0.36
    nt.links.new(noise.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def make_gallery_label_material() -> bpy.types.Material:
    """Rear archival gallery maker label on kraft backing."""
    mat = bpy.data.materials.new("Mat_BackLabel")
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

    def _band(sock, a, b):
        lo = nt.nodes.new("ShaderNodeMapRange")
        lo.clamp = True
        lo.inputs["From Min"].default_value = a - 0.02
        lo.inputs["From Max"].default_value = a + 0.02
        nt.links.new(sock, lo.inputs["Value"])
        hi = nt.nodes.new("ShaderNodeMapRange")
        hi.clamp = True
        hi.inputs["From Min"].default_value = b - 0.02
        hi.inputs["From Max"].default_value = b + 0.02
        hi.inputs["To Min"].default_value = 1.0
        hi.inputs["To Max"].default_value = 0.0
        nt.links.new(sock, hi.inputs["Value"])
        m = nt.nodes.new("ShaderNodeMath")
        m.operation = "MULTIPLY"
        nt.links.new(lo.outputs["Result"], m.inputs[0])
        nt.links.new(hi.outputs["Result"], m.inputs[1])
        return m.outputs["Value"]

    line1 = nt.nodes.new("ShaderNodeMath")
    line1.operation = "MULTIPLY"
    nt.links.new(_band(sep.outputs["X"], 0.16, 0.84), line1.inputs[0])
    nt.links.new(_band(sep.outputs["Y"], 0.58, 0.70), line1.inputs[1])

    line2 = nt.nodes.new("ShaderNodeMath")
    line2.operation = "MULTIPLY"
    nt.links.new(_band(sep.outputs["X"], 0.24, 0.76), line2.inputs[0])
    nt.links.new(_band(sep.outputs["Y"], 0.30, 0.40), line2.inputs[1])

    comb = nt.nodes.new("ShaderNodeMath")
    comb.operation = "MAXIMUM"
    nt.links.new(line1.outputs["Value"], comb.inputs[0])
    nt.links.new(line2.outputs["Value"], comb.inputs[1])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = kit.hex_to_linear("#EFE5D2")
    mix.inputs["B"].default_value = kit.hex_to_linear("#4B3626")
    nt.links.new(comb.outputs["Value"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.89
    return mat


# ==============================================================================
# GEOMETRY BUILDERS (MITERED STEPPED GALLERY MOULDING + 360° BACK CRAFT)
# ==============================================================================


def build_mitered_frame_ring(
    name: str,
    outer_w: float,
    outer_h: float,
    profile_pts: list[tuple[float, float]],
    mat: bpy.types.Material,
    smooth_angle: float = 36.0,
) -> bpy.types.Object:
    """
    Sweeps a 2D moulding cross-section cleanly around a 4-corner 45-degree mitered
    wall frame loop.
    `profile_pts`: list of `(inset_from_outer, y_coord)` in Blender coords where
    `y = 0.0` is the wall-flush back and `y < 0` extends forward into the room.
    Closed loop order should be counter-clockwise in (inset, y) for outward normals.
    """
    hw = outer_w * 0.5
    hh = outer_h * 0.5

    # Four corners going CCW around the front face looking from -Y:
    # bottom-left, bottom-right, top-right, top-left
    corners_sign = [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)]

    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    for sx, sz in corners_sign:
        ring = []
        for inset, y_val in profile_pts:
            vx = sx * (hw - inset)
            vz = sz * (hh - inset)
            ring.append(bm.verts.new((vx, y_val, vz)))
        rings.append(ring)

    n_p = len(profile_pts)
    for c_idx in range(4):
        r0 = rings[c_idx]
        r1 = rings[(c_idx + 1) % 4]
        for p_idx in range(n_p):
            p_next = (p_idx + 1) % n_p
            bm.faces.new((r0[p_idx], r1[p_idx], r1[p_next], r0[p_next]))

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    # Crisp micro-bevel on miter edges so gallery joints catch warm specular light
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=0.0011,
        offset_type="OFFSET",
        segments=1,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
    )
    bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=list(bm.edges))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    kit.set_smooth_by_angle(obj, smooth_angle)
    return obj


def build_hanging_wire(
    name: str,
    x_span: float,
    z_attach: float,
    z_peak: float,
    y_back: float,
    radius: float,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Taut braided picture-hanging wire arched neatly across the recessed frame back."""
    n_seg = 12
    n_ring = 6
    bm = bmesh.new()
    rings = []
    for i in range(n_seg + 1):
        t = i / n_seg
        x = -x_span + 2.0 * x_span * t
        arch = 1.0 - abs(2.0 * t - 1.0)
        z = z_attach + (z_peak - z_attach) * (arch ** 0.85)
        y = y_back

        # Tangent approx
        dx = 2.0 * x_span / n_seg
        dz = (z_peak - z_attach) * (0.85 * (1.0 if t < 0.5 else -1.0)) * 0.4
        tang = Vector((dx, 0.0, dz)).normalized()
        up = Vector((0.0, 1.0, 0.0))
        side = tang.cross(up).normalized()
        up = side.cross(tang).normalized()

        ring = []
        for k in range(n_ring):
            a = 2.0 * math.pi * k / n_ring
            off = (side * math.cos(a) + up * math.sin(a)) * radius
            ring.append(bm.verts.new(Vector((x, y, z)) + off))
        rings.append(ring)

    for i in range(n_seg):
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][kn], rings[i][kn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    kit.set_smooth_by_angle(obj, 55.0)
    return obj


def build() -> None:
    kit.clear_scene()

    # 1. Generate original botanical plate artwork
    art_src_path = os.path.join(TEX_DIR, f"{ASSET_ID}_artwork_src.png")
    art_img = generate_botanical_herbarium_image(art_src_path, size=1024)

    # 2. Author 6-family Cozy Room materials
    mat_oak = kit.make_wood_material(
        "Mat_AgedOak_Frame",
        col_light_hex="#7B5232",
        col_dark_hex="#4A2E1A",
        grain_axis="Z",
        rough_base=0.47,
        edge_lift_hex="#B58555",
        edge_lift_strength=0.14,
        plank_seed=4.4,
    )
    mat_brass = kit.make_metal_material(
        "Mat_AntiqueBrass_Fillet",
        light_hex="#E2C16A",
        dark_hex="#A37F34",
        metallic=0.85,
        roughness=0.33,
    )
    mat_iron = kit.make_metal_material(
        "Mat_BlackIron_Clips",
        light_hex="#4D4845",
        dark_hex="#2F2B29",
        metallic=0.80,
        roughness=0.44,
    )
    mat_matboard = kit.make_paper_material(
        "Mat_CottonPassepartout",
        base_hex="#F4ECE0",
        roughness=0.90,
    )
    mat_mat_bevel = kit.make_paper_material(
        "Mat_CottonBevelCore",
        base_hex="#FFFBF3",
        roughness=0.86,
    )
    mat_kraft_back = kit.make_paper_material(
        "Mat_ArchivalKraftBack",
        base_hex="#C49E72",
        roughness=0.91,
    )
    mat_artwork = make_artwork_material(art_img)
    mat_back_label = make_gallery_label_material()

    parts: list[bpy.types.Object] = []

    # 3. Stepped Aged-Oak Gallery Moulding (back strictly flush at Y = 0.000m!)
    # Profile: outer back (0, 0) -> outer front edge (0, -0.036) -> raised front ridge (0.008, -0.038)
    # -> concave cove step (0.024, -0.032) -> inner shoulder (0.038, -0.033)
    # -> rabbet drop to mat (0.044, -0.021) -> rear rabbet lip (0.030, -0.006) -> rear edge (0.030, 0.0)
    oak_profile = [
        (0.000, 0.000),
        (0.000, -0.035),
        (0.007, -0.038),
        (0.017, -0.036),
        (0.026, -0.031),
        (0.037, -0.032),
        (0.044, -0.028),
        (0.044, -0.019),
        (0.032, -0.019),
        (0.032, -0.004),
        (0.020, 0.000),
    ]
    frame_oak = build_mitered_frame_ring(
        "OakGalleryFrame", FRAME_W, FRAME_H, oak_profile, mat_oak, smooth_angle=34.0
    )
    parts.append(frame_oak)

    # 4. Inner Antique-Brass Fillet Trim tucked neatly along the inner rabbet step
    fillet_outer_w = FRAME_W - 2.0 * (MOULDING_W - 0.002)
    fillet_outer_h = FRAME_H - 2.0 * (MOULDING_W - 0.002)
    fillet_profile = [
        (0.000, -0.020),
        (0.000, -0.027),
        (0.004, -0.028),
        (0.007, -0.024),
        (0.007, -0.020),
    ]
    brass_fillet = build_mitered_frame_ring(
        "BrassFilletTrim", fillet_outer_w, fillet_outer_h, fillet_profile, mat_brass, smooth_angle=44.0
    )
    parts.append(brass_fillet)

    # 5. Beveled Cotton Rag Passepartout Mat (true 45-degree 3mm beveled window!)
    mat_outer_w = FRAME_W - 2.0 * (MOULDING_W + 0.002)
    mat_outer_h = FRAME_H - 2.0 * (MOULDING_W + 0.002)
    mat_profile = [
        (0.000, -0.017),
        (0.000, -0.0215),
        (MAT_W - 0.004, -0.0215),
        (MAT_W, -0.0175),
        (MAT_W, -0.017),
    ]
    passepartout = build_mitered_frame_ring(
        "CottonPassepartout", mat_outer_w, mat_outer_h, mat_profile, mat_matboard, smooth_angle=25.0
    )
    parts.append(passepartout)

    # Crisp bright 45-deg inner core-bevel accent lip around artwork cutout
    bevel_w = mat_outer_w - 2.0 * (MAT_W - 0.005)
    bevel_h = mat_outer_h - 2.0 * (MAT_W - 0.005)
    bevel_profile = [
        (0.000, -0.0212),
        (0.005, -0.0172),
        (0.005, -0.0165),
        (0.000, -0.0205),
    ]
    core_bevel = build_mitered_frame_ring(
        "MatCoreBevel", bevel_w, bevel_h, bevel_profile, mat_mat_bevel, smooth_angle=22.0
    )
    parts.append(core_bevel)

    # 6. Recessed Botanical Print Artwork Plate (with LocalArt UV stamped cleanly!)
    art_w = mat_outer_w - 2.0 * (MAT_W - 0.004)
    art_h = mat_outer_h - 2.0 * (MAT_W - 0.004)
    bm_art = bmesh.new()
    v0 = bm_art.verts.new((-art_w * 0.5, -0.0172, -art_h * 0.5))
    v1 = bm_art.verts.new((art_w * 0.5, -0.0172, -art_h * 0.5))
    v2 = bm_art.verts.new((art_w * 0.5, -0.0172, art_h * 0.5))
    v3 = bm_art.verts.new((-art_w * 0.5, -0.0172, art_h * 0.5))
    # Front faces -Y -> outward normal is (0, -1, 0)
    f_art = bm_art.faces.new((v0, v1, v2, v3))
    f_art.normal_update()
    if f_art.normal.y > 0:
        f_art.normal_flip()
    art_mesh = bpy.data.meshes.new("BotanicalPrintPlate")
    bm_art.to_mesh(art_mesh)
    bm_art.free()
    art_obj = bpy.data.objects.new("BotanicalPrintPlate", art_mesh)
    bpy.context.scene.collection.objects.link(art_obj)
    art_obj.data.materials.append(mat_artwork)
    kit.stamp_local_art_uv(art_obj, mode="xz_norm")
    # Tag faces in a vertex group so we boost artwork UV island density before packing!
    vg_art = art_obj.vertex_groups.new(name="UV_BOOST_ART")
    vg_art.add([v.index for v in art_obj.data.vertices], 1.0, "REPLACE")
    parts.append(art_obj)

    # 7. Front Story Detail — Miniature Antique-Brass Exhibition Plaque on bottom rail
    plaque_z = -FRAME_H * 0.5 + MOULDING_W * 0.50
    kit.add_beveled_box(
        parts,
        "BrassExhibitionPlaque",
        center=(0.0, -0.0365, plaque_z),
        size=(0.086, 0.004, 0.015),
        bevel_width=0.0014,
        segments=2,
        mat=mat_brass,
    )
    for sx in (-0.034, 0.034):
        kit.add_beveled_cylinder(
            parts,
            f"PlaquePin_{'L' if sx < 0 else 'R'}",
            center=(sx, -0.0382, plaque_z),
            r_bottom=0.0022,
            r_top=0.0016,
            depth=0.0026,
            verts=8,
            bevel_width=0.0005,
            mat=mat_brass,
            rotation=(math.pi * 0.5, 0.0, 0.0),
        )

    # 8. 360-Degree Rear Craft (Kraft Dust Backing, Turn-Buttons, Brass D-Rings, Wire, Label)
    back_w = FRAME_W - 0.058
    back_h = FRAME_H - 0.058
    kit.add_beveled_box(
        parts,
        "ArchivalKraftBack",
        center=(0.0, -0.009, 0.0),
        size=(back_w, 0.008, back_h),
        bevel_width=0.0015,
        segments=1,
        mat=mat_kraft_back,
    )

    # Archival gallery stamp label on lower back
    label_obj = kit.add_beveled_box(
        parts,
        "BackGalleryLabel",
        center=(0.0, -0.0044, -0.17),
        size=(0.135, 0.0014, 0.068),
        bevel_width=0.0004,
        segments=1,
        mat=mat_back_label,
        local_art_mode="xz_norm",
    )

    # 4 blackened-iron framing turn-button clips
    for idx_c, (cx, cz, ang) in enumerate([
        (-back_w * 0.48, 0.12, 0.18),
        (back_w * 0.48, 0.12, -0.22),
        (-back_w * 0.48, -0.14, -0.15),
        (back_w * 0.48, -0.14, 0.20),
    ]):
        kit.add_beveled_box(
            parts,
            f"TurnClip_{idx_c}",
            center=(cx, -0.0038, cz),
            size=(0.022, 0.0028, 0.0085),
            bevel_width=0.0008,
            segments=1,
            mat=mat_iron,
            rotation=(0.0, ang, 0.0),
        )

    # 2 brass D-ring strap hangers + taut braided hanging wire (strictly recessed behind Y = 0.000!)
    wire_x = FRAME_W * 0.5 - 0.024
    wire_z = 0.165
    for sx in (-1.0, 1.0):
        kit.add_beveled_box(
            parts,
            f"DRingStrap_{'L' if sx < 0 else 'R'}",
            center=(sx * wire_x, -0.0035, wire_z),
            size=(0.011, 0.003, 0.024),
            bevel_width=0.0008,
            segments=1,
            mat=mat_brass,
        )
    parts.append(
        build_hanging_wire(
            "HangingWire",
            x_span=wire_x - 0.004,
            z_attach=wire_z,
            z_peak=wire_z + 0.068,
            y_back=-0.0028,
            radius=0.0018,
            mat=mat_iron,
        )
    )

    # 9. Join all parts into ONE clean single-draw-call mesh & align wall back plane to Y_max = 0.000
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()

    asset = bpy.context.active_object
    asset.name = "BotanicalWallFrame"
    asset.data.name = "BotanicalWallFrameMesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Guarantee exact wall back alignment (Y_max == 0.000, centered X & Z)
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

    # 10. Clean UV unwrap with 2.4x texel boost on the Botanical Artwork face!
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

    # Boost artwork face UV scale in bmesh before packing so the botanical print dominates 512px atlas!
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
            lp[uv_lay].uv.x = cu + (lp[uv_lay].uv.x - cu) * 3.10
            lp[uv_lay].uv.y = cv + (lp[uv_lay].uv.y - cv) * 3.10
    bm.to_mesh(asset.data)
    bm.free()
    asset.data.update()

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.006)
    bpy.ops.object.mode_set(mode="OBJECT")
    asset.vertex_groups.clear()

    # 11. 2x Supersampled Cycles OptiX ORM Bake (1024 -> 512 BaseColor, 256 ORM & Normal)
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        asset,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=256,
        ao_distance=0.22,
        ao_samples=48,
        warm_ao_floor=(0.74, 0.70, 0.66),
        orm_ao_floor=0.60,
        strip_local_art_uv=True,
    )

    # Remove temp procedural source image before saving blend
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

    # 12. Export Draco + WebP GLB (strictly <= 65 KB!) and save .blend
    chosen_q, size_kb = kit.export_budget_draco_glb(
        asset,
        glb_path=GLB_PATH,
        max_kb=62.0,
        qualities=(84, 78, 72, 66, 60, 54, 48),
    )
    print(f"[{ASSET_ID}] Exported {GLB_PATH} (WebP q={chosen_q}, {size_kb:.1f} KB)")

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[{ASSET_ID}] Saved {BLEND_PATH}")

    # 13. Validate Blender mesh + GLB budgets
    rep = validator.validate_blender_object(
        asset,
        tier="hero",
        cells=(3, 1),
        height_m=0.75,
        mount="wall_west",
        glb_path=GLB_PATH,
    )
    rep.print_summary()
    if not rep.ok:
        raise RuntimeError(f"Validation failed for {ASSET_ID}: {rep.failures}")

    # 14. Render 5 studio critique views (4 angles + silhouette check)
    paths = audit.render_audit_views(
        target_objects=[asset],
        render_dir=RENDER_DIR,
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
        closeup_focus=(0.0, -0.025, -0.04),
    )
    print(f"[{ASSET_ID}] Rendered audit views: {paths}")


if __name__ == "__main__":
    build()
