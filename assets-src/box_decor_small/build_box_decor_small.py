"""
Cozy Room — Phase 4 P4-7a: `box_decor_small` (Small Keepsake Moving Box)
Secondary Tier Asset:
  - Footprint: 2x2 cells (0.50m x 0.50m x 0.40m), mountType='floor'
  - Exact bounds: ~0.455m x 0.455m x 0.396m, Z_min = 0.000m -> uniformScale ~1.01
  - Budget: 1,000–4,000 tris, 1 draw call (1 glTF ORM material), 1 UV channel, <= 65 KB Draco+WebP
  - 3-Layer Craft:
      * Slightly bowed corrugated kraft carton with chamfered corners & folded bottom crease
      * Overlapping slightly-parted top seam flaps with central shadow valley + side hand-grip slots
      * Crinkled tan packing tape strip across seam & sides with a subtly peeled/curled corner tab
      * Original numpy printed kraft shipping label ("KEEPSAKES · FRAGILE" + teacup sketch & scuff wear)
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = r"E:\game"
ASSET_ID = "box_decor_small"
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

BOX_W = 0.448
BOX_D = 0.448
BOX_H = 0.386
TARGET_H = 0.396


def _srgb_to_linear_np(arr: np.ndarray) -> np.ndarray:
    c = np.clip(arr, 0.0, 1.0).astype(np.float32)
    return np.where(
        c <= 0.04045,
        c / 12.92,
        np.power(np.maximum(0.0, (c + 0.055) / 1.055), 2.4),
    ).astype(np.float32)


def _blend(canvas: np.ndarray, mask: np.ndarray, rgb: tuple[float, float, float], alpha: float = 1.0) -> None:
    a = np.clip(mask * alpha, 0.0, 1.0)[:, :, None]
    col = np.array(rgb, dtype=np.float32)[None, None, :]
    canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - a) + col * a


def generate_keepsake_label_image(filepath: str, size: int = 512) -> bpy.types.Image:
    """Original cream paper keepsake shipping label with stamped fragile icon & handwritten lines."""
    rng = np.random.default_rng(7011)
    u = np.linspace(0.0, 1.0, size, dtype=np.float32)
    v = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(u, v)

    canvas = np.ones((size, size, 4), dtype=np.float32)
    canvas[:, :, :3] = np.array([0.945, 0.902, 0.818], dtype=np.float32)

    # Paper tooth & aged warm corners
    tooth = rng.normal(0.0, 0.014, (size, size)).astype(np.float32)
    edge = np.maximum(np.abs(xx - 0.5) * 2.0, np.abs(yy - 0.5) * 2.0)
    vign = np.clip((edge - 0.72) / 0.28, 0.0, 1.0) ** 1.6
    _blend(canvas, vign, (0.83, 0.74, 0.60), 0.42)

    # Stamped terracotta red double border
    ink_red = (0.64, 0.24, 0.17)
    ink_dark = (0.24, 0.16, 0.11)
    b_out = (
        ((np.abs(xx - 0.05) < 0.012) | (np.abs(xx - 0.95) < 0.012)) & (yy >= 0.06) & (yy <= 0.94)
    ) | (
        ((np.abs(yy - 0.06) < 0.014) | (np.abs(yy - 0.94) < 0.014)) & (xx >= 0.05) & (xx <= 0.95)
    )
    _blend(canvas, b_out.astype(np.float32), ink_red, 0.85)

    # Red header banner strip ("FRAGILE" block stamp aesthetic)
    header = (xx >= 0.08) & (xx <= 0.92) & (yy >= 0.72) & (yy <= 0.89)
    _blend(canvas, header.astype(np.float32), ink_red, 0.88)
    # Cream cutout letters / decorative bars inside banner
    for bx0, bx1 in [(0.14, 0.22), (0.25, 0.34), (0.37, 0.46), (0.49, 0.58), (0.61, 0.70), (0.73, 0.85)]:
        bar = (xx >= bx0) & (xx <= bx1) & (yy >= 0.77) & (yy <= 0.84)
        _blend(canvas, bar.astype(np.float32), (0.945, 0.902, 0.818), 0.88)

    # Left-side stamped fragile teacup / glass icon
    cup_r = np.hypot((xx - 0.24) / 0.10, (yy - 0.44) / 0.13)
    cup_body = (cup_r < 1.0) & (yy < 0.52) & (yy > 0.31)
    _blend(canvas, cup_body.astype(np.float32), ink_red, 0.82)
    # Cup stem & base
    stem = (np.abs(xx - 0.24) < 0.016) & (yy >= 0.18) & (yy <= 0.32)
    base = (np.abs(xx - 0.24) < 0.075) & (yy >= 0.15) & (yy <= 0.19)
    _blend(canvas, (stem | base).astype(np.float32), ink_red, 0.84)
    # Tiny crack notch on cup
    crack = (np.abs((xx - 0.24) - (yy - 0.44) * 0.45) < 0.009) & (yy > 0.40) & (yy < 0.51)
    _blend(canvas, crack.astype(np.float32), (0.945, 0.902, 0.818), 0.95)

    # Right-side ruled address / keepsake note lines + warm ink handwriting squiggles
    for line_y, end_x in [(0.56, 0.86), (0.43, 0.82), (0.30, 0.74), (0.19, 0.66)]:
        rule = (xx >= 0.42) & (xx <= 0.89) & (np.abs(yy - line_y) < 0.006)
        _blend(canvas, rule.astype(np.float32), (0.55, 0.45, 0.35), 0.55)
        wave = line_y + 0.032 + 0.014 * np.sin(xx * 42.0 + line_y * 17.0) + 0.008 * np.cos(xx * 89.0)
        scribble = (xx >= 0.43) & (xx <= end_x) & (np.abs(yy - wave) < 0.009)
        _blend(canvas, scribble.astype(np.float32), ink_dark, 0.78)

    # Subtle dusty scuff across bottom-right corner
    scuff = np.clip(1.0 - np.hypot((xx - 0.84) * 2.4, (yy - 0.16) * 2.4), 0.0, 1.0) ** 1.6
    _blend(canvas, scuff, (0.64, 0.51, 0.36), 0.32)

    canvas[:, :, :3] = np.clip(canvas[:, :, :3] + tooth[:, :, None], 0.0, 1.0)

    lin_rgba = np.ones((size, size, 4), dtype=np.float32)
    lin_rgba[:, :, :3] = _srgb_to_linear_np(canvas[:, :, :3])
    img = bpy.data.images.new("KeepsakeLabelArt", width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(lin_rgba.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    return img


def make_kraft_material(name: str, base_hex: str = "#C19564", dark_hex: str = "#9E7346") -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Subtle corrugated cardboard flute ribs + fibrous paper speckles
    flute = nt.nodes.new("ShaderNodeTexWave")
    flute.wave_type = "BANDS"
    flute.bands_direction = "Z"
    flute.inputs["Scale"].default_value = 34.0
    flute.inputs["Distortion"].default_value = 0.6
    nt.links.new(tc.outputs["Object"], flute.inputs["Vector"])

    fiber = nt.nodes.new("ShaderNodeTexNoise")
    fiber.inputs["Scale"].default_value = 48.0
    fiber.inputs["Detail"].default_value = 6.0
    fiber.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc.outputs["Object"], fiber.inputs["Vector"])

    scuff = nt.nodes.new("ShaderNodeTexNoise")
    scuff.inputs["Scale"].default_value = 5.5
    scuff.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], scuff.inputs["Vector"])

    mix1 = nt.nodes.new("ShaderNodeMix")
    mix1.data_type = "RGBA"
    mix1.inputs["A"].default_value = kit.hex_to_linear(dark_hex)
    mix1.inputs["B"].default_value = kit.hex_to_linear(base_hex)
    nt.links.new(scuff.outputs["Fac"], mix1.inputs["Factor"])

    mix2 = nt.nodes.new("ShaderNodeMix")
    mix2.data_type = "RGBA"
    mix2.inputs["Factor"].default_value = 0.14
    nt.links.new(mix1.outputs["Result"], mix2.inputs["A"])
    mix2.inputs["B"].default_value = kit.hex_to_linear("#DFB98C")

    col_out = kit._add_subtle_edge_lift(nt, mix2.outputs["Result"], "#E8C9A0", 0.10)
    nt.links.new(col_out, bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.88
    bsdf.inputs["Metallic"].default_value = 0.0

    # Corrugated flute & fiber bump
    b_add = nt.nodes.new("ShaderNodeMath")
    b_add.operation = "ADD"
    b_m1 = nt.nodes.new("ShaderNodeMath")
    b_m1.operation = "MULTIPLY"
    b_m1.inputs[1].default_value = 0.35
    nt.links.new(flute.outputs["Fac"], b_m1.inputs[0])
    b_m2 = nt.nodes.new("ShaderNodeMath")
    b_m2.operation = "MULTIPLY"
    b_m2.inputs[1].default_value = 0.65
    nt.links.new(fiber.outputs["Fac"], b_m2.inputs[0])
    nt.links.new(b_m1.outputs["Value"], b_add.inputs[0])
    nt.links.new(b_m2.outputs["Value"], b_add.inputs[1])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.16
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(b_add.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_tape_material() -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Packing_Tape")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    crinkle = nt.nodes.new("ShaderNodeTexNoise")
    crinkle.inputs["Scale"].default_value = 28.0
    crinkle.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], crinkle.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = kit.hex_to_linear("#D6B682")
    mix.inputs["B"].default_value = kit.hex_to_linear("#E7CEA0")
    nt.links.new(crinkle.outputs["Fac"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    # Satin gummed paper tape contrasts gently against matte kraft cardboard
    bsdf.inputs["Roughness"].default_value = 0.44
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.0018
    nt.links.new(crinkle.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_label_material(img: bpy.types.Image) -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Shipping_Label")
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
    tex.extension = "EXTEND"
    nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.84
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def build_bowed_box_body(mat_kraft: bpy.types.Material, mat_dark: bpy.types.Material) -> bpy.types.Object:
    """Slightly bowed, softly beveled cardboard carton with recessed side hand-grip slots."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=3, use_grid_fill=True)

    for v in bm.verts:
        x = v.co.x * BOX_W
        y = v.co.y * BOX_D
        z = (v.co.z + 0.5) * BOX_H
        # Gentle organic outward belly bulge on side walls (hand-packed lived-in look)
        z_mid = math.sin(min(1.0, max(0.0, z / BOX_H)) * math.pi)
        bulge = 1.0 + 0.018 * z_mid
        # Subtle worn compression right near bottom base edge
        if z < 0.04:
            bulge *= 0.992
        v.co = Vector((x * bulge, y * bulge, z))

    # Bevel the 12 outer sharp silhouette edges slightly
    sharp_edges = [e for e in bm.edges if e.calc_face_angle(0.0) > math.radians(38.0)]
    if sharp_edges:
        bmesh.ops.bevel(bm, geom=sharp_edges, offset=0.0085, segments=2, affect="EDGES", clamp_overlap=True)

    for f in bm.faces:
        f.smooth = True
        f.material_index = 0

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new("BoxBodyMesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("BoxBody", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_kraft)
    obj.data.materials.append(mat_dark)
    kit.stamp_local_art_uv(obj, "xy_top")
    kit.set_smooth_by_angle(obj, 42.0)
    return obj


def build_peeled_tape_tab(mat_tape: bpy.types.Material) -> bpy.types.Object:
    """Curled corner tape tab lifting invitingly off the front-top face (story/interaction cue!)."""
    bm = bmesh.new()
    segs = 7
    half_w = 0.032
    y_front = -BOX_D * 0.5 - 0.004
    z_start = BOX_H - 0.068

    rings: list[tuple[bmesh.types.BMVert, bmesh.types.BMVert]] = []
    for i in range(segs + 1):
        t = i / segs
        # First hangs flush, then curls gently outward & upward into space
        z = z_start - t * 0.048 + (t ** 2.4) * 0.022
        y = y_front - (t ** 2.1) * 0.028
        twist = (t ** 1.7) * 0.008
        v_l = bm.verts.new((-half_w + twist, y, z))
        v_r = bm.verts.new((half_w + twist, y - (t ** 1.8) * 0.006, z))
        rings.append((v_l, v_r))

    for i in range(segs):
        l0, r0 = rings[i]
        l1, r1 = rings[i + 1]
        f = bm.faces.new((l0, r0, r1, l1))
        f.smooth = True

    # Solidify slightly (1.4mm) so tape curl is visible from 360 degrees with zero backface culling
    res = bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.0016)
    del res
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new("PeelTapeMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("PeelTapeTab", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_tape)
    kit.stamp_local_art_uv(obj, "xz_front")
    kit.set_smooth_by_angle(obj, 50.0)
    return obj


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    label_path = os.path.join(TEX_DIR, f"{ASSET_ID}_label_512.png")
    img_label = generate_keepsake_label_image(label_path, size=512)

    mat_kraft = make_kraft_material("Mat_Kraft_Outer", "#C49766", "#9E7245")
    mat_kraft_flap = make_kraft_material("Mat_Kraft_Flap", "#CCA06F", "#A97D4F")
    mat_dark_seam = make_kraft_material("Mat_Kraft_Seam", "#66472B", "#4F361F")
    mat_tape = make_tape_material()
    mat_label = make_label_material(img_label)

    parts: list[bpy.types.Object] = []
    parts.append(build_bowed_box_body(mat_kraft, mat_dark_seam))

    # --- Top Folded Flaps (Left & Right meeting with crisp central shadow gap!) ---
    flap_w = BOX_W * 0.492
    flap_d = BOX_D * 0.992
    flap_t = 0.0085
    # Left flap (sits flush)
    kit.add_beveled_box(
        parts, "TopFlapL",
        center=(-BOX_W * 0.252, 0.0, BOX_H + flap_t * 0.45),
        size=(flap_w, flap_d, flap_t),
        bevel_width=0.0028, segments=1, mat=mat_kraft_flap,
        rotation=(0.0, math.radians(-0.8), 0.0),
    )
    # Right flap (ever-so-slightly lifted by 1.8mm so box feels hand-folded)
    kit.add_beveled_box(
        parts, "TopFlapR",
        center=(BOX_W * 0.252, 0.0, BOX_H + flap_t * 0.55),
        size=(flap_w, flap_d, flap_t),
        bevel_width=0.0028, segments=1, mat=mat_kraft_flap,
        rotation=(0.0, math.radians(1.2), 0.0),
    )
    # Dark inner shadow seam strip tucked cleanly between flaps
    kit.add_beveled_box(
        parts, "TopSeamShadow",
        center=(0.0, 0.0, BOX_H + 0.002),
        size=(0.012, BOX_D * 0.96, 0.005),
        bevel_width=0.001, segments=1, mat=mat_dark_seam,
    )

    # --- Side Recessed Hand-Grip Cutouts on -X and +X ---
    for sx in (-1.0, 1.0):
        kit.add_beveled_box(
            parts, f"HandSlot_{sx:+.0f}",
            center=(sx * (BOX_W * 0.5 + 0.002), 0.0, BOX_H * 0.72),
            size=(0.006, 0.115, 0.032),
            bevel_width=0.002, segments=1, mat=mat_dark_seam,
        )

    # --- Crinkled Packing Tape Across Top Seam & Down Front/Back Walls ---
    tape_w = 0.064
    kit.add_beveled_box(
        parts, "TapeTop",
        center=(0.0, 0.0, BOX_H + flap_t + 0.0014),
        size=(tape_w, BOX_D + 0.006, 0.0024),
        bevel_width=0.0007, segments=1, mat=mat_tape,
    )
    # Front tape flap leading into peeled corner tab
    kit.add_beveled_box(
        parts, "TapeFront",
        center=(0.0, -BOX_D * 0.5 - 0.0032, BOX_H - 0.032),
        size=(tape_w, 0.0026, 0.074),
        bevel_width=0.0007, segments=1, mat=mat_tape,
    )
    # Back tape flap cleanly folded down
    kit.add_beveled_box(
        parts, "TapeBack",
        center=(0.0, BOX_D * 0.5 + 0.0032, BOX_H - 0.048),
        size=(tape_w, 0.0026, 0.106),
        bevel_width=0.0007, segments=1, mat=mat_tape,
    )
    # Inviting slightly peeled corner tape tab at front!
    parts.append(build_peeled_tape_tab(mat_tape))

    # --- Printed Keepsake Shipping Label on Front (-Y) and angled mini sticker on Right (+X) ---
    label_front = kit.add_beveled_box(
        parts, "LabelFront",
        center=(0.095, -BOX_D * 0.5 - 0.0052, BOX_H * 0.44),
        size=(0.175, 0.0024, 0.125),
        bevel_width=0.0006, segments=1, mat=mat_label,
        rotation=(0.0, math.radians(-2.8), 0.0),
        local_art_mode="xz_front",
    )
    # Secondary small label on back-left for 360° camera charm
    label_side = kit.add_beveled_box(
        parts, "LabelBack",
        center=(-0.090, BOX_D * 0.5 + 0.0052, BOX_H * 0.56),
        size=(0.145, 0.0024, 0.104),
        bevel_width=0.0006, segments=1, mat=mat_label,
        rotation=(0.0, math.radians(2.2), math.pi),
        local_art_mode="xz_front",
    )

    # Boost label UV priority for razor-sharp stamped "FRAGILE" text & teacup icon
    for lbl in (label_front, label_side):
        vg = lbl.vertex_groups.new(name="PriorityDetail")
        vg.add(list(range(len(lbl.data.vertices))), 1.0, "REPLACE")

    # Join & clean
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "SmallKeepsakeBox"

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=list(bm.edges))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    # Exact bottom-center pivot Z_min = 0.000m, uniform scale to TARGET_H
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    coords = [v.co for v in obj.data.vertices]
    cx = (min(c.x for c in coords) + max(c.x for c in coords)) * 0.5
    cy = (min(c.y for c in coords) + max(c.y for c in coords)) * 0.5
    min_z = min(c.z for c in coords)
    cur_h = max(max(c.z for c in coords) - min_z, 1e-5)
    sc = TARGET_H / cur_h
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    kit.unwrap_smart_with_priority(obj, priority_vgroup="PriorityDetail", priority_scale=2.2, island_margin=0.005)
    obj.vertex_groups.clear()

    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        obj,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=256,
        ao_distance=0.35,
        ao_samples=48,
        strip_local_art_uv=True,
    )
    kit.assign_single_orm_material(
        obj, asset_id=ASSET_ID, img_base=img_base, img_orm=img_orm, img_norm=img_norm, normal_strength=0.55
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    chosen_q, size_kb = kit.export_budget_draco_glb(obj, glb_path=GLB_PATH, max_kb=62.0)
    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")

    rep = validator.validate_blender_object(
        obj, tier="secondary", cells=(2, 2), height_m=0.40, mount="floor", glb_path=GLB_PATH
    )
    rep.print_summary()

    paths = audit.render_audit_views(
        target_objects=[obj],
        render_dir=RENDER_DIR,
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
        closeup_focus=(0.04, -0.22, 0.25),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
