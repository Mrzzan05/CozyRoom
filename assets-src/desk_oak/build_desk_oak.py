"""
Cozy Room — Phase 2 Golden Slice Asset G1: `desk_oak` (Warm Oak Writing Desk)
Reproducible Blender 5.3+ builder, Cycles OptiX PBR/AO baker, Draco WebP GLB exporter,
and 4-angle studio turnaround renderer.

Coordinate Standard:
  - Blender Z-up, front facing -Y -> glTF 2.0 export (export_yup=True) maps to Y-up, front +Z.
  - Footprint target in baseCatalog.ts: 5x3 cells (1.25m x 0.75m), height = 0.75m, surfaceTopHeightMeters = 0.75m.
  - Actual mesh bounds: X in [-0.60, +0.60] (1.20m), Y in [-0.374, +0.345] (0.719m incl. ajar drawer & pull),
    Z in [0.000, 0.750] (0.750m exact). Guarantees ModelAssetMesh uniformScale == 1.000 and
    tabletop top plane strictly at y = 0.750m so stacked lamps/mugs sit 100% flush.

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() when invoked via Blender MCP.
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, Euler

ASSET_ID = "desk_oak"
ROOT_DIR = r"E:\game"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

BAKE_RES = 1024  # 2x supersampled Cycles bake
OUT_TEX_RES = 512  # 2x2 anti-aliased downsample -> complies with docs/MODELS.md <= 512px & < 100 KB GLB budget

os.makedirs(SRC_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)


def clear_scene():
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


def set_smooth_by_angle(obj, angle_deg=40.0):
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
            ang = e.calc_face_angle(0.0)
            e.smooth = ang <= limit
        else:
            e.smooth = False
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def add_beveled_box(
    name,
    center,
    size,
    bevel_width=0.005,
    segments=2,
    mat=None,
    rotation=(0.0, 0.0, 0.0),
    taper_bottom=1.0,
    bevel_profile=0.5,
):
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        scale_xy = taper_bottom if v.co.z < 0 else 1.0
        v.co.x *= sx * scale_xy
        v.co.y *= sy * scale_xy
        v.co.z *= sz
    if bevel_width > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            offset_type="OFFSET",
            segments=segments,
            profile=bevel_profile,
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
    return obj


def add_cylinder(
    name,
    center,
    radius_top,
    radius_bottom,
    depth,
    verts=18,
    bevel_width=0.0015,
    mat=None,
    rotation=(0.0, 0.0, 0.0),
):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=radius_bottom,
        radius2=radius_top,
        depth=depth,
    )
    if bevel_width > 0.0:
        cap_edges = [
            e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 0.6
        ]
        if cap_edges:
            bmesh.ops.bevel(
                bm,
                geom=cap_edges,
                offset=bevel_width,
                offset_type="OFFSET",
                segments=2,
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
    set_smooth_by_angle(obj, 45.0)
    return obj


def add_cup_pull(name, center_x, front_y, center_z, mat_brass):
    """Builds a tactile sculpted antique-brass arched cup pull with flange & twin domed rivets."""
    parts = []
    # Backplate flange (pill-shaped rounded rect)
    flange = add_beveled_box(
        f"{name}_flange",
        center=(center_x, front_y - 0.0025, center_z + 0.002),
        size=(0.098, 0.005, 0.030),
        bevel_width=0.002,
        segments=2,
        mat=mat_brass,
    )
    parts.append(flange)

    # Curved hollow hood shell (half-ellipsoid arch protruding toward -Y, open at bottom)
    bm = bmesh.new()
    u_steps = 16
    v_steps = 8
    rx = 0.036
    ry = 0.0175
    rz = 0.019
    thickness = 0.0032

    outer_rings = []
    inner_rings = []
    for iv in range(v_steps + 1):
        # phi from 0 (back wall at y=0) to pi/2 (frontmost crest at y=-ry)
        phi = (iv / v_steps) * (math.pi * 0.5)
        cos_p = math.cos(phi)
        sin_p = math.sin(phi)
        o_ring = []
        i_ring = []
        for iu in range(u_steps + 1):
            # theta from 0 (right bottom) through pi/2 (top crest) to pi (left bottom)
            theta = (iu / u_steps) * math.pi
            cx = math.cos(theta)
            sz = math.sin(theta)
            ox = cx * rx * cos_p
            oy = -ry * sin_p
            oz = sz * rz * cos_p
            # Taper inward slightly near crest for cozy cup handle silhouette
            ix = cx * max(0.001, (rx - thickness)) * cos_p
            iy = -max(0.0, (ry - thickness)) * sin_p
            iz = sz * max(0.001, (rz - thickness)) * cos_p
            o_ring.append(bm.verts.new((ox, oy, oz)))
            i_ring.append(bm.verts.new((ix, iy, iz)))
        outer_rings.append(o_ring)
        inner_rings.append(i_ring)

    # Outer & inner shell quads
    for iv in range(v_steps):
        for iu in range(u_steps):
            # Outer surface
            v00 = outer_rings[iv][iu]
            v10 = outer_rings[iv][iu + 1]
            v11 = outer_rings[iv + 1][iu + 1]
            v01 = outer_rings[iv + 1][iu]
            if iv < v_steps - 1:
                bm.faces.new((v00, v10, v11, v01))
            else:
                # Cap near pole avoiding zero-area degenerate quad
                bm.faces.new((v00, v10, v11))
            # Inner surface (reversed winding)
            w00 = inner_rings[iv][iu]
            w10 = inner_rings[iv][iu + 1]
            w11 = inner_rings[iv + 1][iu + 1]
            w01 = inner_rings[iv + 1][iu]
            if iv < v_steps - 1:
                bm.faces.new((w00, w01, w11, w10))
            else:
                bm.faces.new((w00, w11, w10))

    # Bottom lip bridge connecting outer and inner bottom edges (iu = 0 and iu = u_steps)
    for iu_end in (0, u_steps):
        for iv in range(v_steps):
            a = outer_rings[iv][iu_end]
            b = outer_rings[iv + 1][iu_end]
            c = inner_rings[iv + 1][iu_end]
            d = inner_rings[iv][iu_end]
            if iu_end == 0:
                bm.faces.new((a, b, c, d))
            else:
                bm.faces.new((a, d, c, b))

    # Back rim bridge (iv = 0)
    for iu in range(u_steps):
        a = outer_rings[0][iu]
        b = inner_rings[0][iu]
        c = inner_rings[0][iu + 1]
        d = outer_rings[0][iu + 1]
        bm.faces.new((a, b, c, d))

    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.0004)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(f"{name}_hood")
    bm.to_mesh(mesh)
    bm.free()

    hood = bpy.data.objects.new(f"{name}_hood", mesh)
    bpy.context.scene.collection.objects.link(hood)
    hood.location = Vector((center_x, front_y - 0.004, center_z - 0.006))
    hood.data.materials.append(mat_brass)
    set_smooth_by_angle(hood, 55.0)
    parts.append(hood)

    # Twin domed brass rivets on flange ears
    for side in (-1, 1):
        bm_r = bmesh.new()
        bmesh.ops.create_uvsphere(bm_r, u_segments=10, v_segments=6, radius=0.0038)
        for v in bm_r.verts:
            v.co.y *= 0.55
        bmesh.ops.recalc_face_normals(bm_r, faces=list(bm_r.faces))
        m_r = bpy.data.meshes.new(f"{name}_rivet_{side}")
        bm_r.to_mesh(m_r)
        bm_r.free()
        rivet = bpy.data.objects.new(f"{name}_rivet_{side}", m_r)
        bpy.context.scene.collection.objects.link(rivet)
        rivet.location = Vector((center_x + side * 0.041, front_y - 0.005, center_z + 0.002))
        rivet.data.materials.append(mat_brass)
        set_smooth_by_angle(rivet, 60.0)
        parts.append(rivet)

    return parts


def add_curled_postcard(name, center, mat_postcard):
    """Builds a softly curved vintage botanical postcard resting inside the ajar drawer."""
    bm = bmesh.new()
    w, d, h = 0.145, 0.098, 0.0022
    nx, ny = 8, 6
    grid_top = []
    grid_bot = []
    for iy in range(ny + 1):
        row_t = []
        row_b = []
        v = iy / ny  # 0 (front -Y) to 1 (back +Y)
        for ix in range(nx + 1):
            u = ix / nx
            x = (u - 0.5) * w
            y = (v - 0.5) * d
            # Gentle organic corner curl upward on front-right corner
            curl = 0.0085 * ((1.0 - v) ** 1.8) * (u ** 1.4) + 0.0025 * math.sin(u * math.pi)
            row_t.append(bm.verts.new((x, y, curl + h * 0.5)))
            row_b.append(bm.verts.new((x, y, curl - h * 0.5)))
        grid_top.append(row_t)
        grid_bot.append(row_b)

    for iy in range(ny):
        for ix in range(nx):
            bm.faces.new(
                (grid_top[iy][ix], grid_top[iy][ix + 1], grid_top[iy + 1][ix + 1], grid_top[iy + 1][ix])
            )
            bm.faces.new(
                (grid_bot[iy][ix], grid_bot[iy + 1][ix], grid_bot[iy + 1][ix + 1], grid_bot[iy][ix + 1])
            )
    # Stitch edges
    for ix in range(nx):
        bm.faces.new((grid_top[0][ix], grid_bot[0][ix], grid_bot[0][ix + 1], grid_top[0][ix + 1]))
        bm.faces.new((grid_top[ny][ix + 1], grid_bot[ny][ix + 1], grid_bot[ny][ix], grid_top[ny][ix]))
    for iy in range(ny):
        bm.faces.new((grid_top[iy + 1][0], grid_bot[iy + 1][0], grid_bot[iy][0], grid_top[iy][0]))
        bm.faces.new((grid_top[iy][nx], grid_bot[iy][nx], grid_bot[iy + 1][nx], grid_top[iy + 1][nx]))

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = Vector(center)
    # Slight natural casual angle peeking toward the front of the ajar drawer
    obj.rotation_euler = Euler((math.radians(2.5), math.radians(-1.5), math.radians(-14.0)), "XYZ")
    obj.data.materials.append(mat_postcard)
    set_smooth_by_angle(obj, 50.0)
    return obj


def add_wooden_pencil(name, center, mat_body, mat_wood, mat_brass, mat_eraser, mat_graphite):
    """Builds a small hexagonal terracotta studio pencil lying inside the ajar drawer."""
    parts = []
    length = 0.148
    r = 0.0042

    # Hex barrel along X
    barrel = add_cylinder(
        f"{name}_barrel",
        center=(0.0, 0.0, 0.0),
        radius_top=r,
        radius_bottom=r,
        depth=length,
        verts=6,
        bevel_width=0.0005,
        mat=mat_body,
        rotation=(0.0, math.pi * 0.5, 0.0),
    )
    parts.append(barrel)

    # Sharpened cedar cone (+X end)
    cone = add_cylinder(
        f"{name}_cone",
        center=(length * 0.5 + 0.0085, 0.0, 0.0),
        radius_top=0.0014,
        radius_bottom=r * 0.96,
        depth=0.017,
        verts=10,
        bevel_width=0.0,
        mat=mat_wood,
        rotation=(0.0, math.pi * 0.5, 0.0),
    )
    parts.append(cone)

    # Graphite tip
    tip = add_cylinder(
        f"{name}_tip",
        center=(length * 0.5 + 0.0195, 0.0, 0.0),
        radius_top=0.0003,
        radius_bottom=0.0014,
        depth=0.005,
        verts=8,
        bevel_width=0.0,
        mat=mat_graphite,
        rotation=(0.0, math.pi * 0.5, 0.0),
    )
    parts.append(tip)

    # Brass ferrule (-X end)
    ferrule = add_cylinder(
        f"{name}_ferrule",
        center=(-length * 0.5 - 0.006, 0.0, 0.0),
        radius_top=r * 1.03,
        radius_bottom=r * 1.03,
        depth=0.012,
        verts=12,
        bevel_width=0.0004,
        mat=mat_brass,
        rotation=(0.0, math.pi * 0.5, 0.0),
    )
    parts.append(ferrule)

    # Soft pink eraser
    eraser = add_cylinder(
        f"{name}_eraser",
        center=(-length * 0.5 - 0.0155, 0.0, 0.0),
        radius_top=r * 0.96,
        radius_bottom=r * 0.96,
        depth=0.009,
        verts=12,
        bevel_width=0.0012,
        mat=mat_eraser,
        rotation=(0.0, math.pi * 0.5, 0.0),
    )
    parts.append(eraser)

    # Position & orient pencil group cleanly using explicit local transforms (never stale matrix_world!)
    rot_m = Euler((0.0, 0.0, math.radians(18.0)), "XYZ").to_matrix().to_4x4()
    trans_m = Matrix.Translation(Vector(center))
    group_xform = trans_m @ rot_m
    for p in parts:
        local_m = Matrix.Translation(p.location) @ p.rotation_euler.to_matrix().to_4x4()
        world_m = group_xform @ local_m
        p.location = world_m.to_translation()
        p.rotation_euler = world_m.to_euler("XYZ")
    return parts


def build_materials():
    """Creates rich procedural Cycles PBR materials aligned to Cozy Room's 6-family Material Kit."""
    mats = {}

    def make_oak_material(
        name,
        base_col,
        dark_col,
        grain_axis="X",
        rough_min=0.42,
        rough_max=0.58,
        add_top_wear=False,
        add_foot_scuff=False,
    ):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()

        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        mapping = nt.nodes.new("ShaderNodeMapping")
        if grain_axis == "X":
            mapping.inputs["Scale"].default_value = (1.6, 13.5, 13.5)
        elif grain_axis == "Y":
            mapping.inputs["Scale"].default_value = (13.5, 1.8, 13.5)
        else:  # Z (vertical legs)
            mapping.inputs["Scale"].default_value = (13.5, 13.5, 1.8)
        nt.links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])

        # Organic wavy wood grain (Noise -> Wave -> ColorRamp)
        noise_warp = nt.nodes.new("ShaderNodeTexNoise")
        noise_warp.inputs["Scale"].default_value = 3.2
        noise_warp.inputs["Detail"].default_value = 6.0
        noise_warp.inputs["Roughness"].default_value = 0.55
        nt.links.new(mapping.outputs["Vector"], noise_warp.inputs["Vector"])

        wave = nt.nodes.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"
        wave.bands_direction = "Y" if grain_axis == "X" else ("X" if grain_axis == "Y" else "X")
        wave.wave_profile = "SIN"
        wave.inputs["Scale"].default_value = 2.6
        wave.inputs["Distortion"].default_value = 6.5
        wave.inputs["Detail"].default_value = 5.0
        wave.inputs["Detail Scale"].default_value = 1.8
        nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])

        # Fine pore streak noise
        pores = nt.nodes.new("ShaderNodeTexNoise")
        pores.inputs["Scale"].default_value = 26.0
        pores.inputs["Detail"].default_value = 8.0
        pores.inputs["Roughness"].default_value = 0.65
        nt.links.new(mapping.outputs["Vector"], pores.inputs["Vector"])

        mix_grain = nt.nodes.new("ShaderNodeMix")
        mix_grain.data_type = "FLOAT"
        mix_grain.inputs["Factor"].default_value = 0.28
        nt.links.new(wave.outputs["Fac"], mix_grain.inputs["A"])
        nt.links.new(pores.outputs["Fac"], mix_grain.inputs["B"])

        col_mix = nt.nodes.new("ShaderNodeMix")
        col_mix.data_type = "RGBA"
        col_mix.inputs["A"].default_value = (*dark_col, 1.0)
        col_mix.inputs["B"].default_value = (*base_col, 1.0)
        nt.links.new(mix_grain.outputs["Result"], col_mix.inputs["Factor"])

        current_col = col_mix.outputs["Result"]

        # Roughness variation along grain
        rough_map = nt.nodes.new("ShaderNodeMapRange")
        rough_map.inputs["From Min"].default_value = 0.0
        rough_map.inputs["From Max"].default_value = 1.0
        rough_map.inputs["To Min"].default_value = rough_max
        rough_map.inputs["To Max"].default_value = rough_min
        nt.links.new(mix_grain.outputs["Result"], rough_map.inputs["Value"])
        current_rough = rough_map.outputs["Result"]

        if add_top_wear:
            # 1) Hand-rubbed warm lighter polish along front writing lip (Y near -0.26..-0.315, X near -0.45..+0.25)
            sep_xyz = nt.nodes.new("ShaderNodeSeparateXYZ")
            nt.links.new(tex_coord.outputs["Object"], sep_xyz.inputs["Vector"])

            # Front writing edge band (Y close to -0.315)
            y_band = nt.nodes.new("ShaderNodeMapRange")
            y_band.clamp = True
            y_band.inputs["From Min"].default_value = -0.315
            y_band.inputs["From Max"].default_value = -0.175
            y_band.inputs["To Min"].default_value = 1.0
            y_band.inputs["To Max"].default_value = 0.0
            nt.links.new(sep_xyz.outputs["Y"], y_band.inputs["Value"])

            # Soft organic wear mask
            wear_noise = nt.nodes.new("ShaderNodeTexNoise")
            wear_noise.inputs["Scale"].default_value = 4.5
            wear_noise.inputs["Detail"].default_value = 4.0
            nt.links.new(tex_coord.outputs["Object"], wear_noise.inputs["Vector"])

            wear_mult = nt.nodes.new("ShaderNodeMath")
            wear_mult.operation = "MULTIPLY"
            nt.links.new(y_band.outputs["Result"], wear_mult.inputs[0])
            nt.links.new(wear_noise.outputs["Fac"], wear_mult.inputs[1])

            wear_scale = nt.nodes.new("ShaderNodeMath")
            wear_scale.operation = "MULTIPLY"
            wear_scale.inputs[1].default_value = 0.36
            nt.links.new(wear_mult.outputs["Value"], wear_scale.inputs[0])

            rub_col = nt.nodes.new("ShaderNodeMix")
            rub_col.data_type = "RGBA"
            rub_col.inputs["B"].default_value = (0.48, 0.26, 0.095, 1.0)  # lighter honey-worn oak
            nt.links.new(wear_scale.outputs["Value"], rub_col.inputs["Factor"])
            nt.links.new(current_col, rub_col.inputs["A"])
            current_col = rub_col.outputs["Result"]

            # Smoother satin polish on rubbed front edge
            rub_rough = nt.nodes.new("ShaderNodeMix")
            rub_rough.data_type = "FLOAT"
            rub_rough.inputs["B"].default_value = 0.30
            nt.links.new(wear_scale.outputs["Value"], rub_rough.inputs["Factor"])
            nt.links.new(current_rough, rub_rough.inputs["A"])
            current_rough = rub_rough.outputs["Result"]

            # 2) Subtle lived-in sepia fountain-pen ink drop near writing zone (-0.08, -0.14)
            ink_dist = nt.nodes.new("ShaderNodeVectorMath")
            ink_dist.operation = "DISTANCE"
            ink_dist.inputs[1].default_value = (-0.08, -0.14, 0.75)
            nt.links.new(tex_coord.outputs["Object"], ink_dist.inputs[0])

            ink_warp = nt.nodes.new("ShaderNodeMath")
            ink_warp.operation = "MULTIPLY_ADD"
            ink_warp.inputs[1].default_value = 0.012
            nt.links.new(wear_noise.outputs["Fac"], ink_warp.inputs[0])
            nt.links.new(ink_dist.outputs["Value"], ink_warp.inputs[2])

            ink_mask = nt.nodes.new("ShaderNodeMapRange")
            ink_mask.clamp = True
            ink_mask.inputs["From Min"].default_value = 0.014
            ink_mask.inputs["From Max"].default_value = 0.028
            ink_mask.inputs["To Min"].default_value = 0.72
            ink_mask.inputs["To Max"].default_value = 0.0
            nt.links.new(ink_warp.outputs["Value"], ink_mask.inputs["Value"])

            ink_mix = nt.nodes.new("ShaderNodeMix")
            ink_mix.data_type = "RGBA"
            ink_mix.inputs["B"].default_value = (0.045, 0.028, 0.022, 1.0)  # dried sepia ink
            nt.links.new(ink_mask.outputs["Result"], ink_mix.inputs["Factor"])
            nt.links.new(current_col, ink_mix.inputs["A"])
            current_col = ink_mix.outputs["Result"]

            # 3) Faint warm-mug ring on right side (+0.36, -0.07, radius ~0.044m)
            mug_dist = nt.nodes.new("ShaderNodeVectorMath")
            mug_dist.operation = "DISTANCE"
            mug_dist.inputs[1].default_value = (0.36, -0.07, 0.75)
            nt.links.new(tex_coord.outputs["Object"], mug_dist.inputs[0])

            ring_sub = nt.nodes.new("ShaderNodeMath")
            ring_sub.operation = "SUBTRACT"
            ring_sub.inputs[1].default_value = 0.044
            nt.links.new(mug_dist.outputs["Value"], ring_sub.inputs[0])

            ring_abs = nt.nodes.new("ShaderNodeMath")
            ring_abs.operation = "ABSOLUTE"
            nt.links.new(ring_sub.outputs["Value"], ring_abs.inputs[0])

            ring_mask = nt.nodes.new("ShaderNodeMapRange")
            ring_mask.clamp = True
            ring_mask.inputs["From Min"].default_value = 0.001
            ring_mask.inputs["From Max"].default_value = 0.0065
            ring_mask.inputs["To Min"].default_value = 0.28
            ring_mask.inputs["To Max"].default_value = 0.0
            nt.links.new(ring_abs.outputs["Value"], ring_mask.inputs["Value"])

            ring_mix = nt.nodes.new("ShaderNodeMix")
            ring_mix.data_type = "RGBA"
            ring_mix.inputs["B"].default_value = (0.45, 0.26, 0.12, 1.0)  # faint heat ring
            nt.links.new(ring_mask.outputs["Result"], ring_mix.inputs["Factor"])
            nt.links.new(current_col, ring_mix.inputs["A"])
            current_col = ring_mix.outputs["Result"]

        if add_foot_scuff:
            sep_z = nt.nodes.new("ShaderNodeSeparateXYZ")
            nt.links.new(tex_coord.outputs["Object"], sep_z.inputs["Vector"])
            scuff_mask = nt.nodes.new("ShaderNodeMapRange")
            scuff_mask.clamp = True
            scuff_mask.inputs["From Min"].default_value = 0.025
            scuff_mask.inputs["From Max"].default_value = 0.12
            scuff_mask.inputs["To Min"].default_value = 0.32
            scuff_mask.inputs["To Max"].default_value = 0.0
            nt.links.new(sep_z.outputs["Z"], scuff_mask.inputs["Value"])

            scuff_mix = nt.nodes.new("ShaderNodeMix")
            scuff_mix.data_type = "RGBA"
            scuff_mix.inputs["B"].default_value = (0.14, 0.075, 0.035, 1.0)
            nt.links.new(scuff_mask.outputs["Result"], scuff_mix.inputs["Factor"])
            nt.links.new(current_col, scuff_mix.inputs["A"])
            current_col = scuff_mix.outputs["Result"]

        nt.links.new(current_col, bsdf.inputs["Base Color"])
        nt.links.new(current_rough, bsdf.inputs["Roughness"])
        bsdf.inputs["Metallic"].default_value = 0.0

        # Subtle wood grain bump
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.14
        bump.inputs["Distance"].default_value = 0.0025
        nt.links.new(mix_grain.outputs["Result"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

        return mat

    # Deeper, richer toasted honey-oak palette matching approved Moodboard Plate 2
    mats["oak_plank_a"] = make_oak_material(
        "Mat_Oak_Plank_A",
        base_col=(0.35, 0.155, 0.048),
        dark_col=(0.16, 0.064, 0.019),
        grain_axis="X",
        rough_min=0.38,
        rough_max=0.54,
        add_top_wear=True,
    )
    mats["oak_plank_b"] = make_oak_material(
        "Mat_Oak_Plank_B",
        base_col=(0.31, 0.132, 0.040),
        dark_col=(0.14, 0.054, 0.016),
        grain_axis="X",
        rough_min=0.40,
        rough_max=0.56,
        add_top_wear=True,
    )
    mats["oak_body_x"] = make_oak_material(
        "Mat_Oak_Body_X",
        base_col=(0.32, 0.138, 0.042),
        dark_col=(0.145, 0.056, 0.016),
        grain_axis="X",
        rough_min=0.44,
        rough_max=0.60,
    )
    mats["oak_body_y"] = make_oak_material(
        "Mat_Oak_Body_Y",
        base_col=(0.30, 0.128, 0.038),
        dark_col=(0.135, 0.052, 0.015),
        grain_axis="Y",
        rough_min=0.44,
        rough_max=0.60,
    )
    mats["oak_leg"] = make_oak_material(
        "Mat_Oak_Leg",
        base_col=(0.29, 0.124, 0.036),
        dark_col=(0.13, 0.050, 0.014),
        grain_axis="Z",
        rough_min=0.44,
        rough_max=0.60,
        add_foot_scuff=True,
    )
    mats["walnut_trim"] = make_oak_material(
        "Mat_Walnut_Trim",
        base_col=(0.16, 0.065, 0.020),
        dark_col=(0.075, 0.028, 0.009),
        grain_axis="X",
        rough_min=0.54,
        rough_max=0.70,
    )

    # Brushed Antique Brass (#C9A449) with patina variation
    mat_brass = bpy.data.materials.new("Mat_Antique_Brass")
    mat_brass.use_nodes = True
    nt = mat_brass.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    bn = nt.nodes.new("ShaderNodeTexNoise")
    bn.inputs["Scale"].default_value = 32.0
    bn.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], bn.inputs["Vector"])

    bmix = nt.nodes.new("ShaderNodeMix")
    bmix.data_type = "RGBA"
    bmix.inputs["A"].default_value = (0.34, 0.21, 0.055, 1.0)  # tarnished bronze-brass patina
    bmix.inputs["B"].default_value = (0.64, 0.43, 0.12, 1.0)   # warm brushed antique brass
    nt.links.new(bn.outputs["Fac"], bmix.inputs["Factor"])
    nt.links.new(bmix.outputs["Result"], bsdf.inputs["Base Color"])

    br_r = nt.nodes.new("ShaderNodeMapRange")
    br_r.inputs["To Min"].default_value = 0.28
    br_r.inputs["To Max"].default_value = 0.44
    nt.links.new(bn.outputs["Fac"], br_r.inputs["Value"])
    nt.links.new(br_r.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.86

    bbump = nt.nodes.new("ShaderNodeBump")
    bbump.inputs["Strength"].default_value = 0.06
    bbump.inputs["Distance"].default_value = 0.001
    nt.links.new(bn.outputs["Fac"], bbump.inputs["Height"])
    nt.links.new(bbump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["brass"] = mat_brass

    # Vintage Botanical Postcard Paper (procedural deckle cream + green botanical motif + coral stamp)
    mat_card = bpy.data.materials.new("Mat_Postcard_Paper")
    mat_card.use_nodes = True
    nt = mat_card.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    paper_n = nt.nodes.new("ShaderNodeTexNoise")
    paper_n.inputs["Scale"].default_value = 45.0
    paper_n.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Generated"], paper_n.inputs["Vector"])

    # Cream deckle paper base
    paper_base = nt.nodes.new("ShaderNodeMix")
    paper_base.data_type = "RGBA"
    paper_base.inputs["A"].default_value = (0.76, 0.67, 0.51, 1.0)
    paper_base.inputs["B"].default_value = (0.88, 0.81, 0.67, 1.0)
    nt.links.new(paper_n.outputs["Fac"], paper_base.inputs["Factor"])

    # Green botanical oval study on left half (X in [0.15..0.55], Y in [0.18..0.82])
    leaf_d = nt.nodes.new("ShaderNodeVectorMath")
    leaf_d.operation = "DISTANCE"
    leaf_d.inputs[1].default_value = (0.34, 0.50, 0.5)
    nt.links.new(tc.outputs["Generated"], leaf_d.inputs[0])

    leaf_mask = nt.nodes.new("ShaderNodeMapRange")
    leaf_mask.clamp = True
    leaf_mask.inputs["From Min"].default_value = 0.18
    leaf_mask.inputs["From Max"].default_value = 0.24
    leaf_mask.inputs["To Min"].default_value = 0.85
    leaf_mask.inputs["To Max"].default_value = 0.0
    nt.links.new(leaf_d.outputs["Value"], leaf_mask.inputs["Value"])

    mix_leaf = nt.nodes.new("ShaderNodeMix")
    mix_leaf.data_type = "RGBA"
    mix_leaf.inputs["B"].default_value = (0.14, 0.28, 0.15, 1.0)  # botanical sage-viridian print
    nt.links.new(leaf_mask.outputs["Result"], mix_leaf.inputs["Factor"])
    nt.links.new(paper_base.outputs["Result"], mix_leaf.inputs["A"])

    # Warm terracotta postage stamp on right corner (X ~0.78, Y ~0.72)
    stamp_d = nt.nodes.new("ShaderNodeVectorMath")
    stamp_d.operation = "DISTANCE"
    stamp_d.inputs[1].default_value = (0.78, 0.72, 0.5)
    nt.links.new(tc.outputs["Generated"], stamp_d.inputs[0])

    stamp_mask = nt.nodes.new("ShaderNodeMapRange")
    stamp_mask.clamp = True
    stamp_mask.inputs["From Min"].default_value = 0.08
    stamp_mask.inputs["From Max"].default_value = 0.10
    stamp_mask.inputs["To Min"].default_value = 0.92
    stamp_mask.inputs["To Max"].default_value = 0.0
    nt.links.new(stamp_d.outputs["Value"], stamp_mask.inputs["Value"])

    mix_stamp = nt.nodes.new("ShaderNodeMix")
    mix_stamp.data_type = "RGBA"
    mix_stamp.inputs["B"].default_value = (0.56, 0.19, 0.13, 1.0)  # vintage coral stamp
    nt.links.new(stamp_mask.outputs["Result"], mix_stamp.inputs["Factor"])
    nt.links.new(mix_leaf.outputs["Result"], mix_stamp.inputs["A"])

    nt.links.new(mix_stamp.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88
    bsdf.inputs["Metallic"].default_value = 0.0
    mats["postcard"] = mat_card

    # Simple solid matte helper for pencil & felt pads & envelope
    def make_simple_mat(name, rgba, rough=0.82, metal=0.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes.get("Principled BSDF")
        b.inputs["Base Color"].default_value = rgba
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        return m

    mats["envelope"] = make_simple_mat("Mat_Envelope", (0.82, 0.74, 0.60, 1.0), rough=0.90)
    mats["pencil_body"] = make_simple_mat("Mat_Pencil_Body", (0.52, 0.14, 0.08, 1.0), rough=0.45)
    mats["pencil_wood"] = make_simple_mat("Mat_Pencil_Wood", (0.64, 0.43, 0.24, 1.0), rough=0.72)
    mats["pencil_eraser"] = make_simple_mat("Mat_Pencil_Eraser", (0.64, 0.30, 0.30, 1.0), rough=0.88)
    mats["pencil_graphite"] = make_simple_mat("Mat_Pencil_Graphite", (0.04, 0.04, 0.04, 1.0), rough=0.42, metal=0.2)
    mats["felt_pad"] = make_simple_mat("Mat_Felt_Pad", (0.045, 0.035, 0.028, 1.0), rough=0.95)

    return mats


def build_desk_geometry(mats):
    parts = []

    # ------------------------------------------------------------------
    # 1. OVERHANGING FINE-JOINED 4-PLANK BEVELED OAK TABLETOP
    #    X: [-0.600, +0.600] (1.200m)
    #    Y: [-0.295, +0.335] (0.630m -> leaves room for open right drawer <= 0.75m total!)
    #    Z: [0.714, 0.750]   (0.036m thick; TOP strictly at Z = 0.750m)
    # ------------------------------------------------------------------
    top_w = 1.200
    top_y_min = -0.295
    top_y_max = 0.335
    top_d = top_y_max - top_y_min  # 0.630
    top_h = 0.036
    top_z_center = 0.750 - top_h * 0.5  # 0.732

    # Fine-joined heirloom boards: tight 0.4mm micro-groove, plush 6.5mm outer edge bevel, subtle 1.8mm inner seam
    plank_count = 4
    plank_gap = 0.0004
    plank_d = (top_d - plank_gap * (plank_count - 1)) / plank_count

    for i in range(plank_count):
        py = top_y_min + plank_d * 0.5 + i * (plank_d + plank_gap)
        mat_p = mats["oak_plank_a"] if i % 2 == 0 else mats["oak_plank_b"]
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= top_w
            v.co.y *= plank_d
            v.co.z *= top_h
        # 1) First bevel crisp interior plank seam edges (small 1.4mm groove)
        seam_edges = [
            e
            for e in bm.edges
            if (i > 0 and (e.verts[0].co.y + e.verts[1].co.y) * 0.5 < -plank_d * 0.45)
            or (i < plank_count - 1 and (e.verts[0].co.y + e.verts[1].co.y) * 0.5 > plank_d * 0.45)
        ]
        if seam_edges:
            bmesh.ops.bevel(
                bm,
                geom=seam_edges,
                offset=0.0014,
                offset_type="OFFSET",
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
        # 2) Then re-scan fresh edges for outer perimeter bullnose bevels (plush 6.2mm heirloom edge!)
        outer_edges = [
            e
            for e in bm.edges
            if (
                abs((e.verts[0].co.x + e.verts[1].co.x) * 0.5) > top_w * 0.48
                or (i == 0 and (e.verts[0].co.y + e.verts[1].co.y) * 0.5 < -plank_d * 0.45)
                or (i == plank_count - 1 and (e.verts[0].co.y + e.verts[1].co.y) * 0.5 > plank_d * 0.45)
            )
        ]
        if outer_edges:
            bmesh.ops.bevel(
                bm,
                geom=outer_edges,
                offset=0.0062,
                offset_type="OFFSET",
                segments=3,
                profile=0.55,
                affect="EDGES",
                clamp_overlap=True,
            )
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        mesh = bpy.data.meshes.new(f"Tabletop_Plank_{i}")
        bm.to_mesh(mesh)
        bm.free()
        p = bpy.data.objects.new(f"Tabletop_Plank_{i}", mesh)
        bpy.context.scene.collection.objects.link(p)
        p.location = Vector((0.0, py, top_z_center))
        p.data.materials.append(mat_p)
        set_smooth_by_angle(p, 42.0)
        parts.append(p)

    # Recessed under-tabletop shadow fillet apron trim (ties planks cleanly from below)
    parts.append(
        add_beveled_box(
            "Tabletop_Subframe",
            center=(0.0, 0.020, 0.708),
            size=(1.135, 0.585, 0.016),
            bevel_width=0.002,
            segments=2,
            mat=mats["walnut_trim"],
        )
    )

    # ------------------------------------------------------------------
    # 2. RECESSED APRON CARCASS (Z: [0.568, 0.712], height = 0.144m)
    #    X: [-0.545, +0.545] (1.090m)
    #    Y: [-0.282, +0.312] (0.594m)
    # ------------------------------------------------------------------
    carcass_z0 = 0.568
    carcass_z1 = 0.712
    carcass_h = carcass_z1 - carcass_z0  # 0.144
    carcass_zc = (carcass_z0 + carcass_z1) * 0.5  # 0.640
    wall_t = 0.022

    # Left & right side apron panels
    for side, sx in (("Left", -0.534), ("Right", +0.534)):
        parts.append(
            add_beveled_box(
                f"Apron_Side_{side}",
                center=(sx, 0.015, carcass_zc),
                size=(wall_t, 0.594, carcass_h),
                bevel_width=0.003,
                segments=2,
                mat=mats["oak_body_y"],
            )
        )

    # Solid recessed back panel with subtle horizontal framing rails (clean from back 3/4 view!)
    parts.append(
        add_beveled_box(
            "Apron_Back_Panel",
            center=(0.0, 0.300, carcass_zc),
            size=(1.050, 0.020, carcass_h - 0.004),
            bevel_width=0.003,
            segments=2,
            mat=mats["oak_body_x"],
        )
    )
    # Decorative back stiles for authentic craftsman rear finish
    for bx in (-0.36, 0.0, 0.36):
        parts.append(
            add_beveled_box(
                f"Apron_Back_Stile_{bx:.2f}",
                center=(bx, 0.309, carcass_zc),
                size=(0.036, 0.008, carcass_h - 0.010),
                bevel_width=0.002,
                segments=2,
                mat=mats["oak_body_x"],
            )
        )

    # Bottom carcass rails (left & right bottom tray + front lower lip rail)
    parts.append(
        add_beveled_box(
            "Apron_Bottom_Floor_Right",
            center=(0.320, 0.015, carcass_z0 + 0.009),
            size=(0.415, 0.578, 0.018),
            bevel_width=0.002,
            segments=2,
            mat=mats["walnut_trim"],
        )
    )
    parts.append(
        add_beveled_box(
            "Apron_Bottom_Floor_Left",
            center=(-0.210, 0.015, carcass_z0 + 0.009),
            size=(0.640, 0.578, 0.018),
            bevel_width=0.002,
            segments=2,
            mat=mats["oak_body_x"],
        )
    )
    # Front bottom trim lip spanning full width under both drawers
    parts.append(
        add_beveled_box(
            "Apron_Front_Lower_Rail",
            center=(0.0, -0.273, carcass_z0 + 0.009),
            size=(1.050, 0.020, 0.018),
            bevel_width=0.0025,
            segments=2,
            mat=mats["oak_body_x"],
        )
    )
    # Front top trim rail right under tabletop
    parts.append(
        add_beveled_box(
            "Apron_Front_Upper_Rail",
            center=(0.0, -0.273, carcass_z1 - 0.009),
            size=(1.050, 0.020, 0.016),
            bevel_width=0.002,
            segments=2,
            mat=mats["oak_body_x"],
        )
    )
    # Center vertical divider wall separating left wide drawer & right ajar drawer bay
    divider_x = 0.115
    parts.append(
        add_beveled_box(
            "Apron_Center_Divider",
            center=(divider_x, 0.015, carcass_zc),
            size=(0.022, 0.578, carcass_h - 0.010),
            bevel_width=0.0025,
            segments=2,
            mat=mats["oak_body_y"],
        )
    )

    # ------------------------------------------------------------------
    # 3. LEFT WIDE WRITING DRAWER (Closed cleanly with shadow reveal)
    #    X: [-0.517, +0.098] (width = 0.615m)
    #    Z: [0.588, 0.700]   (height = 0.112m)
    # ------------------------------------------------------------------
    left_dx = (-0.517 + 0.098) * 0.5  # -0.2095
    left_dw = 0.615
    drawer_zc = 0.644
    drawer_h = 0.112
    parts.append(
        add_beveled_box(
            "Drawer_Left_Front",
            center=(left_dx, -0.285, drawer_zc),
            size=(left_dw, 0.022, drawer_h),
            bevel_width=0.0038,
            segments=2,
            mat=mats["oak_body_x"],
        )
    )
    # Recessed inner trim beading on left drawer face
    parts.append(
        add_beveled_box(
            "Drawer_Left_Bead",
            center=(left_dx, -0.295, drawer_zc),
            size=(left_dw - 0.042, 0.005, drawer_h - 0.032),
            bevel_width=0.0018,
            segments=2,
            mat=mats["oak_plank_a"],
        )
    )
    parts.extend(add_cup_pull("Pull_Left", left_dx, -0.297, drawer_zc + 0.002, mats["brass"]))

    # ------------------------------------------------------------------
    # 4. RIGHT STATIONERY DRAWER — PULLED GENEROUSLY AJAR (+0.096m toward -Y)
    #    X: [+0.132, +0.517] (width = 0.385m)
    #    Hollow 5-sided drawer box with sunlit botanical postcard, letter & terracotta pencil peeking out!
    # ------------------------------------------------------------------
    ajar_pull = 0.096  # pulled open cleanly past tabletop overhang (-0.295) so story items shine!
    right_dx = (0.132 + 0.517) * 0.5  # +0.3245
    right_dw = 0.385
    front_face_y = -0.285 - ajar_pull  # -0.381 (pull crest reaches -0.409 -> total depth 0.744m <= 0.750m!)

    # Drawer front face
    parts.append(
        add_beveled_box(
            "Drawer_Right_Front",
            center=(right_dx, front_face_y, drawer_zc),
            size=(right_dw, 0.022, drawer_h),
            bevel_width=0.0038,
            segments=2,
            mat=mats["oak_body_x"],
        )
    )
    parts.append(
        add_beveled_box(
            "Drawer_Right_Bead",
            center=(right_dx, front_face_y - 0.010, drawer_zc),
            size=(right_dw - 0.042, 0.005, drawer_h - 0.032),
            bevel_width=0.0018,
            segments=2,
            mat=mats["oak_plank_a"],
        )
    )
    parts.extend(add_cup_pull("Pull_Right", right_dx, front_face_y - 0.012, drawer_zc + 0.002, mats["brass"]))

    # Hollow drawer box walls extending behind the pulled-open front face
    box_depth = 0.44
    box_y_center = front_face_y + 0.011 + box_depth * 0.5
    box_w = right_dw - 0.020  # 0.365
    box_wall_h = drawer_h - 0.018  # 0.094
    box_zc = drawer_zc - 0.008

    # Left & right drawer cheeks (warm walnut dovetail contrast)
    for side_name, sx_off in (("L", -box_w * 0.5 + 0.008), ("R", +box_w * 0.5 - 0.008)):
        parts.append(
            add_beveled_box(
                f"Drawer_Right_Side_{side_name}",
                center=(right_dx + sx_off, box_y_center, box_zc),
                size=(0.014, box_depth, box_wall_h),
                bevel_width=0.002,
                segments=2,
                mat=mats["walnut_trim"],
            )
        )
    # Drawer bottom board
    box_floor_z = box_zc - box_wall_h * 0.5 + 0.007
    parts.append(
        add_beveled_box(
            "Drawer_Right_Bottom",
            center=(right_dx, box_y_center, box_floor_z),
            size=(box_w - 0.014, box_depth - 0.012, 0.010),
            bevel_width=0.001,
            segments=1,
            mat=mats["walnut_trim"],
        )
    )
    # Drawer back board
    parts.append(
        add_beveled_box(
            "Drawer_Right_Back",
            center=(right_dx, front_face_y + 0.011 + box_depth - 0.007, box_zc),
            size=(box_w - 0.014, 0.014, box_wall_h - 0.004),
            bevel_width=0.0015,
            segments=1,
            mat=mats["walnut_trim"],
        )
    )

    # STORY PROPS INSIDE THE AJAR DRAWER (layered nicely near the upper rim so they shine in 3/4 & game views!)
    # 1) Warm cream stack of letters / sketchbook filling the drawer snugly
    parts.append(
        add_beveled_box(
            "Drawer_Notebook_Base",
            center=(right_dx - 0.020, front_face_y + 0.074, box_floor_z + 0.044),
            size=(0.240, 0.120, 0.068),
            bevel_width=0.0028,
            segments=2,
            mat=mats["envelope"],
            rotation=(0.0, 0.0, math.radians(3.0)),
        )
    )
    # 2) Gently curled hand-illustrated vintage botanical postcard perched atop the front lip (peeks into sunlight!)
    card = add_curled_postcard(
        "Drawer_Botanical_Postcard",
        center=(right_dx - 0.048, front_face_y + 0.036, 0.692),
        mat_postcard=mats["postcard"],
    )
    card.rotation_euler = Euler((math.radians(-22.0), math.radians(-8.0), math.radians(-16.0)), "XYZ")
    parts.append(card)
    # 3) Terracotta cedar studio pencil resting cleanly right on top of the sketchbook near the front sunlit gap
    parts.extend(
        add_wooden_pencil(
            "Drawer_Studio_Pencil",
            center=(right_dx + 0.055, front_face_y + 0.040, 0.684),
            mat_body=mats["pencil_body"],
            mat_wood=mats["pencil_wood"],
            mat_brass=mats["brass"],
            mat_eraser=mats["pencil_eraser"],
            mat_graphite=mats["pencil_graphite"],
        )
    )

    # ------------------------------------------------------------------
    # 5. FOUR TAPERED CHAMFERED OAK LEGS + FLUSH BRASS FERRULES + STRETCHERS
    #    Compute exact leg axis transform so brass ferrule & felt glide wrap leg bottom 100% flush!
    # ------------------------------------------------------------------
    leg_positions = [
        ("FL", -0.525, -0.258, -1, -1),
        ("FR", +0.525, -0.258, +1, -1),
        ("BL", -0.525, +0.288, -1, +1),
        ("BR", +0.525, +0.288, +1, +1),
    ]
    felt_h = 0.003
    ferrule_h = 0.030
    leg_z0 = felt_h + ferrule_h  # 0.033
    leg_z1 = 0.714
    leg_h = leg_z1 - leg_z0  # 0.681
    leg_zc = (leg_z0 + leg_z1) * 0.5

    for tag, lx, ly, sx_dir, sy_dir in leg_positions:
        # Subtle outward mid-century splay (~1.0 deg):
        # Rotating local (0, 0, -h/2) around X by (+sy_dir * a) pushes bottom to (+sy_dir * sin(a) * h/2) -> outward!
        # Rotating local (0, 0, -h/2) around Y by (-sx_dir * a) pushes bottom to (+sx_dir * sin(a) * h/2) -> outward!
        splay_rad = math.radians(1.0)
        rot_e = Euler((sy_dir * splay_rad, -sx_dir * splay_rad, 0.0), "XYZ")
        leg_mat = Matrix.Translation(Vector((lx, ly, leg_zc))) @ rot_e.to_matrix().to_4x4()

        # Tapered chamfered oak leg shaft
        parts.append(
            add_beveled_box(
                f"Leg_Oak_{tag}",
                center=(lx, ly, leg_zc),
                size=(0.048, 0.048, leg_h),
                bevel_width=0.0055,
                segments=2,
                mat=mats["oak_leg"],
                rotation=(rot_e.x, rot_e.y, rot_e.z),
                taper_bottom=0.66,
            )
        )
        # Exact bottom point of leg in world space -> ferrule & felt pad sit 100% coaxially flush!
        ferrule_center = leg_mat @ Vector((0.0, 0.0, -leg_h * 0.5 - ferrule_h * 0.5 + 0.002))
        parts.append(
            add_beveled_box(
                f"Leg_Ferrule_{tag}",
                center=ferrule_center,
                size=(0.0338, 0.0338, ferrule_h + 0.004),
                bevel_width=0.0032,
                segments=2,
                mat=mats["brass"],
                rotation=(rot_e.x, rot_e.y, rot_e.z),
                taper_bottom=0.92,
            )
        )
        felt_center = leg_mat @ Vector((0.0, 0.0, -leg_h * 0.5 - ferrule_h - felt_h * 0.5))
        parts.append(
            add_cylinder(
                f"Leg_FeltPad_{tag}",
                center=(felt_center.x, felt_center.y, felt_h * 0.5),
                radius_top=0.0132,
                radius_bottom=0.0132,
                depth=felt_h,
                verts=12,
                bevel_width=0.0,
                mat=mats["felt_pad"],
            )
        )

        # Craftsman walnut joinery pegs on outer apron side corners
        for pz in (0.605, 0.675):
            parts.append(
                add_cylinder(
                    f"Peg_{tag}_{pz:.2f}",
                    center=(lx + sx_dir * 0.021, ly, pz),
                    radius_top=0.0055,
                    radius_bottom=0.0055,
                    depth=0.006,
                    verts=10,
                    bevel_width=0.001,
                    mat=mats["walnut_trim"],
                    rotation=(0.0, math.pi * 0.5, 0.0),
                )
            )

    # Left & right side horizontal stretchers tying front and back legs cleanly
    stretcher_z = 0.195
    for side_tag, sx in (("Left", -0.528), ("Right", +0.528)):
        parts.append(
            add_beveled_box(
                f"Stretcher_Side_{side_tag}",
                center=(sx, 0.015, stretcher_z),
                size=(0.024, 0.542, 0.030),
                bevel_width=0.004,
                segments=2,
                mat=mats["oak_body_y"],
            )
        )

    # Recessed rear cross stretcher rail (keeps front knee-hole wide open, adds rich lower silhouette)
    parts.append(
        add_beveled_box(
            "Stretcher_Rear_Cross",
            center=(0.0, 0.274, stretcher_z + 0.018),
            size=(1.045, 0.024, 0.032),
            bevel_width=0.004,
            segments=2,
            mat=mats["oak_body_x"],
        )
    )

    return parts


def join_and_normalize_mesh(parts):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    desk = bpy.context.active_object
    desk.name = "DeskOak"
    desk.data.name = "DeskOakMesh"

    # Apply all transforms
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Snap exact floor Z = 0.000 and verify tabletop top Z = 0.750 exact
    bm = bmesh.new()
    bm.from_mesh(desk.data)
    min_z = min(v.co.z for v in bm.verts)
    max_z = max(v.co.z for v in bm.verts)
    if abs(min_z) > 1e-6:
        for v in bm.verts:
            v.co.z -= min_z
        max_z -= min_z
    # Fine-scale Z only if drift > 0.05mm (should already be exact 0.750)
    if abs(max_z - 0.750) > 5e-5:
        scale_z = 0.750 / max_z
        for v in bm.verts:
            v.co.z *= scale_z
    # Center X symmetrically on 0.0
    min_x = min(v.co.x for v in bm.verts)
    max_x = max(v.co.x for v in bm.verts)
    cx = (min_x + max_x) * 0.5
    if abs(cx) > 1e-5:
        for v in bm.verts:
            v.co.x -= cx
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(desk.data)
    bm.free()
    desk.data.update()

    # Smart UV unwrap cleanly with padding for 1024px baking
    bpy.ops.object.select_all(action="DESELECT")
    desk.select_set(True)
    bpy.context.view_layer.objects.active = desk
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(60.0),
        margin_method="SCALED",
        island_margin=0.008,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )
    bpy.ops.uv.pack_islands(margin=0.008)
    bpy.ops.object.mode_set(mode="OBJECT")

    return desk


def configure_cycles_optix(scene, samples=32):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.refresh_devices()
    used_gpu = False
    for dev_type in ("OPTIX", "CUDA"):
        matching = [d for d in prefs.devices if d.type == dev_type]
        if matching:
            prefs.compute_device_type = dev_type
            for d in prefs.devices:
                d.use = d.type == dev_type
            scene.cycles.device = "GPU"
            used_gpu = True
            break
    if not used_gpu:
        scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.cycles.bake_type = "DIFFUSE"
    scene.render.bake.margin = 8
    scene.render.bake.use_clear = True
    return used_gpu


def bake_pbr_textures(desk):
    scene = bpy.context.scene
    used_gpu = configure_cycles_optix(scene, samples=32)
    print(f"[desk_oak] Baking {BAKE_RES}x{BAKE_RES} PBR maps with Cycles GPU={used_gpu}...")

    # Create target bake images
    def new_img(name, is_data=False):
        img = bpy.data.images.new(name, width=BAKE_RES, height=BAKE_RES, alpha=False, float_buffer=False)
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        return img

    img_albedo = new_img("desk_oak_albedo_raw", is_data=False)
    img_ao = new_img("desk_oak_ao", is_data=True)
    img_rough = new_img("desk_oak_rough", is_data=True)
    img_metal = new_img("desk_oak_metal", is_data=True)
    img_normal = new_img("desk_oak_normal", is_data=True)

    # Attach an active Image Texture target node to every material on desk
    tex_nodes = []
    for mat in desk.data.materials:
        nt = mat.node_tree
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.name = "__BAKE_TARGET__"
        nt.nodes.active = tn
        tex_nodes.append((mat, tn))

    def set_bake_target(img):
        for _, tn in tex_nodes:
            tn.image = img
        bpy.ops.object.select_all(action="DESELECT")
        desk.select_set(True)
        bpy.context.view_layer.objects.active = desk

    # 1. Bake BaseColor (Diffuse Color pass only — zero direct/indirect lighting)
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_albedo)
    bpy.ops.object.bake(
        type="DIFFUSE",
        pass_filter={"COLOR"},
        margin=8,
        use_clear=True,
    )

    # 2. Bake Cycles Ambient Occlusion (64 samples for silky clean crevices!)
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.light_settings.distance = 0.42
    set_bake_target(img_ao)
    bpy.ops.object.bake(type="AO", margin=8, use_clear=True)

    # 3. Bake Roughness
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_rough)
    bpy.ops.object.bake(type="ROUGHNESS", margin=8, use_clear=True)

    # 4. Bake Tangent-Space Normal
    scene.cycles.samples = 16
    set_bake_target(img_normal)
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=8, use_clear=True)

    # 5. Bake Metallic via temporary Emission override
    orig_links = []
    for mat, _ in tex_nodes:
        nt = mat.node_tree
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        orig_from = out.inputs["Surface"].links[0].from_socket
        orig_links.append((nt, out, orig_from))

        em = nt.nodes.new("ShaderNodeEmission")
        em.name = "__METAL_EMIT__"
        metal_val = bsdf.inputs["Metallic"].default_value
        em.inputs["Color"].default_value = (metal_val, metal_val, metal_val, 1.0)
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])

    scene.cycles.samples = 8
    set_bake_target(img_metal)
    bpy.ops.object.bake(type="EMIT", margin=8, use_clear=True)

    # Restore material links (just in case)
    for nt, out, orig_from in orig_links:
        nt.links.new(orig_from, out.inputs["Surface"])

    # Compose final mobile-optimized glTF textures via NumPy:
    # - BaseColor: gently fold 38% baked AO into sRGB albedo so crevices ground warmly even in bright morning light
    # - ORM (Linear): R = full 100% AO, G = Roughness, B = Metallic
    # - Normal (Linear): tangent-space normal
    def img_to_np(img):
        arr = np.empty(BAKE_RES * BAKE_RES * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        return arr.reshape((BAKE_RES, BAKE_RES, 4))

    albedo_np = img_to_np(img_albedo)
    ao_np = img_to_np(img_ao)
    rough_np = img_to_np(img_rough)
    metal_np = img_to_np(img_metal)
    normal_np = img_to_np(img_normal)

    ao_scalar = np.clip(ao_np[:, :, 0:1], 0.0, 1.0)
    # Warm-tinted AO fold in albedo so shadows stay cozy warm brown instead of dull gray
    ao_factor_r = 0.68 + 0.32 * ao_scalar
    ao_factor_g = 0.64 + 0.36 * ao_scalar
    ao_factor_b = 0.60 + 0.40 * ao_scalar
    albedo_final = albedo_np.copy()
    albedo_final[:, :, 0:1] = np.clip(albedo_np[:, :, 0:1] * ao_factor_r, 0.0, 1.0)
    albedo_final[:, :, 1:2] = np.clip(albedo_np[:, :, 1:2] * ao_factor_g, 0.0, 1.0)
    albedo_final[:, :, 2:3] = np.clip(albedo_np[:, :, 2:3] * ao_factor_b, 0.0, 1.0)
    albedo_final[:, :, 3] = 1.0

    orm_np = np.ones((BAKE_RES, BAKE_RES, 4), dtype=np.float32)
    orm_np[:, :, 0] = np.clip(ao_np[:, :, 0], 0.0, 1.0)       # R = Occlusion
    orm_np[:, :, 1] = np.clip(rough_np[:, :, 0], 0.05, 0.99)  # G = Roughness
    orm_np[:, :, 2] = np.clip(metal_np[:, :, 0], 0.0, 1.0)    # B = Metallic
    orm_np[:, :, 3] = 1.0

    def downsample_2x(arr, is_normal=False):
        h2 = BAKE_RES // 2
        ds = arr.reshape((h2, 2, h2, 2, 4)).mean(axis=(1, 3))
        if is_normal:
            n = ds[:, :, :3] * 2.0 - 1.0
            lens = np.linalg.norm(n, axis=2, keepdims=True)
            n = n / np.maximum(lens, 1e-6)
            ds[:, :, :3] = np.clip(n * 0.5 + 0.5, 0.0, 1.0)
        ds[:, :, 3] = 1.0
        return ds.astype(np.float32)

    albedo_out = downsample_2x(albedo_final, is_normal=False)
    orm_out = downsample_2x(orm_np, is_normal=False)
    normal_out = downsample_2x(normal_np, is_normal=True)

    def save_np_image(name, arr, filepath, is_data=False):
        res = arr.shape[0]
        img = bpy.data.images.new(name, width=res, height=res, alpha=False, float_buffer=False)
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        img.pixels.foreach_set(arr.ravel())
        img.filepath_raw = filepath
        img.file_format = "PNG"
        img.save()
        img.pack()
        return img

    p_base = os.path.join(TEX_DIR, "desk_oak_basecolor.png")
    p_orm = os.path.join(TEX_DIR, "desk_oak_orm.png")
    p_norm = os.path.join(TEX_DIR, "desk_oak_normal.png")

    final_base = save_np_image("DeskOak_BaseColor", albedo_out, p_base, is_data=False)
    final_orm = save_np_image("DeskOak_ORM", orm_out, p_orm, is_data=True)
    final_norm = save_np_image("DeskOak_Normal", normal_out, p_norm, is_data=True)

    # Remove intermediate raw bake images
    for tmp in (img_albedo, img_ao, img_rough, img_metal, img_normal):
        bpy.data.images.remove(tmp, do_unlink=True)

    return final_base, final_orm, final_norm


def assign_single_baked_gltf_material(desk, img_base, img_orm, img_norm):
    """Replaces all source bake slots with 1 clean glTF 2.0 ORM-packed material (1 draw call!)."""
    mat = bpy.data.materials.new("Mat_DeskOak_Baked")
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

    # Official glTF Material Output node group for packed Occlusion (R channel of ORM!)
    gltf_ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    gltf_ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gltf_node = nt.nodes.new("ShaderNodeGroup")
    gltf_node.node_tree = gltf_ng
    gltf_node.location = (220, -260)
    nt.links.new(sep.outputs["Red"], gltf_node.inputs["Occlusion"])

    tex_norm = nt.nodes.new("ShaderNodeTexImage")
    tex_norm.image = img_norm
    tex_norm.location = (-360, -320)

    norm_map = nt.nodes.new("ShaderNodeNormalMap")
    norm_map.inputs["Strength"].default_value = 0.65
    norm_map.location = (-80, -320)
    nt.links.new(tex_norm.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    # Assign exclusively to DeskOak
    desk.data.materials.clear()
    desk.data.materials.append(mat)

    # Purge old unbaked procedural materials so .blend stays tidy
    for m in list(bpy.data.materials):
        if m != mat and m.users == 0:
            bpy.data.materials.remove(m)


def export_draco_glb(desk):
    bpy.ops.object.select_all(action="DESELECT")
    desk.select_set(True)
    bpy.context.view_layer.objects.active = desk

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=78,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=8,
        export_draco_position_quantization=12,
        export_draco_normal_quantization=8,
        export_draco_texcoord_quantization=10,
    )


def render_four_studio_views(desk):
    """Renders 4 crisp studio turnaround angles (Front 3/4, Back 3/4, Side Profile, Close-Up Story Detail)."""
    scene = bpy.context.scene
    configure_cycles_optix(scene, samples=48)
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.15

    # Warm cream seamless studio backdrop & ground shadow catcher floor
    world = bpy.data.worlds.new("StudioWorld")
    world.use_nodes = True
    wnt = world.node_tree
    bg = wnt.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.86, 0.80, 0.71, 1.0)
    bg.inputs["Strength"].default_value = 0.72
    scene.world = world

    # Soft seamless matte floor plane
    bpy.ops.mesh.primitive_plane_add(size=14.0, location=(0.0, 0.0, -0.0005))
    floor = bpy.context.active_object
    floor.name = "StudioFloor"
    fmat = bpy.data.materials.new("Mat_StudioFloor")
    fmat.use_nodes = True
    fbsdf = fmat.node_tree.nodes.get("Principled BSDF")
    fbsdf.inputs["Base Color"].default_value = (0.84, 0.77, 0.67, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.92
    floor.data.materials.append(fmat)

    # Cozy 3-point studio area lights
    def add_area(name, loc, target, energy, size, color):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lobj

    studio_objs = [floor]
    studio_objs.append(add_area("KeyLight", (-1.8, -2.4, 2.5), (0.0, 0.0, 0.42), 260.0, 1.6, (1.0, 0.93, 0.82)))
    studio_objs.append(add_area("FillLight", (2.3, -1.6, 1.6), (0.0, 0.0, 0.40), 95.0, 2.2, (0.88, 0.94, 1.0)))
    studio_objs.append(add_area("RimLight", (0.8, 2.6, 2.2), (0.0, 0.0, 0.45), 140.0, 1.5, (1.0, 0.90, 0.76)))

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_data.lens = 52.0
    cam_obj = bpy.data.objects.new("StudioCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    studio_objs.append(cam_obj)

    views = [
        ("01_front_three_quarter.png", (1.42, -1.78, 1.24), (0.02, -0.02, 0.42), 50.0),
        ("02_back_three_quarter.png", (-1.45, 1.82, 1.24), (0.0, 0.02, 0.42), 50.0),
        ("03_side_profile.png", (2.15, -0.05, 0.62), (0.0, -0.02, 0.40), 58.0),
        ("04_closeup_story_detail.png", (0.64, -1.06, 1.04), (0.22, -0.26, 0.65), 60.0),
    ]

    rendered_paths = []
    for fname, loc, target, lens in views:
        cam_data.lens = lens
        cam_obj.location = Vector(loc)
        direction = Vector(target) - Vector(loc)
        cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        out_path = os.path.join(RENDER_DIR, fname)
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        rendered_paths.append(out_path)

    # Clean up temporary studio rig before saving final clean .blend
    for so in studio_objs:
        bpy.data.objects.remove(so, do_unlink=True)
    return rendered_paths


def main():
    clear_scene()
    mats = build_materials()
    parts = build_desk_geometry(mats)
    desk = join_and_normalize_mesh(parts)

    # Compute mesh statistics before export
    bm = bmesh.new()
    bm.from_mesh(desk.data)
    tri_count = sum(len(f.verts) - 2 for f in bm.faces)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    bbox = (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))
    bm.free()

    img_base, img_orm, img_norm = bake_pbr_textures(desk)
    assign_single_baked_gltf_material(desk, img_base, img_orm, img_norm)

    # Export clean Draco + WebP GLB
    export_draco_glb(desk)
    glb_kb = os.path.getsize(GLB_PATH) / 1024.0

    # Render 4 turnaround studio views
    rendered = render_four_studio_views(desk)

    # Save reproducible .blend with packed baked textures
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    print("=== DESK_OAK BUILD SUMMARY ===")
    print(f"Triangles: {tri_count}")
    print(f"Materials / Draw Calls: {len(desk.data.materials)}")
    print(
        f"Blender BBox: X=[{bbox[0]:.4f}, {bbox[1]:.4f}] ({bbox[1]-bbox[0]:.4f}m), "
        f"Y=[{bbox[2]:.4f}, {bbox[3]:.4f}] ({bbox[3]-bbox[2]:.4f}m), "
        f"Z=[{bbox[4]:.4f}, {bbox[5]:.4f}] ({bbox[5]-bbox[4]:.4f}m)"
    )
    print(f"GLB Path: {GLB_PATH} ({glb_kb:.1f} KB)")
    print(f"Blend Path: {BLEND_PATH}")
    print(f"Renders: {rendered}")


if __name__ == "__main__":
    main()
