"""
Cozy Room — Phase 2 Golden Slice Asset G3: `lamp_desk_warm` (Brass Desk Lamp)
Reproducible Blender 5.3+ builder, Cycles OptiX 2x-supersampled PBR/AO/Emissive baker,
Draco WebP GLB exporter, and 4-angle studio turnaround renderer.

Coordinate Standard:
  - Blender Z-up, front facing -Y -> glTF 2.0 export (export_yup=True) maps to Y-up, front +Z.
  - Footprint target in baseCatalog.ts: 1x1 cell (0.25m x 0.25m), heightMeters = 0.42m, mountType = surface_top.
  - Actual mesh bounds: X <= 0.22m, Y <= 0.244m, Z in [0.000, 0.420] exact ->
    ModelAssetMesh uniformScale === 1.000, sitting dead-flush on desk_oak tabletop (y = 0.75m).
  - Clean single-mesh, 1 ORM-packed PBR + Emissive material (1 draw call), < 100 KB Draco+WebP GLB, ~8.5k-11k Hero tris.

Art Direction Checklist (docs/ART_DIRECTION.md & docs/ASSET_LIST.md):
  - Unique Silhouette: Weighted stepped brass saucer base, twin-rail articulated architect lower arm
    with rear tension spring, exposed knurled antique-brass lower/elbow/wrist joints, fluted bell
    dome shade with recessed vented chimney turret.
  - Subtle Wear Mark: Rubbed bright-brass thumb-patina halo around the angled front toggle switch.
  - Story Detail: Braided terracotta fabric power cord exiting rear brass grommet into a relaxed
    desk-resting coil ending in a vintage two-prong bakelite plug with visible brass pins.
  - Mood-Reactive Glow: Distinct warm frosted Edison bulb + soft honey-cream enamel inner reflector
    baked into a dedicated smooth gradient Emissive map for Morning / Golden Hour / Rainy Night.

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() when invoked via Blender MCP.
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, Euler

ASSET_ID = "lamp_desk_warm"
ROOT_DIR = r"E:\game"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

BAKE_RES = 1024    # 2x supersampled Cycles OptiX bake
OUT_TEX_RES = 512  # 2x2 anti-aliased downsample -> <= 512px & < 100 KB GLB budget

os.makedirs(SRC_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)


# ---------------------------------------------------------------------------
# Scene & Mesh Utilities
# ---------------------------------------------------------------------------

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


def set_smooth_all(obj, smooth=True):
    mesh = obj.data
    for p in mesh.polygons:
        p.use_smooth = smooth
    mesh.update()


def set_smooth_by_angle(obj, angle_deg=44.0):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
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


def link_mesh_obj(name, bm, mat=None, smooth_angle=44.0, matrix=None):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if matrix is not None:
        obj.matrix_world = matrix
    if mat is not None:
        if isinstance(mat, (list, tuple)):
            for m in mat:
                obj.data.materials.append(m)
        else:
            obj.data.materials.append(mat)
    if smooth_angle is None:
        set_smooth_all(obj, True)
    else:
        set_smooth_by_angle(obj, smooth_angle)
    return obj


def make_lathe(name, profile_rz, segments=32, mat=None, cap_bottom=True, cap_top=True,
               matrix=None, smooth_angle=48.0, radius_mod_fn=None):
    """Creates a clean surface of revolution around local +Z."""
    bm = bmesh.new()
    rings = []
    for p_idx, (r, z) in enumerate(profile_rz):
        if r <= 1e-6:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for s in range(segments):
                ang = (s / segments) * math.tau
                rr = radius_mod_fn(p_idx, r, z, ang) if radius_mod_fn else r
                ring.append(bm.verts.new((math.cos(ang) * rr, math.sin(ang) * rr, z)))
            rings.append(ring)

    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        if len(r0) == 1 and len(r1) > 1:
            pole = r0[0]
            for s in range(segments):
                s1 = (s + 1) % segments
                bm.faces.new((pole, r1[s1], r1[s]))
        elif len(r0) > 1 and len(r1) == 1:
            pole = r1[0]
            for s in range(segments):
                s1 = (s + 1) % segments
                bm.faces.new((r0[s], r0[s1], pole))
        elif len(r0) > 1 and len(r1) > 1:
            for s in range(segments):
                s1 = (s + 1) % segments
                bm.faces.new((r0[s], r0[s1], r1[s1], r1[s]))

    if cap_bottom and len(rings[0]) > 1:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top and len(rings[-1]) > 1:
        bm.faces.new(rings[-1])

    # Mark 1 clean longitudinal UV seam (s == 0) + cap rim seams so unwrap produces 1 sleek island!
    bm.edges.ensure_lookup_table()
    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        if len(r0) > 1 and len(r1) > 1:
            e = bm.edges.get((r0[0], r1[0]))
            if e is not None:
                e.seam = True
    if cap_bottom and len(rings[0]) > 1:
        for s in range(segments):
            e = bm.edges.get((rings[0][s], rings[0][(s + 1) % segments]))
            if e is not None:
                e.seam = True
    if cap_top and len(rings[-1]) > 1:
        for s in range(segments):
            e = bm.edges.get((rings[-1][s], rings[-1][(s + 1) % segments]))
            if e is not None:
                e.seam = True

    return link_mesh_obj(name, bm, mat=mat, smooth_angle=smooth_angle, matrix=matrix)


def make_beveled_cylinder(name, r_bot, r_top, depth, segments=16, bevel=0.0010,
                          bevel_segs=1, mat=None, matrix=None, smooth_angle=45.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=r_bot,
        radius2=r_top,
        depth=depth,
    )
    if bevel > 0.0:
        cap_edges = [
            e for e in bm.edges
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 0.65
        ]
        if cap_edges:
            bmesh.ops.bevel(
                bm,
                geom=cap_edges,
                offset=bevel,
                offset_type="OFFSET",
                segments=bevel_segs,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )

    # Mark clean seams: both cap rims (near z = +-depth/2) + one full meridian path (+X side)
    # so every cylinder/rod unwraps into 1 clean flat rectangle + 2 clean discs with ZERO UV distortion!
    half_d = depth * 0.5
    z_cap_thresh = max(0.0, half_d - max(bevel * 1.6, depth * 0.08) - 1e-4)
    for e in bm.edges:
        v0, v1 = e.verts[0].co, e.verts[1].co
        # Cap boundary rings (edges lying flat on the top/bottom cap planes)
        if abs(v0.z - v1.z) < 1e-4 and abs(v0.z) >= z_cap_thresh:
            # Only outer rim edges (adjacent to a tilted/side face, not interior cap)
            if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.z - e.link_faces[1].normal.z) > 0.15:
                e.seam = True
    # Mark one continuous meridian seam along the +X side (smallest abs(y) with x > 0)
    meridian_edges = []
    for e in bm.edges:
        if e.seam:
            continue
        v0, v1 = e.verts[0].co, e.verts[1].co
        if abs(v0.z - v1.z) > 1e-5:
            mx = (v0.x + v1.x) * 0.5
            my = (v0.y + v1.y) * 0.5
            if mx > 0.0:
                ang = abs(math.atan2(my, mx))
                meridian_edges.append((ang, e))
    if meridian_edges:
        min_ang = min(a for a, _ in meridian_edges)
        for a, e in meridian_edges:
            if a <= min_ang + 0.08:
                e.seam = True

    return link_mesh_obj(name, bm, mat=mat, smooth_angle=smooth_angle, matrix=matrix)


def make_beveled_box(name, size, bevel=0.0018, segments=1, mat=None, matrix=None, smooth_angle=44.0):
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            offset_type="OFFSET",
            segments=segments,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    # Mark clean box seams on top/bottom cap borders & one vertical corner so boxes open flat cleanly
    for e in bm.edges:
        if len(e.link_faces) == 2:
            n0, n1 = e.link_faces[0].normal, e.link_faces[1].normal
            if e.calc_face_angle(0.0) > math.radians(38.0):
                v0, v1 = e.verts[0].co, e.verts[1].co
                # Cut around top/bottom caps + back edges so the cube unfolds like a clean paper net
                if (abs(n0.z) > 0.85 or abs(n1.z) > 0.85) or (v0.y > 0 and v1.y > 0):
                    e.seam = True
    return link_mesh_obj(name, bm, mat=mat, smooth_angle=smooth_angle, matrix=matrix)


def make_rod_between(name, p_start, p_end, r_start, r_end, segments=12, bevel=0.0006, mat=None):
    v0 = Vector(p_start)
    v1 = Vector(p_end)
    delta = v1 - v0
    length = delta.length
    mid = (v0 + v1) * 0.5
    quat = delta.normalized().to_track_quat("Z", "X")
    mtx = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
    return make_beveled_cylinder(
        name, r_bot=r_start, r_top=r_end, depth=length,
        segments=segments, bevel=bevel, bevel_segs=1, mat=mat, matrix=mtx
    )


def make_knurled_knob(name, center, axis_vec, radius=0.013, thickness=0.0085,
                      flutes=16, flute_depth=0.0009, mat_brass=None, mat_dark=None):
    """Sculpted knurled antique-brass thumb tightening knob oriented along axis_vec."""
    parts = []
    axis = Vector(axis_vec).normalized()
    quat = axis.to_track_quat("Z", "Y")
    base_mtx = Matrix.Translation(Vector(center)) @ quat.to_matrix().to_4x4()

    segs = flutes * 2
    half_t = thickness * 0.5
    profile = [
        (radius * 0.74, -half_t),
        (radius, -half_t + 0.0018),
        (radius, half_t - 0.0018),
        (radius * 0.74, half_t),
        (radius * 0.42, half_t + 0.0008),
        (0.0, half_t + 0.0010),
    ]

    def knurl_mod(p_idx, r, z, theta):
        if p_idx in (1, 2):
            return r - flute_depth * (0.5 - 0.5 * math.cos(flutes * theta))
        return r

    knob = make_lathe(
        f"{name}_body", profile, segments=segs, mat=mat_brass,
        cap_bottom=True, cap_top=False, matrix=base_mtx,
        smooth_angle=35.0, radius_mod_fn=knurl_mod
    )
    parts.append(knob)

    cap = make_beveled_cylinder(
        f"{name}_screw", r_bot=radius * 0.28, r_top=radius * 0.26, depth=0.0015,
        segments=10, bevel=0.0003, bevel_segs=1, mat=mat_dark or mat_brass,
        matrix=base_mtx @ Matrix.Translation((0.0, 0.0, half_t + 0.0012))
    )
    parts.append(cap)
    return parts


def make_clevis_ear(name, p_base, p_pivot, x_offset, thickness=0.0032, width=0.016, mat=None):
    """Rounded-top brass clevis cheek plate connecting p_base to pivot p_pivot."""
    v0 = Vector(p_base)
    v1 = Vector(p_pivot)
    axis = (v1 - v0).normalized()
    dist = (v1 - v0).length
    up = axis
    side = Vector((1.0, 0.0, 0.0))
    fwd = up.cross(side).normalized()
    side = fwd.cross(up).normalized()

    r = width * 0.5
    bm = bmesh.new()
    arc_steps = 8
    pts_2d = []
    for i in range(arc_steps + 1):
        ang = (i / arc_steps) * math.pi
        pts_2d.append((math.cos(ang) * r, dist + math.sin(ang) * r))
    pts_2d.append((-r * 0.96, -0.002))
    pts_2d.append((+r * 0.96, -0.002))

    half_th = thickness * 0.5
    v_pos = [bm.verts.new((+half_th, py, pz)) for (py, pz) in pts_2d]
    v_neg = [bm.verts.new((-half_th, py, pz)) for (py, pz) in pts_2d]

    n = len(pts_2d)
    bm.faces.new(v_pos)
    bm.faces.new(list(reversed(v_neg)))
    for i in range(n):
        i1 = (i + 1) % n
        bm.faces.new((v_neg[i], v_neg[i1], v_pos[i1], v_pos[i]))

    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=0.0007,
        offset_type="OFFSET",
        segments=1,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
    )
    # Mark perimeter seam around one flat face (+X) so clevis cheek unfolds cleanly
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(35.0):
            if e.link_faces[0].normal.x > 0.8 or e.link_faces[1].normal.x > 0.8:
                e.seam = True

    rot_m = Matrix((
        (side.x, fwd.x, up.x, 0.0),
        (side.y, fwd.y, up.y, 0.0),
        (side.z, fwd.z, up.z, 0.0),
        (0.0,    0.0,   0.0,  1.0),
    ))
    world_pos = v0 + side * x_offset
    mtx = Matrix.Translation(world_pos) @ rot_m
    return link_mesh_obj(name, bm, mat=mat, smooth_angle=44.0, matrix=mtx)


def make_swept_tube(name, points, radius=0.0040, ring_verts=10, mat=None, cap_ends=True):
    """Sweeps a smooth circular tube with parallel-transport frames (zero twist kinks)."""
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    n = len(pts)

    tangents = []
    for i in range(n):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        tangents.append(t)

    up = Vector((0.0, 0.0, 1.0)) if abs(tangents[0].z) < 0.9 else Vector((1.0, 0.0, 0.0))
    nrm = tangents[0].cross(up).normalized()
    binrm = tangents[0].cross(nrm).normalized()

    rings = []
    for i in range(n):
        if i > 0:
            t_prev = tangents[i - 1]
            t_cur = tangents[i]
            dot_t = max(-1.0, min(1.0, t_prev.dot(t_cur)))
            if dot_t < 0.999999:
                rot_axis = t_prev.cross(t_cur)
                if rot_axis.length > 1e-6:
                    ang = math.acos(dot_t)
                    q = Matrix.Rotation(ang, 3, rot_axis.normalized())
                    nrm = (q @ nrm).normalized()
                    binrm = t_cur.cross(nrm).normalized()

        ring = []
        for k in range(ring_verts):
            ang = (k / ring_verts) * math.tau
            off = (nrm * math.cos(ang) + binrm * math.sin(ang)) * radius
            ring.append(bm.verts.new(pts[i] + off))
        rings.append(ring)

    for i in range(n - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for k in range(ring_verts):
            k1 = (k + 1) % ring_verts
            bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))

    if cap_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    # Mark 1 clean longitudinal UV seam along k == 0 PLUS 2 transverse cuts so the long cord
    # packs into 3 tidy medium ribbons instead of one ultra-skinny 80:1 strip!
    for i in range(n - 1):
        e = bm.edges.get((rings[i][0], rings[i + 1][0]))
        if e is not None:
            e.seam = True
    cut_indices = [n // 3, (2 * n) // 3]
    for ci in cut_indices:
        if 1 < ci < n - 1:
            for k in range(ring_verts):
                ec = bm.edges.get((rings[ci][k], rings[ci][(k + 1) % ring_verts]))
                if ec is not None:
                    ec.seam = True
    if cap_ends:
        for k in range(ring_verts):
            e0 = bm.edges.get((rings[0][k], rings[0][(k + 1) % ring_verts]))
            e1 = bm.edges.get((rings[-1][k], rings[-1][(k + 1) % ring_verts]))
            if e0 is not None:
                e0.seam = True
            if e1 is not None:
                e1.seam = True

    return link_mesh_obj(name, bm, mat=mat, smooth_angle=None)


# ---------------------------------------------------------------------------
# Procedural Materials (Cozy Room 6-Family Material Kit — Clean & WebP-Friendly!)
# ---------------------------------------------------------------------------

def get_bsdf_and_out(mat):
    nt = mat.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    return nt, bsdf, out


def make_brass_material(name, base_rgb=(0.61, 0.42, 0.115), dark_rgb=(0.40, 0.26, 0.068),
                        rough_min=0.28, rough_max=0.38, metalness=0.88,
                        thumb_wear_center=None, thumb_wear_radius=0.028):
    """
    Brushed Antique Brass (#C9A449) with silky smooth macro sheen, subtle fine brushed bump,
    WebP-friendly smooth roughness map, and optional thumb-polished wear halo around the toggle.
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt, bsdf, _ = get_bsdf_and_out(mat)

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    # Gentle brushed radial-like metallic sheen (low-frequency macro variation — zero blotchy patches!)
    mapping_grain = nt.nodes.new("ShaderNodeMapping")
    mapping_grain.inputs["Scale"].default_value = (14.0, 14.0, 68.0)
    nt.links.new(tex_coord.outputs["Object"], mapping_grain.inputs["Vector"])

    noise_grain = nt.nodes.new("ShaderNodeTexNoise")
    noise_grain.inputs["Scale"].default_value = 2.4
    noise_grain.inputs["Detail"].default_value = 4.0
    noise_grain.inputs["Roughness"].default_value = 0.48
    nt.links.new(mapping_grain.outputs["Vector"], noise_grain.inputs["Vector"])

    # Soft macro patina warmth (smooth, subtle — compresses super cleanly in WebP!)
    noise_patina = nt.nodes.new("ShaderNodeTexNoise")
    noise_patina.inputs["Scale"].default_value = 8.5
    noise_patina.inputs["Detail"].default_value = 2.0
    noise_patina.inputs["Roughness"].default_value = 0.42
    nt.links.new(tex_coord.outputs["Object"], noise_patina.inputs["Vector"])

    mix_f = nt.nodes.new("ShaderNodeMix")
    mix_f.data_type = "FLOAT"
    mix_f.inputs["Factor"].default_value = 0.25
    nt.links.new(noise_patina.outputs["Fac"], mix_f.inputs["A"])
    nt.links.new(noise_grain.outputs["Fac"], mix_f.inputs["B"])

    ramp_col = nt.nodes.new("ShaderNodeValToRGB")
    ramp_col.color_ramp.elements[0].position = 0.22
    ramp_col.color_ramp.elements[0].color = (*dark_rgb, 1.0)
    e_mid = ramp_col.color_ramp.elements.new(0.55)
    e_mid.color = (*base_rgb, 1.0)
    ramp_col.color_ramp.elements[1].position = 0.88
    ramp_col.color_ramp.elements[1].color = (
        min(1.0, base_rgb[0] * 1.13),
        min(1.0, base_rgb[1] * 1.12),
        min(1.0, base_rgb[2] * 1.18),
        1.0,
    )
    nt.links.new(mix_f.outputs["Result"], ramp_col.inputs["Fac"])

    # Smooth macro roughness (driven by smooth patina, NOT noisy high-freq grain -> tiny crisp ORM WebP!)
    mr_rough = nt.nodes.new("ShaderNodeMapRange")
    mr_rough.inputs["From Min"].default_value = 0.25
    mr_rough.inputs["From Max"].default_value = 0.78
    mr_rough.inputs["To Min"].default_value = rough_min
    mr_rough.inputs["To Max"].default_value = rough_max
    nt.links.new(noise_patina.outputs["Fac"], mr_rough.inputs["Value"])

    final_col_out = ramp_col.outputs["Color"]
    final_rough_out = mr_rough.outputs["Result"]

    # Hero Wear Mark: polished satin-gold thumb-rubbed halo around the front toggle switch!
    if thumb_wear_center is not None:
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        vmath_dist = nt.nodes.new("ShaderNodeVectorMath")
        vmath_dist.operation = "DISTANCE"
        vmath_dist.inputs[1].default_value = thumb_wear_center
        nt.links.new(geom.outputs["Position"], vmath_dist.inputs[0])

        wear_range = nt.nodes.new("ShaderNodeMapRange")
        wear_range.interpolation_type = "SMOOTHSTEP"
        wear_range.inputs["From Min"].default_value = thumb_wear_radius * 0.22
        wear_range.inputs["From Max"].default_value = thumb_wear_radius
        wear_range.inputs["To Min"].default_value = 0.92
        wear_range.inputs["To Max"].default_value = 0.0
        nt.links.new(vmath_dist.outputs["Value"], wear_range.inputs["Value"])

        mix_wear_col = nt.nodes.new("ShaderNodeMix")
        mix_wear_col.data_type = "RGBA"
        mix_wear_col.inputs["B"].default_value = (0.82, 0.62, 0.23, 1.0)
        nt.links.new(wear_range.outputs["Result"], mix_wear_col.inputs["Factor"])
        nt.links.new(final_col_out, mix_wear_col.inputs["A"])
        final_col_out = mix_wear_col.outputs["Result"]

        mix_wear_rough = nt.nodes.new("ShaderNodeMix")
        mix_wear_rough.data_type = "FLOAT"
        mix_wear_rough.inputs["B"].default_value = 0.20
        nt.links.new(wear_range.outputs["Result"], mix_wear_rough.inputs["Factor"])
        nt.links.new(final_rough_out, mix_wear_rough.inputs["A"])
        final_rough_out = mix_wear_rough.outputs["Result"]

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.055
    bump.inputs["Distance"].default_value = 0.0005
    nt.links.new(noise_grain.outputs["Fac"], bump.inputs["Height"])

    nt.links.new(final_col_out, bsdf.inputs["Base Color"])
    nt.links.new(final_rough_out, bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = metalness
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_blackened_iron_material(name):
    """Blackened Iron (#3B3836) for pivot washers, tension spring, and recessed turret vents."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    _, bsdf, _ = get_bsdf_and_out(mat)
    bsdf.inputs["Base Color"].default_value = (0.048, 0.042, 0.038, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.45
    bsdf.inputs["Metallic"].default_value = 0.76
    return mat


def make_vent_inner_glow_material(name):
    """Recessed dark bronze inner chimney liner peeking through the 12 turret cooling vents."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    _, bsdf, _ = get_bsdf_and_out(mat)
    bsdf.inputs["Base Color"].default_value = (0.018, 0.012, 0.008, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.80
    bsdf.inputs["Metallic"].default_value = 0.25
    # Subtle warm amber bounce light peeking gently through the upper chimney vent slits in night mood!
    bsdf.inputs["Emission Color"].default_value = (0.38, 0.17, 0.03, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.45
    return mat


def make_bakelite_plug_material(name):
    """Warm Vintage Dark-Walnut Bakelite for the two-prong electrical plug."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    _, bsdf, _ = get_bsdf_and_out(mat)
    bsdf.inputs["Base Color"].default_value = (0.075, 0.042, 0.026, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.38
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def make_felt_pad_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    _, bsdf, _ = get_bsdf_and_out(mat)
    bsdf.inputs["Base Color"].default_value = (0.045, 0.036, 0.028, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.96
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def make_braided_cord_material(name):
    """
    Deep Earthy Braided Terracotta Textile Power Cord (#B85A3E / #8C3B24) with subtle woven
    chevron herringbone normal from our 6-Family Material Kit.
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt, bsdf, _ = get_bsdf_and_out(mat)

    tc = nt.nodes.new("ShaderNodeTexCoord")

    wave_a = nt.nodes.new("ShaderNodeTexWave")
    wave_a.wave_type = "BANDS"
    wave_a.bands_direction = "DIAGONAL"
    wave_a.inputs["Scale"].default_value = 72.0
    wave_a.inputs["Distortion"].default_value = 1.2
    wave_a.inputs["Detail"].default_value = 1.5
    nt.links.new(tc.outputs["Object"], wave_a.inputs["Vector"])

    mapping_b = nt.nodes.new("ShaderNodeMapping")
    mapping_b.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(90.0))
    nt.links.new(tc.outputs["Object"], mapping_b.inputs["Vector"])

    wave_b = nt.nodes.new("ShaderNodeTexWave")
    wave_b.wave_type = "BANDS"
    wave_b.bands_direction = "DIAGONAL"
    wave_b.inputs["Scale"].default_value = 72.0
    wave_b.inputs["Distortion"].default_value = 1.2
    wave_b.inputs["Detail"].default_value = 1.5
    nt.links.new(mapping_b.outputs["Vector"], wave_b.inputs["Vector"])

    mix_w = nt.nodes.new("ShaderNodeMix")
    mix_w.data_type = "FLOAT"
    mix_w.inputs["Factor"].default_value = 0.5
    nt.links.new(wave_a.outputs["Fac"], mix_w.inputs["A"])
    nt.links.new(wave_b.outputs["Fac"], mix_w.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.19, 0.048, 0.022, 1.0)
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = (0.44, 0.125, 0.056, 1.0)
    nt.links.new(mix_w.outputs["Result"], ramp.inputs["Fac"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.30
    bump.inputs["Distance"].default_value = 0.0010
    nt.links.new(mix_w.outputs["Result"], bump.inputs["Height"])

    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.90
    bsdf.inputs["Metallic"].default_value = 0.0
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_inner_enamel_glow_material(name, bulb_world_pos):
    """
    Warm cream-ivory enamel reflector lining with calibrated honey-amber radial glow so
    the frosted glass bulb reads crisply as a brighter luminous core inside the dome!
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt, bsdf, _ = get_bsdf_and_out(mat)

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    dist = nt.nodes.new("ShaderNodeVectorMath")
    dist.operation = "DISTANCE"
    dist.inputs[1].default_value = bulb_world_pos
    nt.links.new(geom.outputs["Position"], dist.inputs[0])

    falloff = nt.nodes.new("ShaderNodeMapRange")
    falloff.interpolation_type = "SMOOTHSTEP"
    falloff.inputs["From Min"].default_value = 0.022
    falloff.inputs["From Max"].default_value = 0.105
    falloff.inputs["To Min"].default_value = 1.0
    falloff.inputs["To Max"].default_value = 0.0
    nt.links.new(dist.outputs["Value"], falloff.inputs["Value"])

    bsdf.inputs["Base Color"].default_value = (0.90, 0.78, 0.56, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.66
    bsdf.inputs["Metallic"].default_value = 0.0

    # Deeper warm amber gradient on inner lining so bright cream-gold bulb pops clearly!
    ramp_em = nt.nodes.new("ShaderNodeValToRGB")
    ramp_em.color_ramp.elements[0].position = 0.0
    ramp_em.color_ramp.elements[0].color = (0.28, 0.13, 0.025, 1.0)
    ramp_em.color_ramp.elements[1].position = 1.0
    ramp_em.color_ramp.elements[1].color = (0.76, 0.48, 0.14, 1.0)
    nt.links.new(falloff.outputs["Result"], ramp_em.inputs["Fac"])

    nt.links.new(ramp_em.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0
    return mat


def make_frosted_bulb_material(name):
    """Warm Luminous Frosted Edison Glass Bulb — clear 2700K glowing centerpiece inside shade."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    _, bsdf, _ = get_bsdf_and_out(mat)
    bsdf.inputs["Base Color"].default_value = (1.00, 0.95, 0.82, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.22
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Emission Color"].default_value = (1.00, 0.92, 0.66, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 1.0
    return mat


def make_porcelain_socket_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    _, bsdf, _ = get_bsdf_and_out(mat)
    bsdf.inputs["Base Color"].default_value = (0.86, 0.79, 0.68, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Emission Color"].default_value = (0.28, 0.15, 0.04, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.6
    return mat


# ---------------------------------------------------------------------------
# Hero Lamp Geometry Construction
# ---------------------------------------------------------------------------

def build_lamp_geometry():
    parts = []

    # Key Anchor Coordinates (Blender Z-up, Front = -Y, Rear = +Y, Right = +X)
    # Every joint is cleanly exposed, mechanically solid, and strictly inside 0.25m x 0.25m x 0.42m!
    base_cx, base_cy = 0.0, 0.014

    # Front-right toggle switch center (with rubbed thumb-patina wear halo!)
    toggle_pos = Vector((0.015, base_cy - 0.044, 0.0202))

    # Articulated arm joints
    p_base_turret = Vector((0.0, base_cy + 0.024, 0.024))
    p0_pivot = Vector((0.0, base_cy + 0.024, 0.056))   # Lower swivel joint
    p1_elbow = Vector((0.0, 0.094, 0.224))             # Iconic rear-leaning mid elbow
    # EXPOSED Upper Wrist Hinge (clearly OUTSIDE & behind the shade turret neck!)
    p2_wrist = Vector((0.0, 0.022, 0.384))

    # Shade orientation: tilted 31 deg forward-downward toward -Y
    shade_tilt = math.radians(-31.0)
    shade_rot = Matrix.Rotation(shade_tilt, 4, "X")
    # Shade turret sits cleanly in front of P2 so P2's brass clevis & knurled knob shine in silhouette!
    shade_neck_pos = Vector((0.0, -0.018, 0.366))
    shade_mtx = Matrix.Translation(shade_neck_pos) @ shade_rot

    bulb_world_pos = shade_mtx @ Vector((0.0, 0.0, -0.058))

    # Build Materials
    mats = {
        "brass_base": make_brass_material(
            "Mat_Brass_Base",
            base_rgb=(0.62, 0.43, 0.12),
            dark_rgb=(0.40, 0.26, 0.068),
            rough_min=0.28,
            rough_max=0.39,
            metalness=0.79,
            thumb_wear_center=tuple(toggle_pos),
            thumb_wear_radius=0.028,
        ),
        "brass_body": make_brass_material(
            "Mat_Brass_Body",
            base_rgb=(0.64, 0.45, 0.125),
            dark_rgb=(0.43, 0.28, 0.075),
            rough_min=0.27,
            rough_max=0.37,
            metalness=0.80,
        ),
        "brass_shade": make_brass_material(
            "Mat_Brass_Shade",
            base_rgb=(0.66, 0.46, 0.13),
            dark_rgb=(0.44, 0.29, 0.078),
            rough_min=0.28,
            rough_max=0.38,
            metalness=0.78,
        ),
        "brass_bright": make_brass_material(
            "Mat_Brass_Bright",
            base_rgb=(0.75, 0.55, 0.18),
            dark_rgb=(0.54, 0.38, 0.11),
            rough_min=0.23,
            rough_max=0.31,
            metalness=0.82,
        ),
        "iron_dark": make_blackened_iron_material("Mat_Iron_Dark"),
        "vent_glow": make_vent_inner_glow_material("Mat_Vent_Glow"),
        "bakelite": make_bakelite_plug_material("Mat_Bakelite"),
        "felt": make_felt_pad_material("Mat_Felt"),
        "cord": make_braided_cord_material("Mat_Terracotta_Cord"),
        "inner_enamel": make_inner_enamel_glow_material("Mat_Inner_Enamel", tuple(bulb_world_pos)),
        "bulb": make_frosted_bulb_material("Mat_Frosted_Bulb"),
        "porcelain": make_porcelain_socket_material("Mat_Porcelain_Socket"),
    }

    # ------------------------------------------------------------------
    # 1. WEIGHTED STEPPED SAUCER BASE + FELT PAD
    # ------------------------------------------------------------------
    base_mtx = Matrix.Translation((base_cx, base_cy, 0.0))

    parts.append(make_beveled_cylinder(
        "Base_FeltPad", r_bot=0.064, r_top=0.065, depth=0.0024,
        segments=28, bevel=0.0004, bevel_segs=1, mat=mats["felt"],
        matrix=Matrix.Translation((base_cx, base_cy, 0.0012))
    ))

    saucer_profile = [
        (0.0640, 0.0020),
        (0.0695, 0.0032),
        (0.0715, 0.0056),
        (0.0715, 0.0092),
        (0.0696, 0.0112),
        (0.0656, 0.0124),
        (0.0646, 0.0138),
        (0.0612, 0.0164),
        (0.0545, 0.0192),
        (0.0445, 0.0220),
        (0.0320, 0.0246),
        (0.0218, 0.0264),
        (0.0195, 0.0278),
        (0.0130, 0.0282),
        (0.0,    0.0284),
    ]
    parts.append(make_lathe(
        "Base_Saucer", saucer_profile, segments=36, mat=mats["brass_base"],
        cap_bottom=False, cap_top=False, matrix=base_mtx, smooth_angle=52.0
    ))

    # ------------------------------------------------------------------
    # 2. TACTILE TOGGLE SWITCH (ON FRONT-RIGHT SAUCER SLOPE + THUMB PATINA)
    # ------------------------------------------------------------------
    toggle_dir = Vector((0.08, -0.22, 1.0)).normalized()
    toggle_mtx = Matrix.Translation(toggle_pos) @ toggle_dir.to_track_quat("Z", "Y").to_matrix().to_4x4()

    parts.append(make_beveled_cylinder(
        "Switch_Washer", r_bot=0.0092, r_top=0.0086, depth=0.0022,
        segments=16, bevel=0.0005, bevel_segs=1, mat=mats["brass_bright"],
        matrix=toggle_mtx @ Matrix.Translation((0.0, 0.0, 0.0004))
    ))
    parts.append(make_beveled_cylinder(
        "Switch_HexNut", r_bot=0.0072, r_top=0.0072, depth=0.0034,
        segments=6, bevel=0.0005, bevel_segs=1, mat=mats["brass_bright"],
        matrix=toggle_mtx @ Matrix.Translation((0.0, 0.0, 0.0028)),
        smooth_angle=25.0
    ))
    parts.append(make_beveled_cylinder(
        "Switch_Collar", r_bot=0.0042, r_top=0.0039, depth=0.0046,
        segments=12, bevel=0.0004, bevel_segs=1, mat=mats["iron_dark"],
        matrix=toggle_mtx @ Matrix.Translation((0.0, 0.0, 0.0058))
    ))
    bat_profile = [
        (0.0018, 0.000),
        (0.0020, 0.0042),
        (0.0028, 0.0098),
        (0.0031, 0.0130),
        (0.0025, 0.0150),
        (0.0,    0.0164),
    ]
    bat_mtx = (
        toggle_mtx
        @ Matrix.Translation((0.0, 0.0, 0.0068))
        @ Matrix.Rotation(math.radians(-22.0), 4, "X")
    )
    parts.append(make_lathe(
        "Switch_BatLever", bat_profile, segments=12, mat=mats["brass_bright"],
        cap_bottom=True, cap_top=False, matrix=bat_mtx, smooth_angle=60.0
    ))

    # ------------------------------------------------------------------
    # 3. BASE STEM RISER TURRET & LOWER SWIVEL CLEVIS (P0)
    # ------------------------------------------------------------------
    turret_profile = [
        (0.0175, 0.000),
        (0.0166, 0.0032),
        (0.0138, 0.0060),
        (0.0132, 0.0102),
        (0.0140, 0.0124),
        (0.0116, 0.0150),
        (0.0112, 0.0205),
        (0.0,    0.0220),
    ]
    parts.append(make_lathe(
        "Base_StemTurret", turret_profile, segments=20, mat=mats["brass_body"],
        cap_bottom=True, cap_top=False,
        matrix=Matrix.Translation((p_base_turret.x, p_base_turret.y, 0.023))
    ))

    clevis_base = Vector((0.0, p0_pivot.y, 0.041))
    parts.append(make_clevis_ear("LowerClevis_L", clevis_base, p0_pivot, -0.0090, thickness=0.0032, width=0.016, mat=mats["brass_body"]))
    parts.append(make_clevis_ear("LowerClevis_R", clevis_base, p0_pivot, +0.0090, thickness=0.0032, width=0.016, mat=mats["brass_body"]))

    axle_rot = Matrix.Rotation(math.radians(90.0), 4, "Y")
    parts.append(make_beveled_cylinder(
        "LowerPivot_Core", r_bot=0.0068, r_top=0.0068, depth=0.0148,
        segments=14, bevel=0.0005, bevel_segs=1, mat=mats["iron_dark"],
        matrix=Matrix.Translation(p0_pivot) @ axle_rot
    ))
    parts.extend(make_knurled_knob(
        "LowerPivot_Knob", p0_pivot + Vector((0.0142, 0.0, 0.0)), (1.0, 0.0, 0.0),
        radius=0.0094, thickness=0.0066, flutes=12, flute_depth=0.0007,
        mat_brass=mats["brass_bright"], mat_dark=mats["iron_dark"]
    ))
    parts.append(make_beveled_cylinder(
        "LowerPivot_CapL", r_bot=0.0060, r_top=0.0048, depth=0.0038,
        segments=12, bevel=0.0007, bevel_segs=1, mat=mats["brass_bright"],
        matrix=Matrix.Translation(p0_pivot + Vector((-0.0120, 0.0, 0.0))) @ axle_rot
    ))

    # ------------------------------------------------------------------
    # 4. TWIN-RAIL ARTICULATED LOWER ARCHITECT ARM (P0 -> P1)
    # ------------------------------------------------------------------
    arm_dir_01 = (p1_elbow - p0_pivot).normalized()
    for tag, x_off in (("L", -0.0050), ("R", +0.0050)):
        a0 = p0_pivot + Vector((x_off, 0.0, 0.0))
        a1 = p1_elbow + Vector((x_off, 0.0, 0.0))
        parts.append(make_rod_between(
            f"LowerRod_{tag}", a0, a1, r_start=0.0033, r_end=0.0033, segments=10, bevel=0.0004, mat=mats["brass_body"]
        ))
        parts.append(make_beveled_cylinder(
            f"LowerEye0_{tag}", r_bot=0.0072, r_top=0.0072, depth=0.0038,
            segments=14, bevel=0.0006, bevel_segs=1, mat=mats["brass_body"],
            matrix=Matrix.Translation(a0) @ axle_rot
        ))
        parts.append(make_beveled_cylinder(
            f"LowerEye1_{tag}", r_bot=0.0085, r_top=0.0085, depth=0.0038,
            segments=14, bevel=0.0006, bevel_segs=1, mat=mats["brass_body"],
            matrix=Matrix.Translation(a1) @ axle_rot
        ))

    arm_q01 = arm_dir_01.to_track_quat("Z", "X").to_matrix().to_4x4()
    for idx, t_frac in enumerate((0.28, 0.70)):
        p_tie = p0_pivot.lerp(p1_elbow, t_frac)
        parts.append(make_beveled_box(
            f"LowerArm_TieBridge_{idx}",
            size=(0.0175, 0.0092, 0.0075),
            bevel=0.0014, segments=1,
            mat=mats["brass_bright"],
            matrix=Matrix.Translation(p_tie) @ arm_q01
        ))

    # Sleek ribbed tension spring nestled cleanly along the rear of the lower architect arm
    spring_start = p0_pivot.lerp(p1_elbow, 0.28) + Vector((0.0, 0.0086, 0.0))
    spring_end = p0_pivot.lerp(p1_elbow, 0.70) + Vector((0.0, 0.0086, 0.0))
    spring_len = (spring_end - spring_start).length
    spring_mid = (spring_start + spring_end) * 0.5
    spring_mtx = Matrix.Translation(spring_mid) @ arm_q01
    sp_profile = []
    coils = 10
    for c in range(coils * 2 + 1):
        zf = -spring_len * 0.44 + (c / (coils * 2)) * (spring_len * 0.88)
        rc = 0.0038 if (c % 2 == 0) else 0.0025
        sp_profile.append((rc, zf))
    parts.append(make_lathe(
        "LowerArm_TensionSpring", sp_profile, segments=10, mat=mats["iron_dark"],
        cap_bottom=True, cap_top=True, matrix=spring_mtx, smooth_angle=40.0
    ))
    for idx, sp_pt in enumerate((spring_start, spring_end)):
        parts.append(make_rod_between(
            f"SpringHook_{idx}",
            sp_pt - Vector((0.0, 0.0086, 0.0)),
            sp_pt,
            r_start=0.0018, r_end=0.0018, segments=8, bevel=0.0, mat=mats["brass_bright"]
        ))

    # ------------------------------------------------------------------
    # 5. HERO MID-ARM ELBOW JOINT + KNURLED THUMBSCREW (P1)
    # ------------------------------------------------------------------
    parts.append(make_beveled_cylinder(
        "Elbow_CenterHub", r_bot=0.0112, r_top=0.0112, depth=0.0155,
        segments=18, bevel=0.0009, bevel_segs=1, mat=mats["iron_dark"],
        matrix=Matrix.Translation(p1_elbow) @ axle_rot
    ))
    for tag, x_off in (("L", -0.0098), ("R", +0.0098)):
        parts.append(make_beveled_cylinder(
            f"Elbow_BrassCheek_{tag}", r_bot=0.0124, r_top=0.0124, depth=0.0036,
            segments=18, bevel=0.0008, bevel_segs=1, mat=mats["brass_body"],
            matrix=Matrix.Translation(p1_elbow + Vector((x_off, 0.0, 0.0))) @ axle_rot
        ))
    parts.extend(make_knurled_knob(
        "Elbow_KnurledKnob", p1_elbow + Vector((0.0165, 0.0, 0.0)), (1.0, 0.0, 0.0),
        radius=0.0135, thickness=0.0090, flutes=16, flute_depth=0.00095,
        mat_brass=mats["brass_bright"], mat_dark=mats["iron_dark"]
    ))
    parts.append(make_beveled_cylinder(
        "Elbow_AcornNutL", r_bot=0.0076, r_top=0.0056, depth=0.0054,
        segments=14, bevel=0.0010, bevel_segs=1, mat=mats["brass_bright"],
        matrix=Matrix.Translation(p1_elbow + Vector((-0.0140, 0.0, 0.0))) @ axle_rot
    ))

    # ------------------------------------------------------------------
    # 6. ARTICULATED UPPER ARM + STEPPED FERRULES (P1 -> EXPOSED WRIST P2)
    # ------------------------------------------------------------------
    arm_dir_12 = (p2_wrist - p1_elbow).normalized()
    parts.append(make_rod_between(
        "UpperArm_Stem", p1_elbow, p2_wrist,
        r_start=0.0056, r_end=0.0048, segments=12, bevel=0.0005, mat=mats["brass_body"]
    ))
    parts.append(make_rod_between(
        "UpperArm_FerruleBot",
        p1_elbow + arm_dir_12 * 0.011,
        p1_elbow + arm_dir_12 * 0.028,
        r_start=0.0078, r_end=0.0066, segments=14, bevel=0.0008, mat=mats["brass_bright"]
    ))
    parts.append(make_rod_between(
        "UpperArm_FerruleTop",
        p2_wrist - arm_dir_12 * 0.024,
        p2_wrist - arm_dir_12 * 0.009,
        r_start=0.0064, r_end=0.0074, segments=14, bevel=0.0008, mat=mats["brass_bright"]
    ))

    # ------------------------------------------------------------------
    # 7. EXPOSED UPPER WRIST HINGE YOKE + KNURLED KNOB (P2 -> SHADE TURRET)
    # ------------------------------------------------------------------
    # Sits cleanly OUTSIDE behind the shade turret so every articulated joint reads in silhouette!
    parts.append(make_beveled_cylinder(
        "Wrist_WasherCore", r_bot=0.0082, r_top=0.0082, depth=0.0115,
        segments=16, bevel=0.0006, bevel_segs=1, mat=mats["iron_dark"],
        matrix=Matrix.Translation(p2_wrist) @ axle_rot
    ))
    for tag, x_off in (("L", -0.0076), ("R", +0.0076)):
        parts.append(make_beveled_cylinder(
            f"Wrist_Cheek_{tag}", r_bot=0.0096, r_top=0.0096, depth=0.0032,
            segments=16, bevel=0.0007, bevel_segs=1, mat=mats["brass_body"],
            matrix=Matrix.Translation(p2_wrist + Vector((x_off, 0.0, 0.0))) @ axle_rot
        ))
    parts.extend(make_knurled_knob(
        "Wrist_KnurledKnob", p2_wrist + Vector((0.0132, 0.0, 0.0)), (1.0, 0.0, 0.0),
        radius=0.0102, thickness=0.0070, flutes=12, flute_depth=0.0008,
        mat_brass=mats["brass_bright"], mat_dark=mats["iron_dark"]
    ))
    parts.append(make_beveled_cylinder(
        "Wrist_CapL", r_bot=0.0062, r_top=0.0048, depth=0.0040,
        segments=12, bevel=0.0007, bevel_segs=1, mat=mats["brass_bright"],
        matrix=Matrix.Translation(p2_wrist + Vector((-0.0110, 0.0, 0.0))) @ axle_rot
    ))

    # Stout curved/stepped brass knuckle stem bridging cleanly from P2 into the rear of the turret collar!
    turret_back_socket = shade_mtx @ Vector((0.0, +0.015, +0.016))
    parts.append(make_rod_between(
        "Wrist_ShadeConnector", p2_wrist, turret_back_socket,
        r_start=0.0052, r_end=0.0064, segments=12, bevel=0.0005, mat=mats["brass_body"]
    ))
    # Tiny turned collar boss where the knuckle enters the shade turret
    conn_dir = (turret_back_socket - p2_wrist).normalized()
    parts.append(make_rod_between(
        "Wrist_TurretBoss",
        turret_back_socket - conn_dir * 0.009,
        turret_back_socket + conn_dir * 0.003,
        r_start=0.0080, r_end=0.0086, segments=14, bevel=0.0006, mat=mats["brass_bright"]
    ))

    # ------------------------------------------------------------------
    # 8. ICONIC FLUTED BELL DOME BRASS SHADE + RECESSED VENTED TURRET + BULB
    # ------------------------------------------------------------------
    shade_segs = 32  # 16 gentle heirloom flutes (2 smooth steps per flute -> crisp & lean!)

    # 8A. True Recessed Vented Brass Chimney Turret:
    # Lower turret collar (z = +0.004..+0.013), recessed dark-glow inner liner (z = +0.013..+0.029),
    # 12 crisp brass vertical ribs bridging the recessed vent band, and domed upper turret + finial!
    turret_lower_profile = [
        (0.0252, +0.004),
        (0.0256, +0.0075),
        (0.0246, +0.0120),
        (0.0218, +0.0132),
    ]
    parts.append(make_lathe(
        "Shade_TurretLower", turret_lower_profile, segments=28, mat=mats["brass_shade"],
        cap_bottom=True, cap_top=True, matrix=shade_mtx, smooth_angle=50.0
    ))

    # Recessed dark-bronze/warm-glow inner chimney liner visible strictly inside the 12 vent cutouts!
    parts.append(make_beveled_cylinder(
        "Shade_TurretVentLiner", r_bot=0.0212, r_top=0.0212, depth=0.0170,
        segments=24, bevel=0.0, mat=mats["vent_glow"],
        matrix=shade_mtx @ Matrix.Translation((0.0, 0.0, 0.0210))
    ))

    # 12 machined brass vertical ribs forming genuine RECESSED ventilation openings (zero glued-on look!)
    rib_count = 12
    for ri in range(rib_count):
        ang = (ri / rib_count) * math.tau
        rx = math.cos(ang) * 0.0226
        ry = math.sin(ang) * 0.0226
        r_rot = Matrix.Rotation(ang, 4, "Z")
        r_mtx = shade_mtx @ Matrix.Translation((rx, ry, 0.0210)) @ r_rot
        parts.append(make_beveled_box(
            f"Shade_TurretRib_{ri}", size=(0.0026, 0.0068, 0.0178),
            bevel=0.0005, segments=1, mat=mats["brass_shade"], matrix=r_mtx, smooth_angle=40.0
        ))

    turret_upper_profile = [
        (0.0218, +0.0288),
        (0.0238, +0.0300),
        (0.0236, +0.0332),
        (0.0212, +0.0372),
        (0.0160, +0.0404),
        (0.0092, +0.0422),
        (0.0070, +0.0432),
        (0.0078, +0.0456),
        (0.0054, +0.0476),
        (0.0,    0.0482),
    ]
    parts.append(make_lathe(
        "Shade_TurretUpper", turret_upper_profile, segments=28, mat=mats["brass_shade"],
        cap_bottom=True, cap_top=False, matrix=shade_mtx, smooth_angle=52.0
    ))

    # 8B. Outer Fluted Domed Bell Brass Shell (with thick rolled bottom rim bead!)
    outer_shade_profile = [
        (0.0576, -0.1030),  # Inner edge of rolled brass lip bead
        (0.0598, -0.1044),  # Bottom apex of rolled lip bead
        (0.0616, -0.1026),  # Outer crest of rolled lip bead
        (0.0600, -0.0994),  # Bead neck tuck
        (0.0588, -0.0905),  # Flaring bell skirt
        (0.0562, -0.0765),
        (0.0524, -0.0605),
        (0.0476, -0.0435),
        (0.0414, -0.0275),
        (0.0346, -0.0145),
        (0.0280, -0.0040),
        (0.0250, +0.0045),
    ]

    def flute_mod(p_idx, r, z, theta):
        flute_weights = {4: 0.25, 5: 0.65, 6: 0.95, 7: 1.0, 8: 0.90, 9: 0.62, 10: 0.22}
        w = flute_weights.get(p_idx, 0.0)
        if w > 0.0:
            return r + 0.00145 * w * math.cos(16.0 * theta)
        return r

    parts.append(make_lathe(
        "Shade_OuterBrassBell", outer_shade_profile, segments=shade_segs,
        mat=mats["brass_shade"], cap_bottom=False, cap_top=True,
        matrix=shade_mtx, smooth_angle=65.0, radius_mod_fn=flute_mod
    ))

    # 8C. Inner Warm Cream-Ivory Enamel Reflector Lining
    inner_shade_profile = [
        (0.0,    +0.0020),
        (0.0222, +0.0010),
        (0.0262, -0.0065),
        (0.0326, -0.0175),
        (0.0394, -0.0305),
        (0.0454, -0.0460),
        (0.0504, -0.0620),
        (0.0540, -0.0780),
        (0.0564, -0.0915),
        (0.0576, -0.1030),
    ]
    inner_rev = list(reversed(inner_shade_profile))
    bm_in = bmesh.new()
    in_rings = []
    for r, z in inner_rev:
        if r <= 1e-6:
            in_rings.append([bm_in.verts.new((0.0, 0.0, z))])
        else:
            ring = []
            for s in range(shade_segs):
                ang = (s / shade_segs) * math.tau
                ring.append(bm_in.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
            in_rings.append(ring)
    for i in range(len(in_rings) - 1):
        r0 = in_rings[i]
        r1 = in_rings[i + 1]
        if len(r0) > 1 and len(r1) == 1:
            pole = r1[0]
            for s in range(shade_segs):
                s1 = (s + 1) % shade_segs
                bm_in.faces.new((r0[s1], r0[s], pole))
        else:
            for s in range(shade_segs):
                s1 = (s + 1) % shade_segs
                bm_in.faces.new((r0[s1], r0[s], r1[s], r1[s1]))
    for f in bm_in.faces:
        c = f.calc_center_median()
        to_axis = Vector((-c.x, -c.y, -0.06 - c.z))
        if f.normal.dot(to_axis) < 0:
            f.normal_flip()
    # Mark 1 clean longitudinal seam along s == 0 so inner reflector unwraps as 1 clean fan island!
    for i in range(len(in_rings) - 1):
        r0 = in_rings[i]
        r1 = in_rings[i + 1]
        if len(r0) > 1 and len(r1) > 1:
            e = bm_in.edges.get((r0[0], r1[0]))
            if e is not None:
                e.seam = True
    mesh_in = bpy.data.meshes.new("Shade_InnerEnamel")
    bm_in.to_mesh(mesh_in)
    bm_in.free()
    obj_in = bpy.data.objects.new("Shade_InnerEnamel", mesh_in)
    bpy.context.scene.collection.objects.link(obj_in)
    obj_in.matrix_world = shade_mtx
    obj_in.data.materials.append(mats["inner_enamel"])
    set_smooth_all(obj_in, True)
    parts.append(obj_in)

    # 8D. Porcelain Socket & Warm Frosted Edison Glass Bulb
    socket_profile = [
        (0.0152, +0.001),
        (0.0152, -0.018),
        (0.0132, -0.025),
        (0.0,    -0.025),
    ]
    parts.append(make_lathe(
        "Shade_PorcelainSocket", list(reversed(socket_profile)), segments=16,
        mat=mats["porcelain"], cap_bottom=False, cap_top=True, matrix=shade_mtx
    ))
    parts.append(make_beveled_cylinder(
        "Bulb_ScrewBase", r_bot=0.0108, r_top=0.0114, depth=0.011,
        segments=14, bevel=0.0004, bevel_segs=1, mat=mats["brass_bright"],
        matrix=shade_mtx @ Matrix.Translation((0.0, 0.0, -0.029))
    ))
    bulb_profile = [
        (0.0,    -0.0895),
        (0.0102, -0.0878),
        (0.0186, -0.0825),
        (0.0238, -0.0740),
        (0.0254, -0.0642),
        (0.0232, -0.0545),
        (0.0178, -0.0458),
        (0.0110, -0.0335),
    ]
    parts.append(make_lathe(
        "Shade_FrostedBulb", bulb_profile, segments=20, mat=mats["bulb"],
        cap_bottom=False, cap_top=True, matrix=shade_mtx, smooth_angle=None
    ))

    # ------------------------------------------------------------------
    # 9. HERO STORY DETAIL — RELAXED BRAIDED TERRACOTTA CORD + VINTAGE PLUG
    # ------------------------------------------------------------------
    grommet_y = base_cy + 0.070
    grommet_rot = Matrix.Rotation(math.radians(-90.0), 4, "X")
    parts.append(make_beveled_cylinder(
        "Cord_BrassGrommet", r_bot=0.0068, r_top=0.0056, depth=0.0072,
        segments=14, bevel=0.0007, bevel_segs=1, mat=mats["brass_bright"],
        matrix=Matrix.Translation((0.0, grommet_y + 0.002, 0.0078)) @ grommet_rot
    ))
    parts.append(make_beveled_cylinder(
        "Cord_RubberBoot", r_bot=0.0052, r_top=0.0044, depth=0.0075,
        segments=12, bevel=0.0005, bevel_segs=1, mat=mats["iron_dark"],
        matrix=Matrix.Translation((0.0, grommet_y + 0.008, 0.0068)) @ grommet_rot
    ))

    # Smooth organic desk-resting single-overpass coil with generous clearance around saucer base
    # AND cleanly separated vintage two-prong bakelite plug on the rear-left with visible brass pins!
    cord_r = 0.0038
    cord_z = cord_r + 0.0002
    cord_ctrl = [
        (0.000, grommet_y + 0.009, 0.0066),
        (0.006, grommet_y + 0.018, 0.0050),
        (0.022, 0.106, cord_z),
        # Graceful wide right-rear loop (zero sharp hairpin!)
        (0.052, 0.114, cord_z),
        (0.080, 0.106, cord_z),
        (0.094, 0.086, cord_z),
        (0.090, 0.065, cord_z),
        (0.070, 0.070, cord_z),
        (0.042, 0.084, cord_z),
        # Clean vertical overpass crossing above exit cord at x=0!
        (0.012, 0.098, cord_z + 0.0072),
        (-0.018, 0.106, cord_z + 0.0038),
        # Relaxed curve around rear-left well clear of saucer rim (dist >= 0.090m > 0.072m!)
        (-0.054, 0.110, cord_z),
        (-0.082, 0.098, cord_z),
        (-0.098, 0.074, cord_z),
        (-0.099, 0.046, cord_z),
        # Gently angle slightly outward-forward so the plug sits with crisp clearance from the brass base!
        (-0.092, 0.026, cord_z + 0.0012),
    ]

    def resample_catmull(pts, samples_per_seg=3):
        vec_pts = [Vector(p) for p in pts]
        out = []
        n_p = len(vec_pts)
        for i in range(n_p - 1):
            p0 = vec_pts[max(0, i - 1)]
            p1 = vec_pts[i]
            p2 = vec_pts[i + 1]
            p3 = vec_pts[min(n_p - 1, i + 2)]
            for s in range(samples_per_seg):
                t = s / samples_per_seg
                t2 = t * t
                t3 = t2 * t
                q = 0.5 * (
                    (2.0 * p1)
                    + (-p0 + p2) * t
                    + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                    + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
                )
                q.z = max(cord_z, q.z)
                out.append(q)
        out.append(vec_pts[-1])
        return out

    cord_pts = resample_catmull(cord_ctrl, samples_per_seg=3)
    parts.append(make_swept_tube(
        "Story_BraidedTerracottaCord", cord_pts, radius=cord_r, ring_verts=10, mat=mats["cord"], cap_ends=True
    ))

    # Vintage Two-Prong Dark-Bakelite Plug resting cleanly on desk with visible antique-brass prongs!
    plug_end = cord_pts[-1]
    plug_dir = Vector((0.28, -0.96, 0.0)).normalized()  # Angled slightly outward-front-left, clear of base!
    plug_up = Vector((0.0, 0.0, 1.0))
    plug_side = plug_up.cross(plug_dir).normalized()
    plug_rot = Matrix((
        (plug_side.x, plug_dir.x, plug_up.x, 0.0),
        (plug_side.y, plug_dir.y, plug_up.y, 0.0),
        (plug_side.z, plug_dir.z, plug_up.z, 0.0),
        (0.0,         0.0,        0.0,       1.0),
    ))
    plug_center = Vector((plug_end.x, plug_end.y, 0.0066)) + plug_dir * 0.011
    plug_mtx = Matrix.Translation(plug_center) @ plug_rot

    parts.append(make_beveled_cylinder(
        "Plug_Collar", r_bot=0.0052, r_top=0.0044, depth=0.007,
        segments=10, bevel=0.0005, bevel_segs=1, mat=mats["bakelite"],
        matrix=plug_mtx @ Matrix.Translation((0.0, -0.010, 0.0)) @ Matrix.Rotation(math.radians(90.0), 4, "X")
    ))
    parts.append(make_beveled_box(
        "Plug_Body", size=(0.0185, 0.0195, 0.0128),
        bevel=0.0032, segments=2, mat=mats["bakelite"], matrix=plug_mtx
    ))
    for ptag, px in (("L", -0.0044), ("R", +0.0044)):
        parts.append(make_beveled_box(
            f"Plug_Prong_{ptag}", size=(0.0018, 0.0125, 0.0054),
            bevel=0.0003, segments=1, mat=mats["brass_bright"],
            matrix=plug_mtx @ Matrix.Translation((px, +0.0155, 0.0))
        ))

    return parts


# ---------------------------------------------------------------------------
# Join, Exact Normalization (Z = 0.420m, X/Y <= 0.244m), & Clean UV Unwrap
# ---------------------------------------------------------------------------

def join_and_normalize_mesh(parts):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    lamp = bpy.context.active_object
    lamp.name = "LampDeskWarm"
    lamp.data.name = "LampDeskWarmMesh"

    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bm = bmesh.new()
    bm.from_mesh(lamp.data)

    min_z = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.z -= min_z

    max_z = max(v.co.z for v in bm.verts)
    if max_z > 1e-6:
        scale_h = 0.420 / max_z
        if abs(scale_h - 1.0) > 0.002:
            for v in bm.verts:
                v.co *= scale_h

    min_x = min(v.co.x for v in bm.verts)
    max_x = max(v.co.x for v in bm.verts)
    min_y = min(v.co.y for v in bm.verts)
    max_y = max(v.co.y for v in bm.verts)
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    for v in bm.verts:
        v.co.x -= cx
        v.co.y -= cy

    min_z2 = min(v.co.z for v in bm.verts)
    if abs(min_z2) > 1e-6:
        for v in bm.verts:
            v.co.z -= min_z2

    bm.to_mesh(lamp.data)
    bm.free()
    lamp.data.update()

    # Every sub-part already carries explicit, clean topology seams!
    # Unwrap with ANGLE_BASED, equalize island scale, and pack tightly with clean margins.
    bpy.ops.object.select_all(action="DESELECT")
    lamp.select_set(True)
    bpy.context.view_layer.objects.active = lamp
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.008)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.008)
    bpy.ops.object.mode_set(mode="OBJECT")
    return lamp


# ---------------------------------------------------------------------------
# Cycles OptiX 2x Supersampled PBR + AO + Emissive Baking
# ---------------------------------------------------------------------------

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
    scene.render.bake.margin = 8
    scene.render.bake.use_clear = True
    return used_gpu


def bake_pbr_textures(lamp):
    scene = bpy.context.scene
    used_gpu = configure_cycles_optix(scene, samples=32)
    print(f"[{ASSET_ID}] Baking {BAKE_RES}x{BAKE_RES} -> {OUT_TEX_RES}x{OUT_TEX_RES} PBR/AO/Emissive with Cycles GPU={used_gpu}...")

    def new_img(name, is_data=False):
        img = bpy.data.images.new(name, width=BAKE_RES, height=BAKE_RES, alpha=False, float_buffer=False)
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        return img

    img_albedo = new_img("lamp_albedo_raw", is_data=False)
    img_ao = new_img("lamp_ao", is_data=True)
    img_rough = new_img("lamp_rough", is_data=True)
    img_metal = new_img("lamp_metal", is_data=True)
    img_normal = new_img("lamp_normal", is_data=True)
    img_emit = new_img("lamp_emit_raw", is_data=False)

    tex_nodes = []
    for mat in lamp.data.materials:
        nt = mat.node_tree
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.name = "__BAKE_TARGET__"
        nt.nodes.active = tn
        tex_nodes.append((mat, tn))

    def set_bake_target(img):
        for _, tn in tex_nodes:
            tn.image = img
        bpy.ops.object.select_all(action="DESELECT")
        lamp.select_set(True)
        bpy.context.view_layer.objects.active = lamp

    orig_links = []
    for mat, _ in tex_nodes:
        nt = mat.node_tree
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        orig_from = out.inputs["Surface"].links[0].from_socket
        orig_links.append((nt, out, bsdf, orig_from))

    def route_socket_to_emit(socket_name):
        temp_nodes = []
        for nt, out, bsdf, _ in orig_links:
            em = nt.nodes.new("ShaderNodeEmission")
            inp = bsdf.inputs[socket_name]
            if inp.is_linked:
                nt.links.new(inp.links[0].from_socket, em.inputs["Color"])
            else:
                val = inp.default_value
                if isinstance(val, (float, int)):
                    em.inputs["Color"].default_value = (val, val, val, 1.0)
                else:
                    em.inputs["Color"].default_value = tuple(val) if len(val) == 4 else (*val, 1.0)
            nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
            temp_nodes.append((nt, em))
        return temp_nodes

    def restore_orig(temp_nodes):
        for nt, out, _, orig_from in orig_links:
            nt.links.new(orig_from, out.inputs["Surface"])
        for nt, node in temp_nodes:
            nt.nodes.remove(node)

    # 1. BaseColor via Emission routing (large margin=64 dilates gutters smoothly -> crisp mipmaps & tiny WebP!)
    tmp_col = route_socket_to_emit("Base Color")
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_albedo)
    bpy.ops.object.bake(type="EMIT", margin=64, use_clear=True)
    restore_orig(tmp_col)

    # 2. Metallic via Emission routing (margin=64 eliminates dark gutter cliffs in ORM!)
    tmp_met = route_socket_to_emit("Metallic")
    scene.cycles.samples = 8
    set_bake_target(img_metal)
    bpy.ops.object.bake(type="EMIT", margin=64, use_clear=True)
    restore_orig(tmp_met)

    # 3. Emissive map (margin=2 so warm emission never bleeds onto brass islands; black gutter stays tiny!)
    tmp_em = []
    for nt, out, bsdf, _ in orig_links:
        em = nt.nodes.new("ShaderNodeEmission")
        em_col_in = bsdf.inputs["Emission Color"]
        em_str_val = float(bsdf.inputs["Emission Strength"].default_value)
        if em_str_val > 0.001:
            if em_col_in.is_linked:
                nt.links.new(em_col_in.links[0].from_socket, em.inputs["Color"])
            else:
                c = em_col_in.default_value
                em.inputs["Color"].default_value = (c[0], c[1], c[2], 1.0)
            em.inputs["Strength"].default_value = em_str_val
        else:
            em.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
            em.inputs["Strength"].default_value = 0.0
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        tmp_em.append((nt, em))
    scene.cycles.samples = 12
    set_bake_target(img_emit)
    bpy.ops.object.bake(type="EMIT", margin=2, use_clear=True)
    restore_orig(tmp_em)

    # 4. Ambient Occlusion (Cycles GPU 64 samples + OptiX denoiser, margin=64 smooth gutter!)
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.light_settings.distance = 0.16
    set_bake_target(img_ao)
    bpy.ops.object.bake(type="AO", margin=64, use_clear=True)

    # 5. Roughness (margin=64 smooth gutter!)
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_rough)
    bpy.ops.object.bake(type="ROUGHNESS", margin=64, use_clear=True)

    # 6. Tangent-Space Normal (margin=64 smooth gutter!)
    scene.cycles.samples = 16
    set_bake_target(img_normal)
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=64, use_clear=True)

    def img_to_np(img):
        arr = np.empty(BAKE_RES * BAKE_RES * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        return arr.reshape((BAKE_RES, BAKE_RES, 4))

    albedo_np = img_to_np(img_albedo)
    ao_np = img_to_np(img_ao)
    rough_np = img_to_np(img_rough)
    metal_np = img_to_np(img_metal)
    normal_np = img_to_np(img_normal)
    emit_np = img_to_np(img_emit)

    # Warm crevice AO tint into BaseColor (softened inside glowing dome so interior stays warm cream!)
    emit_mask = np.clip(emit_np[:, :, :3].max(axis=2, keepdims=True) * 2.8, 0.0, 1.0)
    ao_s = np.clip(ao_np[:, :, 0:1], 0.0, 1.0)
    ao_eff = ao_s * (1.0 - 0.58 * emit_mask) + 0.58 * emit_mask

    albedo_final = albedo_np.copy()
    albedo_final[:, :, 0:1] = np.clip(albedo_np[:, :, 0:1] * (0.64 + 0.36 * ao_eff), 0.0, 1.0)
    albedo_final[:, :, 1:2] = np.clip(albedo_np[:, :, 1:2] * (0.58 + 0.42 * ao_eff), 0.0, 1.0)
    albedo_final[:, :, 2:3] = np.clip(albedo_np[:, :, 2:3] * (0.50 + 0.50 * ao_eff), 0.0, 1.0)
    albedo_final[:, :, 3] = 1.0

    # Pack glTF ORM: R=AO, G=Roughness, B=Metallic
    orm_np = np.ones((BAKE_RES, BAKE_RES, 4), dtype=np.float32)
    orm_np[:, :, 0] = np.clip(ao_eff[:, :, 0], 0.0, 1.0)
    orm_np[:, :, 1] = np.clip(rough_np[:, :, 0], 0.16, 0.98)
    orm_np[:, :, 2] = np.clip(metal_np[:, :, 0], 0.0, 1.0)
    orm_np[:, :, 3] = 1.0

    # Zero out sub-threshold emissive noise so outer brass is strictly 0.000
    emit_final = emit_np.copy()
    low_em = emit_final[:, :, :3].max(axis=2, keepdims=True) < 0.03
    emit_final[:, :, :3] = np.where(low_em, 0.0, np.clip(emit_final[:, :, :3], 0.0, 1.0))
    emit_final[:, :, 3] = 1.0

    def downsample_2x(arr, is_normal=False):
        h2 = arr.shape[0] // 2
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
    # 256x256 smooth Emissive map (4x supersampled from 1024!) -> crisp soft glow & ultra-compact (~1.8 KB WebP!)
    emit_out = downsample_2x(downsample_2x(emit_final, is_normal=False), is_normal=False)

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

    final_base = save_np_image("Lamp_BaseColor", albedo_out, os.path.join(TEX_DIR, "lamp_basecolor.png"), is_data=False)
    final_orm = save_np_image("Lamp_ORM", orm_out, os.path.join(TEX_DIR, "lamp_orm.png"), is_data=True)
    final_norm = save_np_image("Lamp_Normal", normal_out, os.path.join(TEX_DIR, "lamp_normal.png"), is_data=True)
    final_emit = save_np_image("Lamp_Emissive", emit_out, os.path.join(TEX_DIR, "lamp_emissive.png"), is_data=False)

    for tmp in (img_albedo, img_ao, img_rough, img_metal, img_normal, img_emit):
        bpy.data.images.remove(tmp, do_unlink=True)

    return final_base, final_orm, final_norm, final_emit


def assign_single_baked_gltf_material(lamp, img_base, img_orm, img_norm, img_emit):
    mat = bpy.data.materials.new("Mat_LampDeskWarm_Baked")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_base = nt.nodes.new("ShaderNodeTexImage")
    tex_base.image = img_base
    nt.links.new(tex_base.outputs["Color"], bsdf.inputs["Base Color"])

    tex_orm = nt.nodes.new("ShaderNodeTexImage")
    tex_orm.image = img_orm

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    gltf_ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    gltf_ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gltf_node = nt.nodes.new("ShaderNodeGroup")
    gltf_node.node_tree = gltf_ng
    nt.links.new(sep.outputs["Red"], gltf_node.inputs["Occlusion"])

    tex_norm = nt.nodes.new("ShaderNodeTexImage")
    tex_norm.image = img_norm
    norm_map = nt.nodes.new("ShaderNodeNormalMap")
    norm_map.inputs["Strength"].default_value = 0.62
    nt.links.new(tex_norm.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    tex_emit = nt.nodes.new("ShaderNodeTexImage")
    tex_emit.image = img_emit
    nt.links.new(tex_emit.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0

    lamp.data.materials.clear()
    lamp.data.materials.append(mat)
    for m in list(bpy.data.materials):
        if m != mat and m.users == 0:
            bpy.data.materials.remove(m)
    return mat, bsdf


def export_draco_glb(lamp, quality=66):
    bpy.ops.object.select_all(action="DESELECT")
    lamp.select_set(True)
    bpy.context.view_layer.objects.active = lamp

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
        export_image_quality=quality,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=8,
        export_draco_position_quantization=10,
        export_draco_normal_quantization=8,
        export_draco_texcoord_quantization=10,
    )


def render_four_studio_views(lamp, bsdf):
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
    scene.view_settings.exposure = 0.14

    # Calibrated warm golden studio bulb glow so both frosted bulb & inner enamel gradient read crisply!
    bsdf.inputs["Emission Strength"].default_value = 2.1

    world = bpy.data.worlds.new("StudioWorld")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.82, 0.75, 0.65, 1.0)
    bg.inputs["Strength"].default_value = 0.65
    scene.world = world

    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0.0, 0.0, -0.0003))
    floor = bpy.context.active_object
    floor.name = "StudioFloor"
    fmat = bpy.data.materials.new("Mat_StudioFloor")
    fmat.use_nodes = True
    fbsdf = next(n for n in fmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    fbsdf.inputs["Base Color"].default_value = (0.76, 0.68, 0.58, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.88
    floor.data.materials.append(fmat)

    def add_area(name, loc, target, energy, size, color):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        lobj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return lobj

    studio_objs = [floor]
    studio_objs.append(add_area("KeyLight", (-0.85, -1.15, 1.15), (0.0, 0.0, 0.22), 72.0, 0.85, (1.0, 0.93, 0.80)))
    studio_objs.append(add_area("FillLight", (1.15, -0.75, 0.72), (0.0, 0.0, 0.20), 34.0, 1.10, (0.88, 0.94, 1.0)))
    studio_objs.append(add_area("RimLight", (0.35, 1.15, 0.95), (0.0, 0.0, 0.24), 46.0, 0.75, (1.0, 0.88, 0.72)))

    pl_data = bpy.data.lights.new("LampPractical", type="SPOT")
    pl_data.energy = 3.2
    pl_data.color = (1.0, 0.78, 0.42)
    pl_data.spot_size = math.radians(82.0)
    pl_data.spot_blend = 0.65
    pl_data.shadow_soft_size = 0.025
    pl_obj = bpy.data.objects.new("LampPractical", pl_data)
    scene.collection.objects.link(pl_obj)
    pl_obj.location = Vector((0.0, -0.058, 0.305))
    pl_obj.rotation_euler = (Vector((0.0, -0.17, 0.0)) - pl_obj.location).to_track_quat("-Z", "Y").to_euler()
    studio_objs.append(pl_obj)

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_obj = bpy.data.objects.new("StudioCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    studio_objs.append(cam_obj)

    views = [
        ("01_front_three_quarter.png", (0.58, -0.68, 0.44), (0.0, -0.01, 0.20), 58.0),
        ("02_back_three_quarter.png", (-0.56, 0.68, 0.42), (0.0, 0.02, 0.19), 58.0),
        ("03_side_profile.png", (0.82, -0.04, 0.23), (0.0, 0.0, 0.21), 62.0),
        ("04_closeup_switch_cord_shade.png", (0.30, -0.46, 0.20), (-0.01, -0.01, 0.16), 54.0),
    ]

    rendered = []
    for fname, loc, target, lens in views:
        cam_data.lens = lens
        cam_obj.location = Vector(loc)
        cam_obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        out_path = os.path.join(RENDER_DIR, fname)
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        rendered.append(out_path)

    bsdf.inputs["Emission Strength"].default_value = 1.0
    for so in studio_objs:
        bpy.data.objects.remove(so, do_unlink=True)
    return rendered


def main():
    clear_scene()
    parts = build_lamp_geometry()
    lamp = join_and_normalize_mesh(parts)

    bm = bmesh.new()
    bm.from_mesh(lamp.data)
    tri_count = sum(len(f.verts) - 2 for f in bm.faces)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    bbox = (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))
    bm.free()

    img_base, img_orm, img_norm, img_emit = bake_pbr_textures(lamp)
    _, bsdf = assign_single_baked_gltf_material(lamp, img_base, img_orm, img_norm, img_emit)

    # Auto-tune WebP quality cleanly (high fidelity 76 -> 68 -> 62 -> 56) while staying strictly < 96 KB!
    chosen_q = 76
    for q in (76, 72, 68, 62, 56):
        export_draco_glb(lamp, quality=q)
        chosen_q = q
        if os.path.getsize(GLB_PATH) < 96 * 1024:
            break
    glb_kb = os.path.getsize(GLB_PATH) / 1024.0

    rendered = render_four_studio_views(lamp, bsdf)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    print("=== LAMP_DESK_WARM BUILD SUMMARY ===")
    print(f"Triangles: {tri_count}")
    print(f"Materials / Draw Calls: {len(lamp.data.materials)}")
    print(
        f"Blender BBox: X=[{bbox[0]:.4f}, {bbox[1]:.4f}] ({bbox[1]-bbox[0]:.4f}m), "
        f"Y=[{bbox[2]:.4f}, {bbox[3]:.4f}] ({bbox[3]-bbox[2]:.4f}m), "
        f"Z=[{bbox[4]:.4f}, {bbox[5]:.4f}] ({bbox[5]-bbox[4]:.4f}m)"
    )
    print(f"GLB Path: {GLB_PATH} ({glb_kb:.1f} KB, WebP quality={chosen_q})")
    print(f"Blend Path: {BLEND_PATH}")
    print(f"Renders: {rendered}")


if __name__ == "__main__":
    main()
