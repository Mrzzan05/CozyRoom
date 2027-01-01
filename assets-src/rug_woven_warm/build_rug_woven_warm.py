"""
Cozy Room — Phase 4 P4-2 (v3 Heirloom Persian Medallion Redesign): `rug_woven_warm`
Secondary Tier Asset:
  - Footprint: 7x5 cells (1.75m x 1.25m x 0.020m), mountType='floor', blocksPlacement=False
  - Exact model bounds: X=~1.69m (body 1.53m + 40 plump hand-knotted tassels), Y=1.185m, Z=[0.000, 0.020m]
    -> ModelAssetMesh uniformScale == 1.0000
  - Budget: 1,000–4,000 tris, 1 draw call (1 glTF ORM material), 1 UV channel, <= 65 KB Draco+WebP
  - Heirloom Persian / Anatolian Redesign:
      * 1024x1024 original numpy hand-knotted wool carpet artwork (exact sRGB -> Linear conversion)
      * Deep madder-terracotta wool field with authentic horizontal hand-dyed abrash striping
      * Ornate 16-scallop midnight-indigo & antique-gold central Persian medallion (Toranj) with
        8-petal lotus blossom, radiating golden starburst florals, and twin spearhead finial pendants
      * Four scalloped indigo-and-gold corner spandrels (Lachak) with botanical fan motifs
      * Triple heirloom frame border: deep indigo running-diamond outer guard, wide warm-ivory main
        border with continuous undulating vine & alternating terracotta/indigo rosettes, antique-gold
        bead inner guard, and crisp espresso outlines so every motif reads cleanly at 360x800
      * Matching procedural wool pile & carved medallion-relief height map baked into Tangent Normal
      * 40 plump hand-knotted oatmeal-flax tassels (20 per short end), subtly curled front-right corner,
        warm sunlit center patina wear mark, and stitched linen atelier maker's tag
"""

from __future__ import annotations

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ROOT = r"E:\game"
ASSET_ID = "rug_woven_warm"
SRC_DIR = os.path.join(ROOT, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT, "public", "models", f"{ASSET_ID}.glb")

sys.path.insert(
    0, os.path.join(ROOT, ".agents", "skills", "stylized-pbr-and-baking", "scripts")
)
sys.path.insert(
    0, os.path.join(ROOT, ".agents", "skills", "blender-visual-critique-loop", "scripts")
)
sys.path.insert(
    0, os.path.join(ROOT, ".agents", "skills", "blender-asset-pipeline", "scripts")
)

import cozy_pbr_kit as kit
import render_turntable_audit as audit
import validate_asset as validator


BODY_W = 1.530
BODY_D = 1.175
BASE_THICK = 0.0098
TARGET_MAX_Z = 0.0200


def rug_surface_lift(x: float, y: float) -> float:
    """Organic hand-loomed settling ripples + cozy lifted front-right corner (+X,-Y)."""
    nx = x / (BODY_W * 0.5)
    ny = y / (BODY_D * 0.5)

    ripple = (
        0.00068 * math.sin(nx * 2.9 + 0.4) * math.cos(ny * 2.3 - 0.3)
        + 0.00042 * math.sin((nx * 1.8 - ny * 2.1) * 1.6)
    )
    ripple = max(0.0, ripple + 0.00068)

    # Cozy natural lifted curl at front-right corner (+X, -Y)
    cx = max(0.0, (nx - 0.50) / 0.50)
    cy = max(0.0, (-ny - 0.44) / 0.56)
    corner_fr = (cx * cy) ** 1.42 * 0.0098

    # Gentle secondary ripple lift at back-left corner (-X, +Y)
    bx = max(0.0, (-nx - 0.62) / 0.38)
    by = max(0.0, (ny - 0.58) / 0.42)
    corner_bl = (bx * by) ** 1.6 * 0.0028

    return ripple + corner_fr + corner_bl


# ==============================================================================
# ORIGINAL 1024x1024 HEIRLOOM PERSIAN / ANATOLIAN HAND-KNOTTED WEAVE GENERATOR
# ==============================================================================


def _hex_rgb(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    return (
        int(h[0:2], 16) / 255.0,
        int(h[2:4], 16) / 255.0,
        int(h[4:6], 16) / 255.0,
    )


def _srgb_to_linear_np(arr: np.ndarray) -> np.ndarray:
    c = np.clip(arr, 0.0, 1.0).astype(np.float32)
    return np.where(
        c <= 0.04045,
        c / 12.92,
        np.power(np.maximum(0.0, (c + 0.055) / 1.055), 2.4),
    ).astype(np.float32)


def _smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(edge1 - edge0, 1e-6), 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def _band(val: np.ndarray, lo: float, hi: float, feather: float = 0.0024) -> np.ndarray:
    return (_smoothstep(lo - feather, lo + feather, val) * (1.0 - _smoothstep(hi - feather, hi + feather, val))).astype(
        np.float32
    )


def _blend(
    canvas: np.ndarray,
    mask: np.ndarray,
    rgb: tuple[float, float, float],
    alpha: float = 1.0,
) -> None:
    a = np.clip(mask * alpha, 0.0, 1.0)[:, :, None]
    col = np.array(rgb, dtype=np.float32)[None, None, :]
    canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - a) + col * a


def _draw_rosette(
    canvas: np.ndarray,
    relief: np.ndarray,
    xm: np.ndarray,
    ym: np.ndarray,
    cx: float,
    cy: float,
    radius: float,
    petals: int,
    outer_col: tuple[float, float, float],
    mid_col: tuple[float, float, float],
    core_col: tuple[float, float, float],
    outline_col: tuple[float, float, float],
    rot_offset: float = 0.0,
) -> None:
    dx = xm - cx
    dy = ym - cy
    r = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx) + rot_offset

    # Scalloped multi-petal silhouette
    lobe = 1.0 + 0.24 * np.cos(petals * ang) + 0.06 * np.cos(2 * petals * ang)
    r_norm = r / np.maximum(radius * lobe, 1e-5)

    aa = 0.055
    m_out = 1.0 - _smoothstep(1.00 - aa, 1.00 + aa, r_norm)
    m_fill = 1.0 - _smoothstep(0.87 - aa, 0.87 + aa, r_norm)

    # Inner lotus petals rotated by half a petal
    lobe_in = 1.0 + 0.20 * np.cos(petals * (ang + math.pi / petals))
    r_in = r / np.maximum(radius * 0.56 * lobe_in, 1e-5)
    m_mid = 1.0 - _smoothstep(1.00 - aa, 1.00 + aa, r_in)

    # Bright round seed center
    m_core = 1.0 - _smoothstep(radius * 0.20, radius * 0.24, r)

    _blend(canvas, m_out, outline_col, 0.90)
    _blend(canvas, m_fill, outer_col, 0.96)
    _blend(canvas, m_mid, mid_col, 0.95)
    _blend(canvas, m_core, core_col, 0.98)

    # Subtle carved wool pile relief around motif
    relief[:] = np.clip(relief + m_fill * 0.14 - (m_out - m_fill) * 0.18, 0.0, 1.0)


def _draw_leaf_pair(
    canvas: np.ndarray,
    xm: np.ndarray,
    ym: np.ndarray,
    cx: float,
    cy: float,
    angle: float,
    length: float,
    width: float,
    col: tuple[float, float, float],
    outline_col: tuple[float, float, float],
) -> None:
    ca = math.cos(angle)
    sa = math.sin(angle)
    dx = xm - cx
    dy = ym - cy
    u = dx * ca + dy * sa
    v = -dx * sa + dy * ca
    # Almond leaf shape: u in [0..length], half-width tapers smoothly at both ends
    t = np.clip(u / max(length, 1e-5), 0.0, 1.0)
    profile = np.sin(t * math.pi)
    half_w = width * np.power(np.maximum(0.0, profile), 0.78)
    inside_u = (u >= -0.002) & (u <= length + 0.002)
    dist_edge = np.abs(v) - half_w
    m_out = inside_u.astype(np.float32) * (1.0 - _smoothstep(0.001, 0.0055, dist_edge))
    m_in = inside_u.astype(np.float32) * (1.0 - _smoothstep(-0.0035, 0.0005, dist_edge))
    _blend(canvas, m_out, outline_col, 0.75)
    _blend(canvas, m_in, col, 0.94)


def _draw_spear_pendant(
    canvas: np.ndarray,
    relief: np.ndarray,
    xm: np.ndarray,
    ym: np.ndarray,
    x_root: float,
    direction: float,
    col_indigo: tuple[float, float, float],
    col_gold: tuple[float, float, float],
    col_ivory: tuple[float, float, float],
    col_terra: tuple[float, float, float],
    col_sage: tuple[float, float, float],
    col_ink: tuple[float, float, float],
) -> None:
    """Persian Toranj finial pendant (Sar-Toranj) along +/-X axis."""
    u = (xm - x_root) * direction  # 0 at medallion edge -> 0.145m outward
    v = np.abs(ym)

    # Slender connecting stem (u in [-0.015 .. 0.036])
    stem_m = _band(u, -0.015, 0.036, 0.003) * (1.0 - _smoothstep(0.005, 0.009, v))
    stem_core = _band(u, -0.014, 0.036, 0.0025) * (1.0 - _smoothstep(0.0022, 0.0052, v))
    _blend(canvas, stem_m, col_ink, 0.85)
    _blend(canvas, stem_core, col_gold, 0.96)

    # Scalloped ogee lantern finial centered at u_c = 0.082m
    uc = u - 0.082
    ang = np.arctan2(ym, uc)
    # Tapered Persian lantern silhouette (wider near base, pointed tip outward)
    rx = 0.058
    ry = 0.044
    r_ell = np.hypot(uc / rx, ym / ry)
    scallop = 1.0 + 0.11 * np.cos(6.0 * ang) + 0.10 * np.cos(ang)
    rn = r_ell / np.maximum(scallop, 0.4)

    m_ink = 1.0 - _smoothstep(1.03, 1.09, rn)
    m_ivory = 1.0 - _smoothstep(0.95, 1.01, rn)
    m_indigo = 1.0 - _smoothstep(0.84, 0.90, rn)
    m_gold = 1.0 - _smoothstep(0.56, 0.62, rn)
    m_terra = 1.0 - _smoothstep(0.36, 0.42, rn)
    m_core = 1.0 - _smoothstep(0.17, 0.22, rn)

    _blend(canvas, m_ink, col_ink, 0.92)
    _blend(canvas, m_ivory, col_ivory, 0.96)
    _blend(canvas, m_indigo, col_indigo, 0.97)
    _blend(canvas, m_gold, col_gold, 0.96)
    _blend(canvas, m_terra, col_terra, 0.96)
    _blend(canvas, m_core, col_sage, 0.96)

    relief[:] = np.clip(relief + m_indigo * 0.14 - (m_ink - m_ivory) * 0.16, 0.0, 1.0)

    # Tiny crowning finial diamond tip at u = 0.154m
    tip_d = np.abs(u - 0.152) / 0.016 + v / 0.012
    _blend(canvas, 1.0 - _smoothstep(0.92, 1.08, tip_d), col_ivory, 0.95)
    _blend(canvas, 1.0 - _smoothstep(0.52, 0.68, tip_d), col_gold, 0.95)


def generate_heirloom_carpet_maps(
    base_path: str, height_path: str, size: int = 1024
) -> tuple[bpy.types.Image, bpy.types.Image]:
    """
    Weaves an original 1024x1024 heirloom Persian-inspired wool carpet artwork +
    matching tactile wool-pile height map in physical meter coordinates so every
    medallion, petal, vine, and border stripe has exact isotropic proportions.
    """
    rng = np.random.default_rng(4209)

    u_lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    v_lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    uu, vv = np.meshgrid(u_lin, v_lin)

    # Physical rug meter coordinates: X in [-BODY_W/2..+BODY_W/2], Y in [-BODY_D/2..+BODY_D/2]
    half_w = BODY_W * 0.5
    half_d = BODY_D * 0.5
    xm = (uu - 0.5) * BODY_W
    ym = (vv - 0.5) * BODY_D
    ax = np.abs(xm)
    ay = np.abs(ym)

    # Subtle hand-loomed organic warp/weft drift (~2.2mm wobble so lines feel hand-woven, never sterile CAD)
    coarse_n = rng.normal(0.0, 1.0, (40, 40)).astype(np.float32)
    gy = np.linspace(0, 39, size)
    gx = np.linspace(0, 39, size)
    iy0 = np.floor(gy).astype(int)
    ix0 = np.floor(gx).astype(int)
    iy1 = np.minimum(iy0 + 1, 39)
    ix1 = np.minimum(ix0 + 1, 39)
    fy = (gy - iy0)[:, None]
    fx = (gx - ix0)[None, :]
    mottle = (
        coarse_n[iy0[:, None], ix0[None, :]] * (1 - fy) * (1 - fx)
        + coarse_n[iy0[:, None], ix1[None, :]] * (1 - fy) * fx
        + coarse_n[iy1[:, None], ix0[None, :]] * fy * (1 - fx)
        + coarse_n[iy1[:, None], ix1[None, :]] * fy * fx
    ).astype(np.float32)

    wob_x = xm + 0.0020 * mottle
    wob_y = ym + 0.0020 * np.roll(mottle, 17, axis=0)
    dx_edge = half_w - np.abs(wob_x)
    dy_edge = half_d - np.abs(wob_y)
    edge_d = np.minimum(dx_edge, dy_edge)

    # --- Curated Cozy Room Heirloom Palette (Warm Stylized Realism) ---
    col_madder_deep = _hex_rgb("#8D3122")
    col_madder_mid = _hex_rgb("#A83F2D")
    col_madder_warm = _hex_rgb("#BC513A")
    col_indigo_deep = _hex_rgb("#1E2D3E")
    col_indigo_mid = _hex_rgb("#2C4157")
    col_indigo_soft = _hex_rgb("#3D5770")
    col_gold = _hex_rgb("#DBA64B")
    col_gold_deep = _hex_rgb("#B87E2C")
    col_ivory = _hex_rgb("#EFE2CA")
    col_ivory_warm = _hex_rgb("#E2CFAF")
    col_sage = _hex_rgb("#4E6E4C")
    col_sage_light = _hex_rgb("#688961")
    col_ink = _hex_rgb("#361E14")

    canvas = np.ones((size, size, 4), dtype=np.float32)
    relief = np.full((size, size), 0.52, dtype=np.float32)

    # ------------------------------------------------------------------
    # 1. MADDER-TERRACOTTA FIELD WITH HAND-DYED ABRASH HORIZONTAL STRIPING
    # ------------------------------------------------------------------
    # Authentic wool dye-lot abrash bands along the weft (X or Y)
    abrash_1d = (
        0.50
        + 0.28 * np.sin(vv * 31.0 + 0.7)
        + 0.16 * np.sin(vv * 73.0 - 1.3)
        + 0.10 * np.cos(vv * 139.0 + 0.2)
    )
    abrash = np.clip(abrash_1d + 0.16 * mottle, 0.0, 1.0)
    canvas[:, :, 0] = col_madder_deep[0] * (1.0 - abrash) + col_madder_warm[0] * abrash
    canvas[:, :, 1] = col_madder_deep[1] * (1.0 - abrash) + col_madder_warm[1] * abrash
    canvas[:, :, 2] = col_madder_deep[2] * (1.0 - abrash) + col_madder_warm[2] * abrash

    # Subtle tonal woven damask lattice across the madder field (adds depth without clutter!)
    lattice_u = np.abs(((wob_x + wob_y) / 0.085) % 1.0 - 0.5)
    lattice_v = np.abs(((wob_x - wob_y) / 0.085) % 1.0 - 0.5)
    lattice_line = np.maximum(
        1.0 - _smoothstep(0.015, 0.048, lattice_u),
        1.0 - _smoothstep(0.015, 0.048, lattice_v),
    )
    _blend(canvas, lattice_line, col_madder_deep, 0.22)

    # Subtle golden botanical diamond stars tucked into open field lattice pockets
    field_inner = _smoothstep(0.185, 0.205, edge_d)
    for sx in (-0.43, -0.26, 0.26, 0.43):
        for sy in (-0.27, 0.27):
            _draw_rosette(
                canvas,
                relief,
                xm,
                ym,
                sx,
                sy,
                radius=0.044,
                petals=8,
                outer_col=col_gold,
                mid_col=col_indigo_mid,
                core_col=col_ivory,
                outline_col=col_ink,
                rot_offset=math.pi / 8.0,
            )
            # Paired sage leaves cradling each field blossom
            ang_to_center = math.atan2(-sy, -sx)
            _draw_leaf_pair(
                canvas, xm, ym, sx, sy, ang_to_center + 0.58, 0.068, 0.016, col_sage_light, col_ink
            )
            _draw_leaf_pair(
                canvas, xm, ym, sx, sy, ang_to_center - 0.58, 0.068, 0.016, col_sage_light, col_ink
            )

    # Extra miniature ivory-and-gold field buds along top & bottom mid-axis
    for sy in (-0.315, 0.315):
        for sx in (-0.125, 0.125):
            _draw_rosette(
                canvas,
                relief,
                xm,
                ym,
                sx,
                sy,
                radius=0.029,
                petals=6,
                outer_col=col_ivory,
                mid_col=col_sage,
                core_col=col_gold,
                outline_col=col_ink,
            )

    # ------------------------------------------------------------------
    # 2. FOUR SCALLOPED INDIGO-AND-GOLD CORNER SPANDRELS (LACHAK)
    # ------------------------------------------------------------------
    # Inner field bounds after borders sit at half_fi_x = half_w - 0.175, half_fi_y = half_d - 0.175
    fx_max = half_w - 0.174
    fy_max = half_d - 0.174
    for sx_sign in (-1.0, 1.0):
        for sy_sign in (-1.0, 1.0):
            cx_c = sx_sign * fx_max
            cy_c = sy_sign * fy_max
            cdx = xm - cx_c
            cdy = ym - cy_c
            cr = np.hypot(cdx / 0.255, cdy / 0.220)
            cang = np.arctan2(cdy * sy_sign, cdx * sx_sign)
            c_scallop = 1.0 + 0.075 * np.cos(10.0 * cang)
            crn = cr / np.maximum(c_scallop, 0.5)

            in_field = _smoothstep(0.170, 0.178, edge_d)
            sp_ink = in_field * (1.0 - _smoothstep(1.01, 1.05, crn))
            sp_ivory = in_field * (1.0 - _smoothstep(0.94, 0.98, crn))
            sp_gold = in_field * (1.0 - _smoothstep(0.86, 0.90, crn))
            sp_indigo = in_field * (1.0 - _smoothstep(0.77, 0.81, crn))
            sp_terra = in_field * (1.0 - _smoothstep(0.45, 0.49, crn))
            sp_core = in_field * (1.0 - _smoothstep(0.24, 0.28, crn))

            _blend(canvas, sp_ink, col_ink, 0.92)
            _blend(canvas, sp_ivory, col_ivory, 0.96)
            _blend(canvas, sp_gold, col_gold, 0.95)
            _blend(canvas, sp_indigo, col_indigo_deep, 0.97)
            _blend(canvas, sp_terra, col_madder_mid, 0.92)
            _blend(canvas, sp_core, col_gold, 0.96)

            # Radiating corner fan leaves tucked inside each indigo spandrel
            base_ang = math.atan2(-sy_sign, -sx_sign)
            for delta_a in (-0.36, 0.0, 0.36):
                _draw_leaf_pair(
                    canvas,
                    xm,
                    ym,
                    cx_c - sx_sign * 0.045,
                    cy_c - sy_sign * 0.040,
                    base_ang + delta_a,
                    0.115,
                    0.017,
                    col_sage_light if delta_a == 0.0 else col_ivory_warm,
                    col_ink,
                )
            relief[:] = np.clip(relief + sp_indigo * 0.12 - (sp_ink - sp_ivory) * 0.14, 0.0, 1.0)

    # ------------------------------------------------------------------
    # 3. GRAND CENTRAL PERSIAN SCALLOPED MEDALLION (TORANJ) + FINIALS
    # ------------------------------------------------------------------
    med_rx = 0.295
    med_ry = 0.215
    ang_c = np.arctan2(ym, xm)
    r_ell_c = np.hypot(xm / med_rx, ym / med_ry)
    # Iconic 16-scallop Persian Toranj silhouette slightly pointed along ±X axis
    scallop_c = (
        1.0
        + 0.070 * np.cos(16.0 * ang_c)
        + 0.055 * np.cos(2.0 * ang_c)
        + 0.025 * np.cos(4.0 * ang_c)
    )
    mr = r_ell_c / np.maximum(scallop_c, 0.5)

    # Draw twin finial pendants first so central medallion collar overlaps stems cleanly
    _draw_spear_pendant(
        canvas, relief, xm, ym, x_root=0.285, direction=1.0,
        col_indigo=col_indigo_deep, col_gold=col_gold, col_ivory=col_ivory,
        col_terra=col_madder_mid, col_sage=col_sage_light, col_ink=col_ink,
    )
    _draw_spear_pendant(
        canvas, relief, xm, ym, x_root=-0.285, direction=-1.0,
        col_indigo=col_indigo_deep, col_gold=col_gold, col_ivory=col_ivory,
        col_terra=col_madder_mid, col_sage=col_sage_light, col_ink=col_ink,
    )

    # Outer espresso contour -> ivory lace collar -> antique gold ring -> deep midnight indigo body
    m_ink_outer = 1.0 - _smoothstep(1.015, 1.045, mr)
    m_ivory_collar = 1.0 - _smoothstep(0.955, 0.985, mr)
    m_gold_ring = 1.0 - _smoothstep(0.895, 0.925, mr)
    m_indigo_body = 1.0 - _smoothstep(0.835, 0.865, mr)

    _blend(canvas, m_ink_outer, col_ink, 0.94)
    _blend(canvas, m_ivory_collar, col_ivory, 0.98)
    _blend(canvas, m_gold_ring, col_gold, 0.97)
    _blend(canvas, m_indigo_body, col_indigo_deep, 0.98)

    # Subtle radial indigo shading gradient inside medallion body
    med_grad = np.clip(1.0 - mr / 0.85, 0.0, 1.0)
    _blend(canvas, m_indigo_body * med_grad, col_indigo_soft, 0.35)

    # Ring of 8 alternating golden palmette blossoms & sage foliage around indigo medallion ring
    for k in range(8):
        theta = (2.0 * math.pi * k) / 8.0
        bx = math.cos(theta) * (med_rx * 0.63)
        by = math.sin(theta) * (med_ry * 0.63)
        _draw_rosette(
            canvas,
            relief,
            xm,
            ym,
            bx,
            by,
            radius=0.032 if (k % 2 == 0) else 0.026,
            petals=6,
            outer_col=col_gold if (k % 2 == 0) else col_ivory,
            mid_col=col_madder_warm if (k % 2 == 0) else col_sage_light,
            core_col=col_ivory if (k % 2 == 0) else col_gold,
            outline_col=col_ink,
            rot_offset=theta,
        )
        # Delicate paired sage leaves flanking each blossom along the medallion ring
        tangent = theta + math.pi * 0.5
        _draw_leaf_pair(canvas, xm, ym, bx, by, tangent, 0.044, 0.011, col_sage_light, col_ink)
        _draw_leaf_pair(canvas, xm, ym, bx, by, tangent + math.pi, 0.044, 0.011, col_sage_light, col_ink)

    # Inner scalloped madder-terracotta star blossom + ivory & sage 8-pointed Persian core rosette
    inner_lobe = 1.0 + 0.16 * np.cos(8.0 * ang_c)
    ir = r_ell_c / np.maximum(0.45 * inner_lobe, 0.1)
    _blend(canvas, 1.0 - _smoothstep(1.00, 1.06, ir), col_ink, 0.90)
    _blend(canvas, 1.0 - _smoothstep(0.91, 0.97, ir), col_ivory, 0.97)
    _blend(canvas, 1.0 - _smoothstep(0.80, 0.86, ir), col_madder_warm, 0.97)

    # Inner 8-pointed gold & sage compass star right at heart of rug
    star_lobe = 1.0 + 0.28 * np.cos(8.0 * (ang_c + math.pi / 8.0))
    sr = r_ell_c / np.maximum(0.24 * star_lobe, 0.05)
    _blend(canvas, 1.0 - _smoothstep(0.98, 1.06, sr), col_gold, 0.98)
    _blend(canvas, 1.0 - _smoothstep(0.60, 0.68, sr), col_sage, 0.96)
    _blend(canvas, 1.0 - _smoothstep(0.28, 0.36, sr), col_ivory, 0.98)

    relief[:] = np.clip(
        relief + m_indigo_body * 0.18 - (m_ink_outer - m_ivory_collar) * 0.22,
        0.0,
        1.0,
    )

    # ------------------------------------------------------------------
    # 4. TRIPLE-TIER HEIRLOOM FRAME BORDERS (EDGE_D FROM 0.00m .. 0.175m)
    # ------------------------------------------------------------------
    # Outer deep-madder selvedge frame (0.000 .. 0.022m)
    b_outer_selvedge = 1.0 - _smoothstep(0.021, 0.024, edge_d)
    _blend(canvas, b_outer_selvedge, col_madder_deep, 0.95)

    # Short-end woven antique-gold & ivory kilim heading stripes right next to ±X tassels
    kilim_end = _band(dx_edge, 0.007, 0.019, 0.002) * _smoothstep(0.014, 0.022, dy_edge)
    kilim_stripe = 0.5 + 0.5 * np.sin((dy_edge / 0.028) * 2.0 * math.pi)
    _blend(canvas, kilim_end, col_gold_deep, 0.95)
    _blend(canvas, kilim_end * _smoothstep(0.45, 0.55, kilim_stripe), col_ivory_warm, 0.80)

    # Outer Guard Stripe: Midnight Indigo (0.023 .. 0.052m) with running gold-ivory diamonds
    b_guard_out = _band(edge_d, 0.024, 0.051, 0.0020)
    _blend(canvas, _band(edge_d, 0.021, 0.054, 0.0018), col_ink, 0.92)
    _blend(canvas, b_guard_out, col_indigo_deep, 0.98)

    # Running diamond jewels along outer indigo guard
    guard_mid = _band(edge_d, 0.031, 0.044, 0.002)
    # Use whichever coordinate runs along the border
    along_coord = np.where(dx_edge < dy_edge, wob_y, wob_x)
    across_out = np.abs(edge_d - 0.0375)
    cell_out = ((along_coord / 0.036) % 1.0) - 0.5
    diam_out = np.abs(cell_out) * 2.0 + (across_out / 0.0085)
    _blend(canvas, guard_mid * (1.0 - _smoothstep(0.76, 0.94, diam_out)), col_gold, 0.94)
    _blend(canvas, guard_mid * (1.0 - _smoothstep(0.32, 0.48, diam_out)), col_ivory, 0.95)

    # Wide Main Heirloom Border: Warm Ivory Cotton-Wool Ground (0.056 .. 0.144m)
    _blend(canvas, _band(edge_d, 0.052, 0.148, 0.0018), col_ink, 0.92)
    b_main = _band(edge_d, 0.056, 0.144, 0.0020)
    _blend(canvas, b_main, col_ivory, 0.98)
    # Subtle warm oatmeal edge shading inside the ivory border
    ivory_shade = np.clip(np.abs(edge_d - 0.100) / 0.044, 0.0, 1.0)
    _blend(canvas, b_main * ivory_shade, col_ivory_warm, 0.45)

    # Continuous undulating sage botanical vine weaving through the main ivory border!
    vine_center_offset = 0.020 * np.sin((along_coord / 0.145) * 2.0 * math.pi)
    vine_dist = np.abs((edge_d - 0.100) - vine_center_offset)
    vine_mask = b_main * (1.0 - _smoothstep(0.0030, 0.0062, vine_dist))
    _blend(canvas, vine_mask, col_sage, 0.90)

    # Alternating Persian Palmette Rosettes along all 4 sides of the main ivory border + 4 corner medallions!
    border_center = 0.100
    bx_pos = half_w - border_center
    by_pos = half_d - border_center

    # 4 corner rosettes inside main border
    for sx_s in (-1.0, 1.0):
        for sy_s in (-1.0, 1.0):
            _draw_rosette(
                canvas, relief, xm, ym,
                sx_s * bx_pos, sy_s * by_pos,
                radius=0.036, petals=8,
                outer_col=col_indigo_mid, mid_col=col_gold, core_col=col_madder_warm,
                outline_col=col_ink, rot_offset=math.pi / 8.0,
            )

    # Long top & bottom border rosettes (9 along each horizontal edge)
    n_horiz = 9
    for idx in range(1, n_horiz):
        t = idx / n_horiz
        px = -bx_pos + t * (2.0 * bx_pos)
        is_even = (idx % 2 == 0)
        for sy_s in (-1.0, 1.0):
            py = sy_s * by_pos
            _draw_rosette(
                canvas, relief, xm, ym,
                px, py,
                radius=0.031 if is_even else 0.026,
                petals=8 if is_even else 6,
                outer_col=col_madder_warm if is_even else col_indigo_mid,
                mid_col=col_gold if is_even else col_sage_light,
                core_col=col_ivory if is_even else col_gold,
                outline_col=col_ink,
            )
            # Small sage leaves sprouting laterally off each border rosette
            _draw_leaf_pair(canvas, xm, ym, px, py, 0.25 * sy_s, 0.052, 0.011, col_sage, col_ink)
            _draw_leaf_pair(canvas, xm, ym, px, py, math.pi - 0.25 * sy_s, 0.052, 0.011, col_sage, col_ink)

    # Short left & right border rosettes (7 along each vertical edge)
    n_vert = 7
    for idx in range(1, n_vert):
        t = idx / n_vert
        py = -by_pos + t * (2.0 * by_pos)
        is_even = (idx % 2 == 0)
        for sx_s in (-1.0, 1.0):
            px = sx_s * bx_pos
            _draw_rosette(
                canvas, relief, xm, ym,
                px, py,
                radius=0.031 if is_even else 0.026,
                petals=8 if is_even else 6,
                outer_col=col_madder_warm if is_even else col_indigo_mid,
                mid_col=col_gold if is_even else col_sage_light,
                core_col=col_ivory if is_even else col_gold,
                outline_col=col_ink,
            )
            _draw_leaf_pair(canvas, xm, ym, px, py, math.pi * 0.5 + 0.25 * sx_s, 0.052, 0.011, col_sage, col_ink)
            _draw_leaf_pair(canvas, xm, ym, px, py, -math.pi * 0.5 - 0.25 * sx_s, 0.052, 0.011, col_sage, col_ink)

    # Inner Guard Stripe: Antique Ochre-Gold (0.150 .. 0.171m) with delicate espresso-and-ivory bead dots
    _blend(canvas, _band(edge_d, 0.147, 0.175, 0.0018), col_ink, 0.90)
    b_guard_in = _band(edge_d, 0.150, 0.171, 0.0018)
    _blend(canvas, b_guard_in, col_gold, 0.97)
    bead_phase = ((along_coord / 0.024) % 1.0) - 0.5
    bead_r = np.hypot(bead_phase * 0.024, edge_d - 0.1605)
    _blend(canvas, b_guard_in * (1.0 - _smoothstep(0.0042, 0.0062, bead_r)), col_indigo_deep, 0.90)
    _blend(canvas, b_guard_in * (1.0 - _smoothstep(0.0018, 0.0032, bead_r)), col_ivory, 0.90)

    relief[:] = np.clip(relief + b_main * 0.08 - _band(edge_d, 0.051, 0.056, 0.0015) * 0.15, 0.0, 1.0)

    # ------------------------------------------------------------------
    # 5. HAND-KNOTTED WOOL PILE MICRO-GRAIN + SUBTLE SUNLIT PATINA WEAR MARK
    # ------------------------------------------------------------------
    # Crisp knotted wool weft ridges (X) + fine warp knots (Y)
    weft_rib = 0.5 + 0.5 * np.sin(uu * 240.0 * math.pi + mottle * 1.4)
    warp_knot = 0.5 + 0.5 * np.sin(vv * 310.0 * math.pi + mottle * 0.9)
    wool_grain = rng.normal(0.0, 0.018, (size, size)).astype(np.float32)

    knot_height = np.clip(
        0.55 * weft_rib + 0.30 * warp_knot + 0.15 * (0.5 + 0.5 * mottle), 0.0, 1.0
    )
    # Subtle micro-shading in BaseColor so individual hand-knotted wool texture feels lush and tactile
    pile_shade = (0.91 + 0.14 * knot_height + wool_grain)[:, :, None]
    canvas[:, :, :3] = np.clip(canvas[:, :, :3] * pile_shade, 0.0, 1.0)

    # Wear mark: gentle warm sunlit patina slightly off-center (keeps motifs vivid!)
    wear_r = np.hypot((uu - 0.54) * 2.1, (vv - 0.44) * 2.5)
    wear_m = np.power(np.maximum(0.0, np.clip(1.0 - wear_r / 0.85, 0.0, 1.0)), 1.8) * 0.11
    _blend(canvas, wear_m, _hex_rgb("#E8D3B3"), 1.0)

    # Combine carved relief + knotted wool pile into final height map
    height_final = np.clip(0.55 * relief + 0.45 * knot_height, 0.0, 1.0).astype(np.float32)

    # Save sRGB BaseColor PNG (convert sRGB -> Linear for Blender Image.pixels!)
    linear_rgba = np.ones((size, size, 4), dtype=np.float32)
    linear_rgba[:, :, :3] = _srgb_to_linear_np(canvas[:, :, :3])
    img_art = bpy.data.images.new(
        "HeirloomCarpetArt", width=size, height=size, alpha=False, float_buffer=False
    )
    img_art.colorspace_settings.name = "sRGB"
    img_art.pixels.foreach_set(linear_rgba.ravel())
    img_art.filepath_raw = base_path
    img_art.file_format = "PNG"
    img_art.save()

    # Save Non-Color Height PNG
    h_rgba = np.ones((size, size, 4), dtype=np.float32)
    h_rgba[:, :, 0] = height_final
    h_rgba[:, :, 1] = height_final
    h_rgba[:, :, 2] = height_final
    img_h = bpy.data.images.new(
        "HeirloomCarpetHeight", width=size, height=size, alpha=False, float_buffer=False
    )
    img_h.colorspace_settings.name = "Non-Color"
    img_h.pixels.foreach_set(h_rgba.ravel())
    img_h.filepath_raw = height_path
    img_h.file_format = "PNG"
    img_h.save()

    return img_art, img_h


# ==============================================================================
# MATERIALS
# ==============================================================================


def make_heirloom_carpet_material(
    img_art: bpy.types.Image, img_h: bpy.types.Image
) -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Heirloom_Carpet")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "LocalArt"

    tex_col = nt.nodes.new("ShaderNodeTexImage")
    tex_col.image = img_art
    tex_col.extension = "EXTEND"
    nt.links.new(uv.outputs["UV"], tex_col.inputs["Vector"])

    tex_h = nt.nodes.new("ShaderNodeTexImage")
    tex_h.image = img_h
    tex_h.extension = "EXTEND"
    nt.links.new(uv.outputs["UV"], tex_h.inputs["Vector"])

    # Gentle warm bevel edge highlight so rolled carpet borders catch warm light
    col_out = kit._add_subtle_edge_lift(nt, tex_col.outputs["Color"], "#F2E2C9", 0.06)
    nt.links.new(col_out, bsdf.inputs["Base Color"])

    # Matte wool pile roughness modulated slightly by pile height (0.88 .. 0.96)
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.clamp = True
    rmap.inputs["From Min"].default_value = 0.0
    rmap.inputs["From Max"].default_value = 1.0
    rmap.inputs["To Min"].default_value = 0.96
    rmap.inputs["To Max"].default_value = 0.87
    nt.links.new(tex_h.outputs["Color"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    # Tactile hand-knotted wool bump + carved medallion contour
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.30
    bump.inputs["Distance"].default_value = 0.0028
    nt.links.new(tex_h.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_selvedge_material() -> bpy.types.Material:
    return kit.make_fabric_material(
        "Mat_Selvedge_Binding",
        base_hex="#7B2D20",
        weave_scale=90.0,
        roughness=0.93,
        bump_strength=0.22,
    )


def make_fringe_material() -> bpy.types.Material:
    """Warm hand-spun ivory-oatmeal twisted wool fringe."""
    return kit.make_fabric_material(
        "Mat_Fringe_Wool",
        base_hex="#E7D9C0",
        weave_scale=88.0,
        roughness=0.94,
        bump_strength=0.18,
    )


def make_linen_label_material() -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Maker_Tag")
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

    def _mr(sock, a, b, t0=0.0, t1=1.0):
        n = nt.nodes.new("ShaderNodeMapRange")
        n.clamp = True
        n.inputs["From Min"].default_value = a
        n.inputs["From Max"].default_value = b
        n.inputs["To Min"].default_value = t0
        n.inputs["To Max"].default_value = t1
        nt.links.new(sock, n.inputs["Value"])
        return n.outputs["Result"]

    def _mul(a, b):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = "MULTIPLY"
        nt.links.new(a, n.inputs[0])
        nt.links.new(b, n.inputs[1])
        return n.outputs["Value"]

    box_m = _mul(
        _mul(_mr(sep.outputs["X"], 0.18, 0.22), _mr(sep.outputs["X"], 0.78, 0.82, 1.0, 0.0)),
        _mul(_mr(sep.outputs["Y"], 0.34, 0.40), _mr(sep.outputs["Y"], 0.60, 0.66, 1.0, 0.0)),
    )
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = kit.hex_to_linear("#EFE3CE")
    mix.inputs["B"].default_value = kit.hex_to_linear("#263A4E")
    nt.links.new(box_m, mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88
    return mat


# ==============================================================================
# GEOMETRY BUILDERS
# ==============================================================================


def build_rug_body(mat_carpet: bpy.types.Material, mat_selvedge: bpy.types.Material) -> bpy.types.Object:
    nx = 20
    ny = 14
    half_w = BODY_W * 0.5
    half_d = BODY_D * 0.5

    bm = bmesh.new()
    top_grid: list[list[bmesh.types.BMVert]] = []
    bot_grid: list[list[bmesh.types.BMVert]] = []
    mid_ring: dict[tuple[int, int], bmesh.types.BMVert] = {}

    for ix in range(nx + 1):
        u = ix / nx
        top_row = []
        bot_row = []
        for iy in range(ny + 1):
            v = iy / ny
            x = (u - 0.5) * BODY_W
            y = (v - 0.5) * BODY_D

            edge_x = abs(u - 0.5) * 2.0
            edge_y = abs(v - 0.5) * 2.0
            wob_x = 0.0048 * math.sin(v * 11.3 + 0.6) * (edge_x ** 2)
            wob_y = 0.0044 * math.sin(u * 13.7 - 0.9) * (edge_y ** 2)

            corner_pull = max(0.0, edge_x - 0.88) * max(0.0, edge_y - 0.88)
            x_eff = x + wob_x - math.copysign(corner_pull * 0.80, x) if x != 0 else x
            y_eff = y + wob_y - math.copysign(corner_pull * 0.80, y) if y != 0 else y

            lift = rug_surface_lift(x_eff, y_eff)
            is_perim = ix == 0 or ix == nx or iy == 0 or iy == ny
            edge_taper = 1.0 - 0.22 * (max(edge_x, edge_y) ** 6)
            local_thick = BASE_THICK * edge_taper

            inset = 0.0044 if is_perim else 0.0
            in_x = math.copysign(inset, -x_eff) if (ix == 0 or ix == nx) else 0.0
            in_y = math.copysign(inset, -y_eff) if (iy == 0 or iy == ny) else 0.0

            vt = bm.verts.new((x_eff + in_x, y_eff + in_y, lift + local_thick))
            vb = bm.verts.new((x_eff + in_x, y_eff + in_y, max(0.0, lift)))
            top_row.append(vt)
            bot_row.append(vb)

            if is_perim:
                vm = bm.verts.new((x_eff, y_eff, lift + local_thick * 0.50))
                mid_ring[(ix, iy)] = vm

        top_grid.append(top_row)
        bot_grid.append(bot_row)

    for ix in range(nx):
        for iy in range(ny):
            f_top = bm.faces.new((
                top_grid[ix][iy],
                top_grid[ix + 1][iy],
                top_grid[ix + 1][iy + 1],
                top_grid[ix][iy + 1],
            ))
            f_top.material_index = 0
            f_top.smooth = True

            f_bot = bm.faces.new((
                bot_grid[ix][iy],
                bot_grid[ix][iy + 1],
                bot_grid[ix + 1][iy + 1],
                bot_grid[ix + 1][iy],
            ))
            f_bot.material_index = 0
            f_bot.smooth = True

    perim_coords: list[tuple[int, int]] = []
    for ix in range(nx):
        perim_coords.append((ix, 0))
    for iy in range(ny):
        perim_coords.append((nx, iy))
    for ix in range(nx, 0, -1):
        perim_coords.append((ix, ny))
    for iy in range(ny, 0, -1):
        perim_coords.append((0, iy))

    n_p = len(perim_coords)
    for k in range(n_p):
        p0 = perim_coords[k]
        p1 = perim_coords[(k + 1) % n_p]
        t0, t1 = top_grid[p0[0]][p0[1]], top_grid[p1[0]][p1[1]]
        m0, m1 = mid_ring[p0], mid_ring[p1]
        b0, b1 = bot_grid[p0[0]][p0[1]], bot_grid[p1[0]][p1[1]]

        f1 = bm.faces.new((t0, m0, m1, t1))
        f1.material_index = 1
        f1.smooth = True
        f2 = bm.faces.new((m0, b0, b1, m1))
        f2.material_index = 1
        f2.smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    art_layer = bm.loops.layers.uv.new("LocalArt")
    for f in bm.faces:
        for loop in f.loops:
            u = (loop.vert.co.x + half_w) / BODY_W
            v = (loop.vert.co.y + half_d) / BODY_D
            loop[art_layer].uv = (min(1.0, max(0.0, u)), min(1.0, max(0.0, v)))

    mesh = bpy.data.meshes.new("RugBodyMesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("RugBody", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_carpet)
    obj.data.materials.append(mat_selvedge)
    kit.set_smooth_by_angle(obj, 55.0)
    return obj


def build_fringe_tassels(mat_fringe: bpy.types.Material) -> bpy.types.Object:
    """
    40 plump, cozy hand-knotted ivory-oatmeal wool tassels (20 along -X, 20 along +X).
    """
    rng = random.Random(4209)
    bm = bmesh.new()

    n_per_side = 20
    half_w = BODY_W * 0.5
    half_d = BODY_D * 0.5
    margin_y = 0.036

    for side in (-1.0, 1.0):
        for i in range(n_per_side):
            t = i / (n_per_side - 1)
            y_base = (-half_d + margin_y) + t * (BODY_D - 2.0 * margin_y)
            y_base += rng.uniform(-0.0040, 0.0040)
            x_root = side * (half_w - 0.004)
            z_root = rug_surface_lift(x_root, y_base) + BASE_THICK * 0.44

            is_stray = (side < 0 and i == 4)
            tassel_len = 0.092 if is_stray else rng.uniform(0.068, 0.084)
            splay_angle = rng.uniform(-0.18, 0.18)
            curve_bend = rng.uniform(-0.013, 0.013)

            ring_specs = [
                (0.000, 0.0102, 0.0060, z_root),
                (0.014, 0.0076, 0.0046, max(0.0038, z_root * 0.72)),
                (tassel_len * 0.54, 0.0090, 0.0038, 0.0036),
                (tassel_len, 0.0064, 0.0024, 0.0024),
            ]

            segs = 5
            rings: list[list[bmesh.types.BMVert]] = []
            for dist, rx_w, rz_h, zc in ring_specs:
                frac = dist / max(tassel_len, 1e-6)
                px = x_root + side * dist * math.cos(splay_angle)
                py = y_base + dist * math.sin(splay_angle) + curve_bend * (frac ** 2)
                ring_v = []
                for k in range(segs):
                    ang = (2.0 * math.pi * k) / segs
                    vy = py + math.cos(ang) * rx_w
                    vz = max(0.0003, zc + math.sin(ang) * rz_h)
                    ring_v.append(bm.verts.new((px, vy, vz)))
                rings.append(ring_v)

            for r_i in range(len(rings) - 1):
                r0 = rings[r_i]
                r1 = rings[r_i + 1]
                for k in range(segs):
                    kn = (k + 1) % segs
                    if side > 0:
                        f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
                    else:
                        f = bm.faces.new((r0[kn], r0[k], r1[k], r1[kn]))
                    f.smooth = True

            tip_ring = rings[-1]
            f_tip = bm.faces.new(tip_ring if side > 0 else list(reversed(tip_ring)))
            f_tip.smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new("RugFringeMesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("RugFringe", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_fringe)
    kit.stamp_local_art_uv(obj, "xy_top")
    kit.set_smooth_by_angle(obj, 60.0)
    return obj


def build_maker_tag(mat_label: bpy.types.Material) -> bpy.types.Object:
    x_pos = -BODY_W * 0.5 + 0.088
    y_pos = BODY_D * 0.5 - 0.044
    z_top = rug_surface_lift(x_pos, y_pos) + BASE_THICK + 0.0006

    parts: list[bpy.types.Object] = []
    return kit.add_beveled_box(
        parts,
        "RugMakerTag",
        center=(x_pos, y_pos, z_top),
        size=(0.070, 0.032, 0.0018),
        bevel_width=0.0005,
        segments=1,
        mat=mat_label,
        rotation=(0.0, 0.0, math.radians(-5.0)),
        local_art_mode="xy_top",
    )


def assign_hero_weighted_bake_uv(rug: bpy.types.Object) -> None:
    """
    Dedicates ~75% of the 512x512 atlas directly to the top Persian carpet face
    (aspect-matched u in [0.015..0.985], v in [0.235..0.985]) so every medallion
    petal and vine reads razor-sharp on mobile screens.
    """
    bake_uv = rug.data.uv_layers.new(name="BakeUV")
    rug.data.uv_layers.active = bake_uv
    bake_uv.active_render = True

    bpy.ops.object.select_all(action="DESELECT")
    rug.select_set(True)
    bpy.context.view_layer.objects.active = rug
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        island_margin=0.012,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    bm = bmesh.new()
    bm.from_mesh(rug.data)
    uv_layer = bm.loops.layers.uv.get("BakeUV")

    half_w = BODY_W * 0.5
    half_d = BODY_D * 0.5

    for f in bm.faces:
        is_top_carpet = (f.material_index == 0) and (f.normal.z > 0.55)
        if is_top_carpet:
            for loop in f.loops:
                u_norm = min(1.0, max(0.0, (loop.vert.co.x + half_w) / BODY_W))
                v_norm = min(1.0, max(0.0, (loop.vert.co.y + half_d) / BODY_D))
                loop[uv_layer].uv = (0.015 + u_norm * 0.970, 0.235 + v_norm * 0.745)
        else:
            for loop in f.loops:
                ou, ov = loop[uv_layer].uv
                loop[uv_layer].uv = (0.015 + ou * 0.97, 0.012 + ov * 0.205)

    bm.to_mesh(rug.data)
    bm.free()
    rug.data.update()


# ==============================================================================
# MAIN BUILD
# ==============================================================================


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    art_path = os.path.join(TEX_DIR, f"{ASSET_ID}_heirloom_art_1024.png")
    height_path = os.path.join(TEX_DIR, f"{ASSET_ID}_heirloom_height_1024.png")
    img_art, img_h = generate_heirloom_carpet_maps(art_path, height_path, size=1024)

    mat_carpet = make_heirloom_carpet_material(img_art, img_h)
    mat_selvedge = make_selvedge_material()
    mat_fringe = make_fringe_material()
    mat_label = make_linen_label_material()

    body_obj = build_rug_body(mat_carpet, mat_selvedge)
    fringe_obj = build_fringe_tassels(mat_fringe)
    tag_obj = build_maker_tag(mat_label)

    parts = [body_obj, fringe_obj, tag_obj]

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.join()
    rug = bpy.context.active_object
    rug.name = "WarmWovenRug"

    bm = bmesh.new()
    bm.from_mesh(rug.data)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=list(bm.edges))
    tiny_faces = [f for f in bm.faces if f.calc_area() < 1e-8]
    if tiny_faces:
        bmesh.ops.delete(bm, geom=tiny_faces, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(rug.data)
    bm.free()
    rug.data.update()

    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    coords = [v.co for v in rug.data.vertices]
    min_x, max_x = min(c.x for c in coords), max(c.x for c in coords)
    min_y, max_y = min(c.y for c in coords), max(c.y for c in coords)
    min_z, max_z = min(c.z for c in coords), max(c.z for c in coords)

    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    cur_h = max(max_z - min_z, 1e-5)
    z_scale = TARGET_MAX_Z / cur_h

    for v in rug.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z = (v.co.z - min_z) * z_scale
    rug.data.update()

    assign_hero_weighted_bake_uv(rug)

    # 2x SSAA Cycles OptiX ORM Bake (1024 -> 512 BaseColor, 256 ORM, 256 Normal so BaseColor stays crisp q=78+ under 63KB!)
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        rug,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=256,
        ao_distance=0.18,
        ao_samples=48,
        warm_ao_floor=(0.76, 0.72, 0.68),
        orm_ao_floor=0.60,
        strip_local_art_uv=True,
    )

    kit.assign_single_orm_material(
        rug,
        asset_id=ASSET_ID,
        img_base=img_base,
        img_orm=img_orm,
        img_norm=img_norm,
        normal_strength=0.72,
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    chosen_q, size_kb = kit.export_budget_draco_glb(
        rug,
        glb_path=GLB_PATH,
        max_kb=63.0,
        qualities=(84, 78, 72, 66, 60, 54, 48),
    )

    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")
    rep_blend = validator.validate_blender_object(
        rug,
        tier="secondary",
        cells=(7, 5),
        height_m=0.020,
        mount="floor",
        glb_path=GLB_PATH,
    )
    rep_blend.print_summary()

    paths = audit.render_audit_views(
        target_objects=[rug],
        render_dir=RENDER_DIR,
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
        closeup_focus=(0.08, -0.05, 0.012),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
