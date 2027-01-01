"""
Cozy Room — Phase 4 Asset P4-6b: `books_stack` (Cozy Hardcover Stack)
Reproducible Blender 5.3+ builder using Cozy Room stylized PBR kit:
  - 4 organically staggered clothbound & linen hardcover volumes (Deep Teal,
    Warm Terracotta, Honey Ochre, Sage Field Journal) with rounded curved spines,
    raised binding hubs, overhanging beveled boards, antique-gold foil bands,
    and recessed deckle-edged page blocks with fine horizontal page striping!
  - Story details: Draped crimson silk ribbon bookmark curving gracefully out
    of the second volume's pages + tucked cream note tab & miniature antique-brass
    bookmark paperclip on the top sage sketchbook!
  - Cycles OptiX 2x SSAA ORM bake, 1 draw call, 1 UV channel, <= 65 KB Draco+WebP.

Coordinate & Pivot Standard (`surface_top`):
  - Blender Z-up, front facing -Y -> glTF 2.0 (export_yup=True) maps to Y-up, front +Z.
  - Bottom-center pivot at Z_min = 0.000m (glTF y_min = 0.000m).
  - Catalog footprint: 1x1 cell (0.25m x 0.25m), heightMeters = 0.18m.
  - Physical dimensions: ~0.236m W x 0.194m D x 0.174m H -> ModelAssetMesh uniformScale = 1.034.

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() (preserves live Blender MCP).
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT_DIR = r"E:\game"
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "stylized-pbr-and-baking", "scripts"))
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-asset-pipeline", "scripts"))
sys.path.insert(0, os.path.join(ROOT_DIR, ".agents", "skills", "blender-visual-critique-loop", "scripts"))

import cozy_pbr_kit as kit
import render_turntable_audit as audit
import validate_asset as validator

ASSET_ID = "books_stack"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

os.makedirs(SRC_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


# ==============================================================================
# MATERIALS (BUCKRAM BOOKCLOTH + DECKLE PAGES + FOIL + CRIMSON RIBBON)
# ==============================================================================


def make_bookcloth_material(
    name: str,
    base_hex: str,
    edge_wear_hex: str,
    foil_hex: str = "#DFBA62",
    has_cover_border: bool = False,
) -> bpy.types.Material:
    """Woven buckram bookcloth with rubbed corner patina + subtle gold-foil inlay lines."""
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
    wx.bands_direction = "X"
    wx.inputs["Scale"].default_value = 95.0
    nt.links.new(tc.outputs["Object"], wx.inputs["Vector"])

    wy = nt.nodes.new("ShaderNodeTexWave")
    wy.wave_type = "BANDS"
    wy.bands_direction = "Y"
    wy.inputs["Scale"].default_value = 95.0
    nt.links.new(tc.outputs["Object"], wy.inputs["Vector"])

    weave = nt.nodes.new("ShaderNodeMix")
    weave.data_type = "FLOAT"
    weave.inputs["Factor"].default_value = 0.5
    nt.links.new(wx.outputs["Fac"], weave.inputs["A"])
    nt.links.new(wy.outputs["Fac"], weave.inputs["B"])

    c_main = kit.hex_to_linear(base_hex)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = kit.scale_linear_rgb(c_main, 0.85)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = kit.scale_linear_rgb(c_main, 1.05)
    nt.links.new(weave.outputs["Result"], ramp.inputs["Fac"])

    col_sock = kit._add_subtle_edge_lift(nt, ramp.outputs["Color"], edge_wear_hex, 0.16)
    rough_sock = None
    metal_sock = None

    if has_cover_border:
        # Subtle gold-foil embossed decorative border + center emblem on top book cover via LocalArt!
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "LocalArt"
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(uv.outputs["UV"], sep.inputs["Vector"])

        def _abs_dist(sock, center_val):
            sub = nt.nodes.new("ShaderNodeMath")
            sub.operation = "SUBTRACT"
            sub.inputs[1].default_value = center_val
            nt.links.new(sock, sub.inputs[0])
            ab = nt.nodes.new("ShaderNodeMath")
            ab.operation = "ABSOLUTE"
            nt.links.new(sub.outputs["Value"], ab.inputs[0])
            return ab.outputs["Value"]

        ax = _abs_dist(sep.outputs["X"], 0.5)
        ay = _abs_dist(sep.outputs["Y"], 0.5)
        mx = nt.nodes.new("ShaderNodeMath")
        mx.operation = "MAXIMUM"
        nt.links.new(ax, mx.inputs[0])
        nt.links.new(ay, mx.inputs[1])

        # Rectangular gold frame border near UV edge (0.37..0.395)
        d_frame = _abs_dist(mx.outputs["Value"], 0.385)
        frame_m = nt.nodes.new("ShaderNodeMapRange")
        frame_m.clamp = True
        frame_m.inputs["From Min"].default_value = 0.008
        frame_m.inputs["From Max"].default_value = 0.016
        frame_m.inputs["To Min"].default_value = 1.0
        frame_m.inputs["To Max"].default_value = 0.0
        nt.links.new(d_frame, frame_m.inputs["Value"])

        # Center gold botanical diamond emblem
        diam = nt.nodes.new("ShaderNodeMath")
        diam.operation = "ADD"
        nt.links.new(ax, diam.inputs[0])
        nt.links.new(ay, diam.inputs[1])
        emb_m = nt.nodes.new("ShaderNodeMapRange")
        emb_m.clamp = True
        emb_m.inputs["From Min"].default_value = 0.095
        emb_m.inputs["From Max"].default_value = 0.115
        emb_m.inputs["To Min"].default_value = 1.0
        emb_m.inputs["To Max"].default_value = 0.0
        nt.links.new(diam.outputs["Value"], emb_m.inputs["Value"])

        foil_m = nt.nodes.new("ShaderNodeMath")
        foil_m.operation = "MAXIMUM"
        nt.links.new(frame_m.outputs["Result"], foil_m.inputs[0])
        nt.links.new(emb_m.outputs["Result"], foil_m.inputs[1])

        f_mix = nt.nodes.new("ShaderNodeMix")
        f_mix.data_type = "RGBA"
        f_mix.inputs["B"].default_value = kit.hex_to_linear(foil_hex)
        nt.links.new(foil_m.outputs["Value"], f_mix.inputs["Factor"])
        nt.links.new(col_sock, f_mix.inputs["A"])
        col_sock = f_mix.outputs["Result"]

        rm = nt.nodes.new("ShaderNodeMix")
        rm.data_type = "FLOAT"
        rm.inputs["A"].default_value = 0.84
        rm.inputs["B"].default_value = 0.34
        nt.links.new(foil_m.outputs["Value"], rm.inputs["Factor"])
        rough_sock = rm.outputs["Result"]

        mm = nt.nodes.new("ShaderNodeMix")
        mm.data_type = "FLOAT"
        mm.inputs["A"].default_value = 0.0
        mm.inputs["B"].default_value = 0.82
        nt.links.new(foil_m.outputs["Value"], mm.inputs["Factor"])
        metal_sock = mm.outputs["Result"]

    nt.links.new(col_sock, bsdf.inputs["Base Color"])
    if rough_sock is not None:
        nt.links.new(rough_sock, bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = 0.84
    if metal_sock is not None:
        nt.links.new(metal_sock, bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.10
    bump.inputs["Distance"].default_value = 0.0012
    nt.links.new(weave.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_deckle_pages_material() -> bpy.types.Material:
    """Stacked cream deckle book pages with crisp fine horizontal leaf-edge striations!"""
    mat = bpy.data.materials.new("Mat_DecklePages")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    # Crisp horizontal stacked-page grooves along Z!
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Z"
    wave.inputs["Scale"].default_value = 52.0
    wave.inputs["Distortion"].default_value = 1.6
    wave.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 28.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    mix_p = nt.nodes.new("ShaderNodeMix")
    mix_p.data_type = "FLOAT"
    mix_p.inputs["Factor"].default_value = 0.25
    nt.links.new(wave.outputs["Fac"], mix_p.inputs["A"])
    nt.links.new(noise.outputs["Fac"], mix_p.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = kit.hex_to_linear("#D6C5A7")
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = kit.hex_to_linear("#F4EBDC")
    nt.links.new(mix_p.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.90

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.0018
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# ==============================================================================
# GEOMETRY BUILDERS (TRUE HARDCOVER ANATOMY + RIBBON + BRASS PAPERCLIP)
# ==============================================================================


def build_hardcover_book(
    name: str,
    length_x: float,
    depth_y: float,
    thick_z: float,
    z_bottom: float,
    offset_xy: tuple[float, float],
    rot_z_deg: float,
    mat_cover: bpy.types.Material,
    mat_pages: bpy.types.Material,
    mat_foil: bpy.types.Material,
    num_hubs: int = 4,
    spine_faces_front: bool = True,
    has_label_plate: bool = False,
    mat_label: bpy.types.Material | None = None,
) -> list[bpy.types.Object]:
    """
    Constructs a genuine crafted hardcover volume with:
      - Beveled overhanging bottom & top boards (3.5mm overhang past page block)
      - Smooth curved rounded cloth spine facing `-Y` (or `+Y` if flipped for natural stack variety!)
      - Raised binding spine hubs & recessed antique-gold foil bands
      - Recessed cream deckle page block
    """
    local_parts: list[bpy.types.Object] = []
    board_t = 0.0042
    overhang = 0.0045
    spine_dir = -1.0 if spine_faces_front else 1.0  # -Y = front spine visible to camera!
    hy = depth_y * 0.5
    hx = length_x * 0.5
    hz = thick_z * 0.5

    # 1. Bottom & Top Overhanging Hardcover Boards
    kit.add_beveled_box(
        local_parts,
        f"{name}_BotBoard",
        center=(0.0, 0.0, -hz + board_t * 0.5),
        size=(length_x, depth_y, board_t),
        bevel_width=0.0014,
        segments=1,
        mat=mat_cover,
    )
    kit.add_beveled_box(
        local_parts,
        f"{name}_TopBoard",
        center=(0.0, 0.0, hz - board_t * 0.5),
        size=(length_x, depth_y, board_t),
        bevel_width=0.0014,
        segments=1,
        mat=mat_cover,
        local_art_mode="xy_top",
    )

    # 2. Recessed Deckle Page Block (inset cleanly from 3 open sides!)
    page_w = length_x - overhang * 2.0
    page_d = depth_y - overhang * 1.8
    page_h = thick_z - board_t * 1.85
    page_cy = -spine_dir * (overhang * 0.35)
    kit.add_beveled_box(
        local_parts,
        f"{name}_Pages",
        center=(0.0, page_cy, 0.0),
        size=(page_w, page_d, page_h),
        bevel_width=0.0012,
        segments=1,
        mat=mat_pages,
    )

    # 3. Smooth Curved Rounded Cloth Spine (extruded semicircular arch along X!)
    n_arc = 7
    bm_sp = bmesh.new()
    arch_r = hz
    arch_bulge = 0.011
    y_spine_edge = spine_dir * (hy - 0.003)

    outer_pts = []
    inner_pts = []
    for i in range(n_arc + 1):
        ang = -math.pi * 0.5 + math.pi * (i / n_arc)
        cz = arch_r * math.sin(ang)
        cy = y_spine_edge + spine_dir * (arch_bulge * math.cos(ang))
        outer_pts.append((cy, cz))
        inner_pts.append((cy - spine_dir * 0.0042, cz * 0.88))

    loop_l = [bm_sp.verts.new((-hx, yv, zv)) for yv, zv in outer_pts] + [
        bm_sp.verts.new((-hx, yv, zv)) for yv, zv in reversed(inner_pts)
    ]
    loop_r = [bm_sp.verts.new((hx, yv, zv)) for yv, zv in outer_pts] + [
        bm_sp.verts.new((hx, yv, zv)) for yv, zv in reversed(inner_pts)
    ]
    n_loop = len(loop_l)
    for k in range(n_loop):
        kn = (k + 1) % n_loop
        bm_sp.faces.new((loop_l[k], loop_r[k], loop_r[kn], loop_l[kn]))
    bm_sp.faces.new(list(reversed(loop_l)))
    bm_sp.faces.new(loop_r)
    bmesh.ops.recalc_face_normals(bm_sp, faces=list(bm_sp.faces))

    sp_mesh = bpy.data.meshes.new(f"{name}_Spine")
    bm_sp.to_mesh(sp_mesh)
    bm_sp.free()
    sp_obj = bpy.data.objects.new(f"{name}_Spine", sp_mesh)
    bpy.context.scene.collection.objects.link(sp_obj)
    sp_obj.data.materials.append(mat_cover)
    kit.set_smooth_by_angle(sp_obj, 55.0)
    local_parts.append(sp_obj)

    # 4. Raised Binding Spine Hubs & Gold-Foil Bands hugging the curved spine!
    if num_hubs > 0:
        span_x = length_x * 0.72
        for h_i in range(num_hubs):
            frac = h_i / max(1, num_hubs - 1) if num_hubs > 1 else 0.5
            bx = -span_x * 0.5 + span_x * frac
            bm_h = bmesh.new()
            hub_w = 0.0052
            hub_protrude = 0.0024
            r_l = []
            r_r = []
            for i in range(n_arc + 1):
                ang = -math.pi * 0.5 + math.pi * (i / n_arc)
                cz = (arch_r - 0.001) * math.sin(ang)
                cy_out = y_spine_edge + spine_dir * ((arch_bulge + hub_protrude) * math.cos(ang))
                r_l.append(bm_h.verts.new((bx - hub_w * 0.5, cy_out, cz)))
                r_r.append(bm_h.verts.new((bx + hub_w * 0.5, cy_out, cz)))
            r_l_in = [bm_h.verts.new((bx - hub_w * 0.5, y_spine_edge, (arch_r - 0.002) * math.sin(-math.pi * 0.5 + math.pi * (i / n_arc)))) for i in range(n_arc + 1)]
            r_r_in = [bm_h.verts.new((bx + hub_w * 0.5, y_spine_edge, (arch_r - 0.002) * math.sin(-math.pi * 0.5 + math.pi * (i / n_arc)))) for i in range(n_arc + 1)]

            for i in range(n_arc):
                bm_h.faces.new((r_l[i], r_r[i], r_r[i + 1], r_l[i + 1]))
                bm_h.faces.new((r_l[i], r_l[i + 1], r_l_in[i + 1], r_l_in[i]))
                bm_h.faces.new((r_r[i], r_r_in[i], r_r_in[i + 1], r_r[i + 1]))
            bmesh.ops.recalc_face_normals(bm_h, faces=list(bm_h.faces))
            hm = bpy.data.meshes.new(f"{name}_Hub_{h_i}")
            bm_h.to_mesh(hm)
            bm_h.free()
            ho = bpy.data.objects.new(f"{name}_Hub_{h_i}", hm)
            bpy.context.scene.collection.objects.link(ho)
            ho.data.materials.append(mat_foil if (h_i in (0, num_hubs - 1)) else mat_cover)
            kit.set_smooth_by_angle(ho, 55.0)
            local_parts.append(ho)

    # Optional vintage cream spine title plate inset between middle hubs
    if has_label_plate and mat_label is not None:
        kit.add_beveled_box(
            local_parts,
            f"{name}_SpinePlate",
            center=(0.0, y_spine_edge + spine_dir * (arch_bulge + 0.0012), 0.0),
            size=(length_x * 0.28, 0.003, thick_z * 0.56),
            bevel_width=0.0008,
            segments=1,
            mat=mat_label,
        )

    # Apply world stack placement (explicitly compose local loc/rot since view_layer isn't updated yet!)
    world_mat = (
        Matrix.Translation((offset_xy[0], offset_xy[1], z_bottom + hz))
        @ Euler((0.0, 0.0, math.radians(rot_z_deg)), "XYZ").to_matrix().to_4x4()
    )
    for o in local_parts:
        local_m = Matrix.Translation(o.location) @ o.rotation_euler.to_matrix().to_4x4()
        o.matrix_world = world_mat @ local_m
    return local_parts


def build_crimson_ribbon_bookmark(mat_ribbon: bpy.types.Material) -> bpy.types.Object:
    """
    Story detail: Draped crimson silk ribbon bookmark emerging gracefully from
    the second terracotta book's pages and flowing smoothly down the front-right
    side of the bottom teal volume onto the tabletop!
    """
    # Centerline path emerging cleanly from between the open right-side pages of Book 2 (z ~ 0.070m)
    # and cascading smoothly down past Book 1's page edge onto the tabletop!
    pts = [
        Vector((0.068, -0.015, 0.070)),
        Vector((0.102, -0.022, 0.068)),
        Vector((0.114, -0.025, 0.056)),
        Vector((0.119, -0.026, 0.036)),
        Vector((0.123, -0.024, 0.014)),
        Vector((0.130, -0.022, 0.0032)),
        Vector((0.143, -0.019, 0.0025)),
    ]
    bm = bmesh.new()
    w_half = 0.0068
    thick = 0.0016
    rings = []

    for i, p in enumerate(pts):
        if i == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[i + 1] - pts[i - 1]).normalized()
        # Keep ribbon width oriented smoothly across the drape
        side_hint = Vector((0.35, 0.94, 0.0)).normalized()
        norm = tang.cross(side_hint).normalized()
        side = norm.cross(tang).normalized()

        # Subtle swallowtail flare at bottom tip
        w_cur = w_half * (1.08 if i == len(pts) - 1 else 1.0)
        v_tl = bm.verts.new(p - side * w_cur + norm * (thick * 0.5))
        v_tr = bm.verts.new(p + side * w_cur + norm * (thick * 0.5))
        v_br = bm.verts.new(p + side * w_cur - norm * (thick * 0.5))
        v_bl = bm.verts.new(p - side * w_cur - norm * (thick * 0.5))
        rings.append((v_tl, v_tr, v_br, v_bl))

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new("CrimsonRibbonBookmark")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("CrimsonRibbonBookmark", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_ribbon)
    kit.set_smooth_by_angle(obj, 55.0)
    return obj


def build_top_note_and_brass_clip(
    z_top_book: float,
    mat_note: bpy.types.Material,
    mat_brass: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Story detail: Folded cream reading note peeking out of top sage journal + antique brass clip!"""
    parts: list[bpy.types.Object] = []

    # Small folded cream index-card reading slip peeking out from the right page edge of Book 4 (top sage journal)
    kit.add_beveled_box(
        parts,
        "TuckedReadingSlip",
        center=(0.072, 0.028, z_top_book - 0.018),
        size=(0.046, 0.034, 0.0022),
        bevel_width=0.0005,
        segments=1,
        mat=mat_note,
        rotation=(math.radians(2.0), math.radians(-2.0), math.radians(16.0)),
    )

    # Miniature antique-brass reading bookmark clip clipped neatly on the top-right edge of the top cover!
    clip_z = z_top_book + 0.0018
    kit.add_beveled_box(
        parts,
        "BrassClip_OuterL",
        center=(0.056, -0.012, clip_z),
        size=(0.034, 0.0032, 0.0026),
        bevel_width=0.0008,
        segments=1,
        mat=mat_brass,
        rotation=(0.0, 0.0, math.radians(12.0)),
    )
    kit.add_beveled_box(
        parts,
        "BrassClip_OuterR",
        center=(0.054, -0.024, clip_z),
        size=(0.030, 0.0032, 0.0026),
        bevel_width=0.0008,
        segments=1,
        mat=mat_brass,
        rotation=(0.0, 0.0, math.radians(12.0)),
    )
    kit.add_beveled_box(
        parts,
        "BrassClip_LoopEnd",
        center=(0.071, -0.015, clip_z),
        size=(0.0032, 0.014, 0.0026),
        bevel_width=0.0008,
        segments=1,
        mat=mat_brass,
        rotation=(0.0, 0.0, math.radians(12.0)),
    )
    return parts


def build() -> None:
    kit.clear_scene()

    # Cozy Room Bookcloth Palette (matching bookshelf_tall & Art Bible Family 5!)
    mat_teal = make_bookcloth_material("Mat_BookTeal", "#385B64", "#6B919A")
    mat_terra = make_bookcloth_material("Mat_BookTerracotta", "#A44E3A", "#D4866C")
    mat_ochre = make_bookcloth_material("Mat_BookOchre", "#C48E3B", "#E8BE72")
    mat_sage = make_bookcloth_material("Mat_BookSageTop", "#4A6D4E", "#7FA380", has_cover_border=True)
    mat_pages = make_deckle_pages_material()
    mat_foil = kit.make_metal_material(
        "Mat_GoldFoil", light_hex="#E7C66C", dark_hex="#AA8435", metallic=0.86, roughness=0.32
    )
    mat_ribbon = kit.make_fabric_material(
        "Mat_CrimsonSilkRibbon", base_hex="#9F352E", weave_scale=120.0, roughness=0.72, bump_strength=0.05
    )
    mat_label = kit.make_paper_material("Mat_SpineCreamLabel", base_hex="#F2E7D2", roughness=0.86)
    mat_note = kit.make_paper_material("Mat_TuckedCreamNote", base_hex="#F6EEDB", roughness=0.88)

    parts: list[bpy.types.Object] = []

    # 4 Organically Staggered Cozy Hardcovers (total stack height ~0.168m + top clip = 0.172m!)
    z0 = 0.0
    h1 = 0.048
    parts += build_hardcover_book(
        "Book1_TealAtlas",
        length_x=0.214,
        depth_y=0.156,
        thick_z=h1,
        z_bottom=z0,
        offset_xy=(0.0, 0.0),
        rot_z_deg=-4.0,
        mat_cover=mat_teal,
        mat_pages=mat_pages,
        mat_foil=mat_foil,
        num_hubs=4,
        spine_faces_front=True,
        has_label_plate=True,
        mat_label=mat_label,
    )

    z1 = z0 + h1
    h2 = 0.044
    parts += build_hardcover_book(
        "Book2_TerracottaNovel",
        length_x=0.198,
        depth_y=0.144,
        thick_z=h2,
        z_bottom=z1,
        offset_xy=(-0.004, 0.004),
        rot_z_deg=9.5,
        mat_cover=mat_terra,
        mat_pages=mat_pages,
        mat_foil=mat_foil,
        num_hubs=4,
        spine_faces_front=True,
    )

    z2 = z1 + h2
    h3 = 0.039
    parts += build_hardcover_book(
        "Book3_OchrePoetry",
        length_x=0.184,
        depth_y=0.134,
        thick_z=h3,
        z_bottom=z2,
        offset_xy=(0.005, -0.003),
        rot_z_deg=-8.0,
        mat_cover=mat_ochre,
        mat_pages=mat_pages,
        mat_foil=mat_foil,
        num_hubs=3,
        spine_faces_front=False,  # Show crisp striped deckle page fore-edge on front for rich visual rhythm!
    )

    z3 = z2 + h3
    h4 = 0.037
    parts += build_hardcover_book(
        "Book4_SageJournal",
        length_x=0.170,
        depth_y=0.126,
        thick_z=h4,
        z_bottom=z3,
        offset_xy=(-0.003, 0.002),
        rot_z_deg=12.0,
        mat_cover=mat_sage,
        mat_pages=mat_pages,
        mat_foil=mat_foil,
        num_hubs=2,
        spine_faces_front=True,
        has_label_plate=True,
        mat_label=mat_label,
    )

    # Story Details: Draped Crimson Silk Ribbon + Tucked Note + Antique Brass Reading Clip
    parts.append(build_crimson_ribbon_bookmark(mat_ribbon))
    parts += build_top_note_and_brass_clip(z3 + h4, mat_note, mat_foil)

    # Join into 1 single-draw-call mesh & align bottom-center at Z_min = 0.000m
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()

    asset = bpy.context.active_object
    asset.name = "CozyBooksStack"
    asset.data.name = "CozyBooksStackMesh"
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
    # Safety check inside 0.240m x 0.240m x 0.180m
    xs = [v.co.x for v in asset.data.vertices]
    ys = [v.co.y for v in asset.data.vertices]
    zs = [v.co.z for v in asset.data.vertices]
    s_fix = min(1.0, 0.238 / max(max(xs) - min(xs), 1e-4), 0.238 / max(max(ys) - min(ys), 1e-4), 0.180 / max(max(zs) - min(zs), 1e-4))
    if s_fix < 0.999:
        for v in asset.data.vertices:
            v.co *= s_fix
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
    bpy.ops.uv.smart_project(angle_limit=math.radians(58.0), island_margin=0.006, area_weight=0.0)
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
        warm_ao_floor=(0.72, 0.67, 0.62),
        orm_ao_floor=0.58,
        strip_local_art_uv=True,
    )

    kit.assign_single_orm_material(
        asset,
        asset_id=ASSET_ID,
        img_base=img_base,
        img_orm=img_orm,
        img_norm=img_norm,
        normal_strength=0.50,
    )

    # Export Draco + WebP GLB (Secondary budget <= 65 KB!)
    chosen_q, size_kb = kit.export_budget_draco_glb(
        asset,
        glb_path=GLB_PATH,
        max_kb=56.0,
        qualities=(84, 78, 72, 66, 60, 52),
    )
    print(f"[{ASSET_ID}] Exported {GLB_PATH} (WebP q={chosen_q}, {size_kb:.1f} KB)")

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[{ASSET_ID}] Saved {BLEND_PATH}")

    rep = validator.validate_blender_object(
        asset,
        tier="secondary",
        cells=(1, 1),
        height_m=0.18,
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
        closeup_focus=(0.03, -0.05, 0.10),
    )
    print(f"[{ASSET_ID}] Rendered audit views: {paths}")


if __name__ == "__main__":
    build()
