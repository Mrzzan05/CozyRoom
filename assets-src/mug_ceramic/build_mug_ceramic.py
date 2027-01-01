"""
Cozy Room — Phase 4 Asset P4-6a: `mug_ceramic` (Speckled Ceramic Mug)
Reproducible Blender 5.3+ builder using Cozy Room stylized PBR kit,
hand-thrown speckled cream stoneware mug with dipped terracotta lip & unglazed
clay foot ring, sculpted thumb-dimpled ear handle, rich glossy espresso/tea brew
with warm crema swirl ring, draped cotton teabag string & folded paper tea tag,
Cycles OptiX 2x SSAA ORM bake, Draco+WebP GLB export (<= 65 KB), automated
validation, and 5-view studio critique renders.

Coordinate & Pivot Standard (`surface_top`):
  - Blender Z-up, front facing -Y -> glTF 2.0 (export_yup=True) maps to Y-up, front +Z.
  - Bottom-center pivot at Z_min = 0.000m (glTF y_min = 0.000m).
  - Catalog footprint: 1x1 cell (0.25m x 0.25m), heightMeters = 0.12m.
  - Physical dimensions: ~0.140m W x 0.108m D x 0.118m H -> ModelAssetMesh uniformScale = 1.017.

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() (preserves live Blender MCP).
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Vector

ROOT_DIR = r"E:\game"
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "stylized-pbr-and-baking", "scripts"))
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-asset-pipeline", "scripts"))
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-visual-critique-loop", "scripts"))

import cozy_pbr_kit as kit
import render_turntable_audit as audit
import validate_asset as validator

ASSET_ID = "mug_ceramic"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

MUG_H = 0.118
BREW_Z = 0.096

os.makedirs(SRC_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


# ==============================================================================
# MATERIALS (6-FAMILY COZY ROOM KIT)
# ==============================================================================


def make_speckled_mug_material() -> bpy.types.Material:
    """
    Hand-thrown warm speckled cream stoneware body with:
      - Un-glazed raw clay foot ring (bottom ~18%, matte 0.85)
      - Glossy speckled cream glaze body (roughness 0.25) with fine iron flecks & subtle wheel ribs
      - Organic wavy dipped terracotta-rust rim band (top ~15%, satin glaze 0.24)
    Driven by LocalArt UV.Y (0 = base, 1 = lip rim).
    """
    mat = bpy.data.materials.new("Mat_MugStoneware")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "LocalArt"
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv.outputs["UV"], sep.inputs["Vector"])

    # Stoneware iron speckles (two scales: tiny pepper + medium kiln flecks)
    n_fine = nt.nodes.new("ShaderNodeTexNoise")
    n_fine.inputs["Scale"].default_value = 95.0
    n_fine.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], n_fine.inputs["Vector"])

    speck = nt.nodes.new("ShaderNodeMapRange")
    speck.clamp = True
    speck.inputs["From Min"].default_value = 0.68
    speck.inputs["From Max"].default_value = 0.74
    speck.inputs["To Min"].default_value = 0.0
    speck.inputs["To Max"].default_value = 0.78
    nt.links.new(n_fine.outputs["Fac"], speck.inputs["Value"])

    # Subtle pottery wheel horizontal throwing rings
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Z"
    wave.inputs["Scale"].default_value = 24.0
    wave.inputs["Distortion"].default_value = 1.2
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    # Cream stoneware base with subtle warm oatmeal mottling
    cream_mix = nt.nodes.new("ShaderNodeMix")
    cream_mix.data_type = "RGBA"
    cream_mix.inputs["A"].default_value = kit.hex_to_linear("#EFE5D6")
    cream_mix.inputs["B"].default_value = kit.hex_to_linear("#DFCFAF")
    nt.links.new(wave.outputs["Fac"], cream_mix.inputs["Factor"])

    speck_mix = nt.nodes.new("ShaderNodeMix")
    speck_mix.data_type = "RGBA"
    speck_mix.inputs["B"].default_value = kit.hex_to_linear("#5B402D")
    nt.links.new(speck.outputs["Result"], speck_mix.inputs["Factor"])
    nt.links.new(cream_mix.outputs["Result"], speck_mix.inputs["A"])

    # Organic glaze drip modulation along Z
    n_drip = nt.nodes.new("ShaderNodeTexNoise")
    n_drip.inputs["Scale"].default_value = 14.0
    n_drip.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], n_drip.inputs["Vector"])

    drip_off = nt.nodes.new("ShaderNodeMapRange")
    drip_off.inputs["From Min"].default_value = 0.0
    drip_off.inputs["From Max"].default_value = 1.0
    drip_off.inputs["To Min"].default_value = -0.032
    drip_off.inputs["To Max"].default_value = 0.032
    nt.links.new(n_drip.outputs["Fac"], drip_off.inputs["Value"])

    y_wavy = nt.nodes.new("ShaderNodeMath")
    y_wavy.operation = "ADD"
    nt.links.new(sep.outputs["Y"], y_wavy.inputs[0])
    nt.links.new(drip_off.outputs["Result"], y_wavy.inputs[1])

    # Dipped terracotta lip band (UV.Y > 0.85)
    rim_mask = nt.nodes.new("ShaderNodeMapRange")
    rim_mask.clamp = True
    rim_mask.inputs["From Min"].default_value = 0.83
    rim_mask.inputs["From Max"].default_value = 0.87
    rim_mask.inputs["To Min"].default_value = 0.0
    rim_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(y_wavy.outputs["Value"], rim_mask.inputs["Value"])

    rim_col = nt.nodes.new("ShaderNodeMix")
    rim_col.data_type = "RGBA"
    rim_col.inputs["B"].default_value = kit.hex_to_linear("#A65840")
    nt.links.new(rim_mask.outputs["Result"], rim_col.inputs["Factor"])
    nt.links.new(speck_mix.outputs["Result"], rim_col.inputs["A"])

    # Unglazed toasted clay foot ring (UV.Y < 0.17)
    foot_mask = nt.nodes.new("ShaderNodeMapRange")
    foot_mask.clamp = True
    foot_mask.inputs["From Min"].default_value = 0.155
    foot_mask.inputs["From Max"].default_value = 0.185
    foot_mask.inputs["To Min"].default_value = 1.0
    foot_mask.inputs["To Max"].default_value = 0.0
    nt.links.new(y_wavy.outputs["Value"], foot_mask.inputs["Value"])

    final_col = nt.nodes.new("ShaderNodeMix")
    final_col.data_type = "RGBA"
    final_col.inputs["B"].default_value = kit.hex_to_linear("#BA8C68")
    nt.links.new(foot_mask.outputs["Result"], final_col.inputs["Factor"])
    nt.links.new(rim_col.outputs["Result"], final_col.inputs["A"])
    nt.links.new(final_col.outputs["Result"], bsdf.inputs["Base Color"])

    # Satin-glossy glaze (0.25) vs unglazed terracotta foot (0.85)
    r_mix = nt.nodes.new("ShaderNodeMix")
    r_mix.data_type = "FLOAT"
    r_mix.inputs["A"].default_value = 0.25
    r_mix.inputs["B"].default_value = 0.85
    nt.links.new(foot_mask.outputs["Result"], r_mix.inputs["Factor"])
    nt.links.new(r_mix.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.06
    bump.inputs["Distance"].default_value = 0.0010
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_handle_material() -> bpy.types.Material:
    """Warm cream speckled stoneware ear handle matching the glazed body."""
    return kit.make_ceramic_material(
        "Mat_MugHandle",
        glaze_hex="#ECE1D1",
        speckle_hex="#5E4330",
        roughness=0.26,
    )


def make_brew_material() -> bpy.types.Material:
    """Rich glossy dark roasted coffee/tea surface with golden crema ring along rim."""
    mat = bpy.data.materials.new("Mat_WarmBrew")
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

    # Distance from cup center (0.5, 0.5) in LocalArt XY
    dx = nt.nodes.new("ShaderNodeMath")
    dx.operation = "SUBTRACT"
    dx.inputs[1].default_value = 0.5
    nt.links.new(sep.outputs["X"], dx.inputs[0])

    dy = nt.nodes.new("ShaderNodeMath")
    dy.operation = "SUBTRACT"
    dy.inputs[1].default_value = 0.5
    nt.links.new(sep.outputs["Y"], dy.inputs[0])

    dx2 = nt.nodes.new("ShaderNodeMath")
    dx2.operation = "MULTIPLY"
    nt.links.new(dx.outputs["Value"], dx2.inputs[0])
    nt.links.new(dx.outputs["Value"], dx2.inputs[1])

    dy2 = nt.nodes.new("ShaderNodeMath")
    dy2.operation = "MULTIPLY"
    nt.links.new(dy.outputs["Value"], dy2.inputs[0])
    nt.links.new(dy.outputs["Value"], dy2.inputs[1])

    r2 = nt.nodes.new("ShaderNodeMath")
    r2.operation = "ADD"
    nt.links.new(dx2.outputs["Value"], r2.inputs[0])
    nt.links.new(dy2.outputs["Value"], r2.inputs[1])

    # Crema foam ring around perimeter (r2 in 0.14..0.24) + subtle center swirl
    tc = nt.nodes.new("ShaderNodeTexCoord")
    swirl_n = nt.nodes.new("ShaderNodeTexNoise")
    swirl_n.inputs["Scale"].default_value = 26.0
    swirl_n.inputs["Distortion"].default_value = 2.4
    nt.links.new(tc.outputs["Object"], swirl_n.inputs["Vector"])

    crema_ring = nt.nodes.new("ShaderNodeMapRange")
    crema_ring.clamp = True
    crema_ring.inputs["From Min"].default_value = 0.10
    crema_ring.inputs["From Max"].default_value = 0.24
    crema_ring.inputs["To Min"].default_value = 0.12
    crema_ring.inputs["To Max"].default_value = 0.85
    nt.links.new(r2.outputs["Value"], crema_ring.inputs["Value"])

    crema_fac = nt.nodes.new("ShaderNodeMath")
    crema_fac.operation = "MULTIPLY"
    nt.links.new(crema_ring.outputs["Result"], crema_fac.inputs[0])
    nt.links.new(swirl_n.outputs["Fac"], crema_fac.inputs[1])

    col_mix = nt.nodes.new("ShaderNodeMix")
    col_mix.data_type = "RGBA"
    col_mix.inputs["A"].default_value = kit.hex_to_linear("#2E180D")
    col_mix.inputs["B"].default_value = kit.hex_to_linear("#B07645")
    nt.links.new(crema_fac.outputs["Value"], col_mix.inputs["Factor"])
    nt.links.new(col_mix.outputs["Result"], bsdf.inputs["Base Color"])

    # Glossy liquid surface (roughness 0.14..0.32 where foam sits)
    r_mix = nt.nodes.new("ShaderNodeMix")
    r_mix.data_type = "FLOAT"
    r_mix.inputs["A"].default_value = 0.14
    r_mix.inputs["B"].default_value = 0.36
    nt.links.new(crema_fac.outputs["Value"], r_mix.inputs["Factor"])
    nt.links.new(r_mix.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def make_teabag_tag_material() -> bpy.types.Material:
    """Folded warm kraft-cream tea tag with cozy terracotta botanical diamond badge."""
    mat = bpy.data.materials.new("Mat_TeaTag")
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

    # Small central terracotta leaf-emblem band on paper tag
    dx = nt.nodes.new("ShaderNodeMath")
    dx.operation = "SUBTRACT"
    dx.inputs[1].default_value = 0.5
    nt.links.new(sep.outputs["X"], dx.inputs[0])
    ax = nt.nodes.new("ShaderNodeMath")
    ax.operation = "ABSOLUTE"
    nt.links.new(dx.outputs["Value"], ax.inputs[0])

    dy = nt.nodes.new("ShaderNodeMath")
    dy.operation = "SUBTRACT"
    dy.inputs[1].default_value = 0.5
    nt.links.new(sep.outputs["Y"], dy.inputs[0])
    ay = nt.nodes.new("ShaderNodeMath")
    ay.operation = "ABSOLUTE"
    nt.links.new(dy.outputs["Value"], ay.inputs[0])

    diam = nt.nodes.new("ShaderNodeMath")
    diam.operation = "ADD"
    nt.links.new(ax.outputs["Value"], diam.inputs[0])
    nt.links.new(ay.outputs["Value"], diam.inputs[1])

    badge = nt.nodes.new("ShaderNodeMapRange")
    badge.clamp = True
    badge.inputs["From Min"].default_value = 0.24
    badge.inputs["From Max"].default_value = 0.29
    badge.inputs["To Min"].default_value = 1.0
    badge.inputs["To Max"].default_value = 0.0
    nt.links.new(diam.outputs["Value"], badge.inputs["Value"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = kit.hex_to_linear("#F4EBD8")
    mix.inputs["B"].default_value = kit.hex_to_linear("#B8593E")
    nt.links.new(badge.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.86
    return mat


# ==============================================================================
# GEOMETRY BUILDERS
# ==============================================================================


def build_mug_body(mat_mug: bpy.types.Material) -> bpy.types.Object:
    """Lathes a plump, hand-thrown ceramic barrel mug with foot ring & rolled lip."""
    # (radius, z) profile from bottom center -> foot ring -> belly -> flared lip -> inner wall down to brew
    profile = [
        (0.000, 0.003),
        (0.036, 0.003),
        (0.041, 0.000),
        (0.045, 0.000),
        (0.046, 0.006),
        (0.044, 0.012),
        (0.050, 0.028),
        (0.054, 0.054),
        (0.053, 0.084),
        (0.051, 0.104),
        (0.054, 0.114),
        (0.053, 0.118),
        (0.049, 0.118),
        (0.046, 0.114),
        (0.046, 0.092),
    ]
    segs = 28
    bm = bmesh.new()
    c_bot = bm.verts.new((0.0, 0.0, 0.003))
    rings = []
    for rad, zv in profile[1:]:
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            # Tiny organic hand-thrown wobble (~0.4mm)
            wob = 1.0 + 0.006 * math.sin(ang * 3.0 + zv * 24.0)
            ring.append(bm.verts.new((rad * wob * math.cos(ang), rad * wob * math.sin(ang), zv)))
        rings.append(ring)

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((c_bot, rings[0][sn], rings[0][s]))
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new("MugBody")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("MugBody", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_mug)
    kit.set_smooth_by_angle(obj, 54.0)
    kit.stamp_local_art_uv(obj, mode="xz_norm")
    return obj


def build_ear_handle(mat_handle: bpy.types.Material) -> bpy.types.Object:
    """
    Sweeps a sculpted ergonomic stoneware ear handle on the +X side of the mug,
    flaring gently at the clay weld joints and featuring a tactile thumb rest dip!
    """
    n_pts = 16
    n_ring = 10
    pts: list[Vector] = []
    for i in range(n_pts):
        t = i / (n_pts - 1)
        # Smooth organic C-ear curve anchored cleanly inside outer mug wall (never poking into inner brew cavity!)
        ang = math.radians(96.0 - 196.0 * t)
        rx = 0.038 * (1.0 - 0.14 * (t ** 1.4))
        rz = 0.036
        cx = 0.051
        cz = 0.062
        x = cx + rx * math.cos(ang)
        z = cz + rz * math.sin(ang)
        # Slight upward thumb-rest shoulder near t=0.18
        if 0.08 < t < 0.32:
            z += 0.004 * math.sin(((t - 0.08) / 0.24) * math.pi)
        pts.append(Vector((x, 0.0, z)))

    bm = bmesh.new()
    rings = []
    for i, p in enumerate(pts):
        t = i / (n_pts - 1)
        if i == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif i == n_pts - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[i + 1] - pts[i - 1]).normalized()

        # Side is +Y (width of handle strap), normal is in XZ plane (thickness of handle)
        side = Vector((0.0, 1.0, 0.0))
        norm = tang.cross(side).normalized()

        # Flared handmade clay weld at both ends!
        end_flare = 1.0 + 0.38 * (math.exp(-((t / 0.14) ** 2)) + math.exp(-(((1.0 - t) / 0.14) ** 2)))
        w_half = 0.0082 * end_flare   # wider strap along Y
        t_half = 0.0052 * end_flare   # flattened ribbon thickness

        ring = []
        for k in range(n_ring):
            a = 2.0 * math.pi * k / n_ring
            ca, sa = math.cos(a), math.sin(a)
            # Subtle thumb dimple indentation on top-outer surface near t=0.22!
            dimple = 1.0
            if 0.12 < t < 0.32 and sa > 0.2:
                dimple -= 0.24 * math.sin(((t - 0.12) / 0.20) * math.pi) * sa
            off = side * (w_half * ca) + norm * (t_half * sa * dimple)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for i in range(n_pts - 1):
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][kn], rings[i][kn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new("MugEarHandle")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("MugEarHandle", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_handle)
    kit.set_smooth_by_angle(obj, 62.0)
    return obj


def build_brew_surface(mat_brew: bpy.types.Material) -> bpy.types.Object:
    """Slightly concave meniscus coffee/tea disc inside the mug."""
    bm = bmesh.new()
    segs = 24
    c_v = bm.verts.new((0.0, 0.0, BREW_Z - 0.0012))
    r_mid = [
        bm.verts.new((0.025 * math.cos(2.0 * math.pi * s / segs), 0.025 * math.sin(2.0 * math.pi * s / segs), BREW_Z - 0.0008))
        for s in range(segs)
    ]
    r_out = [
        bm.verts.new((0.0472 * math.cos(2.0 * math.pi * s / segs), 0.0472 * math.sin(2.0 * math.pi * s / segs), BREW_Z + 0.0010))
        for s in range(segs)
    ]
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((c_v, r_mid[s], r_mid[sn]))
        bm.faces.new((r_mid[s], r_out[s], r_out[sn], r_mid[sn]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new("MugBrew")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("MugBrew", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_brew)
    kit.set_smooth_by_angle(obj, 55.0)
    kit.stamp_local_art_uv(obj, mode="xy_top")
    return obj


def build_teabag_string_and_tag(
    mat_string: bpy.types.Material,
    mat_tag: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Story detail: Cotton teabag string looping over front-left lip to a hanging folded tea tag!"""
    parts: list[bpy.types.Object] = []

    # String path anchored in brew -> arcs up over front-left lip -> hangs cleanly down mug exterior
    ang = math.radians(-128.0)  # front-left facing camera nicely!
    ca, sa = math.cos(ang), math.sin(ang)
    pts = [
        Vector((ca * 0.024, sa * 0.024, BREW_Z - 0.002)),
        Vector((ca * 0.039, sa * 0.039, 0.109)),
        Vector((ca * 0.049, sa * 0.049, 0.1195)),
        Vector((ca * 0.0555, sa * 0.0555, 0.116)),
        Vector((ca * 0.0575, sa * 0.0575, 0.098)),
        Vector((ca * 0.0585, sa * 0.0585, 0.076)),
        Vector((ca * 0.0580, sa * 0.0580, 0.058)),
    ]

    bm = bmesh.new()
    rings = []
    sides = 6
    rad = 0.0012
    prev_s = Vector((0.0, 0.0, 1.0))
    for i, p in enumerate(pts):
        if i == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[i + 1] - pts[i - 1]).normalized()
        side = prev_s - tang * prev_s.dot(tang)
        if side.length < 1e-4:
            side = tang.cross(Vector((1.0, 0.0, 0.0)))
        side.normalize()
        prev_s = side
        up = tang.cross(side).normalized()
        ring = [
            bm.verts.new(p + (side * math.cos(2.0 * math.pi * k / sides) + up * math.sin(2.0 * math.pi * k / sides)) * rad)
            for k in range(sides)
        ]
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(sides):
            kn = (k + 1) % sides
            bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][kn], rings[i][kn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    smesh = bpy.data.meshes.new("TeabagString")
    bm.to_mesh(smesh)
    bm.free()
    sobj = bpy.data.objects.new("TeabagString", smesh)
    bpy.context.scene.collection.objects.link(sobj)
    sobj.data.materials.append(mat_string)
    kit.set_smooth_by_angle(sobj, 65.0)
    parts.append(sobj)

    # Hanging folded paper tea tag oriented tangentially against outer mug wall!
    tag_pos = Vector((ca * 0.0595, sa * 0.0595, 0.048))
    tag_rot_z = ang + math.pi * 0.5
    kit.add_beveled_box(
        parts,
        "TeaPaperTag",
        center=(tag_pos.x, tag_pos.y, tag_pos.z),
        size=(0.022, 0.0022, 0.024),
        bevel_width=0.0007,
        segments=1,
        mat=mat_tag,
        rotation=(math.radians(5.0), math.radians(-4.0), tag_rot_z),
        local_art_mode="xz_norm",
    )
    return parts


def build() -> None:
    kit.clear_scene()

    mat_mug = make_speckled_mug_material()
    mat_handle = make_handle_material()
    mat_brew = make_brew_material()
    mat_string = kit.make_fabric_material("Mat_CottonString", base_hex="#EFE5D0", weave_scale=120.0, roughness=0.92)
    mat_tag = make_teabag_tag_material()

    parts = [
        build_mug_body(mat_mug),
        build_ear_handle(mat_handle),
        build_brew_surface(mat_brew),
    ] + build_teabag_string_and_tag(mat_string, mat_tag)

    # Join all parts into ONE single-draw-call mesh & align Z_min = 0.000m (centered X/Y around mug barrel!)
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()

    asset = bpy.context.active_object
    asset.name = "SpeckledCeramicMug"
    asset.data.name = "SpeckledCeramicMugMesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    xs = [v.co.x for v in asset.data.vertices]
    ys = [v.co.y for v in asset.data.vertices]
    zs = [v.co.z for v in asset.data.vertices]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)
    for v in asset.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= min_z
    asset.data.update()

    # Clean single BakeUV unwrap
    bake_uv = asset.data.uv_layers.new(name="BakeUV")
    asset.data.uv_layers.active = bake_uv
    bake_uv.active_render = True

    bpy.ops.object.select_all(action="DESELECT")
    asset.select_set(True)
    bpy.context.view_layer.objects.active = asset
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60.0), island_margin=0.006, area_weight=0.0)
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.005)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 2x Supersampled Cycles OptiX ORM Bake (1024 -> 512 BaseColor, 256 ORM & Normal)
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        asset,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=256,
        ao_distance=0.14,
        ao_samples=48,
        warm_ao_floor=(0.74, 0.70, 0.65),
        orm_ao_floor=0.60,
        strip_local_art_uv=True,
    )

    kit.assign_single_orm_material(
        asset,
        asset_id=ASSET_ID,
        img_base=img_base,
        img_orm=img_orm,
        img_norm=img_norm,
        normal_strength=0.48,
    )

    # Export Draco + WebP GLB (Secondary budget <= 65 KB, target ~30-45 KB!)
    chosen_q, size_kb = kit.export_budget_draco_glb(
        asset,
        glb_path=GLB_PATH,
        max_kb=48.0,
        qualities=(84, 78, 72, 66, 60, 52),
    )
    print(f"[{ASSET_ID}] Exported {GLB_PATH} (WebP q={chosen_q}, {size_kb:.1f} KB)")

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[{ASSET_ID}] Saved {BLEND_PATH}")

    rep = validator.validate_blender_object(
        asset,
        tier="secondary",
        cells=(1, 1),
        height_m=0.12,
        mount="surface_top",
        glb_path=GLB_PATH,
    )
    rep.print_summary()
    if not rep.ok:
        raise RuntimeError(f"Validation failed for {ASSET_ID}: {rep.failures}")

    paths = audit.render_audit_views(
        target_objects=[asset],
        render_dir=RENDER_DIR,
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
        closeup_focus=(-0.015, -0.025, 0.085),
    )
    print(f"[{ASSET_ID}] Rendered audit views: {paths}")


if __name__ == "__main__":
    build()
