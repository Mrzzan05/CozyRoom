"""
Cozy Room — Phase 4 Asset P4-5: `plant_pothos_small` (Small Trailing Pothos)
Reproducible Blender 5.3+ builder (v2 — lush rim-hugging bushy dome + smooth
Catmull-Rom trailing vines + rounded cordate heart leaves + deep botanical
emerald-to-golden variegation + craquelure dipped ceramic pot + wooden stake).

Coordinate & Pivot Standard (`surface_top`):
  - Blender Z-up, front facing -Y -> glTF 2.0 (export_yup=True) maps to Y-up, front +Z.
  - Bottom-center pivot at Z_min = 0.000m (glTF y_min = 0.000m).
  - Catalog footprint: 1x1 cell (0.25m x 0.25m), heightMeters = 0.30m.
  - Physical dimensions: ~0.236m W x 0.234m D x 0.285m H -> ModelAssetMesh uniformScale ~1.05.
  - Budget: Secondary (<= 4,000 tris, <= 2 primitives, 1 UV channel, <= 65 KB Draco+WebP).

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() (preserves live Blender MCP).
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

ROOT_DIR = r"E:\game"
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "stylized-pbr-and-baking", "scripts"))
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-asset-pipeline", "scripts"))
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-visual-critique-loop", "scripts"))

import cozy_pbr_kit as kit
import render_turntable_audit as audit
import validate_asset as validator

ASSET_ID = "plant_pothos_small"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

POT_H = 0.122
SOIL_Z = 0.112
SWAY_PIVOT_Z = 0.118

os.makedirs(SRC_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


# ==============================================================================
# MATERIALS (DEEP COZY BOTANICAL + HAND-THROWN CRAQUELURE STONEWARE)
# ==============================================================================


def make_craquelure_pot_material() -> bpy.types.Material:
    """
    Hand-thrown warm cream craquelure stoneware pot with fine iron flecks,
    mineral rim patina, and a rich dipped unglazed terracotta clay foot.
    """
    mat = bpy.data.materials.new("Mat_PothosPot_Craquelure")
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

    # Delicate warm ceramic craquelure web
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 30.0
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    crackle_m = nt.nodes.new("ShaderNodeMapRange")
    crackle_m.clamp = True
    crackle_m.inputs["From Min"].default_value = 0.0
    crackle_m.inputs["From Max"].default_value = 0.045
    crackle_m.inputs["To Min"].default_value = 0.45
    crackle_m.inputs["To Max"].default_value = 0.0
    nt.links.new(vor.outputs["Distance"], crackle_m.inputs["Value"])

    # Fine stoneware iron speckles
    speck_n = nt.nodes.new("ShaderNodeTexNoise")
    speck_n.inputs["Scale"].default_value = 78.0
    speck_n.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], speck_n.inputs["Vector"])

    speck_m = nt.nodes.new("ShaderNodeMapRange")
    speck_m.clamp = True
    speck_m.inputs["From Min"].default_value = 0.68
    speck_m.inputs["From Max"].default_value = 0.74
    speck_m.inputs["To Min"].default_value = 0.0
    speck_m.inputs["To Max"].default_value = 0.72
    nt.links.new(speck_n.outputs["Fac"], speck_m.inputs["Value"])

    # Subtle pottery wheel ribs
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Z"
    wave.inputs["Scale"].default_value = 22.0
    wave.inputs["Distortion"].default_value = 1.2
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    glaze_mix = nt.nodes.new("ShaderNodeMix")
    glaze_mix.data_type = "RGBA"
    glaze_mix.inputs["A"].default_value = kit.hex_to_linear("#E4D6BF")
    glaze_mix.inputs["B"].default_value = kit.hex_to_linear("#AF9374")
    nt.links.new(crackle_m.outputs["Result"], glaze_mix.inputs["Factor"])

    speck_mix = nt.nodes.new("ShaderNodeMix")
    speck_mix.data_type = "RGBA"
    speck_mix.inputs["B"].default_value = kit.hex_to_linear("#5E4330")
    nt.links.new(speck_m.outputs["Result"], speck_mix.inputs["Factor"])
    nt.links.new(glaze_mix.outputs["Result"], speck_mix.inputs["A"])

    # Subtle mineral rim patina near top lip
    rim_m = nt.nodes.new("ShaderNodeMapRange")
    rim_m.clamp = True
    rim_m.inputs["From Min"].default_value = 0.89
    rim_m.inputs["From Max"].default_value = 0.97
    rim_m.inputs["To Min"].default_value = 0.0
    rim_m.inputs["To Max"].default_value = 0.38
    nt.links.new(sep.outputs["Y"], rim_m.inputs["Value"])

    rim_mix = nt.nodes.new("ShaderNodeMix")
    rim_mix.data_type = "RGBA"
    rim_mix.inputs["B"].default_value = kit.hex_to_linear("#BD9E7D")
    nt.links.new(rim_m.outputs["Result"], rim_mix.inputs["Factor"])
    nt.links.new(speck_mix.outputs["Result"], rim_mix.inputs["A"])

    # Organic wavy dipped terracotta clay foot (bottom ~27% of pot)
    drip_n = nt.nodes.new("ShaderNodeTexNoise")
    drip_n.inputs["Scale"].default_value = 11.0
    drip_n.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], drip_n.inputs["Vector"])

    drip_off = nt.nodes.new("ShaderNodeMapRange")
    drip_off.inputs["From Min"].default_value = 0.0
    drip_off.inputs["From Max"].default_value = 1.0
    drip_off.inputs["To Min"].default_value = -0.025
    drip_off.inputs["To Max"].default_value = 0.025
    nt.links.new(drip_n.outputs["Fac"], drip_off.inputs["Value"])

    y_wavy = nt.nodes.new("ShaderNodeMath")
    y_wavy.operation = "ADD"
    nt.links.new(sep.outputs["Y"], y_wavy.inputs[0])
    nt.links.new(drip_off.outputs["Result"], y_wavy.inputs[1])

    foot_mask = nt.nodes.new("ShaderNodeMapRange")
    foot_mask.clamp = True
    foot_mask.inputs["From Min"].default_value = 0.255
    foot_mask.inputs["From Max"].default_value = 0.288
    foot_mask.inputs["To Min"].default_value = 1.0
    foot_mask.inputs["To Max"].default_value = 0.0
    nt.links.new(y_wavy.outputs["Value"], foot_mask.inputs["Value"])

    clay_ramp = nt.nodes.new("ShaderNodeValToRGB")
    clay_ramp.color_ramp.elements[0].position = 0.2
    clay_ramp.color_ramp.elements[0].color = kit.hex_to_linear("#965035")
    clay_ramp.color_ramp.elements[1].position = 0.85
    clay_ramp.color_ramp.elements[1].color = kit.hex_to_linear("#BA6E4D")
    nt.links.new(speck_n.outputs["Fac"], clay_ramp.inputs["Fac"])

    final_col = nt.nodes.new("ShaderNodeMix")
    final_col.data_type = "RGBA"
    nt.links.new(foot_mask.outputs["Result"], final_col.inputs["Factor"])
    nt.links.new(rim_mix.outputs["Result"], final_col.inputs["A"])
    nt.links.new(clay_ramp.outputs["Color"], final_col.inputs["B"])
    nt.links.new(final_col.outputs["Result"], bsdf.inputs["Base Color"])

    r_mix = nt.nodes.new("ShaderNodeMix")
    r_mix.data_type = "FLOAT"
    r_mix.inputs["A"].default_value = 0.28
    r_mix.inputs["B"].default_value = 0.85
    nt.links.new(foot_mask.outputs["Result"], r_mix.inputs["Factor"])
    nt.links.new(r_mix.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    b_mix = nt.nodes.new("ShaderNodeMath")
    b_mix.operation = "ADD"
    nt.links.new(wave.outputs["Fac"], b_mix.inputs[0])
    nt.links.new(crackle_m.outputs["Result"], b_mix.inputs[1])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.0011
    nt.links.new(b_mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_soil_material() -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_PottingSoil")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 50.0
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = kit.hex_to_linear("#261911")
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = kit.hex_to_linear("#483324")
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.94

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = 0.0025
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_marker_wood_material() -> bpy.types.Material:
    """Miniature hand-labeled birch plant stake with dark burned-ink stripe markings."""
    mat = bpy.data.materials.new("Mat_PlantMarkerBirch")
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

    ink = nt.nodes.new("ShaderNodeMath")
    ink.operation = "MULTIPLY"
    nt.links.new(_band(sep.outputs["X"], 0.22, 0.78), ink.inputs[0])
    nt.links.new(_band(sep.outputs["Y"], 0.68, 0.80), ink.inputs[1])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = kit.hex_to_linear("#CBA474")
    mix.inputs["B"].default_value = kit.hex_to_linear("#3C2617")
    nt.links.new(ink.outputs["Value"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.68
    return mat


def make_pothos_leaf_material() -> bpy.types.Material:
    """
    Rich stylized-realism Golden Pothos shader driven by vertex color `LeafVar`:
      R = midrib & lateral vein mask
      G = sunlit tip / margin gradient
      B = golden-chartreuse marbling variegation mask
      A = leaf youth (0 = deep rich emerald-sage, 1 = fresh bright lime shoot)
    """
    mat = bpy.data.materials.new("Mat_PothosLeaves")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "LeafVar"
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(vc.outputs["Color"], sep.inputs["Color"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    n_var = nt.nodes.new("ShaderNodeTexNoise")
    n_var.inputs["Scale"].default_value = 24.0
    n_var.inputs["Detail"].default_value = 4.0
    n_var.inputs["Distortion"].default_value = 0.85
    nt.links.new(tc.outputs["Object"], n_var.inputs["Vector"])

    var_thr = nt.nodes.new("ShaderNodeMapRange")
    var_thr.clamp = True
    var_thr.inputs["From Min"].default_value = 0.56
    var_thr.inputs["From Max"].default_value = 0.72
    var_thr.inputs["To Min"].default_value = 0.0
    var_thr.inputs["To Max"].default_value = 0.90
    nt.links.new(n_var.outputs["Fac"], var_thr.inputs["Value"])

    var_fac = nt.nodes.new("ShaderNodeMath")
    var_fac.operation = "MULTIPLY"
    nt.links.new(var_thr.outputs["Result"], var_fac.inputs[0])
    nt.links.new(sep.outputs["Blue"], var_fac.inputs[1])

    # Deep lush emerald-botanical base -> sunlit warm sage-olive outer margin
    base_mix = nt.nodes.new("ShaderNodeMix")
    base_mix.data_type = "RGBA"
    base_mix.inputs["A"].default_value = kit.hex_to_linear("#224B2C")
    base_mix.inputs["B"].default_value = kit.hex_to_linear("#43763F")
    nt.links.new(sep.outputs["Green"], base_mix.inputs["Factor"])

    # Younger crown leaves shift brighter chartreuse-olive
    youth_mix = nt.nodes.new("ShaderNodeMix")
    youth_mix.data_type = "RGBA"
    youth_mix.inputs["B"].default_value = kit.hex_to_linear("#649744")
    nt.links.new(vc.outputs["Alpha"], youth_mix.inputs["Factor"])
    nt.links.new(base_mix.outputs["Result"], youth_mix.inputs["A"])

    # Golden pothos marbled variegation splashes!
    gold_mix = nt.nodes.new("ShaderNodeMix")
    gold_mix.data_type = "RGBA"
    gold_mix.inputs["B"].default_value = kit.hex_to_linear("#B9C95A")
    nt.links.new(var_fac.outputs["Value"], gold_mix.inputs["Factor"])
    nt.links.new(youth_mix.outputs["Result"], gold_mix.inputs["A"])

    # Crisp pale yellow-green central midrib
    vein_mix = nt.nodes.new("ShaderNodeMix")
    vein_mix.data_type = "RGBA"
    vein_mix.inputs["B"].default_value = kit.hex_to_linear("#769F4E")
    nt.links.new(sep.outputs["Red"], vein_mix.inputs["Factor"])
    nt.links.new(gold_mix.outputs["Result"], vein_mix.inputs["A"])
    nt.links.new(vein_mix.outputs["Result"], bsdf.inputs["Base Color"])

    # Natural waxy-satin pothos leaf roughness (0.42 - 0.54)
    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["To Min"].default_value = 0.42
    r_map.inputs["To Max"].default_value = 0.54
    nt.links.new(n_var.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.16
    bump.inputs["Distance"].default_value = 0.0014
    nt.links.new(sep.outputs["Red"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_stem_material() -> bpy.types.Material:
    return kit.make_foliage_material(
        "Mat_PothosStems",
        deep_hex="#264D28",
        tip_hex="#417039",
        roughness=0.52,
    )


# ==============================================================================
# GEOMETRY BUILDERS
# ==============================================================================


def _catmull_rom(pts: list[Vector], sub_steps: int = 3) -> list[Vector]:
    """Smoothly subdivides a 3D polyline via centripetal Catmull-Rom interpolation."""
    if len(pts) < 3:
        return list(pts)
    padded = [pts[0] + (pts[0] - pts[1])] + list(pts) + [pts[-1] + (pts[-1] - pts[-2])]
    out: list[Vector] = []
    for i in range(1, len(padded) - 2):
        p0, p1, p2, p3 = padded[i - 1], padded[i], padded[i + 1], padded[i + 2]
        for s in range(sub_steps):
            t = s / sub_steps
            t2 = t * t
            t3 = t2 * t
            val = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(val)
    out.append(pts[-1].copy())
    return out


def build_ceramic_pot(mat_pot: bpy.types.Material) -> bpy.types.Object:
    """Lathes a hand-thrown organic bulbous ceramic pot with rolled lip & foot ring."""
    profile = [
        (0.000, 0.000),
        (0.049, 0.000),
        (0.052, 0.005),
        (0.050, 0.011),
        (0.062, 0.028),
        (0.072, 0.055),
        (0.074, 0.082),
        (0.070, 0.104),
        (0.075, 0.114),
        (0.076, 0.120),
        (0.071, 0.123),
        (0.065, 0.120),
        (0.063, 0.098),
    ]
    segs = 20
    bm = bmesh.new()
    rings = []
    center_bot = bm.verts.new((0.0, 0.0, 0.0))

    for rad, z_val in profile[1:]:
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            wob = 1.0 + 0.007 * math.sin(ang * 3.0 + z_val * 22.0)
            ring.append(bm.verts.new((rad * wob * math.cos(ang), rad * wob * math.sin(ang), z_val)))
        rings.append(ring)

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_bot, rings[0][sn], rings[0][s]))
    for r_idx in range(len(rings) - 1):
        r0, r1 = rings[r_idx], rings[r_idx + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new("PothosCeramicPot")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("PothosCeramicPot", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_pot)
    kit.set_smooth_by_angle(obj, 52.0)
    kit.stamp_local_art_uv(obj, mode="xz_norm")
    return obj


def build_soil_and_pebbles(
    mat_soil: bpy.types.Material,
    mat_pebble: bpy.types.Material,
    mat_marker: bpy.types.Material,
) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []

    bm = bmesh.new()
    segs = 16
    rings_r = [0.025, 0.048, 0.064]
    rings_z = [SOIL_Z + 0.007, SOIL_Z + 0.003, SOIL_Z - 0.003]
    c_v = bm.verts.new((0.0, 0.0, SOIL_Z + 0.009))
    rng = random.Random(4501)
    r_list = []
    for rad, zv in zip(rings_r, rings_z):
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            jz = rng.uniform(-0.0018, 0.0018) if rad < 0.06 else 0.0
            ring.append(bm.verts.new((rad * math.cos(ang), rad * math.sin(ang), zv + jz)))
        r_list.append(ring)

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((c_v, r_list[0][s], r_list[0][sn]))
    for i in range(len(r_list) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r_list[i][s], r_list[i + 1][s], r_list[i + 1][sn], r_list[i][sn]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    soil_mesh = bpy.data.meshes.new("PottingSoil")
    bm.to_mesh(soil_mesh)
    bm.free()
    soil_obj = bpy.data.objects.new("PottingSoil", soil_mesh)
    bpy.context.scene.collection.objects.link(soil_obj)
    soil_obj.data.materials.append(mat_soil)
    kit.set_smooth_by_angle(soil_obj, 55.0)
    parts.append(soil_obj)

    peb_coords = [
        (-0.036, -0.022, SOIL_Z + 0.005, (0.009, 0.007, 0.005)),
        (0.030, -0.032, SOIL_Z + 0.004, (0.008, 0.006, 0.004)),
        (0.039, 0.018, SOIL_Z + 0.004, (0.007, 0.006, 0.004)),
    ]
    for idx, (px, py, pz, sc) in enumerate(peb_coords):
        bmp = bmesh.new()
        bmesh.ops.create_icosphere(bmp, subdivisions=1, radius=1.0)
        for v in bmp.verts:
            v.co.x *= sc[0]
            v.co.y *= sc[1]
            v.co.z *= sc[2]
        bmesh.ops.recalc_face_normals(bmp, faces=list(bmp.faces))
        pm = bpy.data.meshes.new(f"SoilPebble_{idx}")
        bmp.to_mesh(pm)
        bmp.free()
        po = bpy.data.objects.new(f"SoilPebble_{idx}", pm)
        bpy.context.scene.collection.objects.link(po)
        po.location = Vector((px, py, pz))
        po.data.materials.append(mat_pebble)
        kit.set_smooth_by_angle(po, 65.0)
        parts.append(po)

    # Story Detail: Miniature chamfered birch wooden plant marker stick tucked cleanly in right pocket (zero leaf clip!)
    kit.add_beveled_box(
        parts,
        "PlantMarkerStick",
        center=(0.043, -0.004, SOIL_Z + 0.035),
        size=(0.015, 0.0032, 0.072),
        bevel_width=0.0009,
        segments=1,
        mat=mat_marker,
        rotation=(math.radians(-4.0), math.radians(17.0), math.radians(-18.0)),
        local_art_mode="xz_norm",
    )
    return parts


def build_curved_tube(
    name: str,
    pts: list[Vector],
    r_start: float,
    r_end: float,
    sides: int,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    bm = bmesh.new()
    rings = []
    n = len(pts)
    prev_side = Vector((1.0, 0.0, 0.0))

    for i, p in enumerate(pts):
        t = i / max(1, n - 1)
        rad = r_start * (1.0 - t) + r_end * t
        if i == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[i + 1] - pts[i - 1]).normalized()

        side = prev_side - tang * prev_side.dot(tang)
        if side.length < 1e-4:
            ref = Vector((0.0, 0.0, 1.0)) if abs(tang.z) < 0.85 else Vector((1.0, 0.0, 0.0))
            side = tang.cross(ref)
        side.normalize()
        prev_side = side
        up = tang.cross(side).normalized()

        ring = []
        for s in range(sides):
            ang = 2.0 * math.pi * s / sides
            off = (side * math.cos(ang) + up * math.sin(ang)) * rad
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for i in range(n - 1):
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    kit.set_smooth_by_angle(obj, 65.0)
    return obj


def build_heart_pothos_leaf(
    name: str,
    length: float,
    width: float,
    arch_drop: float,
    cup_depth: float,
    twist_rad: float,
    variegation: float,
    youth: float,
    mat: bpy.types.Material,
    matrix: Matrix,
) -> bpy.types.Object:
    """
    Sculpts a smooth, plump, rounded 2-sided cordate (heart-shaped) pothos leaf
    with knife-thin stitched outer margin (zero chunky edge-wall bloat -> ~64 tris
    with silky 7-station rounded heart silhouette!).
    """
    s_steps = [0.0, 0.14, 0.34, 0.58, 0.80, 1.0]
    u_steps = [0.0, 0.52, 1.0]
    n_s = len(s_steps)
    n_u = len(u_steps)

    def _heart_xy(side: int, s: float, u: float) -> tuple[float, float]:
        if s >= 0.999:
            return 0.0, length
        # Smooth, wide, rounded heart-leaf silhouette (full basal lobes + graceful pointed drip tip)
        if s < 0.16:
            t_b = s / 0.16
            w_out = width * 0.5 * (0.48 + 0.48 * math.sin(t_b * math.pi * 0.5))
            # Pronounced rounded cordate heart lobes dipping behind sinus at u ~ 0.6
            lobe_dip = -length * 0.16 * math.sin(u * math.pi * 0.92) * ((1.0 - t_b) ** 1.2)
            x = side * w_out * (u ** 0.85)
            y = length * s + lobe_dip
            return x, y
        # Smooth rounded bell-to-tip taper
        env = math.sin(((s - 0.04) / 0.96) * math.pi) ** 0.62
        env *= 1.10 - 0.28 * s
        w_out = width * 0.5 * max(0.0, env)
        x = side * w_out * (u ** 0.92)
        y = length * s - length * 0.03 * (1.0 - s) * math.sin(u * math.pi)
        return x, y

    sheet = bmesh.new()
    v_grid: dict[tuple[int, int, int], tuple[bmesh.types.BMVert, float, float]] = {}

    for i_s, s in enumerate(s_steps):
        x, y = _heart_xy(0, s, 0.0)
        v = sheet.verts.new((x, y, 0.0))
        v_grid[(0, i_s, 0)] = (v, s, 0.0)

    for side in (-1, +1):
        for i_s in range(n_s - 1):
            s = s_steps[i_s]
            for i_u in range(1, n_u):
                u = u_steps[i_u]
                x, y = _heart_xy(side, s, u)
                v = sheet.verts.new((x, y, 0.0))
                v_grid[(side, i_s, i_u)] = (v, s, u)

    def _gv(side: int, i_s: int, i_u: int) -> bmesh.types.BMVert:
        if i_s == n_s - 1:
            return v_grid[(0, n_s - 1, 0)][0]
        if i_u == 0:
            return v_grid[(0, i_s, 0)][0]
        return v_grid[(side, i_s, i_u)][0]

    for side in (-1, +1):
        for i_s in range(n_s - 1):
            for i_u in range(n_u - 1):
                if i_s == n_s - 2:
                    v00 = _gv(side, i_s, i_u)
                    v01 = _gv(side, i_s, i_u + 1)
                    vt = _gv(side, n_s - 1, 0)
                    sheet.faces.new((v00, v01, vt) if side > 0 else (v00, vt, v01))
                else:
                    v00 = _gv(side, i_s, i_u)
                    v01 = _gv(side, i_s, i_u + 1)
                    v11 = _gv(side, i_s + 1, i_u + 1)
                    v10 = _gv(side, i_s + 1, i_u)
                    sheet.faces.new((v00, v01, v11, v10) if side > 0 else (v00, v10, v11, v01))

    v_meta: dict[bmesh.types.BMVert, tuple[float, float, float, float, bool]] = {}
    for (_side, _is, _iu), (v, s, u) in v_grid.items():
        x, y, _ = v.co
        z_arch = length * (0.09 * math.sin(s * math.pi * 0.88) - arch_drop * (s ** 1.85))
        z_cup = length * cup_depth * (0.95 * u - 0.65 * (u ** 2.1)) * (1.0 - 0.50 * s)
        z = z_arch + z_cup

        ang_tw = twist_rad * s
        ct, st = math.cos(ang_tw), math.sin(ang_tw)
        v.co = Vector((x * ct - z * st, y, x * st + z * ct))

        midrib = max(0.0, 1.0 - u / 0.36) * (1.0 - 0.32 * s)
        tip_grad = min(1.0, 0.42 * s + 0.58 * u)
        is_margin = (u >= 0.99) or (s >= 0.99) or (s <= 0.001 and u > 0.01)
        v_meta[v] = (midrib, tip_grad, variegation, youth, is_margin)

    bmesh.ops.recalc_face_normals(sheet, faces=list(sheet.faces))
    sheet.normal_update()

    # Build thin fleshy 2-sided blade where outer margin stitches cleanly (ZERO heavy rim quads!)
    solid = bmesh.new()
    vc_layer = solid.loops.layers.color.new("LeafVar")
    top_map: dict[bmesh.types.BMVert, tuple[bmesh.types.BMVert, tuple[float, float, float, float]]] = {}
    bot_map: dict[bmesh.types.BMVert, tuple[bmesh.types.BMVert, tuple[float, float, float, float]]] = {}

    for v in sheet.verts:
        midrib, tip_grad, var_s, youth_s, is_margin = v_meta[v]
        n = v.normal.normalized()
        if n.length < 1e-5:
            n = Vector((0.0, 0.0, 1.0))
        half_t = 0.00055 if is_margin else (0.0012 + 0.0007 * midrib)
        vt = solid.verts.new(v.co + n * half_t)
        vb = solid.verts.new(v.co - n * half_t)
        top_map[v] = (vt, (midrib, tip_grad, var_s, youth_s))
        bot_map[v] = (vb, (midrib * 1.1, tip_grad * 0.72, var_s * 0.50, youth_s))

    for f in sheet.faces:
        ft = solid.faces.new([top_map[v][0] for v in f.verts])
        fb = solid.faces.new([bot_map[v][0] for v in reversed(f.verts)])
        for lp, v in zip(ft.loops, f.verts):
            lp[vc_layer] = top_map[v][1]
        for lp, v in zip(fb.loops, reversed(f.verts)):
            lp[vc_layer] = bot_map[v][1]

    sheet.free()
    bmesh.ops.recalc_face_normals(solid, faces=list(solid.faces))

    mesh = bpy.data.meshes.new(name)
    solid.to_mesh(mesh)
    solid.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.matrix_world = matrix
    obj.data.materials.append(mat)
    kit.set_smooth_by_angle(obj, 72.0)
    return obj


def _leaf_matrix(pos: Vector, dir_vec: Vector, roll_rad: float = 0.0) -> Matrix:
    fwd = dir_vec.normalized()
    world_up = Vector((0.0, 0.0, 1.0))
    if abs(fwd.dot(world_up)) > 0.94:
        world_up = Vector((0.0, -1.0, 0.0))
    right = fwd.cross(world_up).normalized()
    up = right.cross(fwd).normalized()
    cr, sr = math.cos(roll_rad), math.sin(roll_rad)
    right_r = right * cr + up * sr
    up_r = -right * sr + up * cr
    return Matrix((
        (right_r.x, fwd.x, up_r.x, pos.x),
        (right_r.y, fwd.y, up_r.y, pos.y),
        (right_r.z, fwd.z, up_r.z, pos.z),
        (0.0,       0.0,   0.0,    1.0),
    ))


def build_pothos_foliage(
    mat_leaf: bpy.types.Material,
    mat_stem: bpy.types.Material,
) -> list[bpy.types.Object]:
    """
    Lush, natural bushy pothos:
      - Tier 1 (Rim-hugging collar): 9 broad heart leaves draping snugly right over the pot rim (ZERO bare celery-stalk gap!)
      - Tier 2 (Mid-dome crown): 7 layered arching leaves building a plump natural botanical mound
      - Tier 3 (High hero shoots): 3 graceful rising inner shoots peaking at Z ~ 0.285m
      - 3 smooth Catmull-Rom cascading trailing vines draping down the pot sides with 11 alternating heart leaves!
    """
    parts: list[bpy.types.Object] = []
    rng = random.Random(4509)

    crown_specs = [
        # --- Tier 1: Low rim-hugging lush collar (Z = 0.132..0.168m) — hides bare stems! ---
        # (az_deg, reach, tip_z, len, wid, pitch_deg, roll_deg, var, youth)
        (-115, 0.056, 0.156, 0.068, 0.058, -14, -14, 0.78, 0.08),
        (-72,  0.058, 0.148, 0.070, 0.060, -18,  16, 0.85, 0.10),
        (-28,  0.060, 0.154, 0.068, 0.058, -12, -18, 0.70, 0.06),
        ( 22,  0.058, 0.150, 0.066, 0.056, -16,  14, 0.82, 0.12),
        ( 68,  0.058, 0.158, 0.068, 0.058, -10, -12, 0.65, 0.08),
        (118,  0.056, 0.148, 0.070, 0.059, -18,  18, 0.88, 0.10),
        (168,  0.058, 0.156, 0.068, 0.058, -14, -15, 0.74, 0.08),
        (215,  0.056, 0.152, 0.066, 0.056, -16,  12, 0.80, 0.12),

        # --- Tier 2: Mid-dome lush bushy canopy (Z = 0.185..0.222m) ---
        (-92,  0.044, 0.208, 0.066, 0.056,   8,  12, 0.86, 0.22),
        (-36,  0.048, 0.196, 0.068, 0.057,   4, -14, 0.75, 0.20),
        ( 18,  0.046, 0.212, 0.065, 0.055,  10,  16, 0.88, 0.28),
        ( 82,  0.044, 0.202, 0.066, 0.056,   6, -16, 0.72, 0.18),
        (146,  0.048, 0.210, 0.064, 0.054,   8,  14, 0.84, 0.24),
        (208,  0.044, 0.198, 0.064, 0.054,   4, -10, 0.78, 0.26),

        # --- Tier 3: Rising fresh upper shoots (soft crown peak at Z ~ 0.285m) ---
        (-138, 0.022, 0.246, 0.058, 0.049,  32,  14, 0.88, 0.58),
        (-12,  0.024, 0.256, 0.056, 0.047,  38, -16, 0.92, 0.72),
        (108,  0.020, 0.250, 0.058, 0.048,  34,  18, 0.82, 0.64),
    ]

    for idx, (az_d, reach, tip_z, l_len, l_w, pitch_d, roll_d, var_s, youth_s) in enumerate(crown_specs):
        az = math.radians(az_d)
        ca, sa = math.cos(az), math.sin(az)

        p0 = Vector((ca * 0.014, sa * 0.014, SOIL_Z + 0.002))
        p1 = Vector((ca * reach * 0.45, sa * reach * 0.45, SOIL_Z + (tip_z - SOIL_Z) * 0.65))
        p2 = Vector((ca * reach, sa * reach, tip_z))
        smooth_stem = _catmull_rom([p0, p1, p2], sub_steps=2)
        parts.append(build_curved_tube(f"CrownStem_{idx}", smooth_stem, 0.0026, 0.0018, 4, mat_stem))

        pitch = math.radians(pitch_d)
        dir_v = Vector((ca * math.cos(pitch), sa * math.cos(pitch), math.sin(pitch)))
        mat_l = _leaf_matrix(p2, dir_v, math.radians(roll_d))
        parts.append(
            build_heart_pothos_leaf(
                f"CrownLeaf_{idx}",
                length=l_len,
                width=l_w,
                arch_drop=0.22 + rng.uniform(-0.04, 0.05),
                cup_depth=0.14,
                twist_rad=rng.uniform(-0.14, 0.14),
                variegation=var_s,
                youth=youth_s,
                mat=mat_leaf,
                matrix=mat_l,
            )
        )

    # 2. Three Silky Catmull-Rom Cascading Trailing Vines hugging the pot contour gracefully!
    vines = [
        {
            "name": "VineFrontRight",
            "ctrl": [
                Vector((0.022, -0.016, SOIL_Z + 0.003)),
                Vector((0.056, -0.046, 0.136)),
                Vector((0.074, -0.064, 0.114)),
                Vector((0.078, -0.070, 0.076)),
                Vector((0.072, -0.074, 0.038)),
            ],
            "leaves": [
                # (t_along_vine, len, wid, pitch_deg, roll_deg, var, youth, lat_side)
                (0.32, 0.058, 0.050, -34,  18, 0.82, 0.14,  1),
                (0.56, 0.056, 0.048, -48, -22, 0.90, 0.18, -1),
                (0.78, 0.050, 0.043, -52,  20, 0.78, 0.34,  1),
                (0.98, 0.042, 0.036, -36, -10, 0.92, 0.65,  0),
            ],
        },
        {
            "name": "VineFrontLeft",
            "ctrl": [
                Vector((-0.020, -0.022, SOIL_Z + 0.003)),
                Vector((-0.054, -0.046, 0.134)),
                Vector((-0.074, -0.062, 0.110)),
                Vector((-0.076, -0.068, 0.074)),
                Vector((-0.068, -0.072, 0.048)),
            ],
            "leaves": [
                (0.34, 0.056, 0.048, -32, -18, 0.76, 0.16, -1),
                (0.60, 0.054, 0.046, -46,  22, 0.86, 0.22,  1),
                (0.82, 0.048, 0.041, -48, -18, 0.74, 0.40, -1),
                (0.99, 0.040, 0.034, -34,  10, 0.88, 0.62,  0),
            ],
        },
        {
            "name": "VineBackSide",
            "ctrl": [
                Vector((0.016,  0.024, SOIL_Z + 0.003)),
                Vector((0.046,  0.056, 0.135)),
                Vector((0.062,  0.074, 0.112)),
                Vector((0.064,  0.078, 0.076)),
                Vector((0.056,  0.080, 0.048)),
            ],
            "leaves": [
                (0.36, 0.056, 0.048, -34,  20, 0.74, 0.14,  1),
                (0.68, 0.052, 0.044, -48, -22, 0.84, 0.26, -1),
                (0.98, 0.042, 0.036, -36,  12, 0.88, 0.56,  0),
            ],
        },
    ]

    for vine in vines:
        smooth_pts = _catmull_rom(vine["ctrl"], sub_steps=2)
        parts.append(build_curved_tube(vine["name"], smooth_pts, 0.0030, 0.0016, 4, mat_stem))

        n_sm = len(smooth_pts) - 1
        for l_idx, (t_v, l_len, l_w, pitch_d, roll_d, var_s, youth_s, lat_side) in enumerate(vine["leaves"]):
            f_i = t_v * n_sm
            i0 = min(n_sm, int(math.floor(f_i)))
            i1 = min(n_sm, i0 + 1)
            frac = f_i - i0
            anchor = smooth_pts[i0].lerp(smooth_pts[i1], frac)

            rad_xy = Vector((anchor.x, anchor.y, 0.0)).normalized()
            tang_xy = Vector((-rad_xy.y, rad_xy.x, 0.0))
            out_dir = (rad_xy * 0.85 + tang_xy * (0.48 * lat_side)).normalized()

            pitch = math.radians(pitch_d)
            dir_v = Vector((out_dir.x * math.cos(pitch), out_dir.y * math.cos(pitch), math.sin(pitch)))
            leaf_pos = anchor + out_dir * 0.006 + Vector((0.0, 0.0, 0.003))
            parts.append(build_curved_tube(f"{vine['name']}_Pet_{l_idx}", [anchor, leaf_pos], 0.0017, 0.0013, 4, mat_stem))

            mat_l = _leaf_matrix(leaf_pos, dir_v, math.radians(roll_d))
            parts.append(
                build_heart_pothos_leaf(
                    f"{vine['name']}_Leaf_{l_idx}",
                    length=l_len,
                    width=l_w,
                    arch_drop=0.20,
                    cup_depth=0.14,
                    twist_rad=lat_side * 0.14,
                    variegation=var_s,
                    youth=youth_s,
                    mat=mat_leaf,
                    matrix=mat_l,
                )
            )

    return parts


def _join_with_group(objs: list[bpy.types.Object], name: str, group_name: str) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vg = joined.vertex_groups.new(name=group_name)
    vg.add([v.index for v in joined.data.vertices], 1.0, "REPLACE")
    return joined


def build() -> None:
    kit.clear_scene()

    mat_pot = make_craquelure_pot_material()
    mat_soil = make_soil_material()
    mat_pebble = kit.make_ceramic_material(
        "Mat_SoilPebbles", glaze_hex="#C2B49A", speckle_hex="#6D5E4E", roughness=0.72
    )
    mat_marker = make_marker_wood_material()
    mat_leaf = make_pothos_leaf_material()
    mat_stem = make_stem_material()

    pot_parts = [build_ceramic_pot(mat_pot)] + build_soil_and_pebbles(mat_soil, mat_pebble, mat_marker)
    foliage_parts = build_pothos_foliage(mat_leaf, mat_stem)

    pot_pre = _join_with_group(pot_parts, "PothosPot_Pre", "GRP_POT")
    fol_pre = _join_with_group(foliage_parts, "PothosFoliage_Pre", "GRP_FOLIAGE")

    bpy.ops.object.select_all(action="DESELECT")
    pot_pre.select_set(True)
    fol_pre.select_set(True)
    bpy.context.view_layer.objects.active = pot_pre
    bpy.ops.object.join()
    master = bpy.context.active_object
    master.name = "PothosMaster"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Ground Z_min == 0.000m and ensure comfortable 1x1 cell fit (<= 0.238m W/D, <= 0.300m H)
    zs = [v.co.z for v in master.data.vertices]
    min_z = min(zs)
    for v in master.data.vertices:
        v.co.z -= min_z
    xs = [v.co.x for v in master.data.vertices]
    ys = [v.co.y for v in master.data.vertices]
    zs = [v.co.z for v in master.data.vertices]
    cur_w = max(xs) - min(xs)
    cur_d = max(ys) - min(ys)
    cur_h = max(zs) - min(zs)
    scale_fix = min(1.0, 0.236 / max(cur_w, 1e-4), 0.236 / max(cur_d, 1e-4), 0.300 / max(cur_h, 1e-4))
    if scale_fix < 0.999:
        for v in master.data.vertices:
            v.co *= scale_fix
    master.data.update()

    # Clean single BakeUV unwrap
    bake_uv = master.data.uv_layers.new(name="BakeUV")
    master.data.uv_layers.active = bake_uv
    bake_uv.active_render = True

    bpy.ops.object.select_all(action="DESELECT")
    master.select_set(True)
    bpy.context.view_layer.objects.active = master
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(64.0), island_margin=0.006, area_weight=0.0)
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.005)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 2x Supersampled Cycles OptiX ORM Bake
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        master,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=256,
        ao_distance=0.16,
        ao_samples=48,
        warm_ao_floor=(0.70, 0.65, 0.60),
        orm_ao_floor=0.58,
        strip_local_art_uv=True,
    )

    for ca in list(master.data.color_attributes):
        master.data.color_attributes.remove(ca)

    kit.assign_single_orm_material(
        master,
        asset_id=ASSET_ID,
        img_base=img_base,
        img_orm=img_orm,
        img_norm=img_norm,
        normal_strength=0.50,
    )

    # Split cleanly into `PothosPot` + `PothosFoliage` (sharing 1 single ORM material -> 2 primitives!)
    bpy.ops.object.select_all(action="DESELECT")
    master.select_set(True)
    bpy.context.view_layer.objects.active = master
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="DESELECT")
    fol_vg = master.vertex_groups.get("GRP_FOLIAGE")
    master.vertex_groups.active_index = fol_vg.index
    bpy.ops.object.vertex_group_select()
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")

    pot_obj = master
    fol_obj = next(o for o in bpy.context.selected_objects if o != pot_obj)
    pot_obj.name = "PothosPot"
    pot_obj.data.name = "PothosPotMesh"
    fol_obj.name = "PothosFoliage"
    fol_obj.data.name = "PothosFoliageMesh"

    pot_obj.vertex_groups.clear()
    fol_obj.vertex_groups.clear()

    pivot_z = SWAY_PIVOT_Z * scale_fix
    for v in fol_obj.data.vertices:
        v.co.z -= pivot_z
    fol_obj.location = Vector((0.0, 0.0, pivot_z))
    fol_obj.data.update()

    pot_tris = sum(len(p.vertices) - 2 for p in pot_obj.data.polygons)
    fol_tris = sum(len(p.vertices) - 2 for p in fol_obj.data.polygons)
    print(f"[{ASSET_ID}] Triangles: pot={pot_tris}, foliage={fol_tris}, total={pot_tris + fol_tris}")

    # Export under strict Secondary 65 KB cap!
    chosen_q, size_kb = kit.export_budget_draco_glb(
        [pot_obj, fol_obj],
        glb_path=GLB_PATH,
        max_kb=62.0,
        qualities=(78, 72, 66, 60, 54, 48, 42, 36),
    )
    print(f"[{ASSET_ID}] Exported {GLB_PATH} (WebP q={chosen_q}, {size_kb:.1f} KB)")

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[{ASSET_ID}] Saved {BLEND_PATH}")

    rep = validator.validate_glb_file(
        GLB_PATH,
        tier="secondary",
        cells=(1, 1),
        height_m=0.30,
        mount="surface_top",
    )
    rep.print_summary()
    if not rep.ok:
        raise RuntimeError(f"Validation failed for {ASSET_ID}: {rep.failures}")

    paths = audit.render_audit_views(
        target_objects=[pot_obj, fol_obj],
        render_dir=RENDER_DIR,
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
        closeup_focus=(0.0, -0.055, 0.13),
    )
    print(f"[{ASSET_ID}] Rendered audit views: {paths}")


if __name__ == "__main__":
    build()
