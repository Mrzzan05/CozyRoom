"""
Cozy Room — Phase 4 P4-2: `rug_woven_warm` (Warm Woven Kilim Rug — v2 Polished)
Secondary Tier Asset:
  - Footprint: 7x5 cells (1.75m x 1.25m x 0.020m), mountType='floor', blocksPlacement=False
  - Exact model bounds: X=~1.69m (body 1.53m + 36 plump hand-knotted tassels), Y=1.185m, Z=[0.000, 0.020m]
    -> ModelAssetMesh uniformScale == 1.0000
  - Budget: 1,000–4,000 tris, 1 draw call (1 glTF ORM material), 1 UV channel, <= 65 KB Draco+WebP
  - Iteration 2 Visual Critique Upgrades:
      * Richer, earthier terracotta-rust kilim wool palette (#B6563C / #CC6B4E) + deeper espresso & sage accents
      * Coarser, unmistakably tactile hand-loomed wool weft/warp rib weave + 512x512 Normal map
      * Custom hero-prioritized UV layout giving top woven surface ~72% of the 512x512 atlas (2x sharper weave!)
      * 36 plumper, denser hand-knotted oatmeal-flax wool fringe tassels (18 per short end, varied length/splay)
      * Soft organic corner curl (+X,-Y), sunlit/foot-traffic center patina, and stitched linen maker's tag
"""

from __future__ import annotations

import math
import os
import random
import sys

import bmesh
import bpy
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
BASE_THICK = 0.0096
TARGET_MAX_Z = 0.0200


def rug_surface_lift(x: float, y: float) -> float:
    """Organic hand-loomed settling ripples + cozy lifted front-right corner (+X,-Y)."""
    nx = x / (BODY_W * 0.5)
    ny = y / (BODY_D * 0.5)

    ripple = (
        0.00070 * math.sin(nx * 2.9 + 0.4) * math.cos(ny * 2.3 - 0.3)
        + 0.00045 * math.sin((nx * 1.8 - ny * 2.1) * 1.6)
    )
    ripple = max(0.0, ripple + 0.0007)

    # Cozy natural lifted curl at front-right corner (+X, -Y)
    cx = max(0.0, (nx - 0.50) / 0.50)
    cy = max(0.0, (-ny - 0.44) / 0.56)
    corner_fr = (cx * cy) ** 1.42 * 0.0102

    # Gentle secondary ripple lift at back-left corner (-X, +Y)
    bx = max(0.0, (-nx - 0.62) / 0.38)
    by = max(0.0, (ny - 0.58) / 0.42)
    corner_bl = (bx * by) ** 1.6 * 0.0030

    return ripple + corner_fr + corner_bl


# ==============================================================================
# PROCEDURAL HAND-LOOMED KILIM TEXTILE + FRINGE + LINEN TAG MATERIALS
# ==============================================================================


def make_kilim_rug_material() -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Kilim_Wool")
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

    def _math(op: str, a=None, b=None, clamp=False):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        n.use_clamp = clamp
        if a is not None:
            if isinstance(a, (int, float)):
                n.inputs[0].default_value = float(a)
            else:
                nt.links.new(a, n.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)):
                n.inputs[1].default_value = float(b)
            else:
                nt.links.new(b, n.inputs[1])
        return n.outputs["Value"]

    def _map_range(val, fmin, fmax, tmin=0.0, tmax=1.0):
        n = nt.nodes.new("ShaderNodeMapRange")
        n.clamp = True
        n.inputs["From Min"].default_value = fmin
        n.inputs["From Max"].default_value = fmax
        n.inputs["To Min"].default_value = tmin
        n.inputs["To Max"].default_value = tmax
        nt.links.new(val, n.inputs["Value"])
        return n.outputs["Result"]

    def _mix_col(fac, col_a, col_b):
        n = nt.nodes.new("ShaderNodeMix")
        n.data_type = "RGBA"
        n.clamp_factor = True
        if isinstance(fac, (int, float)):
            n.inputs["Factor"].default_value = float(fac)
        else:
            nt.links.new(fac, n.inputs["Factor"])
        if isinstance(col_a, str):
            n.inputs["A"].default_value = kit.hex_to_linear(col_a)
        elif isinstance(col_a, tuple):
            n.inputs["A"].default_value = col_a
        else:
            nt.links.new(col_a, n.inputs["A"])
        if isinstance(col_b, str):
            n.inputs["B"].default_value = kit.hex_to_linear(col_b)
        elif isinstance(col_b, tuple):
            n.inputs["B"].default_value = col_b
        else:
            nt.links.new(col_b, n.inputs["B"])
        return n.outputs["Result"]

    ax = _math("MULTIPLY", _math("ABSOLUTE", _math("SUBTRACT", sep.outputs["X"], 0.5)), 2.0)
    ay = _math("MULTIPLY", _math("ABSOLUTE", _math("SUBTRACT", sep.outputs["Y"], 0.5)), 2.0)
    dx_m = _math("MULTIPLY", _math("SUBTRACT", 1.0, ax), BODY_W * 0.5)
    dy_m = _math("MULTIPLY", _math("SUBTRACT", 1.0, ay), BODY_D * 0.5)
    edge_d = _math("MINIMUM", dx_m, dy_m)

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Chunky hand-loomed wool weft ribs (readable even at 360x800 phone camera!)
    weft = nt.nodes.new("ShaderNodeTexWave")
    weft.wave_type = "BANDS"
    weft.bands_direction = "X"
    weft.inputs["Scale"].default_value = 22.0
    weft.inputs["Distortion"].default_value = 1.6
    weft.inputs["Detail"].default_value = 2.5
    nt.links.new(tc.outputs["Object"], weft.inputs["Vector"])

    # Tighter cross warp threads
    warp = nt.nodes.new("ShaderNodeTexWave")
    warp.wave_type = "BANDS"
    warp.bands_direction = "Y"
    warp.inputs["Scale"].default_value = 64.0
    warp.inputs["Distortion"].default_value = 0.8
    nt.links.new(tc.outputs["Object"], warp.inputs["Vector"])

    # Heathered natural wool slub & fleece melange
    slub = nt.nodes.new("ShaderNodeTexNoise")
    slub.inputs["Scale"].default_value = 26.0
    slub.inputs["Detail"].default_value = 6.0
    slub.inputs["Roughness"].default_value = 0.68
    nt.links.new(tc.outputs["Object"], slub.inputs["Vector"])

    # Coarse tonal yarn mottling (hand-dyed wool character)
    mottle = nt.nodes.new("ShaderNodeTexNoise")
    mottle.inputs["Scale"].default_value = 4.2
    mottle.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], mottle.inputs["Vector"])

    weave_h = _math(
        "ADD",
        _math("MULTIPLY", weft.outputs["Fac"], 0.62),
        _math("MULTIPLY", warp.outputs["Fac"], 0.38),
    )
    wobble = _math("MULTIPLY", _math("SUBTRACT", slub.outputs["Fac"], 0.5), 0.0052)
    edge_dw = _math("ADD", edge_d, wobble)

    # --- Rich Terracotta-Rust Hand-Dyed Wool Field ---
    terra_base = _mix_col(mottle.outputs["Fac"], "#9F4B35", "#C46348")
    terra_slub = _mix_col(_math("MULTIPLY", slub.outputs["Fac"], 0.42), terra_base, "#D2775A")
    # Crisp dark-weft shading groove in color so weave reads unmistakably
    terra_woven = _mix_col(_math("MULTIPLY", weft.outputs["Fac"], 0.38), "#8E3E2A", terra_slub)

    # --- Wear Mark: Subtle sunlit & foot-traffic center patina (warm, never pink-washed) ---
    wear_dx = _math("SUBTRACT", sep.outputs["X"], 0.47)
    wear_dy = _math("SUBTRACT", sep.outputs["Y"], 0.48)
    wear_r = _math(
        "SQRT",
        _math(
            "ADD",
            _math("MULTIPLY", _math("MULTIPLY", wear_dx, 2.3), _math("MULTIPLY", wear_dx, 2.3)),
            _math("MULTIPLY", _math("MULTIPLY", wear_dy, 2.9), _math("MULTIPLY", wear_dy, 2.9)),
        ),
    )
    wear_mask = _math("MULTIPLY", _map_range(wear_r, 0.14, 0.85, 1.0, 0.0), 0.15)
    col = _mix_col(wear_mask, terra_woven, "#D78A68")

    # --- Band 1: Warm Oat-Cream Framed Border (edge_dw in [0.064 .. 0.136m]) ---
    b_outer = _math(
        "MULTIPLY",
        _map_range(edge_dw, 0.060, 0.067, 0.0, 1.0),
        _map_range(edge_dw, 0.130, 0.137, 1.0, 0.0),
    )
    cream_woven = _mix_col(_math("MULTIPLY", weave_h, 0.40), "#D6C5AA", "#EFE3CE")
    col = _mix_col(b_outer, col, cream_woven)

    # --- Band 2: Deep Espresso-Walnut Hairline Trim framing cream border ---
    line1 = _math(
        "MULTIPLY",
        _map_range(edge_dw, 0.050, 0.056, 0.0, 1.0),
        _map_range(edge_dw, 0.061, 0.067, 1.0, 0.0),
    )
    line2 = _math(
        "MULTIPLY",
        _map_range(edge_dw, 0.132, 0.138, 0.0, 1.0),
        _map_range(edge_dw, 0.143, 0.149, 1.0, 0.0),
    )
    col = _mix_col(_math("MAXIMUM", line1, line2), col, "#4F2E1E")

    # --- Band 3: Muted Heritage Sage-Olive Inner Trim ---
    sage_line = _math(
        "MULTIPLY",
        _map_range(edge_dw, 0.172, 0.178, 0.0, 1.0),
        _map_range(edge_dw, 0.191, 0.198, 1.0, 0.0),
    )
    sage_woven = _mix_col(_math("MULTIPLY", weave_h, 0.35), "#425E3F", "#5F7E59")
    col = _mix_col(sage_line, col, sage_woven)

    # --- Short-End Golden-Ochre Kilim Heading Stripes near ±X fringe ---
    end_band = _math(
        "MULTIPLY",
        _math(
            "MULTIPLY",
            _map_range(dx_m, 0.018, 0.024, 0.0, 1.0),
            _map_range(dx_m, 0.042, 0.048, 1.0, 0.0),
        ),
        _map_range(dy_m, 0.014, 0.024, 0.0, 1.0),
    )
    ochre_woven = _mix_col(_math("MULTIPLY", weave_h, 0.38), "#B5812D", "#DCA64A")
    col = _mix_col(end_band, col, ochre_woven)

    # --- Central Honey-Ochre Stepped Diamond Medallion ---
    cx_m = _math("MULTIPLY", ax, BODY_W * 0.5)
    cy_m = _math("MULTIPLY", ay, BODY_D * 0.5)
    diamond_d = _math(
        "ADD",
        _math("ADD", _math("DIVIDE", cx_m, 0.36), _math("DIVIDE", cy_m, 0.25)),
        _math("MULTIPLY", wobble, 2.8),
    )
    col = _mix_col(_map_range(diamond_d, 0.96, 1.02, 1.0, 0.0), col, cream_woven)
    col = _mix_col(_map_range(diamond_d, 0.82, 0.88, 1.0, 0.0), col, ochre_woven)
    col = _mix_col(_map_range(diamond_d, 0.48, 0.54, 1.0, 0.0), col, "#9E4630")
    col = _mix_col(_map_range(diamond_d, 0.21, 0.26, 1.0, 0.0), col, sage_woven)

    # --- Flanking Twin Mini Diamonds along ±X axis ---
    flank_dx = _math("ABSOLUTE", _math("SUBTRACT", cx_m, 0.435))
    flank_d = _math("ADD", _math("DIVIDE", flank_dx, 0.105), _math("DIVIDE", cy_m, 0.088))
    col = _mix_col(_map_range(flank_d, 0.94, 1.04, 1.0, 0.0), col, cream_woven)
    col = _mix_col(_map_range(flank_d, 0.58, 0.68, 1.0, 0.0), col, ochre_woven)

    # --- Woven Terracotta/Espresso Stitch Dashes along the Oat-Cream Border ---
    tick_x = nt.nodes.new("ShaderNodeTexWave")
    tick_x.wave_type = "BANDS"
    tick_x.bands_direction = "X"
    tick_x.inputs["Scale"].default_value = 9.0
    nt.links.new(tc.outputs["Object"], tick_x.inputs["Vector"])

    tick_y = nt.nodes.new("ShaderNodeTexWave")
    tick_y.wave_type = "BANDS"
    tick_y.bands_direction = "Y"
    tick_y.inputs["Scale"].default_value = 9.0
    nt.links.new(tc.outputs["Object"], tick_y.inputs["Vector"])

    b_mid = _math(
        "MULTIPLY",
        _map_range(edge_dw, 0.085, 0.091, 0.0, 1.0),
        _map_range(edge_dw, 0.107, 0.113, 1.0, 0.0),
    )
    tick_pat = _map_range(_math("MULTIPLY", tick_x.outputs["Fac"], tick_y.outputs["Fac"]), 0.40, 0.54, 0.0, 1.0)
    col = _mix_col(_math("MULTIPLY", b_mid, tick_pat), col, "#9D4832")

    # Apply subtle global wool fiber texture modulation across all motif regions
    col = _mix_col(_math("MULTIPLY", slub.outputs["Fac"], 0.16), col, "#4D2C1D")

    col_out = kit._add_subtle_edge_lift(nt, col, "#F1DFC6", 0.07)
    nt.links.new(col_out, bsdf.inputs["Base Color"])

    # Matte wool roughness (0.87 - 0.96)
    r_base = _map_range(weave_h, 0.0, 1.0, 0.96, 0.87)
    r_final = _math("SUBTRACT", r_base, _math("MULTIPLY", wear_mask, 0.10), clamp=True)
    nt.links.new(r_final, bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    # Pronounced tactile wool weave bump -> crisp 512px Normal Map!
    bump_h = _math("ADD", _math("MULTIPLY", weave_h, 0.72), _math("MULTIPLY", slub.outputs["Fac"], 0.28))
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.34
    bump.inputs["Distance"].default_value = 0.0032
    nt.links.new(bump_h, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_selvedge_material() -> bpy.types.Material:
    return kit.make_fabric_material(
        "Mat_Selvedge_Binding",
        base_hex="#9F4A33",
        weave_scale=90.0,
        roughness=0.93,
        bump_strength=0.22,
    )


def make_fringe_material() -> bpy.types.Material:
    """Warm hand-spun oatmeal-flax twisted wool fringe (clearly visible against both cream & oak!)."""
    return kit.make_fabric_material(
        "Mat_Fringe_Wool",
        base_hex="#E2D3BA",
        weave_scale=85.0,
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
    mix.inputs["B"].default_value = kit.hex_to_linear("#6E3724")
    nt.links.new(box_m, mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88
    return mat


# ==============================================================================
# GEOMETRY BUILDERS
# ==============================================================================


def build_rug_body(mat_kilim: bpy.types.Material, mat_selvedge: bpy.types.Material) -> bpy.types.Object:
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
            wob_x = 0.0055 * math.sin(v * 11.3 + 0.6) * (edge_x ** 2)
            wob_y = 0.0050 * math.sin(u * 13.7 - 0.9) * (edge_y ** 2)

            corner_pull = max(0.0, edge_x - 0.88) * max(0.0, edge_y - 0.88)
            x_eff = x + wob_x - math.copysign(corner_pull * 0.85, x) if x != 0 else x
            y_eff = y + wob_y - math.copysign(corner_pull * 0.85, y) if y != 0 else y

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

    # Stamp LocalArt UV directly from X/Y footprint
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
    obj.data.materials.append(mat_kilim)
    obj.data.materials.append(mat_selvedge)
    kit.set_smooth_by_angle(obj, 55.0)
    return obj


def build_fringe_tassels(mat_fringe: bpy.types.Material) -> bpy.types.Object:
    """
    36 plump, cozy hand-knotted oatmeal-flax wool tassels (18 along -X, 18 along +X).
    Each tassel uses a lean 5-sided, 4-ring knotted-collar + curved tuft profile
    (~35 tris/tassel * 36 = ~1,260 tris -> rich cozy fringe within Secondary budget!).
    """
    rng = random.Random(4208)
    bm = bmesh.new()

    n_per_side = 18
    half_w = BODY_W * 0.5
    half_d = BODY_D * 0.5
    margin_y = 0.042

    for side in (-1.0, 1.0):
        for i in range(n_per_side):
            t = i / (n_per_side - 1)
            y_base = (-half_d + margin_y) + t * (BODY_D - 2.0 * margin_y)
            y_base += rng.uniform(-0.0045, 0.0045)
            x_root = side * (half_w - 0.004)
            z_root = rug_surface_lift(x_root, y_base) + BASE_THICK * 0.44

            is_stray = (side < 0 and i == 3)
            tassel_len = 0.092 if is_stray else rng.uniform(0.066, 0.084)
            splay_angle = rng.uniform(-0.20, 0.20)
            curve_bend = rng.uniform(-0.014, 0.014)

            ring_specs = [
                (0.000, 0.0108, 0.0062, z_root),
                (0.014, 0.0080, 0.0048, max(0.0040, z_root * 0.72)),
                (tassel_len * 0.54, 0.0094, 0.0040, 0.0038),
                (tassel_len, 0.0068, 0.0025, 0.0025),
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
    Assigns a custom clean BakeUV atlas where:
      - Top kilim face gets a full aspect-matched ~74% of the 512x512 texture
        (u in [0.02..0.98], v in [0.24..0.98]) -> razor-sharp weave & motifs!
      - Fringe, selvedge edges, maker's tag & underside sit cleanly in the lower
        strip (v in [0.01..0.22]) with zero overlap.
    """
    bake_uv = rug.data.uv_layers.new(name="BakeUV")
    rug.data.uv_layers.active = bake_uv
    bake_uv.active_render = True

    # First unwrap secondary parts (bottom/edges/fringe/tag) cleanly using smart_project,
    # then place them in the bottom strip v=[0.015..0.215] and map top faces directly!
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
        # Top kilim surface faces: material_index == 0 and normal pointing up
        is_top_kilim = (f.material_index == 0) and (f.normal.z > 0.55)
        if is_top_kilim:
            for loop in f.loops:
                u_norm = min(1.0, max(0.0, (loop.vert.co.x + half_w) / BODY_W))
                v_norm = min(1.0, max(0.0, (loop.vert.co.y + half_d) / BODY_D))
                # Aspect ratio 1.53 / 1.175 = 1.302 -> u span 0.96, v span 0.96 / 1.302 = 0.737!
                loop[uv_layer].uv = (0.02 + u_norm * 0.96, 0.245 + v_norm * 0.735)
        else:
            # Compress secondary faces (fringe, selvedge, bottom, maker's tag) neatly into lower strip
            for loop in f.loops:
                ou, ov = loop[uv_layer].uv
                loop[uv_layer].uv = (0.015 + ou * 0.97, 0.015 + ov * 0.21)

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

    mat_kilim = make_kilim_rug_material()
    mat_selvedge = make_selvedge_material()
    mat_fringe = make_fringe_material()
    mat_label = make_linen_label_material()

    body_obj = build_rug_body(mat_kilim, mat_selvedge)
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

    # Hero-weighted custom BakeUV (~74% of atlas dedicated to top kilim surface!)
    assign_hero_weighted_bake_uv(rug)

    # 2x SSAA Cycles OptiX ORM Bake (1024 -> 512 BaseColor, 256 ORM, 512 Normal!)
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        rug,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=512,
        ao_distance=0.18,
        ao_samples=48,
        warm_ao_floor=(0.74, 0.70, 0.66),
        orm_ao_floor=0.58,
        strip_local_art_uv=True,
    )

    kit.assign_single_orm_material(
        rug,
        asset_id=ASSET_ID,
        img_base=img_base,
        img_orm=img_orm,
        img_norm=img_norm,
        normal_strength=0.88,
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    chosen_q, size_kb = kit.export_budget_draco_glb(
        rug,
        glb_path=GLB_PATH,
        max_kb=62.0,
        qualities=(82, 74, 66, 58, 50, 44),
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
        closeup_focus=(0.56, -0.34, 0.012),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
