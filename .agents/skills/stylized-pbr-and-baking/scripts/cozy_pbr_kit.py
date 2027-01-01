"""
Cozy Room — Reusable Stylized PBR Shader Kit & Cycles OptiX ORM Baker (Blender 5.3+)

Import from any `assets-src/<catalog_id>/build_<catalog_id>.py` script:
    import os, sys
    sys.path.insert(0, os.path.join(r"E:\\game", ".agents", "skills", "stylized-pbr-and-baking", "scripts"))
    import cozy_pbr_kit as kit

Safety contract:
  - NEVER calls `bpy.ops.wm.read_factory_settings()` (preserves live Blender MCP add-on).
  - Looks up shader nodes strictly by `node.type` (safe in any Blender UI locale).
  - Exports strictly 1 UV channel (`TEXCOORD_0`) and 1 glTF 2.0 ORM-packed material
    (plus optional Emissive) with Draco + adaptive WebP size budget.
"""

from __future__ import annotations

import math
import os
from typing import Iterable, Optional

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector


# ==============================================================================
# SCENE, COLOR & GEOMETRY HELPERS
# ==============================================================================


def clear_scene() -> None:
    """Safely clears objects and orphan data-blocks without unloading Blender MCP."""
    if bpy.context.active_object and bpy.context.active_object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh, do_unlink=True)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat, do_unlink=True)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img, do_unlink=True)
    for cam in list(bpy.data.cameras):
        bpy.data.cameras.remove(cam, do_unlink=True)
    for lgt in list(bpy.data.lights):
        bpy.data.lights.remove(lgt, do_unlink=True)
    for ng in list(bpy.data.node_groups):
        bpy.data.node_groups.remove(ng, do_unlink=True)
    for lib in list(bpy.data.libraries):
        bpy.data.libraries.remove(lib)
    try:
        bpy.ops.outliner.orphans_purge(
            do_local_ids=True, do_linked_ids=True, do_recursive=True
        )
    except Exception:
        pass


def hex_to_linear(hex_str: str) -> tuple[float, float, float, float]:
    """Converts sRGB hex (e.g. '#B9824D') to Blender linear RGBA."""
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))

    def _s2l(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (_s2l(r), _s2l(g), _s2l(b), 1.0)


def scale_linear_rgb(
    rgba: tuple[float, float, float, float], factor: float
) -> tuple[float, float, float, float]:
    return (
        min(1.0, max(0.0, rgba[0] * factor)),
        min(1.0, max(0.0, rgba[1] * factor)),
        min(1.0, max(0.0, rgba[2] * factor)),
        rgba[3],
    )


def set_smooth_by_angle(obj: bpy.types.Object, angle_deg: float = 38.0) -> None:
    """Applies crisp smooth-by-angle shading compatible with Blender 4.1–5.3+."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    limit = math.radians(angle_deg)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0.0) <= limit
        else:
            e.smooth = False
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def stamp_local_art_uv(obj: bpy.types.Object, mode: str = "xz_norm") -> None:
    """
    Writes a pre-join 'LocalArt' UV channel from local bounding-box coords so
    artwork shaders (postcards, book spine gold bands, dipped vase feet, painted
    canvases) survive `bpy.ops.object.join()`. Deleted automatically after baking.
    """
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    art_layer = bm.loops.layers.uv.get("LocalArt")
    if art_layer is None:
        art_layer = bm.loops.layers.uv.new("LocalArt")

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)
    dx = max(max_x - min_x, 1e-6)
    dy = max(max_y - min_y, 1e-6)
    dz = max(max_z - min_z, 1e-6)

    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            if mode == "xz_norm":
                u, v = (co.x - min_x) / dx, (co.z - min_z) / dz
            elif mode == "yz_spine":
                u, v = (co.y - min_y) / dy, (co.z - min_z) / dz
            elif mode == "xy_hbook":
                u, v = (co.y - min_y) / dy, (co.x - min_x) / dx
            elif mode == "xy_top":
                u, v = (co.x - min_x) / dx, (co.y - min_y) / dy
            else:
                u, v = (co.x - min_x) / dx, (co.z - min_z) / dz
            loop[art_layer].uv = (u, v)

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def add_beveled_box(
    parts: list[bpy.types.Object],
    name: str,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    bevel_width: float = 0.004,
    segments: int = 2,
    mat: Optional[bpy.types.Material] = None,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    smooth_angle: float = 38.0,
    local_art_mode: Optional[str] = None,
) -> bpy.types.Object:
    """Creates a Cozy Room beveled box (never a raw 90-degree CG primitive)."""
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    effective_bevel = min(max(bevel_width, 0.001), min(sx, sy, sz) * 0.28)
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=effective_bevel,
        offset_type="OFFSET",
        segments=max(1, segments),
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
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rotation, "XYZ")
    if mat is not None:
        obj.data.materials.append(mat)
    set_smooth_by_angle(obj, smooth_angle)
    if local_art_mode:
        stamp_local_art_uv(obj, local_art_mode)
    parts.append(obj)
    return obj


def unwrap_smart_with_priority(
    obj: bpy.types.Object,
    priority_vgroup: Optional[str] = None,
    priority_scale: float = 2.0,
    island_margin: float = 0.006,
    angle_limit_deg: float = 66.0,
) -> bpy.types.MeshUVLoopLayer:
    """
    Creates an active 'BakeUV' layer, runs smart_project, optionally boosts texel
    density for faces inside `priority_vgroup`, and repacks cleanly with margin.
    """
    bake_uv = obj.data.uv_layers.get("BakeUV")
    if bake_uv is None:
        bake_uv = obj.data.uv_layers.new(name="BakeUV")
    obj.data.uv_layers.active = bake_uv
    bake_uv.active_render = True

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(angle_limit_deg),
        island_margin=island_margin,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    if priority_vgroup and priority_vgroup in obj.vertex_groups:
        vg_idx = obj.vertex_groups[priority_vgroup].index
        p_verts = {
            v.index for v in obj.data.vertices if any(g.group == vg_idx for g in v.groups)
        }
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        uv_lay = bm.loops.layers.uv.get("BakeUV")
        if uv_lay is not None:
            p_loops = [
                lp for f in bm.faces if all(v.index in p_verts for v in f.verts) for lp in f.loops
            ]
            if p_loops:
                cu = sum(lp[uv_lay].uv.x for lp in p_loops) / len(p_loops)
                cv = sum(lp[uv_lay].uv.y for lp in p_loops) / len(p_loops)
                for lp in p_loops:
                    lp[uv_lay].uv.x = cu + (lp[uv_lay].uv.x - cu) * priority_scale
                    lp[uv_lay].uv.y = cv + (lp[uv_lay].uv.y - cv) * priority_scale
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()

        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=island_margin)
        bpy.ops.object.mode_set(mode="OBJECT")

    return bake_uv


def add_beveled_cylinder(
    parts: list[bpy.types.Object],
    name: str,
    center: tuple[float, float, float],
    r_bottom: float,
    r_top: float,
    depth: float,
    verts: int = 16,
    bevel_width: float = 0.002,
    mat: Optional[bpy.types.Material] = None,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """Creates a Cozy Room turned/beveled cylinder with smooth side normals."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=r_bottom,
        radius2=r_top,
        depth=depth,
    )
    cap_edges = [
        e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 0.65
    ]
    if cap_edges and bevel_width > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=cap_edges,
            offset=min(bevel_width, min(r_bottom, r_top, depth) * 0.25),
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
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rotation, "XYZ")
    if mat is not None:
        obj.data.materials.append(mat)
    set_smooth_by_angle(obj, 42.0)
    parts.append(obj)
    return obj


# ==============================================================================
# 6-FAMILY STYLIZED REALISM SHADER BUILDERS (WITH SUBTLE CURVATURE EDGE LIFT)
# ==============================================================================


def _add_subtle_edge_lift(
    nt: bpy.types.NodeTree,
    base_socket: bpy.types.NodeSocket,
    edge_hex: str,
    strength: float = 0.14,
) -> bpy.types.NodeSocket:
    """
    Blends a subtle stylized warm highlight along convex beveled edges using
    Cycles Geometry.Pointiness so bevels read crisply on 360x800 Android screens.
    """
    if strength <= 0.0:
        return base_socket
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    edge_map = nt.nodes.new("ShaderNodeMapRange")
    edge_map.clamp = True
    edge_map.inputs["From Min"].default_value = 0.515
    edge_map.inputs["From Max"].default_value = 0.585
    edge_map.inputs["To Min"].default_value = 0.0
    edge_map.inputs["To Max"].default_value = strength
    nt.links.new(geom.outputs["Pointiness"], edge_map.inputs["Value"])

    mix_edge = nt.nodes.new("ShaderNodeMix")
    mix_edge.data_type = "RGBA"
    mix_edge.inputs["B"].default_value = hex_to_linear(edge_hex)
    nt.links.new(edge_map.outputs["Result"], mix_edge.inputs["Factor"])
    nt.links.new(base_socket, mix_edge.inputs["A"])
    return mix_edge.outputs["Result"]


def make_wood_material(
    name: str,
    col_light_hex: str = "#B9824D",
    col_dark_hex: str = "#7A5132",
    grain_axis: str = "X",
    rough_base: float = 0.50,
    edge_lift_hex: str = "#D9AC79",
    edge_lift_strength: float = 0.12,
    plank_seed: float = 0.0,
) -> bpy.types.Material:
    """Family 1: Warm stylized wood with directional grain, subtle bevel wear, and satin bump."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Location"].default_value = (
        plank_seed * 3.1,
        plank_seed * 1.7,
        plank_seed * 2.3,
    )
    if grain_axis == "Z":
        mapping.inputs["Scale"].default_value = (18.0, 18.0, 1.4)
    elif grain_axis == "X":
        mapping.inputs["Scale"].default_value = (1.4, 18.0, 18.0)
    else:
        mapping.inputs["Scale"].default_value = (18.0, 1.4, 18.0)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.5
    noise.inputs["Detail"].default_value = 7.0
    noise.inputs["Roughness"].default_value = 0.62
    noise.inputs["Distortion"].default_value = 0.45
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "X" if grain_axis != "X" else "Y"
    wave.wave_profile = "SIN"
    wave.inputs["Scale"].default_value = 4.2
    wave.inputs["Distortion"].default_value = 4.6
    wave.inputs["Detail"].default_value = 3.5
    nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])

    mix_grain = nt.nodes.new("ShaderNodeMix")
    mix_grain.data_type = "FLOAT"
    mix_grain.inputs["Factor"].default_value = 0.48
    nt.links.new(noise.outputs["Fac"], mix_grain.inputs["A"])
    nt.links.new(wave.outputs["Fac"], mix_grain.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear(col_dark_hex)
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = hex_to_linear(col_light_hex)
    nt.links.new(mix_grain.outputs["Result"], ramp.inputs["Fac"])

    col_out = _add_subtle_edge_lift(nt, ramp.outputs["Color"], edge_lift_hex, edge_lift_strength)
    nt.links.new(col_out, bsdf.inputs["Base Color"])

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["To Min"].default_value = max(0.40, rough_base - 0.05)
    r_map.inputs["To Max"].default_value = min(0.76, rough_base + 0.07)
    nt.links.new(wave.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.07
    bump.inputs["Distance"].default_value = 0.0018
    nt.links.new(mix_grain.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_fabric_material(
    name: str,
    base_hex: str = "#D9A441",
    weave_scale: float = 78.0,
    roughness: float = 0.90,
    bump_strength: float = 0.09,
) -> bpy.types.Material:
    """Family 2: Warm woven slub / bouclé / linen fabric with matte roughness and subtle fold highlight."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    wave_x = nt.nodes.new("ShaderNodeTexWave")
    wave_x.wave_type = "BANDS"
    wave_x.bands_direction = "X"
    wave_x.inputs["Scale"].default_value = weave_scale
    wave_x.inputs["Distortion"].default_value = 0.8
    nt.links.new(tc.outputs["Object"], wave_x.inputs["Vector"])

    wave_y = nt.nodes.new("ShaderNodeTexWave")
    wave_y.wave_type = "BANDS"
    wave_y.bands_direction = "Y"
    wave_y.inputs["Scale"].default_value = weave_scale * 0.92
    wave_y.inputs["Distortion"].default_value = 0.8
    nt.links.new(tc.outputs["Object"], wave_y.inputs["Vector"])

    weave_mix = nt.nodes.new("ShaderNodeMix")
    weave_mix.data_type = "FLOAT"
    weave_mix.inputs["Factor"].default_value = 0.5
    nt.links.new(wave_x.outputs["Fac"], weave_mix.inputs["A"])
    nt.links.new(wave_y.outputs["Fac"], weave_mix.inputs["B"])

    c_main = hex_to_linear(base_hex)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.20
    ramp.color_ramp.elements[0].color = scale_linear_rgb(c_main, 0.84)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = scale_linear_rgb(c_main, 1.04)
    nt.links.new(weave_mix.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = min(0.98, max(0.84, roughness))
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.0012
    nt.links.new(weave_mix.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_metal_material(
    name: str,
    light_hex: str = "#DFBE65",
    dark_hex: str = "#A88438",
    metallic: float = 0.84,
    roughness: float = 0.34,
) -> bpy.types.Material:
    """Family 3: Warm brushed antique brass / blackened iron / copper (roughness >= 0.26)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 22.0
    noise.inputs["Detail"].default_value = 3.5
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_to_linear(dark_hex)
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = hex_to_linear(light_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Metallic"].default_value = min(0.92, max(0.76, metallic))
    bsdf.inputs["Roughness"].default_value = min(0.50, max(0.26, roughness))
    return mat


def make_ceramic_material(
    name: str,
    glaze_hex: str = "#F2E8DC",
    speckle_hex: str = "#78604C",
    roughness: float = 0.30,
    dipped_clay_hex: Optional[str] = None,
    foot_ratio: float = 0.28,
) -> bpy.types.Material:
    """Family 4: Hand-thrown speckled stoneware or unglazed terracotta (optional LocalArt dipped foot)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 64.0
    noise.inputs["Detail"].default_value = 2.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    speck = nt.nodes.new("ShaderNodeValToRGB")
    speck.color_ramp.elements[0].position = 0.67
    speck.color_ramp.elements[0].color = hex_to_linear(glaze_hex)
    speck.color_ramp.elements[1].position = 0.75
    speck.color_ramp.elements[1].color = hex_to_linear(speckle_hex)
    nt.links.new(noise.outputs["Fac"], speck.inputs["Fac"])

    if dipped_clay_hex:
        uv_node = nt.nodes.new("ShaderNodeUVMap")
        uv_node.uv_map = "LocalArt"
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(uv_node.outputs["UV"], sep.inputs["Vector"])

        foot_mask = nt.nodes.new("ShaderNodeMapRange")
        foot_mask.clamp = True
        foot_mask.inputs["From Min"].default_value = max(0.02, foot_ratio - 0.02)
        foot_mask.inputs["From Max"].default_value = min(0.98, foot_ratio + 0.02)
        foot_mask.inputs["To Min"].default_value = 1.0
        foot_mask.inputs["To Max"].default_value = 0.0
        nt.links.new(sep.outputs["Y"], foot_mask.inputs["Value"])

        mix_col = nt.nodes.new("ShaderNodeMix")
        mix_col.data_type = "RGBA"
        mix_col.inputs["B"].default_value = hex_to_linear(dipped_clay_hex)
        nt.links.new(foot_mask.outputs["Result"], mix_col.inputs["Factor"])
        nt.links.new(speck.outputs["Color"], mix_col.inputs["A"])
        nt.links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])

        mix_r = nt.nodes.new("ShaderNodeMix")
        mix_r.data_type = "FLOAT"
        mix_r.inputs["A"].default_value = roughness
        mix_r.inputs["B"].default_value = 0.84
        nt.links.new(foot_mask.outputs["Result"], mix_r.inputs["Factor"])
        nt.links.new(mix_r.outputs["Result"], bsdf.inputs["Roughness"])
    else:
        nt.links.new(speck.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def make_paper_material(
    name: str,
    base_hex: str = "#F6F0E4",
    roughness: float = 0.88,
) -> bpy.types.Material:
    """Family 5: Fibrous warm kraft / deckle paper / cloth book cover."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 36.0
    noise.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    c_main = hex_to_linear(base_hex)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = scale_linear_rgb(c_main, 0.86)
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = c_main
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = min(0.95, max(0.80, roughness))
    return mat


def make_foliage_material(
    name: str,
    deep_hex: str = "#3F6B43",
    tip_hex: str = "#6D9455",
    roughness: float = 0.48,
) -> bpy.types.Material:
    """Family 6: Stylized warm botanical foliage with sunlit yellow-green variation."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 5.5
    noise.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_to_linear(deep_hex)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = hex_to_linear(tip_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = min(0.58, max(0.42, roughness))
    return mat


# ==============================================================================
# CYCLES OPTIX/CUDA 2x SSAA ORM BAKING & SINGLE-MATERIAL GLB EXPORTER
# ==============================================================================


def configure_cycles_gpu(scene: bpy.types.Scene, samples: int = 32) -> bool:
    """Configures Cycles with OptiX -> CUDA -> CPU fallback safely."""
    scene.render.engine = "CYCLES"
    used_gpu = False
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for dev_type in ("OPTIX", "CUDA"):
            prefs.compute_device_type = dev_type
            prefs.get_devices()
            matching = [d for d in prefs.devices if d.type == dev_type]
            if matching:
                for d in prefs.devices:
                    d.use = d.type == dev_type
                scene.cycles.device = "GPU"
                used_gpu = True
                break
    except Exception:
        used_gpu = False
    if not used_gpu:
        scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.render.bake.margin = 5
    scene.render.bake.use_clear = True
    return used_gpu


def _downsample_np(arr: np.ndarray, factor: int, is_normal: bool = False) -> np.ndarray:
    if factor <= 1:
        return arr.astype(np.float32)
    h_out = arr.shape[0] // factor
    ds = arr.reshape((h_out, factor, h_out, factor, 4)).mean(axis=(1, 3))
    if is_normal:
        n = ds[:, :, :3] * 2.0 - 1.0
        lens = np.linalg.norm(n, axis=2, keepdims=True)
        n = n / np.maximum(lens, 1e-6)
        ds[:, :, :3] = np.clip(n * 0.5 + 0.5, 0.0, 1.0)
    ds[:, :, 3] = 1.0
    return ds.astype(np.float32)


def bake_cozy_orm_maps(
    obj: bpy.types.Object,
    asset_id: str,
    tex_dir: str,
    bake_res: int = 1024,
    base_res: int = 512,
    orm_res: int = 256,
    normal_res: int = 256,
    ao_distance: float = 0.42,
    ao_samples: int = 48,
    warm_ao_floor: tuple[float, float, float] = (0.68, 0.63, 0.59),
    orm_ao_floor: float = 0.50,
    strip_local_art_uv: bool = True,
) -> tuple[bpy.types.Image, bpy.types.Image, bpy.types.Image]:
    """
    Runs 2x-supersampled Cycles baking of BaseColor (with warm espresso AO baked
    in), ORM (R=AO, G=Roughness, B=Metallic), and renormalized Tangent Normal.
    Saves & packs PNGs under `tex_dir`, cleans temp images, and removes auxiliary
    `LocalArt` UV channel so GLB ships strictly 1 UV channel.
    """
    os.makedirs(tex_dir, exist_ok=True)
    scene = bpy.context.scene
    used_gpu = configure_cycles_gpu(scene, samples=32)
    print(f"[{asset_id}] Baking {bake_res}px Cycles ORM suite (GPU={used_gpu})...")

    def _new_img(name: str, is_data: bool = False) -> bpy.types.Image:
        img = bpy.data.images.new(
            name, width=bake_res, height=bake_res, alpha=False, float_buffer=False
        )
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        return img

    img_albedo = _new_img(f"_{asset_id}_albedo_raw", is_data=False)
    img_ao = _new_img(f"_{asset_id}_ao_raw", is_data=True)
    img_rough = _new_img(f"_{asset_id}_rough_raw", is_data=True)
    img_metal = _new_img(f"_{asset_id}_metal_raw", is_data=True)
    img_normal = _new_img(f"_{asset_id}_normal_raw", is_data=True)

    tex_nodes = []
    for mat in obj.data.materials:
        if mat is None or not mat.use_nodes:
            continue
        nt = mat.node_tree
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.name = "__BAKE_TARGET__"
        nt.nodes.active = tn
        tex_nodes.append((mat, tn))

    def _set_target(img: bpy.types.Image) -> None:
        for _, tn in tex_nodes:
            tn.image = img
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj

    # 1. Pure Diffuse Albedo
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    _set_target(img_albedo)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, margin=5, use_clear=True)

    # 2. Smooth Cycles AO
    scene.cycles.samples = ao_samples
    scene.cycles.use_denoising = True
    prev_world = scene.world
    bake_world = bpy.data.worlds.new(f"_{asset_id}_BakeWorld")
    bake_world.light_settings.distance = ao_distance
    scene.world = bake_world
    _set_target(img_ao)
    bpy.ops.object.bake(type="AO", margin=5, use_clear=True)
    scene.world = prev_world
    bpy.data.worlds.remove(bake_world, do_unlink=True)

    # 3. Roughness
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    _set_target(img_rough)
    bpy.ops.object.bake(type="ROUGHNESS", margin=5, use_clear=True)

    # 4. Tangent Normal
    scene.cycles.samples = 8
    _set_target(img_normal)
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=5, use_clear=True)

    # 5. Metallic via emission override (node lookup strictly by type!)
    orig_links = []
    for mat, _ in tex_nodes:
        nt = mat.node_tree
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        orig_from = out.inputs["Surface"].links[0].from_socket
        orig_links.append((nt, out, orig_from))
        em = nt.nodes.new("ShaderNodeEmission")
        em.name = "__METAL_EMIT__"
        mv = float(bsdf.inputs["Metallic"].default_value)
        em.inputs["Color"].default_value = (mv, mv, mv, 1.0)
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])

    scene.cycles.samples = 4
    _set_target(img_metal)
    bpy.ops.object.bake(type="EMIT", margin=5, use_clear=True)

    for nt, out, orig_from in orig_links:
        nt.links.new(orig_from, out.inputs["Surface"])

    def _to_np(img: bpy.types.Image) -> np.ndarray:
        arr = np.empty(bake_res * bake_res * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        return arr.reshape((bake_res, bake_res, 4))

    albedo_np = _to_np(img_albedo)
    ao_np = _to_np(img_ao)
    rough_np = _to_np(img_rough)
    metal_np = _to_np(img_metal)
    normal_np = _to_np(img_normal)

    # Warm espresso-amber AO bake into albedo (never cold dead gray shadows!)
    ao_s = np.clip(ao_np[:, :, 0:1], 0.0, 1.0)
    rf, gf, bf = warm_ao_floor
    albedo_final = albedo_np.copy()
    albedo_final[:, :, 0:1] = np.clip(albedo_np[:, :, 0:1] * (rf + (1.0 - rf) * ao_s), 0.0, 1.0)
    albedo_final[:, :, 1:2] = np.clip(albedo_np[:, :, 1:2] * (gf + (1.0 - gf) * ao_s), 0.0, 1.0)
    albedo_final[:, :, 2:3] = np.clip(albedo_np[:, :, 2:3] * (bf + (1.0 - bf) * ao_s), 0.0, 1.0)
    albedo_final[:, :, 3] = 1.0

    orm_np = np.ones((bake_res, bake_res, 4), dtype=np.float32)
    # Lift ORM.Red aoMap floor so Three.js does not double-crush enclosed shelf cavities!
    ao_raw = np.clip(ao_np[:, :, 0], 0.0, 1.0)
    orm_np[:, :, 0] = np.clip(orm_ao_floor + (1.0 - orm_ao_floor) * ao_raw, 0.0, 1.0)
    orm_np[:, :, 1] = np.clip(rough_np[:, :, 0], 0.08, 0.99)
    orm_np[:, :, 2] = np.clip(metal_np[:, :, 0], 0.0, 1.0)
    orm_np[:, :, 3] = 1.0

    albedo_out = _downsample_np(albedo_final, max(1, bake_res // base_res), is_normal=False)
    orm_out = _downsample_np(orm_np, max(1, bake_res // orm_res), is_normal=False)
    normal_out = _downsample_np(normal_np, max(1, bake_res // normal_res), is_normal=True)

    def _save_img(name: str, arr: np.ndarray, filepath: str, is_data: bool) -> bpy.types.Image:
        res = arr.shape[0]
        img = bpy.data.images.new(name, width=res, height=res, alpha=False, float_buffer=False)
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        img.pixels.foreach_set(arr.ravel())
        img.filepath_raw = filepath
        img.file_format = "PNG"
        img.save()
        img.pack()
        return img

    final_base = _save_img(
        f"{asset_id}_BaseColor",
        albedo_out,
        os.path.join(tex_dir, f"{asset_id}_basecolor.png"),
        is_data=False,
    )
    final_orm = _save_img(
        f"{asset_id}_ORM",
        orm_out,
        os.path.join(tex_dir, f"{asset_id}_orm.png"),
        is_data=True,
    )
    final_norm = _save_img(
        f"{asset_id}_Normal",
        normal_out,
        os.path.join(tex_dir, f"{asset_id}_normal.png"),
        is_data=True,
    )

    for tmp in (img_albedo, img_ao, img_rough, img_metal, img_normal):
        bpy.data.images.remove(tmp, do_unlink=True)

    if strip_local_art_uv and len(obj.data.uv_layers) > 1:
        keep_layer = obj.data.uv_layers.active or obj.data.uv_layers[0]
        keep_name = keep_layer.name
        for uv_l in list(obj.data.uv_layers):
            if uv_l.name != keep_name:
                obj.data.uv_layers.remove(uv_l)
        obj.data.uv_layers[0].active = True
        obj.data.uv_layers[0].active_render = True

    return final_base, final_orm, final_norm


def assign_single_orm_material(
    obj: bpy.types.Object,
    asset_id: str,
    img_base: bpy.types.Image,
    img_orm: bpy.types.Image,
    img_norm: bpy.types.Image,
    img_emissive: Optional[bpy.types.Image] = None,
    normal_strength: float = 0.55,
    emissive_strength: float = 1.0,
) -> bpy.types.Material:
    """Assigns STRICTLY 1 glTF 2.0 ORM-packed material (1 draw call)."""
    mat = bpy.data.materials.new(f"Mat_{asset_id}_Baked")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_base = nt.nodes.new("ShaderNodeTexImage")
    tex_base.image = img_base
    tex_base.location = (-360, 260)
    nt.links.new(tex_base.outputs["Color"], bsdf.inputs["Base Color"])

    tex_orm = nt.nodes.new("ShaderNodeTexImage")
    tex_orm.image = img_orm
    tex_orm.location = (-360, -20)

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.location = (-80, -20)
    nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    gltf_ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    gltf_ng.interface.new_socket(
        name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat"
    )
    gltf_node = nt.nodes.new("ShaderNodeGroup")
    gltf_node.node_tree = gltf_ng
    gltf_node.location = (220, -260)
    nt.links.new(sep.outputs["Red"], gltf_node.inputs["Occlusion"])

    tex_norm = nt.nodes.new("ShaderNodeTexImage")
    tex_norm.image = img_norm
    tex_norm.location = (-360, -320)

    norm_map = nt.nodes.new("ShaderNodeNormalMap")
    norm_map.inputs["Strength"].default_value = normal_strength
    norm_map.location = (-80, -320)
    nt.links.new(tex_norm.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    if img_emissive is not None:
        tex_em = nt.nodes.new("ShaderNodeTexImage")
        tex_em.image = img_emissive
        tex_em.location = (-360, 520)
        nt.links.new(tex_em.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for m in list(bpy.data.materials):
        if m != mat and m.users == 0:
            bpy.data.materials.remove(m)
    return mat


def export_budget_draco_glb(
    objects: bpy.types.Object | Iterable[bpy.types.Object],
    glb_path: str,
    max_kb: float = 98.0,
    qualities: tuple[int, ...] = (76, 68, 60, 52, 46, 40),
) -> tuple[int, float]:
    """
    Exports selected object(s) to Y-up Draco + WebP `.glb`, adapting WebP quality
    until file size fits under `max_kb`. Returns `(chosen_quality, final_size_kb)`.
    """
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    obj_list = [objects] if isinstance(objects, bpy.types.Object) else list(objects)

    bpy.ops.object.select_all(action="DESELECT")
    for o in obj_list:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obj_list[0]

    chosen_q = qualities[-1]
    size_kb = 0.0
    for q in qualities:
        chosen_q = q
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_apply=True,
            export_normals=True,
            export_tangents=False,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=q,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=10,
            export_draco_position_quantization=11,
            export_draco_normal_quantization=8,
            export_draco_texcoord_quantization=9,
        )
        size_kb = os.path.getsize(glb_path) / 1024.0
        if size_kb <= max_kb:
            break
    return chosen_q, size_kb
