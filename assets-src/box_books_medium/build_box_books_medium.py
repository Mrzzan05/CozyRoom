"""
Cozy Room — Phase 4 P4-7a: `box_books_medium` (Medium Book Moving Box)
Secondary Tier Asset:
  - Footprint: 2x2 cells (0.50m x 0.50m x 0.50m), mountType='floor'
  - Exact bounds: ~0.460m x 0.460m x 0.496m, Z_min = 0.000m -> uniformScale ~1.01
  - Budget: 1,000–4,000 tris, 1 draw call (1 glTF ORM material), 1 UV channel, <= 65 KB Draco+WebP
  - 3-Layer Craft:
      * Taller heavy kraft book carton subtly bowed mid-side from hardcover weight + scuffed lower skirt
      * Overlapping heavy cardboard top flaps with reinforced H-pattern cross packing tape
      * Braided natural hemp/jute twine cord wrapped around the carton and tied in a cozy top bow knot!
      * Recessed oval side hand-grip slots + bold original numpy stenciled "ATTIC BOOKS" kraft label
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ROOT = r"E:\game"
ASSET_ID = "box_books_medium"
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

BOX_W = 0.456
BOX_D = 0.456
BOX_H = 0.478
TARGET_H = 0.496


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


def generate_books_label_image(filepath: str, size: int = 512) -> bpy.types.Image:
    """Original oatmeal-kraft book shipping label with charcoal marker stripes & stacked-books emblem."""
    rng = np.random.default_rng(7022)
    u = np.linspace(0.0, 1.0, size, dtype=np.float32)
    v = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(u, v)

    canvas = np.ones((size, size, 4), dtype=np.float32)
    canvas[:, :, :3] = np.array([0.93, 0.885, 0.79], dtype=np.float32)

    ink_teal = (0.20, 0.34, 0.38)
    ink_char = (0.22, 0.16, 0.12)
    ink_ochre = (0.76, 0.54, 0.22)

    # Outer teal-slate stamp frame
    frame = (
        ((np.abs(xx - 0.05) < 0.013) | (np.abs(xx - 0.95) < 0.013)) & (yy >= 0.06) & (yy <= 0.94)
    ) | (
        ((np.abs(yy - 0.06) < 0.015) | (np.abs(yy - 0.94) < 0.015)) & (xx >= 0.05) & (xx <= 0.95)
    )
    _blend(canvas, frame.astype(np.float32), ink_teal, 0.88)

    # Top dark header stripe ("ATTIC BOOKS" bold stencil feel)
    hdr = (xx >= 0.08) & (xx <= 0.92) & (yy >= 0.70) & (yy <= 0.88)
    _blend(canvas, hdr.astype(np.float32), ink_teal, 0.90)
    for bx0, bx1 in [(0.13, 0.23), (0.26, 0.35), (0.38, 0.46), (0.52, 0.62), (0.65, 0.74), (0.77, 0.86)]:
        bar = (xx >= bx0) & (xx <= bx1) & (yy >= 0.75) & (yy <= 0.83)
        _blend(canvas, bar.astype(np.float32), (0.93, 0.885, 0.79), 0.90)

    # Left stacked-books emblem (3 horizontal book silhouettes with page blocks)
    for i, (y0, y1, col, x_off) in enumerate([
        (0.18, 0.29, ink_teal, 0.00),
        (0.30, 0.41, (0.64, 0.29, 0.20), 0.025),
        (0.42, 0.52, ink_ochre, -0.015),
    ]):
        bk = (xx >= 0.13 + x_off) & (xx <= 0.38 + x_off) & (yy >= y0) & (yy <= y1)
        _blend(canvas, bk.astype(np.float32), col, 0.90)
        pg = (xx >= 0.16 + x_off) & (xx <= 0.35 + x_off) & (yy >= y0 + 0.022) & (yy <= y1 - 0.022)
        _blend(canvas, pg.astype(np.float32), (0.95, 0.92, 0.84), 0.82)

    # Right bold marker weight note & hand-written list lines
    for ly, ex in [(0.54, 0.86), (0.41, 0.81), (0.28, 0.84), (0.17, 0.68)]:
        rule = (xx >= 0.45) & (xx <= 0.89) & (np.abs(yy - ly) < 0.006)
        _blend(canvas, rule.astype(np.float32), (0.55, 0.47, 0.38), 0.55)
        wave = ly + 0.032 + 0.015 * np.sin(xx * 37.0 + ly * 23.0)
        mk = (xx >= 0.46) & (xx <= ex) & (np.abs(yy - wave) < 0.010)
        _blend(canvas, mk.astype(np.float32), ink_char, 0.80)

    tooth = rng.normal(0.0, 0.014, (size, size)).astype(np.float32)
    canvas[:, :, :3] = np.clip(canvas[:, :, :3] + tooth[:, :, None], 0.0, 1.0)

    lin_rgba = np.ones((size, size, 4), dtype=np.float32)
    lin_rgba[:, :, :3] = _srgb_to_linear_np(canvas[:, :, :3])
    img = bpy.data.images.new("BooksLabelArt", width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(lin_rgba.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    return img


def make_heavy_kraft_material(name: str, base_hex: str, dark_hex: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    flute = nt.nodes.new("ShaderNodeTexWave")
    flute.wave_type = "BANDS"
    flute.bands_direction = "Z"
    flute.inputs["Scale"].default_value = 32.0
    flute.inputs["Distortion"].default_value = 0.7
    nt.links.new(tc.outputs["Object"], flute.inputs["Vector"])

    fiber = nt.nodes.new("ShaderNodeTexNoise")
    fiber.inputs["Scale"].default_value = 46.0
    fiber.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], fiber.inputs["Vector"])

    # Wear mark: slightly darker scuffed lower skirt from sliding across dusty attic floors
    skirt = nt.nodes.new("ShaderNodeMapRange")
    skirt.clamp = True
    skirt.inputs["From Min"].default_value = 0.0
    skirt.inputs["From Max"].default_value = 0.22
    skirt.inputs["To Min"].default_value = 0.0
    skirt.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], skirt.inputs["Value"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = kit.hex_to_linear(dark_hex)
    mix.inputs["B"].default_value = kit.hex_to_linear(base_hex)
    nt.links.new(skirt.outputs["Result"], mix.inputs["Factor"])

    col_out = kit._add_subtle_edge_lift(nt, mix.outputs["Result"], "#DFB889", 0.10)
    nt.links.new(col_out, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.89
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.17
    bump.inputs["Distance"].default_value = 0.0022
    nt.links.new(fiber.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_tape_material() -> bpy.types.Material:
    return kit.make_fabric_material("Mat_Heavy_Tape", base_hex="#DFC391", weave_scale=30.0, roughness=0.46, bump_strength=0.10)


def make_twine_material() -> bpy.types.Material:
    return kit.make_fabric_material("Mat_Jute_Twine", base_hex="#9B774B", weave_scale=95.0, roughness=0.94, bump_strength=0.28)


def make_label_material(img: bpy.types.Image) -> bpy.types.Material:
    mat = bpy.data.materials.new("Mat_Books_Label")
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
    return mat


def build_heavy_box_body(mat_kraft: bpy.types.Material) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=3, use_grid_fill=True)

    for v in bm.verts:
        x = v.co.x * BOX_W
        y = v.co.y * BOX_D
        z = (v.co.z + 0.5) * BOX_H
        # Heavier book-weight belly bulge slightly lower on side walls
        zf = min(1.0, max(0.0, z / BOX_H))
        bulge = 1.0 + 0.024 * math.sin((zf ** 0.85) * math.pi)
        v.co = Vector((x * bulge, y * bulge, z))

    sharp_edges = [e for e in bm.edges if e.calc_face_angle(0.0) > math.radians(38.0)]
    if sharp_edges:
        bmesh.ops.bevel(bm, geom=sharp_edges, offset=0.009, segments=2, affect="EDGES", clamp_overlap=True)
    for f in bm.faces:
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new("HeavyBoxMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("HeavyBoxBody", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_kraft)
    kit.stamp_local_art_uv(obj, "xy_top")
    kit.set_smooth_by_angle(obj, 42.0)
    return obj


def _add_tube_along_points(bm: bmesh.types.BMesh, pts: list[Vector], radius: float, segs: int = 6, closed: bool = False) -> None:
    rings: list[list[bmesh.types.BMVert]] = []
    n = len(pts)
    for i, p in enumerate(pts):
        p_prev = pts[(i - 1) % n] if closed else pts[max(0, i - 1)]
        p_next = pts[(i + 1) % n] if closed else pts[min(n - 1, i + 1)]
        tang = (p_next - p_prev)
        if tang.length < 1e-6:
            tang = Vector((1, 0, 0))
        tang.normalize()
        up = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
        side = tang.cross(up).normalized()
        binorm = tang.cross(side).normalized()
        ring = []
        for k in range(segs):
            ang = (2.0 * math.pi * k) / segs
            offset = side * (math.cos(ang) * radius) + binorm * (math.sin(ang) * radius)
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    ring_count = n if closed else n - 1
    for i in range(ring_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for k in range(segs):
            kn = (k + 1) % segs
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = True


def build_twine_cord_and_bow(mat_twine: bpy.types.Material) -> bpy.types.Object:
    """Cozy braided jute twine wrapped tightly along the bowed heavy book carton + top knotted bow!"""
    bm = bmesh.new()
    zt = BOX_H + 0.0135

    def _bulge(z: float) -> float:
        zf = min(1.0, max(0.0, z / BOX_H))
        return 1.0 + 0.024 * math.sin((zf ** 0.85) * math.pi)

    # Taut front/top/back strap hugging the exact bowed box silhouette cleanly (zero bottom protrusion!)
    strap1: list[Vector] = []
    for i in range(7):
        z = 0.010 + (i / 6.0) * (BOX_H - 0.010)
        y = -(BOX_D * 0.5 * _bulge(z) + 0.0038)
        strap1.append(Vector((0.0, y, z)))
    strap1.append(Vector((0.0, -BOX_D * 0.49, zt)))
    strap1.append(Vector((0.0, 0.0, zt + 0.001)))
    strap1.append(Vector((0.0, BOX_D * 0.49, zt)))
    for i in range(6, -1, -1):
        z = 0.010 + (i / 6.0) * (BOX_H - 0.010)
        y = (BOX_D * 0.5 * _bulge(z) + 0.0038)
        strap1.append(Vector((0.0, y, z)))
    _add_tube_along_points(bm, strap1, radius=0.0044, segs=6, closed=False)

    # Taut left/top/right strap hugging the exact bowed box silhouette cleanly
    strap2: list[Vector] = []
    for i in range(7):
        z = 0.010 + (i / 6.0) * (BOX_H - 0.010)
        x = -(BOX_W * 0.5 * _bulge(z) + 0.0038)
        strap2.append(Vector((x, 0.0, z)))
    strap2.append(Vector((-BOX_W * 0.49, 0.0, zt)))
    strap2.append(Vector((0.0, 0.0, zt + 0.0025)))
    strap2.append(Vector((BOX_W * 0.49, 0.0, zt)))
    for i in range(6, -1, -1):
        z = 0.010 + (i / 6.0) * (BOX_H - 0.010)
        x = (BOX_W * 0.5 * _bulge(z) + 0.0038)
        strap2.append(Vector((x, 0.0, z)))
    _add_tube_along_points(bm, strap2, radius=0.0044, segs=6, closed=False)

    # Cozy bow ears + loose tail ends right at center-top knot (clean open loops -> 0 degenerate faces!)
    knot_z = zt + 0.005
    for side in (-1.0, 1.0):
        ear_pts = []
        for s in range(9):
            ang = 0.25 + (s / 8.0) * (math.pi * 2.0 - 0.50)
            ex = side * (0.032 * (1.0 - math.cos(ang))) * 0.85
            ey = 0.022 * math.sin(ang)
            ez = knot_z + 0.014 * max(0.0, math.sin(ang * 0.5)) ** 1.4
            ear_pts.append(Vector((ex, ey, ez)))
        _add_tube_along_points(bm, ear_pts, radius=0.0038, segs=5, closed=False)

        tail_pts = [
            Vector((0.0, 0.0, knot_z)),
            Vector((side * 0.024, -0.028 * side, knot_z + 0.006)),
            Vector((side * 0.050, -0.046 * side, zt + 0.0025)),
            Vector((side * 0.072, -0.058 * side, zt + 0.002)),
        ]
        _add_tube_along_points(bm, tail_pts, radius=0.0034, segs=5, closed=False)

    # Center twine knot bead
    bmesh.ops.create_icosphere(
        bm, subdivisions=1, radius=0.011,
        matrix=__import__("mathutils").Matrix.Translation((0.0, 0.0, knot_z + 0.002)),
    )

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new("TwineCordMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("TwineCord", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_twine)
    kit.stamp_local_art_uv(obj, "xy_top")
    kit.set_smooth_by_angle(obj, 60.0)
    return obj


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    label_path = os.path.join(TEX_DIR, f"{ASSET_ID}_label_512.png")
    img_label = generate_books_label_image(label_path, size=512)

    mat_kraft = make_heavy_kraft_material("Mat_BookBox_Kraft", "#B98B5B", "#8F653B")
    mat_flap = make_heavy_kraft_material("Mat_BookBox_Flap", "#C29565", "#9B7146")
    mat_seam = make_heavy_kraft_material("Mat_BookBox_Seam", "#5D3F24", "#462E19")
    mat_tape = make_tape_material()
    mat_twine = make_twine_material()
    mat_label = make_label_material(img_label)

    parts: list[bpy.types.Object] = []
    parts.append(build_heavy_box_body(mat_kraft))

    # Top flaps
    flap_w = BOX_W * 0.492
    flap_d = BOX_D * 0.992
    flap_t = 0.009
    kit.add_beveled_box(
        parts, "FlapL", center=(-BOX_W * 0.252, 0.0, BOX_H + flap_t * 0.45),
        size=(flap_w, flap_d, flap_t), bevel_width=0.003, segments=1, mat=mat_flap,
        rotation=(0.0, math.radians(-0.7), 0.0),
    )
    kit.add_beveled_box(
        parts, "FlapR", center=(BOX_W * 0.252, 0.0, BOX_H + flap_t * 0.52),
        size=(flap_w, flap_d, flap_t), bevel_width=0.003, segments=1, mat=mat_flap,
        rotation=(0.0, math.radians(1.0), 0.0),
    )
    kit.add_beveled_box(
        parts, "SeamDark", center=(0.0, 0.0, BOX_H + 0.002),
        size=(0.012, BOX_D * 0.96, 0.005), bevel_width=0.001, segments=1, mat=mat_seam,
    )

    # Reinforced H-pattern heavy packing tape (center + front/back edge reinforcement!)
    kit.add_beveled_box(
        parts, "TapeCenter", center=(0.0, 0.0, BOX_H + flap_t + 0.0015),
        size=(0.068, BOX_D + 0.008, 0.0024), bevel_width=0.0007, segments=1, mat=mat_tape,
    )
    for sy in (-1.0, 1.0):
        kit.add_beveled_box(
            parts, f"TapeEdge_{sy:+.0f}", center=(0.0, sy * (BOX_D * 0.5 - 0.028), BOX_H + flap_t + 0.0012),
            size=(BOX_W + 0.006, 0.052, 0.0022), bevel_width=0.0006, segments=1, mat=mat_tape,
        )
        kit.add_beveled_box(
            parts, f"TapeDrop_{sy:+.0f}", center=(0.0, sy * (BOX_D * 0.5 + 0.004), BOX_H - 0.052),
            size=(0.068, 0.0026, 0.112), bevel_width=0.0007, segments=1, mat=mat_tape,
        )

    # Recessed hand-grip slots on ±X
    for sx in (-1.0, 1.0):
        kit.add_beveled_box(
            parts, f"Grip_{sx:+.0f}", center=(sx * (BOX_W * 0.5 + 0.004), 0.0, BOX_H * 0.72),
            size=(0.006, 0.125, 0.036), bevel_width=0.002, segments=1, mat=mat_seam,
        )

    # Jute twine cord & cozy top bow
    parts.append(build_twine_cord_and_bow(mat_twine))

    # Printed "ATTIC BOOKS" shipping labels (front-right & back-left)
    lbl1 = kit.add_beveled_box(
        parts, "BooksLabelFront",
        center=(0.112, -BOX_D * 0.5 - 0.0065, BOX_H * 0.45),
        size=(0.185, 0.0024, 0.132), bevel_width=0.0006, segments=1, mat=mat_label,
        rotation=(0.0, math.radians(-2.0), 0.0), local_art_mode="xz_front",
    )
    lbl2 = kit.add_beveled_box(
        parts, "BooksLabelBack",
        center=(-0.105, BOX_D * 0.5 + 0.0065, BOX_H * 0.52),
        size=(0.155, 0.0024, 0.110), bevel_width=0.0006, segments=1, mat=mat_label,
        rotation=(0.0, math.radians(1.8), math.pi), local_art_mode="xz_front",
    )
    for lbl in (lbl1, lbl2):
        vg = lbl.vertex_groups.new(name="PriorityDetail")
        vg.add(list(range(len(lbl.data.vertices))), 1.0, "REPLACE")

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "MediumBookBox"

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
    sc = TARGET_H / cur_h
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    kit.unwrap_smart_with_priority(obj, priority_vgroup="PriorityDetail", priority_scale=2.2, island_margin=0.005)
    obj.vertex_groups.clear()

    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        obj, asset_id=ASSET_ID, tex_dir=TEX_DIR,
        bake_res=1024, base_res=512, orm_res=256, normal_res=256,
        ao_distance=0.36, ao_samples=48, strip_local_art_uv=True,
    )
    kit.assign_single_orm_material(
        obj, asset_id=ASSET_ID, img_base=img_base, img_orm=img_orm, img_norm=img_norm, normal_strength=0.55
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    chosen_q, size_kb = kit.export_budget_draco_glb(obj, glb_path=GLB_PATH, max_kb=62.0)
    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")

    rep = validator.validate_blender_object(
        obj, tier="secondary", cells=(2, 2), height_m=0.50, mount="floor", glb_path=GLB_PATH
    )
    rep.print_summary()

    paths = audit.render_audit_views(
        target_objects=[obj], render_dir=RENDER_DIR,
        engine="CYCLES", samples=32, resolution=768, include_silhouette=True,
        closeup_focus=(0.04, -0.22, 0.34),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
