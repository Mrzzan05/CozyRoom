"""
Cozy Room — Phase 4 Asset P4-1: `bookshelf_tall` v2 (Tall Timber Bookshelf)
Reproducible Blender 5.3+ builder following Cozy Room's upgraded 3D skills:
  - `blender-asset-pipeline` (3-layer form, Track A+B craft, 1 UV channel, 1 draw call, <= 100 KB)
  - `stylized-pbr-and-baking` (`cozy_pbr_kit.py` 6-family shaders, edge-wear curvature, 2x SSAA ORM bake)
  - `blender-visual-critique-loop` (`render_turntable_audit.py` 4-angle + silhouette check)
  - Aligned directly with `docs/moodboard/moodboard_04_hero_props_silhouettes.jpg`

Specification (`docs/ASSET_LIST.md` & `src/content/catalog/baseCatalog.ts`):
  - Catalog ID: bookshelf_tall (Hero Tier, 5,000-15,000 tris, STRICTLY 1 draw call, <= 100 KB GLB)
  - Footprint: 4x2 cells (1.00m W x 0.50m D), height = 1.85m, surfaceTopHeightMeters = 1.85m
  - Blender Z-up, front facing -Y -> glTF export (export_yup=True) maps to Y-up, front +Z.
  - Exact normalized bounds:
      X in [-0.470, +0.470] (0.940m <= 1.00m)
      Y in [-0.210, +0.210] (0.420m <= 0.50m)
      Z in [ 0.000, +1.850] (1.850m exact; flat beveled crown top -> uniformScale === 1.000)

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() when invoked via Blender MCP.
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT_DIR = r"E:\game"
sys.path.insert(
    0, os.path.join(ROOT_DIR, ".agents", "skills", "stylized-pbr-and-baking", "scripts")
)
sys.path.insert(
    0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-asset-pipeline", "scripts")
)
sys.path.insert(
    0,
    os.path.join(
        ROOT_DIR, ".agents", "skills", "blender-visual-critique-loop", "scripts"
    ),
)

import cozy_pbr_kit as kit
import render_turntable_audit as audit
import validate_asset

ASSET_ID = "bookshelf_tall"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

os.makedirs(SRC_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)


# ==============================================================================
# CUSTOM STORYTELLING MATERIALS (RICH MOODBOARD_04 CHESTNUT & HEIRLOOM PALETTE)
# ==============================================================================


def make_heirloom_wood_material(
    name: str,
    col_light_hex: str,
    col_dark_hex: str,
    grain_axis: str = "Z",
    rough_base: float = 0.48,
    edge_lift_hex: str = "#BC8A58",
    edge_lift_strength: float = 0.11,
    plank_seed: float = 0.0,
    rubbed_wear_y_front: bool = False,
    scuff_low_z: bool = False,
) -> bpy.types.Material:
    """Rich chestnut-walnut / honey-oak timber with crisp fine grain & subtle wear."""
    mat = kit.make_wood_material(
        name=name,
        col_light_hex=col_light_hex,
        col_dark_hex=col_dark_hex,
        grain_axis=grain_axis,
        rough_base=rough_base,
        edge_lift_hex=edge_lift_hex,
        edge_lift_strength=edge_lift_strength,
        plank_seed=plank_seed,
    )
    nt = mat.node_tree
    # Tighten wave scale for crisp fine timber grain instead of soft wide bands
    for n in nt.nodes:
        if n.type == "TEX_WAVE":
            n.inputs["Scale"].default_value = 7.2
            n.inputs["Distortion"].default_value = 3.2
        elif n.type == "TEX_NOISE":
            n.inputs["Scale"].default_value = 12.5

    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    base_link = bsdf.inputs["Base Color"].links[0]
    current_col = base_link.from_socket

    if rubbed_wear_y_front:
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(geom.outputs["Position"], sep.inputs["Vector"])

        y_mask = nt.nodes.new("ShaderNodeMapRange")
        y_mask.clamp = True
        y_mask.inputs["From Min"].default_value = -0.148
        y_mask.inputs["From Max"].default_value = -0.186
        y_mask.inputs["To Min"].default_value = 0.0
        y_mask.inputs["To Max"].default_value = 0.22
        nt.links.new(sep.outputs["Y"], y_mask.inputs["Value"])

        mix_rub = nt.nodes.new("ShaderNodeMix")
        mix_rub.data_type = "RGBA"
        mix_rub.inputs["B"].default_value = kit.hex_to_linear("#C69460")
        nt.links.new(y_mask.outputs["Result"], mix_rub.inputs["Factor"])
        nt.links.new(current_col, mix_rub.inputs["A"])
        current_col = mix_rub.outputs["Result"]

    if scuff_low_z:
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(geom.outputs["Position"], sep.inputs["Vector"])

        z_mask = nt.nodes.new("ShaderNodeMapRange")
        z_mask.clamp = True
        z_mask.inputs["From Min"].default_value = 0.042
        z_mask.inputs["From Max"].default_value = 0.002
        z_mask.inputs["To Min"].default_value = 0.0
        z_mask.inputs["To Max"].default_value = 0.16
        nt.links.new(sep.outputs["Z"], z_mask.inputs["Value"])

        mix_scuff = nt.nodes.new("ShaderNodeMix")
        mix_scuff.data_type = "RGBA"
        mix_scuff.inputs["B"].default_value = kit.hex_to_linear("#A67C54")
        nt.links.new(z_mask.outputs["Result"], mix_scuff.inputs["Factor"])
        nt.links.new(current_col, mix_scuff.inputs["A"])
        current_col = mix_scuff.outputs["Result"]

    nt.links.new(current_col, bsdf.inputs["Base Color"])
    return mat


def make_heirloom_book_material(
    name: str,
    cover_hex: str,
    roughness: float = 0.80,
    is_leather: bool = False,
) -> bpy.types.Material:
    """Deep earthy clothbound or calfskin book cover with subtle spine edge-wear."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 55.0 if is_leather else 80.0
    noise.inputs["Detail"].default_value = 4.0
    noise.inputs["Roughness"].default_value = 0.60
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    c_main = kit.hex_to_linear(cover_hex)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.20
    ramp.color_ramp.elements[0].color = kit.scale_linear_rgb(c_main, 0.82)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = kit.scale_linear_rgb(c_main, 1.05)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    col_out = kit._add_subtle_edge_lift(
        nt,
        ramp.outputs["Color"],
        edge_hex="#CFAF82" if is_leather else "#D8CBB4",
        strength=0.11 if is_leather else 0.08,
    )
    nt.links.new(col_out, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.60 if is_leather else roughness

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.05 if is_leather else 0.07
    bump.inputs["Distance"].default_value = 0.001
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_page_block_material(name: str = "Mat_BookPages") -> bpy.types.Material:
    """Warm deckle-edged book page block with subtle horizontal paper leaf striations."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "X"
    wave.inputs["Scale"].default_value = 46.0
    wave.inputs["Distortion"].default_value = 0.5
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = kit.hex_to_linear("#CBB694")
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = kit.hex_to_linear("#EDE0C8")
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.90
    return mat


def make_sunlit_meadow_painting_material(
    name: str = "Mat_MeadowPainting",
) -> bpy.types.Material:
    """
    Crisp stylized country meadow watercolor (inspired by moodboard_04!):
    Warm cream-gold sunlit sky, radiant amber sun, layered sage & golden-olive hills,
    two distinct painterly cypress/oak trees on left & right, mapped via LocalArt UV.
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv_node = nt.nodes.new("ShaderNodeUVMap")
    uv_node.uv_map = "LocalArt"
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv_node.outputs["UV"], sep.inputs["Vector"])

    brush = nt.nodes.new("ShaderNodeTexNoise")
    brush.inputs["Scale"].default_value = 16.0
    brush.inputs["Detail"].default_value = 4.0
    nt.links.new(uv_node.outputs["UV"], brush.inputs["Vector"])

    # 1. Sky vertical gradient (golden horizon -> soft misty duck-egg blue)
    sky_ramp = nt.nodes.new("ShaderNodeValToRGB")
    sky_ramp.color_ramp.elements[0].position = 0.36
    sky_ramp.color_ramp.elements[0].color = kit.hex_to_linear("#F4D49A")
    e_mid = sky_ramp.color_ramp.elements.new(0.68)
    e_mid.color = kit.hex_to_linear("#D6DACB")
    sky_ramp.color_ramp.elements[2].position = 0.96
    sky_ramp.color_ramp.elements[2].color = kit.hex_to_linear("#9BB7BF")
    nt.links.new(sep.outputs["Y"], sky_ramp.inputs["Fac"])

    def _add_circle_mask(u0: float, v0: float, scale_y: float, r_in: float, r_out: float):
        dx = nt.nodes.new("ShaderNodeMath")
        dx.operation = "SUBTRACT"
        dx.inputs[1].default_value = u0
        nt.links.new(sep.outputs["X"], dx.inputs[0])
        dx2 = nt.nodes.new("ShaderNodeMath")
        dx2.operation = "MULTIPLY"
        nt.links.new(dx.outputs["Value"], dx2.inputs[0])
        nt.links.new(dx.outputs["Value"], dx2.inputs[1])

        dy = nt.nodes.new("ShaderNodeMath")
        dy.operation = "SUBTRACT"
        dy.inputs[1].default_value = v0
        nt.links.new(sep.outputs["Y"], dy.inputs[0])
        dy_s = nt.nodes.new("ShaderNodeMath")
        dy_s.operation = "MULTIPLY"
        dy_s.inputs[1].default_value = scale_y
        nt.links.new(dy.outputs["Value"], dy_s.inputs[0])
        dy2 = nt.nodes.new("ShaderNodeMath")
        dy2.operation = "MULTIPLY"
        nt.links.new(dy_s.outputs["Value"], dy2.inputs[0])
        nt.links.new(dy_s.outputs["Value"], dy2.inputs[1])

        r2 = nt.nodes.new("ShaderNodeMath")
        r2.operation = "ADD"
        nt.links.new(dx2.outputs["Value"], r2.inputs[0])
        nt.links.new(dy2.outputs["Value"], r2.inputs[1])

        mask = nt.nodes.new("ShaderNodeMapRange")
        mask.clamp = True
        mask.inputs["From Min"].default_value = r_in
        mask.inputs["From Max"].default_value = r_out
        mask.inputs["To Min"].default_value = 1.0
        mask.inputs["To Max"].default_value = 0.0
        nt.links.new(r2.outputs["Value"], mask.inputs["Value"])
        return mask.outputs["Result"]

    # 2. Glowing golden sun
    sun_mask = _add_circle_mask(0.68, 0.75, 1.0, 0.008, 0.032)
    mix_sun = nt.nodes.new("ShaderNodeMix")
    mix_sun.data_type = "RGBA"
    mix_sun.inputs["B"].default_value = kit.hex_to_linear("#FFF2C2")
    nt.links.new(sun_mask, mix_sun.inputs["Factor"])
    nt.links.new(sky_ramp.outputs["Color"], mix_sun.inputs["A"])

    # 3. Far rolling sage hill
    u_m1 = nt.nodes.new("ShaderNodeMath")
    u_m1.operation = "MULTIPLY"
    u_m1.inputs[1].default_value = 4.5
    nt.links.new(sep.outputs["X"], u_m1.inputs[0])
    s1 = nt.nodes.new("ShaderNodeMath")
    s1.operation = "SINE"
    nt.links.new(u_m1.outputs["Value"], s1.inputs[0])
    a1 = nt.nodes.new("ShaderNodeMath")
    a1.operation = "MULTIPLY"
    a1.inputs[1].default_value = 0.08
    nt.links.new(s1.outputs["Value"], a1.inputs[0])
    c1 = nt.nodes.new("ShaderNodeMath")
    c1.operation = "ADD"
    c1.inputs[1].default_value = 0.45
    nt.links.new(a1.outputs["Value"], c1.inputs[0])
    d1 = nt.nodes.new("ShaderNodeMath")
    d1.operation = "SUBTRACT"
    nt.links.new(c1.outputs["Value"], d1.inputs[0])
    nt.links.new(sep.outputs["Y"], d1.inputs[1])
    h1_mask = nt.nodes.new("ShaderNodeMapRange")
    h1_mask.clamp = True
    h1_mask.inputs["From Min"].default_value = -0.012
    h1_mask.inputs["From Max"].default_value = 0.012
    nt.links.new(d1.outputs["Value"], h1_mask.inputs["Value"])

    mix_h1 = nt.nodes.new("ShaderNodeMix")
    mix_h1.data_type = "RGBA"
    mix_h1.inputs["B"].default_value = kit.hex_to_linear("#6A8460")
    nt.links.new(h1_mask.outputs["Result"], mix_h1.inputs["Factor"])
    nt.links.new(mix_sun.outputs["Result"], mix_h1.inputs["A"])

    # 4. Foreground sunlit golden-olive meadow
    u_m2 = nt.nodes.new("ShaderNodeMath")
    u_m2.operation = "MULTIPLY"
    u_m2.inputs[1].default_value = 3.8
    nt.links.new(sep.outputs["X"], u_m2.inputs[0])
    c2_cos = nt.nodes.new("ShaderNodeMath")
    c2_cos.operation = "COSINE"
    nt.links.new(u_m2.outputs["Value"], c2_cos.inputs[0])
    a2 = nt.nodes.new("ShaderNodeMath")
    a2.operation = "MULTIPLY"
    a2.inputs[1].default_value = -0.075
    nt.links.new(c2_cos.outputs["Value"], a2.inputs[0])
    c2 = nt.nodes.new("ShaderNodeMath")
    c2.operation = "ADD"
    c2.inputs[1].default_value = 0.29
    nt.links.new(a2.outputs["Value"], c2.inputs[0])
    d2 = nt.nodes.new("ShaderNodeMath")
    d2.operation = "SUBTRACT"
    nt.links.new(c2.outputs["Value"], d2.inputs[0])
    nt.links.new(sep.outputs["Y"], d2.inputs[1])
    h2_mask = nt.nodes.new("ShaderNodeMapRange")
    h2_mask.clamp = True
    h2_mask.inputs["From Min"].default_value = -0.012
    h2_mask.inputs["From Max"].default_value = 0.012
    nt.links.new(d2.outputs["Value"], h2_mask.inputs["Value"])

    meadow_ramp = nt.nodes.new("ShaderNodeValToRGB")
    meadow_ramp.color_ramp.elements[0].position = 0.25
    meadow_ramp.color_ramp.elements[0].color = kit.hex_to_linear("#5B733E")
    meadow_ramp.color_ramp.elements[1].position = 0.78
    meadow_ramp.color_ramp.elements[1].color = kit.hex_to_linear("#C4A552")
    nt.links.new(brush.outputs["Fac"], meadow_ramp.inputs["Fac"])

    mix_h2 = nt.nodes.new("ShaderNodeMix")
    mix_h2.data_type = "RGBA"
    nt.links.new(h2_mask.outputs["Result"], mix_h2.inputs["Factor"])
    nt.links.new(mix_h1.outputs["Result"], mix_h2.inputs["A"])
    nt.links.new(meadow_ramp.outputs["Color"], mix_h2.inputs["B"])

    # 5. Two painterly tree silhouettes (left oak & right tall cypress)
    t1_mask = _add_circle_mask(0.28, 0.51, 0.74, 0.011, 0.018)
    mix_t1 = nt.nodes.new("ShaderNodeMix")
    mix_t1.data_type = "RGBA"
    mix_t1.inputs["B"].default_value = kit.hex_to_linear("#2E492D")
    nt.links.new(t1_mask, mix_t1.inputs["Factor"])
    nt.links.new(mix_h2.outputs["Result"], mix_t1.inputs["A"])

    t2_mask = _add_circle_mask(0.76, 0.43, 0.55, 0.005, 0.010)
    mix_t2 = nt.nodes.new("ShaderNodeMix")
    mix_t2.data_type = "RGBA"
    mix_t2.inputs["B"].default_value = kit.hex_to_linear("#385434")
    nt.links.new(t2_mask, mix_t2.inputs["Factor"])
    nt.links.new(mix_t1.outputs["Result"], mix_t2.inputs["A"])

    nt.links.new(mix_t2.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.86
    return mat


def make_woven_reed_material(name: str = "Mat_WovenReed") -> bpy.types.Material:
    """Warm toasted hand-woven seagrass / reed basket texture."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    wx = nt.nodes.new("ShaderNodeTexWave")
    wx.wave_type = "BANDS"
    wx.bands_direction = "Z"
    wx.inputs["Scale"].default_value = 28.0
    wx.inputs["Distortion"].default_value = 1.3
    nt.links.new(tc.outputs["Object"], wx.inputs["Vector"])

    wy = nt.nodes.new("ShaderNodeTexWave")
    wy.wave_type = "BANDS"
    wy.bands_direction = "X"
    wy.inputs["Scale"].default_value = 22.0
    wy.inputs["Distortion"].default_value = 0.8
    nt.links.new(tc.outputs["Object"], wy.inputs["Vector"])

    mix_w = nt.nodes.new("ShaderNodeMix")
    mix_w.data_type = "FLOAT"
    mix_w.inputs["Factor"].default_value = 0.36
    nt.links.new(wx.outputs["Fac"], mix_w.inputs["A"])
    nt.links.new(wy.outputs["Fac"], mix_w.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = kit.hex_to_linear("#8D673E")
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = kit.hex_to_linear("#C9A87B")
    nt.links.new(mix_w.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.91
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.0025
    nt.links.new(mix_w.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# ==============================================================================
# OPTIMIZED SCULPTED GEOMETRY BUILDERS (CLEAN TOPOLOGY, ZERO BLOAT!)
# ==============================================================================


def add_tapered_leg(
    parts: list[bpy.types.Object],
    name: str,
    corner_x: float,
    corner_y: float,
    sign_x: float,
    sign_y: float,
    z_bot: float,
    z_top: float,
    w_top: float,
    w_bot: float,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    bm = bmesh.new()
    ox_t, oy_t = corner_x, corner_y
    ix_t, iy_t = corner_x - sign_x * w_top, corner_y - sign_y * w_top
    ox_b, oy_b = corner_x - sign_x * 0.004, corner_y - sign_y * 0.004
    ix_b, iy_b = ox_b - sign_x * w_bot, oy_b - sign_y * w_bot

    v_b = [
        bm.verts.new((ox_b, oy_b, z_bot)),
        bm.verts.new((ix_b, oy_b, z_bot)),
        bm.verts.new((ix_b, iy_b, z_bot)),
        bm.verts.new((ox_b, iy_b, z_bot)),
    ]
    v_t = [
        bm.verts.new((ox_t, oy_t, z_top)),
        bm.verts.new((ix_t, oy_t, z_top)),
        bm.verts.new((ix_t, iy_t, z_top)),
        bm.verts.new((ox_t, iy_t, z_top)),
    ]
    bm.faces.new(v_b)
    bm.faces.new(list(reversed(v_t)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([v_b[i], v_b[j], v_t[j], v_t[i]])

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=0.0035,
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
    kit.set_smooth_by_angle(obj, 38.0)
    parts.append(obj)
    return obj


def add_arched_rail(
    parts: list[bpy.types.Object],
    name: str,
    width: float,
    thickness: float,
    z_low: float,
    z_high: float,
    arch_rise: float,
    center_xy: tuple[float, float],
    rot_z: float,
    mat: bpy.types.Material,
    segs: int = 12,
) -> bpy.types.Object:
    bm = bmesh.new()
    half_w = width * 0.5
    half_t = thickness * 0.5

    front_top, front_bot, back_top, back_bot = [], [], [], []
    for i in range(segs + 1):
        t = i / segs
        x = -half_w + t * width
        arch = arch_rise * (math.sin(t * math.pi) ** 1.45)
        zb = z_low + arch
        front_top.append(bm.verts.new((x, -half_t, z_high)))
        front_bot.append(bm.verts.new((x, -half_t, zb)))
        back_top.append(bm.verts.new((x, +half_t, z_high)))
        back_bot.append(bm.verts.new((x, +half_t, zb)))

    for i in range(segs):
        bm.faces.new([front_bot[i], front_bot[i + 1], front_top[i + 1], front_top[i]])
        bm.faces.new([back_top[i], back_top[i + 1], back_bot[i + 1], back_bot[i]])
        bm.faces.new([front_top[i], front_top[i + 1], back_top[i + 1], back_top[i]])
        bm.faces.new([back_bot[i], back_bot[i + 1], front_bot[i + 1], front_bot[i]])
    bm.faces.new([back_bot[0], front_bot[0], front_top[0], back_top[0]])
    bm.faces.new([front_bot[-1], back_bot[-1], back_top[-1], front_top[-1]])

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=0.0022,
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
    obj.location = Vector((center_xy[0], center_xy[1], 0.0))
    obj.rotation_euler = Euler((0.0, 0.0, rot_z), "XYZ")
    obj.data.materials.append(mat)
    kit.set_smooth_by_angle(obj, 42.0)
    parts.append(obj)
    return obj


def add_carved_corbel(
    parts: list[bpy.types.Object],
    name: str,
    x_center: float,
    y_back: float,
    z_top: float,
    height: float,
    depth_protrude: float,
    thickness: float,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    bm = bmesh.new()
    ht = thickness * 0.5
    profile_pts = [
        (0.0, 0.0),
        (-depth_protrude, 0.0),
        (-depth_protrude, -height * 0.16),
        (-depth_protrude * 0.62, -height * 0.34),
        (-depth_protrude * 0.52, -height * 0.58),
        (-depth_protrude * 0.24, -height * 0.80),
        (0.0, -height),
    ]
    left_v = [bm.verts.new((-ht, y_back + py, z_top + pz)) for (py, pz) in profile_pts]
    right_v = [bm.verts.new((+ht, y_back + py, z_top + pz)) for (py, pz) in profile_pts]

    bm.faces.new(left_v)
    bm.faces.new(list(reversed(right_v)))
    n = len(profile_pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([left_v[i], right_v[i], right_v[j], left_v[j]])

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=0.0020,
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
    obj.location = Vector((x_center, 0.0, 0.0))
    obj.data.materials.append(mat)
    kit.set_smooth_by_angle(obj, 42.0)
    parts.append(obj)
    return obj


def add_heirloom_book(
    parts: list[bpy.types.Object],
    book_parts: list[bpy.types.Object],
    name: str,
    base_center_x: float,
    front_y: float,
    shelf_z: float,
    thickness: float,
    depth: float,
    height: float,
    mat_cover: bpy.types.Material,
    mat_pages: bpy.types.Material,
    tilt_y_rad: float = 0.0,
    horizontal: bool = False,
    yaw_z_rad: float = 0.0,
    raised_hubs: bool = False,
) -> tuple[float, float]:
    """
    Lean, zero-bloat 2-part heirloom hardcover book (~44 tris/book):
      - Single beveled cover shell with crisp overhanging board silhouette
      - Recessed cream-parchment page block extending slightly inside top/back edges
      - Optional 2 sculpted 3D leather spine hubs on featured heirloom volumes
    """
    bm_cov = bmesh.new()
    bm_pg = bmesh.new()

    if not horizontal:
        bt, bd, bh = thickness, depth, height
        board = min(0.0036, bt * 0.16)
        overhang = 0.0028

        # Single solid cover block beveled on the two front spine vertical edges!
        m_cov = Matrix.Translation((0.0, bd * 0.5, bh * 0.5)) @ Matrix.Diagonal(
            (bt, bd, bh, 1.0)
        )
        bmesh.ops.create_cube(bm_cov, size=1.0, matrix=m_cov)
        front_v_edges = [
            e
            for e in bm_cov.edges
            if abs(e.verts[0].co.y) < 0.001
            and abs(e.verts[1].co.y) < 0.001
            and abs(e.verts[0].co.z - e.verts[1].co.z) > bh * 0.5
        ]
        if front_v_edges:
            bmesh.ops.bevel(
                bm_cov,
                geom=front_v_edges,
                offset=0.0022,
                offset_type="OFFSET",
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )

        # 2 crisp 3D leather spine hubs on featured volumes
        if raised_hubs and bt >= 0.032:
            for frac in (0.24, 0.76):
                m_hub = Matrix.Translation(
                    (0.0, -0.0012, bh * frac)
                ) @ Matrix.Diagonal((bt * 0.92, 0.0030, 0.0062, 1.0))
                bmesh.ops.create_cube(bm_cov, size=1.0, matrix=m_hub)

        # Cream page block protruding 0.5mm proud on top & back inside cover borders
        pg_t = max(0.004, bt - board * 2.0)
        pg_d = max(0.02, bd - board - overhang * 0.8)
        pg_h = max(0.02, bh - overhang * 0.8)
        m_pg = Matrix.Translation(
            (0.0, board + pg_d * 0.5 + 0.0005, bh * 0.5 + 0.0006)
        ) @ Matrix.Diagonal((pg_t, pg_d, pg_h, 1.0))
        bmesh.ops.create_cube(bm_pg, size=1.0, matrix=m_pg)

        if abs(tilt_y_rad) > 1e-4:
            rot_m = Matrix.Rotation(tilt_y_rad, 4, "Y")
            bmesh.ops.transform(bm_cov, matrix=rot_m, verts=bm_cov.verts)
            bmesh.ops.transform(bm_pg, matrix=rot_m, verts=bm_pg.verts)
            min_z = min(v.co.z for v in bm_cov.verts)
            lift = Matrix.Translation((0.0, 0.0, -min_z))
            bmesh.ops.transform(bm_cov, matrix=lift, verts=bm_cov.verts)
            bmesh.ops.transform(bm_pg, matrix=lift, verts=bm_pg.verts)

        world_loc = Vector((base_center_x, front_y, shelf_z))
        world_rot = Euler((0.0, 0.0, yaw_z_rad), "XYZ")
        top_z = shelf_z + max(v.co.z for v in bm_cov.verts)
        right_x = base_center_x + max(v.co.x for v in bm_cov.verts)
    else:
        bw, bd, bt = height, depth, thickness
        board = min(0.0036, bt * 0.18)
        overhang = 0.0028

        m_cov = Matrix.Translation((0.0, bd * 0.5, bt * 0.5)) @ Matrix.Diagonal(
            (bw, bd, bt, 1.0)
        )
        bmesh.ops.create_cube(bm_cov, size=1.0, matrix=m_cov)
        front_h_edges = [
            e
            for e in bm_cov.edges
            if abs(e.verts[0].co.y) < 0.001
            and abs(e.verts[1].co.y) < 0.001
            and abs(e.verts[0].co.x - e.verts[1].co.x) > bw * 0.5
        ]
        if front_h_edges:
            bmesh.ops.bevel(
                bm_cov,
                geom=front_h_edges,
                offset=0.0018,
                offset_type="OFFSET",
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )

        if raised_hubs and bt >= 0.032:
            for frac in (-0.28, 0.28):
                m_hub = Matrix.Translation(
                    (bw * frac, -0.0012, bt * 0.5)
                ) @ Matrix.Diagonal((0.0062, 0.0028, bt * 0.92, 1.0))
                bmesh.ops.create_cube(bm_cov, size=1.0, matrix=m_hub)

        pg_w = max(0.02, bw - overhang * 0.8)
        pg_d = max(0.02, bd - board - overhang * 0.8)
        pg_t = max(0.004, bt - board * 2.0)
        m_pg = Matrix.Translation(
            (0.0, board + pg_d * 0.5 + 0.0005, bt * 0.5)
        ) @ Matrix.Diagonal((pg_w + 0.0012, pg_d, pg_t, 1.0))
        bmesh.ops.create_cube(bm_pg, size=1.0, matrix=m_pg)

        world_loc = Vector((base_center_x, front_y, shelf_z))
        world_rot = Euler((0.0, 0.0, yaw_z_rad), "XYZ")
        top_z = shelf_z + bt
        right_x = base_center_x + bw * 0.5

    bmesh.ops.recalc_face_normals(bm_cov, faces=list(bm_cov.faces))
    bmesh.ops.recalc_face_normals(bm_pg, faces=list(bm_pg.faces))

    for suffix, bm, mat in (("_Cover", bm_cov, mat_cover), ("_Pages", bm_pg, mat_pages)):
        mesh = bpy.data.meshes.new(name + suffix)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name + suffix, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = world_loc
        obj.rotation_euler = world_rot
        obj.data.materials.append(mat)
        kit.set_smooth_by_angle(obj, 36.0)
        parts.append(obj)
        book_parts.append(obj)

    return top_z, right_x


def add_sculpted_ceramic_bird(
    parts: list[bpy.types.Object],
    hero_parts: list[bpy.types.Object],
    center: tuple[float, float, float],
    yaw_rad: float,
    mat_ceramic: bpy.types.Material,
    scale_factor: float = 1.24,
) -> bpy.types.Object:
    """
    Signature moodboard_04 handcrafted speckled stoneware songbird figurine!
    Lean 10-segment loft + Catmull-Clark level 1 (~640 tris total) scaled 1.24x
    so its charming silhouette reads cleanly at 360x800 portrait phone distance!
    """
    bm = bmesh.new()
    s = scale_factor
    stations = [
        (-0.072 * s, 0.070 * s, 0.004 * s, 0.003 * s),
        (-0.048 * s, 0.055 * s, 0.018 * s, 0.013 * s),
        (-0.012 * s, 0.044 * s, 0.034 * s, 0.031 * s),
        (+0.018 * s, 0.056 * s, 0.031 * s, 0.031 * s),
        (+0.032 * s, 0.088 * s, 0.022 * s, 0.022 * s),
        (+0.044 * s, 0.105 * s, 0.018 * s, 0.017 * s),
        (+0.068 * s, 0.102 * s, 0.003 * s, 0.003 * s),
    ]
    ring_segs = 8
    rings = []
    for x, zc, ry, rz in stations:
        ring = []
        for k in range(ring_segs):
            ang = 2.0 * math.pi * k / ring_segs
            cy = math.cos(ang) * ry
            cz = zc + math.sin(ang) * rz
            if -0.025 * s <= x <= 0.022 * s and cz < 0.016 * s:
                cz = 0.016 * s
            ring.append(bm.verts.new((x, cy, cz)))
        rings.append(ring)

    tail_tip = bm.verts.new((-0.076 * s, 0.0, 0.072 * s))
    beak_tip = bm.verts.new((0.073 * s, 0.0, 0.101 * s))
    for k in range(ring_segs):
        kn = (k + 1) % ring_segs
        bm.faces.new([tail_tip, rings[0][kn], rings[0][k]])
        bm.faces.new([beak_tip, rings[-1][k], rings[-1][kn]])

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(ring_segs):
            kn = (k + 1) % ring_segs
            bm.faces.new([r0[k], r0[kn], r1[kn], r1[k]])

    # Soft tucked sculpted wing ridges (6 segments -> smooth with SubSurf 1!)
    for side in (-1.0, 1.0):
        w_base, w_out = [], []
        for k in range(6):
            ang = 2.0 * math.pi * k / 6
            wx = (-0.006 + math.cos(ang) * 0.030) * s
            wz = (0.048 + math.sin(ang) * 0.017 - 0.004 * math.cos(ang)) * s
            w_base.append(bm.verts.new((wx, side * 0.026 * s, wz)))
            w_out.append(bm.verts.new((wx, side * 0.034 * s, wz)))
        w_center = bm.verts.new((-0.008 * s, side * 0.037 * s, 0.049 * s))
        for k in range(6):
            kn = (k + 1) % 6
            if side > 0:
                bm.faces.new([w_base[k], w_base[kn], w_out[kn], w_out[k]])
                bm.faces.new([w_out[k], w_out[kn], w_center])
            else:
                bm.faces.new([w_base[kn], w_base[k], w_out[k], w_out[kn]])
                bm.faces.new([w_out[kn], w_out[k], w_center])

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new("Story_CeramicBird")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Story_CeramicBird", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = Vector(center)
    obj.rotation_euler = Euler((0.0, 0.0, yaw_rad), "XYZ")
    obj.data.materials.append(mat_ceramic)

    sub = obj.modifiers.new("SmoothCeramic", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=sub.name)

    # Subtle glazed bead eyes tucked naturally behind beak base
    mat_eye = bpy.data.materials.get("Mat_DarkWalnutTurned") or mat_ceramic
    for side in (-1.0, 1.0):
        ex = center[0] + math.cos(yaw_rad) * (0.040 * s) - math.sin(yaw_rad) * (side * 0.019 * s)
        ey = center[1] + math.sin(yaw_rad) * (0.040 * s) + math.cos(yaw_rad) * (side * 0.019 * s)
        ez = center[2] + 0.109 * s
        eye_bm = bmesh.new()
        bmesh.ops.create_icosphere(eye_bm, subdivisions=1, radius=0.0026 * s)
        em = bpy.data.meshes.new(f"Story_CeramicBirdEye_{'L' if side > 0 else 'R'}")
        eye_bm.to_mesh(em)
        eye_bm.free()
        eo = bpy.data.objects.new(em.name, em)
        bpy.context.scene.collection.objects.link(eo)
        eo.location = Vector((ex, ey, ez))
        eo.data.materials.append(mat_eye)
        parts.append(eo)
        hero_parts.append(eo)

    foot = kit.add_beveled_cylinder(
        parts,
        "Story_CeramicBirdFoot",
        center=(center[0], center[1], center[2] + 0.011 * s),
        r_bottom=0.025 * s,
        r_top=0.020 * s,
        depth=0.022 * s,
        verts=10,
        bevel_width=0.0025,
        mat=mat_ceramic,
    )
    hero_parts.append(foot)

    kit.set_smooth_by_angle(obj, 75.0)
    parts.append(obj)
    hero_parts.append(obj)
    return obj


def add_framed_meadow_painting(
    parts: list[bpy.types.Object],
    painting_parts: list[bpy.types.Object],
    hero_parts: list[bpy.types.Object],
    center_x: float,
    base_y: float,
    shelf_z: float,
    width: float,
    height: float,
    lean_rad: float,
    yaw_rad: float,
    mat_frame: bpy.types.Material,
    mat_matboard: bpy.types.Material,
    mat_art: bpy.types.Material,
) -> None:
    """
    Real 3D mitered honey-oak picture frame + cream mat + high-texel sunlit meadow
    watercolor + rear hinged tabletop easel leg touching the shelf cleanly!
    """
    frame_bar = 0.011
    frame_d = 0.015
    rot_m = Euler((lean_rad, 0.0, yaw_rad), "XYZ").to_matrix().to_4x4()
    z_lift = abs(math.sin(lean_rad)) * (frame_d * 0.5)

    def _place_local(bm: bmesh.types.BMesh, name: str, mat: bpy.types.Material):
        bmesh.ops.transform(bm, matrix=rot_m, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = Vector((center_x, base_y, shelf_z))
        obj.data.materials.append(mat)
        kit.set_smooth_by_angle(obj, 38.0)
        parts.append(obj)
        return obj

    bm_fr = bmesh.new()
    for cz in (frame_bar * 0.5, height - frame_bar * 0.5):
        m = Matrix.Translation((0.0, 0.0, cz + z_lift)) @ Matrix.Diagonal(
            (width, frame_d, frame_bar, 1.0)
        )
        bmesh.ops.create_cube(bm_fr, size=1.0, matrix=m)
    inner_h = height - frame_bar * 2.0
    for cx in (-width * 0.5 + frame_bar * 0.5, width * 0.5 - frame_bar * 0.5):
        m = Matrix.Translation((cx, 0.0, height * 0.5 + z_lift)) @ Matrix.Diagonal(
            (frame_bar, frame_d, inner_h, 1.0)
        )
        bmesh.ops.create_cube(bm_fr, size=1.0, matrix=m)
    m_bk = Matrix.Translation((0.0, frame_d * 0.30, height * 0.5 + z_lift)) @ Matrix.Diagonal(
        (width - 0.008, 0.005, height - 0.008, 1.0)
    )
    bmesh.ops.create_cube(bm_fr, size=1.0, matrix=m_bk)
    fr_obj = _place_local(bm_fr, "Story_MeadowFrameWood", mat_frame)
    hero_parts.append(fr_obj)

    # Rear hinged tabletop easel strut touching shelf_z cleanly
    kit.add_beveled_box(
        parts,
        "Story_MeadowEaselLeg",
        center=(center_x, base_y + 0.036, shelf_z + height * 0.32),
        size=(0.022, 0.007, height * 0.68),
        bevel_width=0.001,
        segments=1,
        mat=mat_frame,
        rotation=(math.radians(22.0), 0.0, yaw_rad),
    )

    bm_mat = bmesh.new()
    m_mb = Matrix.Translation((0.0, -0.0015, height * 0.5 + z_lift)) @ Matrix.Diagonal(
        (width - frame_bar * 1.9, 0.004, height - frame_bar * 1.9, 1.0)
    )
    bmesh.ops.create_cube(bm_mat, size=1.0, matrix=m_mb)
    mb_obj = _place_local(bm_mat, "Story_MeadowMatboard", mat_matboard)
    hero_parts.append(mb_obj)

    bm_art = bmesh.new()
    art_w = width - frame_bar * 3.0
    art_h = height - frame_bar * 3.0
    m_art = Matrix.Translation((0.0, -0.0042, height * 0.5 + z_lift)) @ Matrix.Diagonal(
        (art_w, 0.002, art_h, 1.0)
    )
    bmesh.ops.create_cube(bm_art, size=1.0, matrix=m_art)
    bmesh.ops.recalc_face_normals(bm_art, faces=list(bm_art.faces))
    mesh_art = bpy.data.meshes.new("Story_MeadowArtCanvas")
    bm_art.to_mesh(mesh_art)
    bm_art.free()
    art_obj = bpy.data.objects.new("Story_MeadowArtCanvas", mesh_art)
    bpy.context.scene.collection.objects.link(art_obj)
    kit.stamp_local_art_uv(art_obj, "xz_norm")
    art_obj.location = Vector((center_x, base_y, shelf_z))
    art_obj.rotation_euler = Euler((lean_rad, 0.0, yaw_rad), "XYZ")
    art_obj.data.materials.append(mat_art)
    kit.set_smooth_by_angle(art_obj, 38.0)
    parts.append(art_obj)
    painting_parts.append(art_obj)


def add_dipped_bud_vase_and_foliage(
    parts: list[bpy.types.Object],
    hero_parts: list[bpy.types.Object],
    center: tuple[float, float, float],
    mat_vase: bpy.types.Material,
    mat_stem: bpy.types.Material,
    mat_leaf: bpy.types.Material,
) -> None:
    """Hand-thrown dipped stoneware bud vase + lush trailing cascading botanical sprigs."""
    bm = bmesh.new()
    profile = [
        (0.036, 0.000),
        (0.042, 0.014),
        (0.058, 0.048),
        (0.061, 0.082),
        (0.049, 0.116),
        (0.028, 0.144),
        (0.025, 0.162),
        (0.031, 0.174),
        (0.026, 0.176),
        (0.021, 0.156),
    ]
    segs = 18
    rings = []
    for r, z in profile:
        rings.append(
            [
                bm.verts.new(
                    (
                        r * math.cos(2.0 * math.pi * k / segs),
                        r * math.sin(2.0 * math.pi * k / segs),
                        z,
                    )
                )
                for k in range(segs)
            ]
        )
    bot_c = bm.verts.new((0.0, 0.0, 0.0))
    for k in range(segs):
        kn = (k + 1) % segs
        bm.faces.new([bot_c, rings[0][kn], rings[0][k]])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new([r0[k], r0[kn], r1[kn], r1[k]])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new("Story_DippedBudVase")
    bm.to_mesh(mesh)
    bm.free()
    vase_obj = bpy.data.objects.new("Story_DippedBudVase", mesh)
    bpy.context.scene.collection.objects.link(vase_obj)
    kit.stamp_local_art_uv(vase_obj, "xz_norm")
    vase_obj.location = Vector(center)
    vase_obj.data.materials.append(mat_vase)
    kit.set_smooth_by_angle(vase_obj, 62.0)
    parts.append(vase_obj)
    hero_parts.append(vase_obj)

    stems_spec = [
        (-0.55, -0.056, -0.030, 0.148, 4),
        (+0.30, +0.062, -0.020, 0.156, 4),
        (+1.20, -0.018, +0.032, 0.144, 3),
        (-1.50, +0.014, -0.154, 0.095, 4),  # lush front cascading vine staying inside 0.420m depth!
    ]
    base_z = center[2] + 0.138

    for idx, (yaw, ox, oy, h_max, n_leaves) in enumerate(stems_spec):
        bm_s = bmesh.new()
        steps = 6
        pts = []
        for s in range(steps + 1):
            t = s / steps
            px = center[0] + ox * (t ** 1.32)
            py = center[1] + oy * (t ** 1.32)
            if idx == 3:
                pz = base_z + 0.088 * math.sin(t * math.pi * 0.72) - 0.072 * (t ** 2.1)
            else:
                pz = base_z + h_max * t - 0.018 * (t ** 2.4)
            pts.append(Vector((px, py, pz)))

        rad = 0.0024
        s_rings = []
        for i, p in enumerate(pts):
            tan = (pts[min(i + 1, steps)] - pts[max(i - 1, 0)]).normalized()
            up_ref = Vector((0.0, 0.0, 1.0)) if abs(tan.z) < 0.9 else Vector((1.0, 0.0, 0.0))
            b1 = tan.cross(up_ref).normalized()
            b2 = tan.cross(b1).normalized()
            r_cur = rad * (1.0 - 0.42 * (i / steps))
            s_rings.append(
                [
                    bm_s.verts.new(
                        p + (b1 * math.cos(2 * math.pi * k / 4) + b2 * math.sin(2 * math.pi * k / 4)) * r_cur
                    )
                    for k in range(4)
                ]
            )
        for i in range(steps):
            for k in range(4):
                kn = (k + 1) % 4
                bm_s.faces.new([s_rings[i][k], s_rings[i][kn], s_rings[i + 1][kn], s_rings[i + 1][k]])
        bmesh.ops.recalc_face_normals(bm_s, faces=list(bm_s.faces))
        ms = bpy.data.meshes.new(f"Story_Stem_{idx}")
        bm_s.to_mesh(ms)
        bm_s.free()
        os_obj = bpy.data.objects.new(f"Story_Stem_{idx}", ms)
        bpy.context.scene.collection.objects.link(os_obj)
        os_obj.data.materials.append(mat_stem)
        kit.set_smooth_by_angle(os_obj, 60.0)
        parts.append(os_obj)

        for li in range(n_leaves):
            tf = 0.34 + 0.64 * (li / max(1, n_leaves - 1))
            si = min(steps - 1, int(tf * steps))
            lp = pts[si].lerp(pts[si + 1], (tf * steps) - si)
            side = 1.0 if (li + idx) % 2 == 0 else -1.0
            l_len = 0.042 + 0.008 * math.sin(li * 1.4)
            l_wid = l_len * 0.58

            bm_l = bmesh.new()
            # Lean 2-face cupped leaf diamond solidified (16 tris vs 44 -> saves 420 tris!)
            v0 = bm_l.verts.new((0.0, 0.0, 0.0))
            v1 = bm_l.verts.new((l_len * 0.46, -l_wid * 0.68, 0.0040))
            v2 = bm_l.verts.new((l_len * 0.48, 0.0, -0.0020))
            v3 = bm_l.verts.new((l_len * 0.46, +l_wid * 0.68, 0.0040))
            v4 = bm_l.verts.new((l_len, 0.0, -0.0072))
            bm_l.faces.new([v0, v1, v4, v2])
            bm_l.faces.new([v0, v2, v4, v3])
            bmesh.ops.solidify(bm_l, geom=list(bm_l.faces), thickness=0.0016)
            bmesh.ops.recalc_face_normals(bm_l, faces=list(bm_l.faces))

            ml = bpy.data.meshes.new(f"Story_Leaf_{idx}_{li}")
            bm_l.to_mesh(ml)
            bm_l.free()
            ol = bpy.data.objects.new(f"Story_Leaf_{idx}_{li}", ml)
            bpy.context.scene.collection.objects.link(ol)
            ol.location = lp
            ol.rotation_euler = Euler(
                (
                    0.35 * side,
                    0.46 if idx == 3 else -0.22 + 0.25 * tf,
                    yaw + side * 0.85 + 0.3 * li,
                ),
                "XYZ",
            )
            ol.data.materials.append(mat_leaf)
            kit.set_smooth_by_angle(ol, 55.0)
            parts.append(ol)
            hero_parts.append(ol)


def add_brass_hourglass(
    parts: list[bpy.types.Object],
    hero_parts: list[bpy.types.Object],
    center: tuple[float, float, float],
    mat_walnut: bpy.types.Material,
    mat_brass: bpy.types.Material,
    mat_sand: bpy.types.Material,
) -> None:
    """Heirloom turned-walnut & antique-brass hourglass with warm golden sand."""
    cx, cy, cz = center
    total_h = 0.152
    cap_h = 0.013
    cap_r = 0.036

    for z_off in (cap_h * 0.5, total_h - cap_h * 0.5):
        cap = kit.add_beveled_cylinder(
            parts,
            "Story_HourglassCap",
            center=(cx, cy, cz + z_off),
            r_bottom=cap_r,
            r_top=cap_r * 0.96,
            depth=cap_h,
            verts=12,
            bevel_width=0.0020,
            mat=mat_walnut,
        )
        hero_parts.append(cap)

    for z_off in (cap_h + 0.002, total_h - cap_h - 0.002):
        ring = kit.add_beveled_cylinder(
            parts,
            "Story_HourglassCollar",
            center=(cx, cy, cz + z_off),
            r_bottom=cap_r * 0.82,
            r_top=cap_r * 0.82,
            depth=0.004,
            verts=10,
            bevel_width=0.0,
            mat=mat_brass,
        )
        hero_parts.append(ring)

    pillar_r = cap_r * 0.78
    for k in range(3):
        ang = math.radians(30.0 + k * 120.0)
        px = cx + math.cos(ang) * pillar_r
        py = cy + math.sin(ang) * pillar_r
        pil = kit.add_beveled_cylinder(
            parts,
            f"Story_HourglassPillar_{k}",
            center=(px, py, cz + total_h * 0.5),
            r_bottom=0.0034,
            r_top=0.0034,
            depth=total_h - cap_h * 2.0,
            verts=6,
            bevel_width=0.0,
            mat=mat_brass,
        )
        hero_parts.append(pil)

    bm = bmesh.new()
    h_in = total_h - cap_h * 2.0
    z0 = cz + cap_h
    prof = [
        (0.022, 0.000),
        (0.024, 0.18 * h_in),
        (0.0048, 0.50 * h_in),
        (0.023, 0.82 * h_in),
        (0.021, 1.00 * h_in),
    ]
    segs = 10
    rings = []
    for r, dz in prof:
        rings.append(
            [
                bm.verts.new(
                    (
                        cx + r * math.cos(2 * math.pi * k / segs),
                        cy + r * math.sin(2 * math.pi * k / segs),
                        z0 + dz,
                    )
                )
                for k in range(segs)
            ]
        )
    for i in range(len(rings) - 1):
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new([rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    m_sb = bpy.data.meshes.new("Story_HourglassBulb")
    bm.to_mesh(m_sb)
    bm.free()
    o_sb = bpy.data.objects.new("Story_HourglassBulb", m_sb)
    bpy.context.scene.collection.objects.link(o_sb)
    o_sb.data.materials.append(mat_sand)
    kit.set_smooth_by_angle(o_sb, 65.0)
    parts.append(o_sb)
    hero_parts.append(o_sb)


def add_pocket_magnifier(
    parts: list[bpy.types.Object],
    hero_parts: list[bpy.types.Object],
    center: tuple[float, float, float],
    yaw_rad: float,
    mat_brass: bpy.types.Material,
    mat_walnut: bpy.types.Material,
    mat_lens: bpy.types.Material,
) -> None:
    cx, cy, cz = center
    rot_m = Euler((0.0, 0.0, yaw_rad), "XYZ").to_matrix().to_4x4()

    bm_rim = bmesh.new()
    r_maj, r_min = 0.032, 0.0048
    seg_u, seg_v = 14, 6
    grid = []
    for u in range(seg_u):
        au = 2 * math.pi * u / seg_u
        ring = []
        for v in range(seg_v):
            av = 2 * math.pi * v / seg_v
            rr = r_maj + r_min * math.cos(av)
            ring.append(
                bm_rim.verts.new(
                    (rr * math.cos(au), rr * math.sin(au), r_min + r_min * math.sin(av))
                )
            )
        grid.append(ring)
    for u in range(seg_u):
        un = (u + 1) % seg_u
        for v in range(seg_v):
            vn = (v + 1) % seg_v
            bm_rim.faces.new([grid[u][v], grid[un][v], grid[un][vn], grid[u][vn]])
    bmesh.ops.transform(bm_rim, matrix=rot_m, verts=bm_rim.verts)
    bmesh.ops.recalc_face_normals(bm_rim, faces=list(bm_rim.faces))
    m_rim = bpy.data.meshes.new("Story_MagnifierRim")
    bm_rim.to_mesh(m_rim)
    bm_rim.free()
    o_rim = bpy.data.objects.new("Story_MagnifierRim", m_rim)
    bpy.context.scene.collection.objects.link(o_rim)
    o_rim.location = Vector((cx, cy, cz))
    o_rim.data.materials.append(mat_brass)
    kit.set_smooth_by_angle(o_rim, 65.0)
    parts.append(o_rim)
    hero_parts.append(o_rim)

    lens = kit.add_beveled_cylinder(
        parts,
        "Story_MagnifierLens",
        center=(cx, cy, cz + r_min),
        r_bottom=r_maj - 0.002,
        r_top=r_maj - 0.002,
        depth=0.0030,
        verts=14,
        bevel_width=0.0,
        mat=mat_lens,
    )
    hero_parts.append(lens)

    dx, dy = math.cos(yaw_rad), math.sin(yaw_rad)
    fer = kit.add_beveled_cylinder(
        parts,
        "Story_MagnifierFerrule",
        center=(cx + dx * (r_maj + 0.010), cy + dy * (r_maj + 0.010), cz + r_min + 0.001),
        r_bottom=0.0052,
        r_top=0.0062,
        depth=0.018,
        verts=10,
        bevel_width=0.0,
        mat=mat_brass,
        rotation=(0.0, math.pi * 0.5, yaw_rad),
    )
    hero_parts.append(fer)

    hdl = kit.add_beveled_cylinder(
        parts,
        "Story_MagnifierHandle",
        center=(cx + dx * (r_maj + 0.056), cy + dy * (r_maj + 0.056), cz + r_min + 0.002),
        r_bottom=0.0065,
        r_top=0.0082,
        depth=0.074,
        verts=10,
        bevel_width=0.0018,
        mat=mat_walnut,
        rotation=(0.0, math.pi * 0.5, yaw_rad),
    )
    hero_parts.append(hdl)


def add_draped_ribbon_bookmark(
    parts: list[bpy.types.Object],
    hero_parts: list[bpy.types.Object],
    name: str,
    x_pos: float,
    y_start: float,
    y_lip: float,
    z_shelf: float,
    drop_len: float,
    ribbon_w: float,
    mat_ribbon: bpy.types.Material,
    sway_x: float = 0.008,
) -> bpy.types.Object:
    bm = bmesh.new()
    path = [
        Vector((x_pos, y_start, z_shelf + 0.0022)),
        Vector((x_pos + sway_x * 0.25, y_lip - 0.001, z_shelf + 0.0018)),
        Vector((x_pos + sway_x * 0.52, y_lip - 0.011, z_shelf - 0.007)),
        Vector((x_pos + sway_x * 0.78, y_lip - 0.014, z_shelf - drop_len * 0.55)),
        Vector((x_pos + sway_x * 1.00, y_lip - 0.014, z_shelf - drop_len)),
    ]
    hw = ribbon_w * 0.5
    rows = [
        (
            bm.verts.new((p.x - hw, p.y, p.z)),
            bm.verts.new((p.x, p.y - 0.0005, p.z)),
            bm.verts.new((p.x + hw, p.y, p.z)),
        )
        for p in path
    ]
    for i in range(len(rows) - 1):
        r0, r1 = rows[i], rows[i + 1]
        bm.faces.new([r0[0], r0[1], r1[1], r1[0]])
        bm.faces.new([r0[1], r0[2], r1[2], r1[1]])

    p_end = path[-1]
    vl = bm.verts.new((p_end.x - hw, p_end.y - 0.001, p_end.z - 0.013))
    vm = bm.verts.new((p_end.x, p_end.y, p_end.z - 0.005))
    vr = bm.verts.new((p_end.x + hw, p_end.y - 0.001, p_end.z - 0.013))
    bm.faces.new([rows[-1][0], rows[-1][1], vm, vl])
    bm.faces.new([rows[-1][1], rows[-1][2], vr, vm])

    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.0018)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_ribbon)
    kit.set_smooth_by_angle(obj, 60.0)
    parts.append(obj)
    hero_parts.append(obj)
    return obj


def add_woven_attic_basket(
    parts: list[bpy.types.Object],
    hero_parts: list[bpy.types.Object],
    center: tuple[float, float, float],
    width: float,
    depth: float,
    height: float,
    mat_reed: bpy.types.Material,
    mat_liner: bpy.types.Material,
    mat_leather: bpy.types.Material,
    mat_brass: bpy.types.Material,
    mat_card: bpy.types.Material,
) -> None:
    cx, cy, cz = center
    bm = bmesh.new()
    rings = []
    levels = [
        (0.000, 0.90),
        (height * 0.45, 0.96),
        (height * 0.94, 1.00),
        (height, 1.01),
    ]
    corner_r = 0.026

    def _rounded_rect_pts(w: float, d: float):
        hw, hd = w * 0.5 - corner_r, d * 0.5 - corner_r
        pts = []
        for ccx, ccy, a0, a1 in (
            (+hw, -hd, -math.pi * 0.5, 0.0),
            (+hw, +hd, 0.0, math.pi * 0.5),
            (-hw, +hd, math.pi * 0.5, math.pi),
            (-hw, -hd, math.pi, math.pi * 1.5),
        ):
            for k in range(3):
                a = a0 + (a1 - a0) * (k / 2.0)
                pts.append((ccx + corner_r * math.cos(a), ccy + corner_r * math.sin(a)))
        return pts

    for z_off, sc in levels:
        pts = _rounded_rect_pts(width * sc, depth * sc)
        rings.append([bm.verts.new((cx + px, cy + py, cz + z_off)) for (px, py) in pts])

    n_pts = len(rings[0])
    bm.faces.new(list(reversed(rings[0])))
    for i in range(len(rings) - 1):
        for k in range(n_pts):
            kn = (k + 1) % n_pts
            bm.faces.new([rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    m_bask = bpy.data.meshes.new("Story_WovenBasketBody")
    bm.to_mesh(m_bask)
    bm.free()
    o_bask = bpy.data.objects.new("Story_WovenBasketBody", m_bask)
    bpy.context.scene.collection.objects.link(o_bask)
    o_bask.data.materials.append(mat_reed)
    kit.set_smooth_by_angle(o_bask, 52.0)
    parts.append(o_bask)
    hero_parts.append(o_bask)

    liner = kit.add_beveled_box(
        parts,
        "Story_BasketLinerCollar",
        center=(cx, cy, cz + height - 0.012),
        size=(width * 1.035, depth * 1.035, 0.036),
        bevel_width=0.009,
        segments=1,
        mat=mat_liner,
    )
    hero_parts.append(liner)

    front_y = cy - depth * 0.505
    lbl_brass = kit.add_beveled_box(
        parts,
        "Story_BasketBrassLabel",
        center=(cx, front_y, cz + height * 0.56),
        size=(0.072, 0.008, 0.036),
        bevel_width=0.0018,
        segments=1,
        mat=mat_brass,
    )
    hero_parts.append(lbl_brass)

    lbl_card = kit.add_beveled_box(
        parts,
        "Story_BasketLabelCard",
        center=(cx, front_y - 0.003, cz + height * 0.56),
        size=(0.056, 0.004, 0.022),
        bevel_width=0.0006,
        segments=1,
        mat=mat_card,
    )
    hero_parts.append(lbl_card)

    strap = kit.add_beveled_box(
        parts,
        "Story_BasketLeatherPull",
        center=(cx, front_y - 0.004, cz + height * 0.34),
        size=(0.024, 0.012, 0.044),
        bevel_width=0.0028,
        segments=1,
        mat=mat_leather,
    )
    hero_parts.append(strap)

    rivet = kit.add_beveled_cylinder(
        parts,
        "Story_BasketBrassRivet",
        center=(cx, front_y - 0.010, cz + height * 0.39),
        r_bottom=0.0042,
        r_top=0.0035,
        depth=0.004,
        verts=8,
        bevel_width=0.0,
        mat=mat_brass,
        rotation=(math.pi * 0.5, 0.0, 0.0),
    )
    hero_parts.append(rivet)


# ==============================================================================
# MAIN BOOKSHELF v2 ASSEMBLY, UV PACKING, CYCLES BAKE & AUDIT
# ==============================================================================


def build_bookshelf_v2() -> None:
    kit.clear_scene()
    parts: list[bpy.types.Object] = []
    hero_parts: list[bpy.types.Object] = []
    painting_parts: list[bpy.types.Object] = []
    book_parts: list[bpy.types.Object] = []

    # --------------------------------------------------------------------------
    # 1. RICH MOODBOARD_04 6-FAMILY MATERIALS (CHESTNUT-WALNUT & HEIRLOOM EARTH)
    # --------------------------------------------------------------------------
    mat_walnut_v = make_heirloom_wood_material(
        "Mat_WalnutFrame_V",
        col_light_hex="#A67043",
        col_dark_hex="#6D4324",
        grain_axis="Z",
        rough_base=0.47,
        edge_lift_hex="#D6A876",
        edge_lift_strength=0.12,
        plank_seed=1.1,
    )
    mat_walnut_leg = make_heirloom_wood_material(
        "Mat_WalnutLegs",
        col_light_hex="#A26C40",
        col_dark_hex="#694022",
        grain_axis="Z",
        rough_base=0.50,
        edge_lift_hex="#D2A472",
        edge_lift_strength=0.11,
        plank_seed=2.4,
        scuff_low_z=True,
    )
    mat_walnut_h = make_heirloom_wood_material(
        "Mat_WalnutFrame_H",
        col_light_hex="#AC7547",
        col_dark_hex="#714626",
        grain_axis="X",
        rough_base=0.46,
        edge_lift_hex="#DCAD7B",
        edge_lift_strength=0.12,
        plank_seed=3.7,
    )
    mat_shelf_rubbed = make_heirloom_wood_material(
        "Mat_WalnutShelf_Rubbed",
        col_light_hex="#B57E4F",
        col_dark_hex="#7A4D2B",
        grain_axis="X",
        rough_base=0.45,
        edge_lift_hex="#E4B887",
        edge_lift_strength=0.12,
        plank_seed=5.2,
        rubbed_wear_y_front=True,
    )
    # Warm luminous sunlit honey-oak beadboard interior (calibrated for Three.js Morning + Rainy Night!)
    mat_bead_a = make_heirloom_wood_material(
        "Mat_Beadboard_A",
        col_light_hex="#C99867",
        col_dark_hex="#94663D",
        grain_axis="Z",
        rough_base=0.55,
        edge_lift_hex="#E6BE94",
        edge_lift_strength=0.07,
        plank_seed=7.3,
    )
    mat_bead_b = make_heirloom_wood_material(
        "Mat_Beadboard_B",
        col_light_hex="#C08F5F",
        col_dark_hex="#8B5E37",
        grain_axis="Z",
        rough_base=0.57,
        edge_lift_hex="#DFB68B",
        edge_lift_strength=0.07,
        plank_seed=11.9,
    )
    mat_side_panel = make_heirloom_wood_material(
        "Mat_SidePanel",
        col_light_hex="#9B673D",
        col_dark_hex="#643D21",
        grain_axis="Z",
        rough_base=0.52,
        edge_lift_hex="#CC9D6E",
        edge_lift_strength=0.09,
        plank_seed=9.1,
    )
    mat_frame_honey = make_heirloom_wood_material(
        "Mat_PictureFrameHoney",
        col_light_hex="#CC965F",
        col_dark_hex="#96653A",
        grain_axis="X",
        rough_base=0.48,
        edge_lift_hex="#EAC293",
        edge_lift_strength=0.10,
        plank_seed=14.0,
    )

    mat_brass = kit.make_metal_material(
        "Mat_AntiqueBrass",
        light_hex="#F5DA84",
        dark_hex="#CCA048",
        metallic=0.76,
        roughness=0.28,
    )
    mat_dark_walnut_turn = make_heirloom_wood_material(
        "Mat_DarkWalnutTurned",
        col_light_hex="#7A4C2B",
        col_dark_hex="#4E2D18",
        grain_axis="Z",
        rough_base=0.42,
        edge_lift_hex="#B58457",
        edge_lift_strength=0.11,
        plank_seed=18.2,
    )
    mat_sand_amber = kit.make_ceramic_material(
        "Mat_HourglassAmberSand",
        glaze_hex="#F0D498",
        speckle_hex="#BE9154",
        roughness=0.26,
    )
    mat_lens = kit.make_ceramic_material(
        "Mat_MagnifierLens",
        glaze_hex="#D8E8E8",
        speckle_hex="#B0C8CA",
        roughness=0.22,
    )

    # Warm luminous speckled stoneware ceramic bird + dipped terracotta bud vase
    mat_bird_ceramic = kit.make_ceramic_material(
        "Mat_BirdStoneware",
        glaze_hex="#EAE0CE",
        speckle_hex="#7C634E",
        roughness=0.34,
    )
    mat_vase_dipped = kit.make_ceramic_material(
        "Mat_VaseDipped",
        glaze_hex="#F6EFE5",
        speckle_hex="#7E644E",
        roughness=0.28,
        dipped_clay_hex="#C97353",
        foot_ratio=0.32,
    )

    mat_stem = make_heirloom_wood_material(
        "Mat_BotanicalStem",
        col_light_hex="#6E593F",
        col_dark_hex="#4C3B28",
        grain_axis="Z",
        rough_base=0.72,
        edge_lift_strength=0.0,
    )
    mat_leaf = kit.make_foliage_material(
        "Mat_TrailingLeaf",
        deep_hex="#52804D",
        tip_hex="#8EB468",
        roughness=0.45,
    )

    mat_reed = make_woven_reed_material("Mat_WovenReed")
    mat_liner = kit.make_fabric_material("Mat_BasketLiner", "#EFE5D4", weave_scale=88.0, roughness=0.92)
    mat_leather = make_heirloom_book_material("Mat_SaddleLeather", "#8E4B2B", is_leather=True)
    mat_ribbon_crimson = kit.make_fabric_material("Mat_RibbonCrimson", "#B44439", weave_scale=110.0, roughness=0.84)
    mat_ribbon_ochre = kit.make_fabric_material("Mat_RibbonOchre", "#DBAE62", weave_scale=110.0, roughness=0.86)
    mat_pages = make_page_block_material("Mat_BookPages")
    mat_matboard = kit.make_paper_material("Mat_CreamMatboard", "#F5EEE0", roughness=0.88)
    mat_painting = make_sunlit_meadow_painting_material("Mat_MeadowPainting")

    # Warm rich heirloom bookstore palette calibrated for Three.js ACESFilmic + 128px IBL!
    book_mats = {
        "terracotta": make_heirloom_book_material("Mat_Bk_Terra", "#AE523B", is_leather=True),
        "chestnut": make_heirloom_book_material("Mat_Bk_Chest", "#8A502E", is_leather=True),
        "ochre": make_heirloom_book_material("Mat_Bk_Ochre", "#D29F4C", is_leather=False),
        "sage": make_heirloom_book_material("Mat_Bk_Sage", "#557452", is_leather=False),
        "parchment": make_heirloom_book_material("Mat_Bk_Parch", "#E6D9C0", is_leather=False),
        "slate": make_heirloom_book_material("Mat_Bk_Slate", "#516B7A", is_leather=False),
        "burgundy": make_heirloom_book_material("Mat_Bk_Burg", "#863E3F", is_leather=True),
        "olive": make_heirloom_book_material("Mat_Bk_Olive", "#747E4C", is_leather=False),
        "sienna": make_heirloom_book_material("Mat_Bk_Sienna", "#A36039", is_leather=True),
    }

    # --------------------------------------------------------------------------
    # 2. LAYER 1 & 2: ARCHITECTURAL HEIRLOOM CARCASS (Z = 0.000 .. 1.850m)
    # --------------------------------------------------------------------------
    BODY_HX = 0.435
    BODY_HY = 0.180
    LEG_H = 0.135

    for idx, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        add_tapered_leg(
            parts,
            f"Frame_TaperedLeg_{idx}",
            corner_x=sx * BODY_HX,
            corner_y=sy * BODY_HY,
            sign_x=sx,
            sign_y=sy,
            z_bot=0.000,
            z_top=LEG_H + 0.012,
            w_top=0.048,
            w_bot=0.032,
            mat=mat_walnut_leg,
        )

    add_arched_rail(
        parts,
        "Frame_LowerApron_Front",
        width=0.790,
        thickness=0.022,
        z_low=0.088,
        z_high=0.145,
        arch_rise=0.028,
        center_xy=(0.0, -BODY_HY + 0.016),
        rot_z=0.0,
        mat=mat_walnut_h,
        segs=8,
    )
    for sx in (-1.0, 1.0):
        add_arched_rail(
            parts,
            f"Frame_LowerApron_Side_{'L' if sx < 0 else 'R'}",
            width=0.280,
            thickness=0.020,
            z_low=0.094,
            z_high=0.145,
            arch_rise=0.018,
            center_xy=(sx * (BODY_HX - 0.015), 0.0),
            rot_z=math.pi * 0.5,
            mat=mat_walnut_h,
            segs=8,
        )
    kit.add_beveled_box(
        parts,
        "Frame_LowerApron_Back",
        center=(0.0, BODY_HY - 0.015, 0.122),
        size=(0.790, 0.022, 0.046),
        bevel_width=0.0025,
        segments=1,
        mat=mat_walnut_h,
    )

    col_h = 1.670
    col_zc = LEG_H + col_h * 0.5
    for sx in (-1.0, 1.0):
        tag = "L" if sx < 0 else "R"
        kit.add_beveled_box(
            parts,
            f"Frame_FrontPilaster_{tag}",
            center=(sx * (BODY_HX - 0.021), -BODY_HY + 0.024, col_zc),
            size=(0.042, 0.048, col_h),
            bevel_width=0.005,
            segments=1,
            mat=mat_walnut_v,
        )
        kit.add_beveled_box(
            parts,
            f"Frame_RearStile_{tag}",
            center=(sx * (BODY_HX - 0.019), BODY_HY - 0.022, col_zc),
            size=(0.038, 0.044, col_h),
            bevel_width=0.004,
            segments=1,
            mat=mat_walnut_v,
        )
        # 3 vertical recessed wainscot boards per side (bevel ONLY vertical grooves -> lean tris!)
        for pi in range(3):
            py = -0.090 + pi * 0.091
            bm_sp = bmesh.new()
            m_sp = Matrix.Translation((sx * (BODY_HX - 0.021), py, col_zc)) @ Matrix.Diagonal(
                (0.016, 0.090, col_h - 0.02, 1.0)
            )
            bmesh.ops.create_cube(bm_sp, size=1.0, matrix=m_sp)
            v_edges = [e for e in bm_sp.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1.0]
            bmesh.ops.bevel(
                bm_sp,
                geom=v_edges,
                offset=0.0018,
                offset_type="OFFSET",
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
            bmesh.ops.recalc_face_normals(bm_sp, faces=list(bm_sp.faces))
            msp = bpy.data.meshes.new(f"Frame_SidePanelBoard_{tag}_{pi}")
            bm_sp.to_mesh(msp)
            bm_sp.free()
            osp = bpy.data.objects.new(msp.name, msp)
            bpy.context.scene.collection.objects.link(osp)
            osp.data.materials.append(mat_side_panel if pi % 2 == 0 else mat_walnut_v)
            kit.set_smooth_by_angle(osp, 38.0)
            parts.append(osp)
        # Side horizontal rail dividers (bevel ONLY top/bottom outer edges, ends are buried in stiles!)
        for rz in (0.150, 0.576, 0.996, 1.401, 1.786):
            bm_sr = bmesh.new()
            m_sr = Matrix.Translation((sx * (BODY_HX - 0.018), 0.002, rz)) @ Matrix.Diagonal(
                (0.034, 0.276, 0.030, 1.0)
            )
            bmesh.ops.create_cube(bm_sr, size=1.0, matrix=m_sr)
            h_edges = [e for e in bm_sr.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > 0.2]
            bmesh.ops.bevel(
                bm_sr,
                geom=h_edges,
                offset=0.0028,
                offset_type="OFFSET",
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
            bmesh.ops.recalc_face_normals(bm_sr, faces=list(bm_sr.faces))
            msr = bpy.data.meshes.new(f"Frame_SideRail_{tag}_{int(rz * 100)}")
            bm_sr.to_mesh(msr)
            bm_sr.free()
            osr = bpy.data.objects.new(msr.name, msr)
            bpy.context.scene.collection.objects.link(osr)
            osr.data.materials.append(mat_walnut_h)
            kit.set_smooth_by_angle(osr, 38.0)
            parts.append(osr)

    SHELF_TOPS = (0.165, 0.590, 1.010, 1.415)
    for idx, z_top in enumerate(SHELF_TOPS):
        sh_t = 0.030 if idx == 0 else 0.028
        kit.add_beveled_box(
            parts,
            f"Frame_Shelf_{idx + 1}",
            center=(0.0, -0.016, z_top - sh_t * 0.5),
            size=(0.806, 0.340, sh_t),
            bevel_width=0.0055,
            segments=1,
            mat=mat_shelf_rubbed if idx in (1, 2) else mat_walnut_h,
        )

    add_arched_rail(
        parts,
        "Frame_UpperArchedValance",
        width=0.790,
        thickness=0.024,
        z_low=1.745,
        z_high=1.798,
        arch_rise=0.028,
        center_xy=(0.0, -BODY_HY + 0.020),
        rot_z=0.0,
        mat=mat_walnut_h,
        segs=8,
    )

    for sx in (-1.0, 1.0):
        tag = "L" if sx < 0 else "R"
        add_carved_corbel(
            parts,
            f"Frame_CarvedCorbel_{tag}",
            x_center=sx * (BODY_HX - 0.021),
            y_back=-BODY_HY + 0.004,
            z_top=1.812,
            height=0.140,
            depth_protrude=0.026,
            thickness=0.028,
            mat=mat_walnut_v,
        )

    kit.add_beveled_box(
        parts,
        "Frame_CrownCove",
        center=(0.0, 0.0, 1.803),
        size=(0.902, 0.390, 0.024),
        bevel_width=0.0045,
        segments=1,
        mat=mat_walnut_h,
    )
    kit.add_beveled_box(
        parts,
        "Frame_CrownTopSlab",
        center=(0.0, 0.0, 1.831),
        size=(0.940, 0.420, 0.038),
        bevel_width=0.0065,
        segments=1,
        mat=mat_walnut_h,
    )

    # 9 tongue-and-groove vertical honey-oak beadboard planks (beveled ONLY on vertical grooves -> lean tris!)
    n_planks = 9
    plank_w = 0.796 / n_planks
    for i in range(n_planks):
        px = -0.398 + plank_w * (i + 0.5)
        bm_p = bmesh.new()
        m_p = Matrix.Translation((px, 0.157, 0.968)) @ Matrix.Diagonal(
            (plank_w - 0.0012, 0.018, 1.662, 1.0)
        )
        bmesh.ops.create_cube(bm_p, size=1.0, matrix=m_p)
        v_edges = [
            e for e in bm_p.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1.0
        ]
        bmesh.ops.bevel(
            bm_p,
            geom=v_edges,
            offset=0.0024,
            offset_type="OFFSET",
            segments=1,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
        bmesh.ops.recalc_face_normals(bm_p, faces=list(bm_p.faces))
        mp = bpy.data.meshes.new(f"Back_BeadboardPlank_{i}")
        bm_p.to_mesh(mp)
        bm_p.free()
        op = bpy.data.objects.new(mp.name, mp)
        bpy.context.scene.collection.objects.link(op)
        op.data.materials.append(mat_bead_a if i % 2 == 0 else mat_bead_b)
        kit.set_smooth_by_angle(op, 38.0)
        parts.append(op)

    for idx, bz in enumerate((0.576, 1.000, 1.405, 1.778)):
        bm_b = bmesh.new()
        m_b = Matrix.Translation((0.0, 0.172, bz)) @ Matrix.Diagonal((0.796, 0.015, 0.028, 1.0))
        bmesh.ops.create_cube(bm_b, size=1.0, matrix=m_b)
        b_edges = [e for e in bm_b.edges if abs(e.verts[0].co.x - e.verts[1].co.x) > 0.5]
        bmesh.ops.bevel(
            bm_b, geom=b_edges, offset=0.002, offset_type="OFFSET",
            segments=1, profile=0.5, affect="EDGES", clamp_overlap=True,
        )
        bmesh.ops.recalc_face_normals(bm_b, faces=list(bm_b.faces))
        mb = bpy.data.meshes.new(f"Back_StretcherBatten_{idx}")
        bm_b.to_mesh(mb)
        bm_b.free()
        ob = bpy.data.objects.new(mb.name, mb)
        bpy.context.scene.collection.objects.link(ob)
        ob.data.materials.append(mat_walnut_h)
        kit.set_smooth_by_angle(ob, 38.0)
        parts.append(ob)
    for sx in (-1.0, 1.0):
        for sz in (0.165, 1.750):
            bm_br = bmesh.new()
            m_bh = Matrix.Translation((sx * 0.376, 0.173, sz)) @ Matrix.Diagonal((0.036, 0.007, 0.012, 1.0))
            m_bv = Matrix.Translation(
                (sx * 0.390, 0.173, sz + (0.014 if sz < 0.5 else -0.014))
            ) @ Matrix.Diagonal((0.012, 0.007, 0.034, 1.0))
            bmesh.ops.create_cube(bm_br, size=1.0, matrix=m_bh)
            bmesh.ops.create_cube(bm_br, size=1.0, matrix=m_bv)
            bmesh.ops.recalc_face_normals(bm_br, faces=list(bm_br.faces))
            mbr = bpy.data.meshes.new(f"Back_BrassCorner_{int(sx)}_{int(sz * 100)}")
            bm_br.to_mesh(mbr)
            bm_br.free()
            obr = bpy.data.objects.new(mbr.name, mbr)
            bpy.context.scene.collection.objects.link(obr)
            obr.data.materials.append(mat_brass)
            kit.set_smooth_by_angle(obr, 38.0)
            parts.append(obr)

    # --------------------------------------------------------------------------
    # 3. LAYER 3: HEIRLOOM BOOKS & SIGNATURE STORY PROPS ON ALL 4 SHELVES
    # --------------------------------------------------------------------------
    Z_S1, Z_S2, Z_S3, Z_S4 = SHELF_TOPS
    Y_LIP = -0.186

    # === SHELF 4 (Top Bay, Z = 1.415) ===
    s4_left = [
        ("S4_Bk1", 0.036, 0.205, 0.242, "terracotta", -0.132, True),
        ("S4_Bk2", 0.028, 0.190, 0.212, "parchment", -0.118, False),
        ("S4_Bk3", 0.040, 0.212, 0.256, "sage", -0.136, True),
        ("S4_Bk4", 0.032, 0.196, 0.228, "burgundy", -0.124, False),
    ]
    cx = -0.374
    for bname, bt, bd, bh, mkey, fy, hubs in s4_left:
        add_heirloom_book(
            parts, book_parts, bname, cx + bt * 0.5, fy, Z_S4,
            bt, bd, bh, book_mats[mkey], mat_pages, raised_hubs=hubs,
        )
        cx += bt + 0.0025

    add_heirloom_book(
        parts, book_parts, "S4_BkLean", -0.152, -0.128, Z_S4,
        0.032, 0.200, 0.226, book_mats["ochre"], mat_pages,
        tilt_y_rad=math.radians(-16.0),
    )

    add_dipped_bud_vase_and_foliage(
        parts, hero_parts, (-0.015, -0.025, Z_S4), mat_vase_dipped, mat_stem, mat_leaf
    )

    st4_z = Z_S4
    for idx, (bt, bd, bw, mkey, yaw) in enumerate(
        [
            (0.034, 0.205, 0.245, "olive", math.radians(-2.5)),
            (0.028, 0.192, 0.232, "sienna", math.radians(3.0)),
            (0.025, 0.180, 0.214, "parchment", math.radians(-1.5)),
        ]
    ):
        st4_z, _ = add_heirloom_book(
            parts, book_parts, f"S4_Stack_{idx}", 0.232, -0.125 + idx * 0.005, st4_z,
            bt, bd, bw, book_mats[mkey], mat_pages,
            horizontal=True, yaw_z_rad=yaw, raised_hubs=(idx == 0),
        )
    add_pocket_magnifier(
        parts, hero_parts, (0.195, -0.035, st4_z), math.radians(24.0),
        mat_brass, mat_dark_walnut_turn, mat_lens,
    )

    # === SHELF 3 (Eye-Level Focal Bay, Z = 1.010 — Straight From moodboard_04!) ===
    s3_left = [
        ("S3_Bk1", 0.042, 0.212, 0.268, "chestnut", -0.138, True),
        ("S3_Bk2", 0.030, 0.196, 0.232, "parchment", -0.122, False),
        ("S3_Bk3", 0.038, 0.208, 0.258, "terracotta", -0.134, True),
        ("S3_Bk4", 0.028, 0.194, 0.222, "sage", -0.125, False),
    ]
    cx = -0.376
    for bname, bt, bd, bh, mkey, fy, hubs in s3_left:
        add_heirloom_book(
            parts, book_parts, bname, cx + bt * 0.5, fy, Z_S3,
            bt, bd, bh, book_mats[mkey], mat_pages, raised_hubs=hubs,
        )
        cx += bt + 0.0025

    add_draped_ribbon_bookmark(
        parts, hero_parts, "Story_Ribbon_Shelf3", -0.268, -0.126, Y_LIP, Z_S3,
        drop_len=0.058, ribbon_w=0.015, mat_ribbon=mat_ribbon_ochre, sway_x=0.007,
    )

    # Iconic moodboard_04 stoneware ceramic songbird figurine (larger 1.24x scale!)
    add_sculpted_ceramic_bird(
        parts, hero_parts, center=(-0.100, -0.034, Z_S3),
        yaw_rad=math.radians(-26.0), mat_ceramic=mat_bird_ceramic, scale_factor=1.24,
    )

    # Framed sunlit-meadow watercolor painting brought forward cleanly into eye-level spotlight!
    add_framed_meadow_painting(
        parts, painting_parts, hero_parts,
        center_x=0.095, base_y=0.056, shelf_z=Z_S3,
        width=0.176, height=0.144,
        lean_rad=math.radians(-11.0), yaw_rad=math.radians(-5.0),
        mat_frame=mat_frame_honey, mat_matboard=mat_matboard, mat_art=mat_painting,
    )

    s3_right = [
        ("S3_RBk1", 0.038, 0.210, 0.264, "slate", -0.132, True),
        ("S3_RBk2", 0.030, 0.198, 0.236, "ochre", -0.120, False),
        ("S3_RBk3", 0.042, 0.215, 0.272, "sienna", -0.136, True),
    ]
    cx = 0.252
    for bname, bt, bd, bh, mkey, fy, hubs in s3_right:
        add_heirloom_book(
            parts, book_parts, bname, cx + bt * 0.5, fy, Z_S3,
            bt, bd, bh, book_mats[mkey], mat_pages, raised_hubs=hubs,
        )
        cx += bt + 0.0025

    # === SHELF 2 (Lower-Mid Bay, Z = 0.590) ===
    st2_z = Z_S2
    for idx, (bt, bd, bw, mkey, yaw) in enumerate(
        [
            (0.040, 0.212, 0.252, "chestnut", math.radians(2.0)),
            (0.032, 0.198, 0.236, "parchment", math.radians(-2.8)),
            (0.030, 0.190, 0.222, "terracotta", math.radians(1.5)),
        ]
    ):
        st2_z, _ = add_heirloom_book(
            parts, book_parts, f"S2_Stack_{idx}", -0.244, -0.132 + idx * 0.004, st2_z,
            bt, bd, bw, book_mats[mkey], mat_pages,
            horizontal=True, yaw_z_rad=yaw, raised_hubs=(idx == 0),
        )
    add_draped_ribbon_bookmark(
        parts, hero_parts, "Story_Ribbon_Shelf2", -0.222, -0.128, Y_LIP, Z_S2,
        drop_len=0.068, ribbon_w=0.016, mat_ribbon=mat_ribbon_crimson, sway_x=-0.009,
    )

    # Centered turned-walnut & antique-brass hourglass with generous breathing space!
    add_brass_hourglass(
        parts, hero_parts, (-0.012, -0.040, Z_S2),
        mat_dark_walnut_turn, mat_brass, mat_sand_amber,
    )

    add_heirloom_book(
        parts, book_parts, "S2_BkLean", 0.094, -0.128, Z_S2,
        0.034, 0.202, 0.238, book_mats["sienna"], mat_pages,
        tilt_y_rad=math.radians(16.0),
    )
    s2_right = [
        ("S2_Bk1", 0.040, 0.214, 0.266, "olive", -0.136, True),
        ("S2_Bk2", 0.028, 0.194, 0.228, "parchment", -0.120, False),
        ("S2_Bk3", 0.042, 0.216, 0.274, "burgundy", -0.138, True),
        ("S2_Bk4", 0.032, 0.200, 0.242, "ochre", -0.126, False),
        ("S2_Bk5", 0.040, 0.210, 0.260, "slate", -0.134, True),
    ]
    cx = 0.175
    for bname, bt, bd, bh, mkey, fy, hubs in s2_right:
        add_heirloom_book(
            parts, book_parts, bname, cx + bt * 0.5, fy, Z_S2,
            bt, bd, bh, book_mats[mkey], mat_pages, raised_hubs=hubs,
        )
        cx += bt + 0.0025

    # === SHELF 1 (Bottom Bay, Z = 0.165) ===
    add_woven_attic_basket(
        parts, hero_parts, (-0.200, -0.018, Z_S1),
        0.330, 0.252, 0.205, mat_reed, mat_liner, mat_leather, mat_brass, mat_matboard,
    )

    st1_z = Z_S1
    for idx, (bt, bd, bw, mkey, yaw) in enumerate(
        [
            (0.036, 0.205, 0.160, "sage", math.radians(-2.0)),
            (0.030, 0.194, 0.150, "parchment", math.radians(3.5)),
        ]
    ):
        st1_z, _ = add_heirloom_book(
            parts, book_parts, f"S1_Stack_{idx}", 0.078, -0.126 + idx * 0.005, st1_z,
            bt, bd, bw, book_mats[mkey], mat_pages, horizontal=True, yaw_z_rad=yaw,
        )

    s1_right = [
        ("S1_Bk1", 0.044, 0.222, 0.288, "terracotta", -0.142, True),
        ("S1_Bk2", 0.038, 0.214, 0.272, "chestnut", -0.136, True),
        ("S1_Bk3", 0.034, 0.206, 0.256, "ochre", -0.128, False),
        ("S1_Bk4", 0.046, 0.224, 0.294, "slate", -0.144, True),
        ("S1_Bk5", 0.036, 0.212, 0.268, "burgundy", -0.134, True),
    ]
    cx = 0.174
    for bname, bt, bd, bh, mkey, fy, hubs in s1_right:
        add_heirloom_book(
            parts, book_parts, bname, cx + bt * 0.5, fy, Z_S1,
            bt, bd, bh, book_mats[mkey], mat_pages, raised_hubs=hubs,
        )
        cx += bt + 0.0022

    # --------------------------------------------------------------------------
    # 4. JOIN, CLEAN DEGENERATE FACES, AND NORMALIZE PIVOT
    # --------------------------------------------------------------------------
    def _tag_vg(obj_list: list[bpy.types.Object], vg_name: str) -> None:
        for o in obj_list:
            vg = o.vertex_groups.new(name=vg_name)
            vg.add(range(len(o.data.vertices)), 1.0, "REPLACE")

    _tag_vg(painting_parts, "_vg_painting")
    _tag_vg(hero_parts, "_vg_hero")
    _tag_vg(book_parts, "_vg_books")

    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.join()

    asset = bpy.context.active_object
    asset.name = "BookshelfTall"
    asset.data.name = "BookshelfTallMesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Clean up any zero-area degenerate faces so validator reports 0 warnings!
    bm_clean = bmesh.new()
    bm_clean.from_mesh(asset.data)
    bmesh.ops.dissolve_degenerate(bm_clean, dist=0.00025, edges=list(bm_clean.edges))
    zero_faces = [f for f in bm_clean.faces if f.calc_area() < 1e-8]
    if zero_faces:
        bmesh.ops.delete(bm_clean, geom=zero_faces, context="FACES")
    bmesh.ops.recalc_face_normals(bm_clean, faces=list(bm_clean.faces))
    bm_clean.to_mesh(asset.data)
    bm_clean.free()
    asset.data.update()

    # Exact bottom-center pivot normalization: Z_min = 0.000, centered X/Y
    verts = asset.data.vertices
    min_x, max_x = min(v.co.x for v in verts), max(v.co.x for v in verts)
    min_y, max_y = min(v.co.y for v in verts), max(v.co.y for v in verts)
    min_z, max_z = min(v.co.z for v in verts), max(v.co.z for v in verts)
    cx_off, cy_off = (min_x + max_x) * 0.5, (min_y + max_y) * 0.5
    for v in verts:
        v.co.x -= cx_off
        v.co.y -= cy_off
        v.co.z -= min_z
    asset.data.update()

    tri_total = sum(max(0, len(p.vertices) - 2) for p in asset.data.polygons)
    print(
        f"[{ASSET_ID}] Joined & cleaned mesh: {(max_x - min_x):.4f}m W x "
        f"{(max_y - min_y):.4f}m D x {(max_z - min_z):.4f}m H (tris={tri_total:,})"
    )

    # --------------------------------------------------------------------------
    # 5. UV UNWRAP + FOCAL TEXEL BOOST + PACK (STRICTLY 1 FINAL UV CHANNEL!)
    # --------------------------------------------------------------------------
    bake_uv = asset.data.uv_layers.get("BakeUV") or asset.data.uv_layers.new(name="BakeUV")
    asset.data.uv_layers.active = bake_uv
    bake_uv.active_render = True

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(60.0),
        island_margin=0.005,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    bm_uv = bmesh.new()
    bm_uv.from_mesh(asset.data)
    uv_lay = bm_uv.loops.layers.uv["BakeUV"]
    deform_lay = bm_uv.verts.layers.deform.verify()

    vg_paint_idx = asset.vertex_groups["_vg_painting"].index if "_vg_painting" in asset.vertex_groups else -1
    vg_hero_idx = asset.vertex_groups["_vg_hero"].index if "_vg_hero" in asset.vertex_groups else -1
    vg_book_idx = asset.vertex_groups["_vg_books"].index if "_vg_books" in asset.vertex_groups else -1

    for f in bm_uv.faces:
        v0_d = f.verts[0][deform_lay]
        scale_boost = 1.0
        if vg_paint_idx >= 0 and vg_paint_idx in v0_d:
            scale_boost = 4.80
        elif vg_hero_idx >= 0 and vg_hero_idx in v0_d:
            scale_boost = 1.80
        elif vg_book_idx >= 0 and vg_book_idx in v0_d:
            scale_boost = 1.15
        if scale_boost != 1.0:
            c_uv = sum((lp[uv_lay].uv for lp in f.loops), Vector((0.0, 0.0))) / len(f.loops)
            for lp in f.loops:
                lp[uv_lay].uv = c_uv + (lp[uv_lay].uv - c_uv) * scale_boost

    bm_uv.to_mesh(asset.data)
    bm_uv.free()
    asset.data.update()

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    asset.vertex_groups.clear()

    # --------------------------------------------------------------------------
    # 6. 2x SSAA CYCLES OPTIX ORM BAKE + SINGLE MATERIAL + DRACO WEBP EXPORT
    # --------------------------------------------------------------------------
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        obj=asset,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=256,
        ao_distance=0.38,
        ao_samples=48,
        warm_ao_floor=(0.76, 0.72, 0.68),
        orm_ao_floor=0.62,
        strip_local_art_uv=True,
    )

    kit.assign_single_orm_material(
        obj=asset,
        asset_id=ASSET_ID,
        img_base=img_base,
        img_orm=img_orm,
        img_norm=img_norm,
        normal_strength=0.60,
    )

    assert len(asset.data.uv_layers) == 1, f"Expected 1 UV layer, found {len(asset.data.uv_layers)}"

    chosen_q, size_kb = kit.export_budget_draco_glb(
        objects=[asset],
        glb_path=GLB_PATH,
        max_kb=98.0,
        qualities=(70, 62, 54, 48, 44, 40, 36),
    )
    print(f"[{ASSET_ID}] Exported {GLB_PATH} (WebP q={chosen_q}, size={size_kb:.1f} KB)")

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[{ASSET_ID}] Saved {BLEND_PATH}")

    # --------------------------------------------------------------------------
    # 7. HARD VALIDATION GATE (LIVE BLENDER MESH + EXPORTED GLB)
    # --------------------------------------------------------------------------
    rep = validate_asset.validate_blender_object(
        obj=asset,
        tier="hero",
        cells=(4, 2),
        height_m=1.85,
        mount="floor",
        glb_path=GLB_PATH,
    )
    rep.print_summary()

    # --------------------------------------------------------------------------
    # 8. 5-ANGLE STUDIO + SILHOUETTE AUDIT RENDERS
    # --------------------------------------------------------------------------
    paths = audit.render_audit_views(
        target_objects=[asset],
        render_dir=RENDER_DIR,
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
        closeup_focus=(0.0, -0.05, 1.15),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views:")
    for p in paths:
        print(f"  - {p}")


if __name__ == "__main__":
    build_bookshelf_v2()
