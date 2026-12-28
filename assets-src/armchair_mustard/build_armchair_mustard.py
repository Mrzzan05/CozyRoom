"""
Cozy Room — Phase 2 Golden Slice Asset G2: `armchair_mustard` (Mustard Reading Armchair)
Reproducible Blender 5.3+ builder, Cycles OptiX 2x-supersampled PBR/AO baker, Draco WebP GLB exporter,
and 4-angle studio turnaround renderer.

Coordinate Standard:
  - Blender Z-up, front facing -Y -> glTF 2.0 export (export_yup=True) maps to Y-up, front +Z.
  - Footprint target in baseCatalog.ts: 3x3 cells (0.75m x 0.75m), heightMeters = 0.88m.
  - Clean single-mesh, 1 ORM-packed PBR material (1 draw call), < 100 KB Draco+WebP GLB, ~10k-14k Hero tris.

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() when invoked via Blender MCP.
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, Euler
from mathutils.bvhtree import BVHTree

ASSET_ID = "armchair_mustard"
ROOT_DIR = r"E:\game"
SRC_DIR = os.path.join(ROOT_DIR, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT_DIR, "public", "models", f"{ASSET_ID}.glb")

BAKE_RES = 1024   # 2x supersampled Cycles bake
OUT_TEX_RES = 512 # 2x2 anti-aliased downsample -> <= 512px & < 100 KB GLB budget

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


def set_smooth_all(obj, smooth=True):
    mesh = obj.data
    for p in mesh.polygons:
        p.use_smooth = smooth
    mesh.update()


def set_smooth_by_angle(obj, angle_deg=45.0):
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


def apply_subsurf(obj, levels=1):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth_all(obj, True)


def create_subdivided_grid_box(name, size, segs=(6, 6, 4), mat=None, deform_fn=None):
    sx, sy, sz = size
    nx, ny, nz = segs
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)

    def cut_axis(axis_idx, count):
        if count <= 1:
            return
        edges = [
            e
            for e in bm.edges
            if abs(e.verts[0].co[axis_idx] - e.verts[1].co[axis_idx]) > 0.5
        ]
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=count - 1, use_grid_fill=True)

    cut_axis(0, nx)
    cut_axis(1, ny)
    cut_axis(2, nz)

    for v in bm.verts:
        ux = max(-1.0, min(1.0, v.co.x * 2.0))
        uy = max(-1.0, min(1.0, v.co.y * 2.0))
        uz = max(-1.0, min(1.0, v.co.z * 2.0))
        x = ux * sx * 0.5
        y = uy * sy * 0.5
        z = uz * sz * 0.5
        if deform_fn is not None:
            x, y, z = deform_fn(x, y, z, ux, uy, uz)
        v.co = Vector((x, y, z))

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    set_smooth_all(obj, True)
    return obj


def add_piping_loop(name, points, radius=0.0052, ring_verts=5, closed=True, mat=None):
    bm = bmesh.new()
    n = len(points)
    pts = [Vector(p) for p in points]
    rings = []

    for i in range(n):
        p = pts[i]
        if closed:
            p_prev = pts[(i - 1) % n]
            p_next = pts[(i + 1) % n]
            tangent = (p_next - p_prev).normalized()
        else:
            if i == 0:
                tangent = (pts[1] - pts[0]).normalized()
            elif i == n - 1:
                tangent = (pts[-1] - pts[-2]).normalized()
            else:
                tangent = (pts[i + 1] - pts[i - 1]).normalized()
        if tangent.length < 1e-6:
            tangent = Vector((1, 0, 0))
        up = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((0, 1, 0))
        side1 = tangent.cross(up).normalized()
        side2 = tangent.cross(side1).normalized()

        ring = []
        for k in range(ring_verts):
            ang = (k / ring_verts) * math.tau
            offset = (side1 * math.cos(ang) + side2 * math.sin(ang)) * radius
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    seg_count = n if closed else n - 1
    for i in range(seg_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for k in range(ring_verts):
            k1 = (k + 1) % ring_verts
            bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))

    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    set_smooth_all(obj, True)
    return obj


def rounded_rect_loop(cx, cy, rx, ry, corner_r, z_fn, samples_per_corner=3, straight_samples=3):
    pts = []
    corners = [
        (cx + rx - corner_r, cy - ry + corner_r, -math.pi * 0.5, 0.0),
        (cx + rx - corner_r, cy + ry - corner_r, 0.0, math.pi * 0.5),
        (cx - rx + corner_r, cy + ry - corner_r, math.pi * 0.5, math.pi),
        (cx - rx + corner_r, cy - ry + corner_r, math.pi, math.pi * 1.5),
    ]
    for idx, (ox, oy, a0, a1) in enumerate(corners):
        for s in range(samples_per_corner + 1):
            a = a0 + (a1 - a0) * (s / samples_per_corner)
            x = ox + math.cos(a) * corner_r
            y = oy + math.sin(a) * corner_r
            pts.append((x, y, z_fn(x, y)))
        nx_ox, ny_oy, na0, _ = corners[(idx + 1) % 4]
        x_start = ox + math.cos(a1) * corner_r
        y_start = oy + math.sin(a1) * corner_r
        x_end = nx_ox + math.cos(na0) * corner_r
        y_end = ny_oy + math.sin(na0) * corner_r
        for m in range(1, straight_samples):
            t = m / straight_samples
            x = x_start + (x_end - x_start) * t
            y = y_start + (y_end - y_start) * t
            pts.append((x, y, z_fn(x, y)))
    return pts


def project_points_to_mesh_surface(points, target_objs, offset=0.002):
    """Projects piping control points cleanly onto the nearest real mesh surface so piping NEVER floats or gaps!"""
    deps = bpy.context.evaluated_depsgraph_get()
    bvhs = []
    for obj in target_objs:
        bm = bmesh.new()
        bm.from_object(obj, deps)
        bm.transform(obj.matrix_world)
        bvhs.append(BVHTree.FromBMesh(bm))
        bm.free()

    snapped = []
    for p in points:
        pv = Vector(p)
        best_loc = pv
        best_norm = Vector((0, 0, 1))
        best_dist = 1e9
        for bvh in bvhs:
            loc, norm, _, dist = bvh.find_nearest(pv)
            if loc is not None and dist < best_dist:
                best_dist = dist
                best_loc = loc
                best_norm = norm
        snapped.append(best_loc + best_norm * offset)
    return snapped


def add_turned_leg(name, top_pos, splay_euler, length, r_top, r_bot, mat_wood, mat_brass, mat_felt):
    parts = []
    felt_h = 0.003
    ferrule_h = 0.022
    wood_h = length - felt_h - ferrule_h

    rot_m = splay_euler.to_matrix().to_4x4()
    leg_origin = Matrix.Translation(Vector(top_pos)) @ rot_m

    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=14, radius1=r_bot, radius2=r_top, depth=wood_h
    )
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    m_wood = bpy.data.meshes.new(f"{name}_wood")
    bm.to_mesh(m_wood)
    bm.free()
    o_wood = bpy.data.objects.new(f"{name}_wood", m_wood)
    bpy.context.scene.collection.objects.link(o_wood)
    w_m = leg_origin @ Matrix.Translation(Vector((0.0, 0.0, -wood_h * 0.5)))
    o_wood.location = w_m.to_translation()
    o_wood.rotation_euler = w_m.to_euler("XYZ")
    o_wood.data.materials.append(mat_wood)
    set_smooth_by_angle(o_wood, 50.0)
    parts.append(o_wood)

    bm_f = bmesh.new()
    bmesh.ops.create_cone(
        bm_f, cap_ends=True, cap_tris=False, segments=14, radius1=r_bot * 0.90, radius2=r_bot * 1.04, depth=ferrule_h + 0.003
    )
    bmesh.ops.recalc_face_normals(bm_f, faces=list(bm_f.faces))
    m_fer = bpy.data.meshes.new(f"{name}_ferrule")
    bm_f.to_mesh(m_fer)
    bm_f.free()
    o_fer = bpy.data.objects.new(f"{name}_ferrule", m_fer)
    bpy.context.scene.collection.objects.link(o_fer)
    f_m = leg_origin @ Matrix.Translation(Vector((0.0, 0.0, -wood_h - ferrule_h * 0.5 + 0.001)))
    o_fer.location = f_m.to_translation()
    o_fer.rotation_euler = f_m.to_euler("XYZ")
    o_fer.data.materials.append(mat_brass)
    set_smooth_by_angle(o_fer, 50.0)
    parts.append(o_fer)

    bm_p = bmesh.new()
    bmesh.ops.create_cone(
        bm_p, cap_ends=True, cap_tris=False, segments=10, radius1=r_bot * 0.80, radius2=r_bot * 0.80, depth=felt_h
    )
    bmesh.ops.recalc_face_normals(bm_p, faces=list(bm_p.faces))
    m_pad = bpy.data.meshes.new(f"{name}_pad")
    bm_p.to_mesh(m_pad)
    bm_p.free()
    o_pad = bpy.data.objects.new(f"{name}_pad", m_pad)
    bpy.context.scene.collection.objects.link(o_pad)
    p_world = leg_origin @ Vector((0.0, 0.0, -wood_h - ferrule_h - felt_h * 0.5))
    o_pad.location = Vector((p_world.x, p_world.y, p_world.z))
    o_pad.data.materials.append(mat_felt)
    set_smooth_by_angle(o_pad, 50.0)
    parts.append(o_pad)
    return parts


def build_draped_knit_throw(chair_surface_objs, mat_knit, mat_fringe):
    """
    Sculpts a plush cream cable-knit throw blanket draped cleanly OVER the +X armrest
    and onto the seat edge. Uses BVHTree signed clearance against the real arm + seat
    meshes so the upholstery can NEVER poke through the blanket!
    """
    parts = []

    # Build BVH trees for the exact sculpted arm + seat cushion so every point stays strictly OUTSIDE!
    deps = bpy.context.evaluated_depsgraph_get()
    bvhs = []
    for obj in chair_surface_objs:
        bm_t = bmesh.new()
        bm_t.from_object(obj, deps)
        bm_t.transform(obj.matrix_world)
        bvhs.append(BVHTree.FromBMesh(bm_t))
        bm_t.free()

    def push_outside_chair(pt, min_clearance=0.0055):
        """Ensures pt lies strictly outside all chair upholstery by >= min_clearance."""
        p = Vector(pt)
        for _ in range(3):
            for bvh in bvhs:
                loc, norm, _, dist = bvh.find_nearest(p)
                if loc is None:
                    continue
                signed = (p - loc).dot(norm)
                if signed < min_clearance:
                    p = loc + norm * min_clearance
        return p

    # Hug the real sculpted armrest crest tightly so push_outside_chair drapes the wool with true gravity!
    ctrl_xz = [
        (0.068, 0.440),
        (0.142, 0.436),
        (0.218, 0.450),
        (0.236, 0.528),
        (0.264, 0.586),
        (0.312, 0.596),
        (0.360, 0.576),
        (0.378, 0.515),
        (0.380, 0.410),
        (0.378, 0.310),
        (0.374, 0.236),
    ]

    def sample_catmull(pts, t):
        m = len(pts) - 1
        u = max(0.0, min(1.0, t)) * m
        i = min(m - 1, int(u))
        f = u - i
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[min(m, i + 1)]
        p3 = pts[min(m, i + 2)]
        f2 = f * f
        f3 = f2 * f
        x = 0.5 * (
            (2 * p1[0])
            + (-p0[0] + p2[0]) * f
            + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2
            + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3
        )
        z = 0.5 * (
            (2 * p1[1])
            + (-p0[1] + p2[1]) * f
            + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2
            + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3
        )
        return x, z

    ns = 24
    nw = 14
    thickness = 0.012

    # First compute clean outside-clamped inner skin points, then offset strictly outward for pleats + plush thickness!
    inner_pts = []
    outer_pts = []

    for is_ in range(ns + 1):
        s = is_ / ns
        cx, cz = sample_catmull(ctrl_xz, s)
        cx2, cz2 = sample_catmull(ctrl_xz, min(1.0, s + 0.015))
        cx1, cz1 = sample_catmull(ctrl_xz, max(0.0, s - 0.015))
        tx, tz = cx2 - cx1, cz2 - cz1
        tlen = math.hypot(tx, tz) + 1e-6
        tx /= tlen
        tz /= tlen
        out_n = Vector((-tz, 0.0, tx)).normalized()

        # Cozy folded blanket width (~0.29m) sitting slightly toward front-middle of armrest
        y_center = -0.052 - 0.025 * math.sin(s * math.pi * 0.9)
        half_w = 0.142 + 0.016 * math.sin(s * math.pi) - 0.010 * (1.0 - s)

        in_row = []
        out_row = []
        for iw in range(nw + 1):
            w_u = (iw / nw) * 2.0 - 1.0  # -1..+1
            y = y_center + w_u * half_w

            hang_amp = max(0.0, (s - 0.45) / 0.55)
            seat_amp = max(0.0, (0.30 - s) / 0.30)

            # Strictly NON-NEGATIVE outward pleats (>= 0) so ripples puff outward instead of poking inward!
            wave1 = 0.5 + 0.5 * math.sin(w_u * math.pi * 2.4 + s * 1.1)
            wave2 = 0.5 + 0.5 * math.cos(w_u * math.pi * 4.0 - s * 1.8)
            pleat_out = wave1 * (0.004 + 0.012 * hang_amp + 0.008 * seat_amp) + wave2 * (0.002 + 0.004 * hang_amp)
            hem_droop = (0.016 * w_u + 0.010 * math.sin(w_u * 2.2)) * (hang_amp ** 1.4)

            raw_inner = Vector((cx, y, cz - hem_droop)) + out_n * pleat_out
            # Guarantee inner blanket face hugs outside the chair upholstery tightly with zero tunnel gap!
            clamped_inner = push_outside_chair(raw_inner, min_clearance=0.0028)

            edge_pinch = 1.0 - 0.32 * (w_u ** 6)
            clamped_outer = clamped_inner + out_n * (thickness * edge_pinch)

            in_row.append(clamped_inner)
            out_row.append(clamped_outer)
        inner_pts.append(in_row)
        outer_pts.append(out_row)

    # Gentle Laplacian smoothing along outer skin so blanket transitions over arm crest feel silky soft
    for _ in range(2):
        new_in = [[p.copy() for p in row] for row in inner_pts]
        new_out = [[p.copy() for p in row] for row in outer_pts]
        for is_ in range(1, ns):
            for iw in range(1, nw):
                avg_i = (inner_pts[is_ - 1][iw] + inner_pts[is_ + 1][iw] + inner_pts[is_][iw - 1] + inner_pts[is_][iw + 1]) * 0.25
                cand_i = inner_pts[is_][iw].lerp(avg_i, 0.35)
                new_in[is_][iw] = push_outside_chair(cand_i, min_clearance=0.0028)
                thick_vec = outer_pts[is_][iw] - inner_pts[is_][iw]
                new_out[is_][iw] = new_in[is_][iw] + thick_vec
        inner_pts = new_in
        outer_pts = new_out

    bm = bmesh.new()
    top_grid = []
    bot_grid = []
    for is_ in range(ns + 1):
        t_row = []
        b_row = []
        for iw in range(nw + 1):
            t_row.append(bm.verts.new(outer_pts[is_][iw]))
            b_row.append(bm.verts.new(inner_pts[is_][iw]))
        top_grid.append(t_row)
        bot_grid.append(b_row)

    for is_ in range(ns):
        for iw in range(nw):
            bm.faces.new(
                (top_grid[is_][iw], top_grid[is_ + 1][iw], top_grid[is_ + 1][iw + 1], top_grid[is_][iw + 1])
            )
            bm.faces.new(
                (bot_grid[is_][iw], bot_grid[is_][iw + 1], bot_grid[is_ + 1][iw + 1], bot_grid[is_ + 1][iw])
            )
    for iw in range(nw):
        bm.faces.new((top_grid[0][iw], top_grid[0][iw + 1], bot_grid[0][iw + 1], bot_grid[0][iw]))
        bm.faces.new((top_grid[ns][iw + 1], top_grid[ns][iw], bot_grid[ns][iw], bot_grid[ns][iw + 1]))
    for is_ in range(ns):
        bm.faces.new((top_grid[is_ + 1][0], top_grid[is_][0], bot_grid[is_][0], bot_grid[is_ + 1][0]))
        bm.faces.new((top_grid[is_][nw], top_grid[is_ + 1][nw], bot_grid[is_ + 1][nw], bot_grid[is_][nw]))

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    m_throw = bpy.data.meshes.new("ThrowBlanket_Knit")
    bm.to_mesh(m_throw)
    bm.free()

    o_throw = bpy.data.objects.new("ThrowBlanket_Knit", m_throw)
    bpy.context.scene.collection.objects.link(o_throw)
    o_throw.data.materials.append(mat_knit)
    set_smooth_all(o_throw, True)
    parts.append(o_throw)

    # Cozy soft braided tassels hanging along outer bottom hem
    tassel_count = 10
    for ti in range(tassel_count):
        frac = (ti + 0.5) / tassel_count
        iw_f = frac * nw
        i0 = min(nw - 1, int(iw_f))
        i1 = min(nw, i0 + 1)
        alpha = iw_f - i0
        p0 = (outer_pts[ns][i0] + inner_pts[ns][i0]) * 0.5
        p1 = (outer_pts[ns][i1] + inner_pts[ns][i1]) * 0.5
        anchor = p0.lerp(p1, alpha)

        t_len = 0.042 + 0.007 * math.sin(ti * 1.9)
        sway_y = 0.004 * math.sin(ti * 2.1)
        sway_x = 0.003 * (0.5 + 0.5 * math.cos(ti * 1.7))  # strictly outward +X
        t_pts = [
            anchor + Vector((0.0, 0.0, 0.003)),
            anchor + Vector((sway_x * 0.5, sway_y * 0.5, -t_len * 0.5)),
            anchor + Vector((sway_x, sway_y, -t_len)),
        ]
        parts.append(
            add_piping_loop(
                f"ThrowFringe_{ti}",
                t_pts,
                radius=0.0040,
                ring_verts=5,
                closed=False,
                mat=mat_fringe,
            )
        )

    return parts


def build_materials():
    """Creates Nyquist-clean, moire-free Cycles PBR materials aligned to Moodboard Plate 2."""
    mats = {}

    def make_mustard_fabric(name, base_col, dark_col, wear_zone=False, piping=False):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        tc = nt.nodes.new("ShaderNodeTexCoord")

        # Nyquist-safe slub-linen & warm chenille texture (ZERO concentric moire rings!)
        fine_slub = nt.nodes.new("ShaderNodeTexNoise")
        fine_slub.inputs["Scale"].default_value = 34.0
        fine_slub.inputs["Detail"].default_value = 6.0
        fine_slub.inputs["Roughness"].default_value = 0.68
        nt.links.new(tc.outputs["Object"], fine_slub.inputs["Vector"])

        # Gentle cross-thread stretched noise (warm organic linen texture)
        m_x = nt.nodes.new("ShaderNodeMapping")
        m_x.inputs["Scale"].default_value = (14.0, 48.0, 22.0)
        nt.links.new(tc.outputs["Object"], m_x.inputs["Vector"])
        thread_x = nt.nodes.new("ShaderNodeTexNoise")
        thread_x.inputs["Scale"].default_value = 1.6
        thread_x.inputs["Detail"].default_value = 4.0
        nt.links.new(m_x.outputs["Vector"], thread_x.inputs["Vector"])

        m_y = nt.nodes.new("ShaderNodeMapping")
        m_y.inputs["Scale"].default_value = (48.0, 14.0, 22.0)
        nt.links.new(tc.outputs["Object"], m_y.inputs["Vector"])
        thread_y = nt.nodes.new("ShaderNodeTexNoise")
        thread_y.inputs["Scale"].default_value = 1.6
        thread_y.inputs["Detail"].default_value = 4.0
        nt.links.new(m_y.outputs["Vector"], thread_y.inputs["Vector"])

        weave = nt.nodes.new("ShaderNodeMix")
        weave.data_type = "FLOAT"
        weave.inputs["Factor"].default_value = 0.5
        nt.links.new(thread_x.outputs["Fac"], weave.inputs["A"])
        nt.links.new(thread_y.outputs["Fac"], weave.inputs["B"])

        comb = nt.nodes.new("ShaderNodeMix")
        comb.data_type = "FLOAT"
        comb.inputs["Factor"].default_value = 0.45
        nt.links.new(weave.outputs["Result"], comb.inputs["A"])
        nt.links.new(fine_slub.outputs["Fac"], comb.inputs["B"])

        # Broad soft velvet-wool tonal depth
        broad = nt.nodes.new("ShaderNodeTexNoise")
        broad.inputs["Scale"].default_value = 3.8
        broad.inputs["Detail"].default_value = 3.0
        nt.links.new(tc.outputs["Object"], broad.inputs["Vector"])

        col_mix = nt.nodes.new("ShaderNodeMix")
        col_mix.data_type = "RGBA"
        col_mix.inputs["A"].default_value = (*dark_col, 1.0)
        col_mix.inputs["B"].default_value = (*base_col, 1.0)
        nt.links.new(comb.outputs["Result"], col_mix.inputs["Factor"])

        broad_mix = nt.nodes.new("ShaderNodeMix")
        broad_mix.data_type = "RGBA"
        broad_mix.inputs["B"].default_value = (base_col[0] * 1.14, base_col[1] * 1.10, base_col[2] * 1.05, 1.0)
        broad_fac = nt.nodes.new("ShaderNodeMath")
        broad_fac.operation = "MULTIPLY"
        broad_fac.inputs[1].default_value = 0.24
        nt.links.new(broad.outputs["Fac"], broad_fac.inputs[0])
        nt.links.new(broad_fac.outputs["Value"], broad_mix.inputs["Factor"])
        nt.links.new(col_mix.outputs["Result"], broad_mix.inputs["A"])
        current_col = broad_mix.outputs["Result"]

        r_map = nt.nodes.new("ShaderNodeMapRange")
        r_map.inputs["To Min"].default_value = 0.94 if not piping else 0.89
        r_map.inputs["To Max"].default_value = 0.87 if not piping else 0.83
        nt.links.new(broad.outputs["Fac"], r_map.inputs["Value"])
        current_rough = r_map.outputs["Result"]

        if wear_zone:
            # Subtle warm lived-in sitting patina in the central cushion indentation
            seat_dist = nt.nodes.new("ShaderNodeVectorMath")
            seat_dist.operation = "DISTANCE"
            seat_dist.inputs[1].default_value = (-0.025, -0.048, 0.42)
            nt.links.new(tc.outputs["Object"], seat_dist.inputs[0])

            wear_m = nt.nodes.new("ShaderNodeMapRange")
            wear_m.clamp = True
            wear_m.inputs["From Min"].default_value = 0.04
            wear_m.inputs["From Max"].default_value = 0.22
            wear_m.inputs["To Min"].default_value = 0.26
            wear_m.inputs["To Max"].default_value = 0.0
            nt.links.new(seat_dist.outputs["Value"], wear_m.inputs["Value"])

            wear_c = nt.nodes.new("ShaderNodeMix")
            wear_c.data_type = "RGBA"
            wear_c.inputs["B"].default_value = (0.68, 0.34, 0.048, 1.0)
            nt.links.new(wear_m.outputs["Result"], wear_c.inputs["Factor"])
            nt.links.new(current_col, wear_c.inputs["A"])
            current_col = wear_c.outputs["Result"]

        nt.links.new(current_col, bsdf.inputs["Base Color"])
        nt.links.new(current_rough, bsdf.inputs["Roughness"])
        bsdf.inputs["Metallic"].default_value = 0.0

        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.20 if not piping else 0.12
        bump.inputs["Distance"].default_value = 0.0022
        nt.links.new(comb.outputs["Result"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        return mat

    # Rich warm golden-ochre mustard matching approved Moodboard Plate 2!
    mats["mustard_body"] = make_mustard_fabric(
        "Mat_Mustard_Body",
        base_col=(0.56, 0.255, 0.026),
        dark_col=(0.31, 0.125, 0.011),
        wear_zone=False,
    )
    mats["mustard_seat"] = make_mustard_fabric(
        "Mat_Mustard_Seat",
        base_col=(0.59, 0.275, 0.028),
        dark_col=(0.32, 0.130, 0.012),
        wear_zone=True,
    )
    mats["mustard_piping"] = make_mustard_fabric(
        "Mat_Mustard_Piping",
        base_col=(0.45, 0.195, 0.018),
        dark_col=(0.25, 0.095, 0.009),
        piping=True,
    )

    # Cozy Oatmeal-Cream Chunky Cable-Knit Throw Blanket (warm wool texture, zero moire)
    mat_knit = bpy.data.materials.new("Mat_Cream_Knit_Throw")
    mat_knit.use_nodes = True
    nt = mat_knit.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    rib = nt.nodes.new("ShaderNodeTexWave")
    rib.wave_type = "BANDS"
    rib.bands_direction = "Y"
    rib.wave_profile = "SIN"
    rib.inputs["Scale"].default_value = 18.0
    rib.inputs["Distortion"].default_value = 2.6
    rib.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], rib.inputs["Vector"])

    yarn = nt.nodes.new("ShaderNodeTexNoise")
    yarn.inputs["Scale"].default_value = 38.0
    yarn.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], yarn.inputs["Vector"])

    k_mix = nt.nodes.new("ShaderNodeMix")
    k_mix.data_type = "FLOAT"
    k_mix.inputs["Factor"].default_value = 0.32
    nt.links.new(rib.outputs["Fac"], k_mix.inputs["A"])
    nt.links.new(yarn.outputs["Fac"], k_mix.inputs["B"])

    k_col = nt.nodes.new("ShaderNodeMix")
    k_col.data_type = "RGBA"
    k_col.inputs["A"].default_value = (0.55, 0.45, 0.34, 1.0)
    k_col.inputs["B"].default_value = (0.85, 0.76, 0.63, 1.0)
    nt.links.new(k_mix.outputs["Result"], k_col.inputs["Factor"])
    nt.links.new(k_col.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.94
    bsdf.inputs["Metallic"].default_value = 0.0

    k_bump = nt.nodes.new("ShaderNodeBump")
    k_bump.inputs["Strength"].default_value = 0.42
    k_bump.inputs["Distance"].default_value = 0.004
    nt.links.new(k_mix.outputs["Result"], k_bump.inputs["Height"])
    nt.links.new(k_bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["knit_throw"] = mat_knit

    mat_fringe = bpy.data.materials.new("Mat_Throw_Fringe")
    mat_fringe.use_nodes = True
    bf = mat_fringe.node_tree.nodes.get("Principled BSDF")
    bf.inputs["Base Color"].default_value = (0.72, 0.62, 0.49, 1.0)
    bf.inputs["Roughness"].default_value = 0.95
    mats["throw_fringe"] = mat_fringe

    # Toasted Satin Walnut Legs (matching desk_oak)
    mat_walnut = bpy.data.materials.new("Mat_Walnut_Leg")
    mat_walnut.use_nodes = True
    nt = mat_walnut.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (12.0, 12.0, 2.2)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    wv = nt.nodes.new("ShaderNodeTexWave")
    wv.wave_type = "BANDS"
    wv.bands_direction = "X"
    wv.inputs["Scale"].default_value = 3.0
    wv.inputs["Distortion"].default_value = 5.0
    nt.links.new(mp.outputs["Vector"], wv.inputs["Vector"])
    wm = nt.nodes.new("ShaderNodeMix")
    wm.data_type = "RGBA"
    wm.inputs["A"].default_value = (0.09, 0.038, 0.014, 1.0)
    wm.inputs["B"].default_value = (0.20, 0.090, 0.032, 1.0)
    nt.links.new(wv.outputs["Fac"], wm.inputs["Factor"])
    nt.links.new(wm.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.46
    bsdf.inputs["Metallic"].default_value = 0.0
    mats["walnut"] = mat_walnut

    mat_brass = bpy.data.materials.new("Mat_Antique_Brass")
    mat_brass.use_nodes = True
    bb = mat_brass.node_tree.nodes.get("Principled BSDF")
    bb.inputs["Base Color"].default_value = (0.58, 0.39, 0.11, 1.0)
    bb.inputs["Roughness"].default_value = 0.34
    bb.inputs["Metallic"].default_value = 0.86
    mats["brass"] = mat_brass

    mat_felt = bpy.data.materials.new("Mat_Felt")
    mat_felt.use_nodes = True
    bfp = mat_felt.node_tree.nodes.get("Principled BSDF")
    bfp.inputs["Base Color"].default_value = (0.04, 0.03, 0.025, 1.0)
    bfp.inputs["Roughness"].default_value = 0.96
    mats["felt"] = mat_felt

    return mats


def build_armchair_geometry(mats):
    parts = []
    upholstery_targets = []

    # ------------------------------------------------------------------
    # 1. UPHOLSTERED BASE DECK (Z: [0.155, 0.295])
    # ------------------------------------------------------------------
    def deform_base(x, y, z, ux, uy, uz):
        taper = 0.965 if uz < 0 else 1.0
        bulge = 1.0 + 0.022 * (1.0 - uz * uz)
        corner = (ux * ux) * (uy * uy)
        x *= taper * bulge * (1.0 - 0.035 * corner)
        y *= taper * bulge * (1.0 - 0.035 * corner)
        return x, y, z + 0.225

    base = create_subdivided_grid_box(
        "Chair_BaseDeck",
        size=(0.665, 0.625, 0.140),
        segs=(6, 6, 3),
        mat=mats["mustard_body"],
        deform_fn=deform_base,
    )
    apply_subsurf(base, levels=1)
    parts.append(base)
    upholstery_targets.append(base)

    # ------------------------------------------------------------------
    # 2. CONTOURED PLUSH ARMRESTS (Right -X and Left +X)
    # ------------------------------------------------------------------
    arm_objs = {}
    for side_tag, sign in (("Right", -1.0), ("Left", +1.0)):
        def make_arm_deform(s_dir):
            def deform_arm(x, y, z, ux, uy, uz):
                slope_z = -0.022 * max(0.0, -uy) * (0.5 + 0.5 * uz)
                flare_x = s_dir * 0.015 * (0.5 + 0.5 * uz) ** 1.4
                top_crown = 0.014 * (1.0 - ux * ux) * max(0.0, uz)
                bot_taper = 1.0 - 0.07 * max(0.0, -uz)
                front_round = 1.0 - 0.08 * (max(0.0, -uy) ** 2) * (ux * ux)
                back_tuck = -s_dir * 0.012 * (max(0.0, uy) ** 2)
                lx = x * bot_taper * front_round + flare_x + back_tuck + s_dir * 0.296
                ly = y - 0.005 + 0.010 * (1.0 - uz * uz) * (-1.0 if uy < 0 else 0.4)
                lz = z + 0.382 + slope_z + top_crown
                return lx, ly, lz
            return deform_arm

        arm = create_subdivided_grid_box(
            f"Chair_Arm_{side_tag}",
            size=(0.126, 0.630, 0.428),
            segs=(5, 7, 6),
            mat=mats["mustard_body"],
            deform_fn=make_arm_deform(sign),
        )
        apply_subsurf(arm, levels=1)
        parts.append(arm)
        upholstery_targets.append(arm)
        arm_objs[side_tag] = arm

        # Smooth 24-point surface-projected front-face piping loop hugging the actual rounded armrest contour!
        ax_c = sign * 0.302
        raw_arm_pts = []
        n_loop = 24
        for i in range(n_loop):
            ang = (i / n_loop) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            # Smooth rounded pill contour around the arm front face (X radius ~0.056, Z radius ~0.185)
            sx_n = math.copysign(abs(ca) ** 0.55, ca)
            sz_n = math.copysign(abs(sa) ** 0.55, sa)
            raw_arm_pts.append((ax_c + sx_n * 0.054, -0.326, 0.376 + sz_n * 0.182))
        snapped_arm_pts = project_points_to_mesh_surface(raw_arm_pts, [arm], offset=0.0018)
        parts.append(
            add_piping_loop(
                f"Pipe_ArmFront_{side_tag}",
                snapped_arm_pts,
                radius=0.0048,
                ring_verts=5,
                closed=True,
                mat=mats["mustard_piping"],
            )
        )

    # ------------------------------------------------------------------
    # 3. CURVED RECLINING BACKREST SHELL (Finished front & back!)
    # ------------------------------------------------------------------
    def deform_back_shell(x, y, z, ux, uy, uz):
        h_frac = (uz + 1.0) * 0.5
        recline_y = 0.072 * (h_frac ** 1.15)
        wing_wrap = -0.026 * (ux * ux) * (0.4 + 0.6 * h_frac)
        top_arch = 0.018 * (1.0 - ux * ux) * max(0.0, uz)
        w_taper = 1.0 - 0.045 * h_frac
        back_bulge = 0.012 * (1.0 - ux * ux) * (1.0 - uz * uz) * (1.0 if uy > 0 else -0.5)
        return (
            x * w_taper,
            y + 0.256 + recline_y + wing_wrap + back_bulge,
            z + 0.535 + top_arch,
        )

    back_shell = create_subdivided_grid_box(
        "Chair_BackShell",
        size=(0.675, 0.132, 0.620),
        segs=(7, 3, 7),
        mat=mats["mustard_body"],
        deform_fn=deform_back_shell,
    )
    apply_subsurf(back_shell, levels=1)
    parts.append(back_shell)
    upholstery_targets.append(back_shell)

    # ------------------------------------------------------------------
    # 4. PLUMP SEAT CUSHION WITH LIVED-IN SITTING INDENTATION & PIPING
    # ------------------------------------------------------------------
    def seat_top_z(x, y):
        ux = max(-1.0, min(1.0, x / 0.250))
        uy = max(-1.0, min(1.0, (y + 0.068) / 0.282))
        crown = 0.022 * (1.0 - ux * ux * 0.78) * (1.0 - uy * uy * 0.78)
        # Lived-in cozy reading sitting depression slightly left of center
        dx = (x + 0.025) / 0.160
        dy = (y + 0.048) / 0.170
        dip = -0.027 * math.exp(-(dx * dx + dy * dy))
        r = math.hypot(dx, dy)
        ripple = 0.0025 * math.sin(r * 5.0) * math.exp(-r * 1.1)
        return 0.432 + crown + dip + ripple

    def deform_seat_cushion(x, y, z, ux, uy, uz):
        bulge_side = 0.018 * (1.0 - uz * uz)
        lx = x + math.copysign(bulge_side, x) * abs(ux) * (1.0 - 0.18 * uy * uy)
        ly = (y - 0.068) + math.copysign(bulge_side * 1.15, y) * abs(uy) * (1.0 - 0.18 * ux * ux)
        h_frac = (uz + 1.0) * 0.5
        top_z = seat_top_z(lx, ly)
        bot_z = 0.282 - 0.005 * (1.0 - ux * ux) * (1.0 - uy * uy)
        lz = bot_z + (top_z - bot_z) * h_frac
        if abs(uz) > 0.72:
            lx *= 0.985
            ly = -0.068 + (ly + 0.068) * 0.985
        return lx, ly, lz

    seat_cushion = create_subdivided_grid_box(
        "Chair_SeatCushion",
        size=(0.496, 0.556, 0.150),
        segs=(8, 8, 4),
        mat=mats["mustard_seat"],
        deform_fn=deform_seat_cushion,
    )
    apply_subsurf(seat_cushion, levels=1)
    parts.append(seat_cushion)
    upholstery_targets.append(seat_cushion)

    # Flush surface-snapped upper & lower seat piping loops
    seat_pipe_top_raw = rounded_rect_loop(
        cx=0.0, cy=-0.068, rx=0.244, ry=0.275, corner_r=0.044,
        z_fn=lambda x, y: seat_top_z(x, y) - 0.009, samples_per_corner=3, straight_samples=3,
    )
    seat_pipe_top = project_points_to_mesh_surface(seat_pipe_top_raw, [seat_cushion], offset=0.0018)
    parts.append(add_piping_loop("Pipe_SeatTop", seat_pipe_top, radius=0.0052, ring_verts=5, mat=mats["mustard_piping"]))

    seat_pipe_bot_raw = rounded_rect_loop(
        cx=0.0, cy=-0.068, rx=0.244, ry=0.274, corner_r=0.042,
        z_fn=lambda x, y: 0.289, samples_per_corner=3, straight_samples=3,
    )
    seat_pipe_bot = project_points_to_mesh_surface(seat_pipe_bot_raw, [seat_cushion], offset=0.0018)
    parts.append(add_piping_loop("Pipe_SeatBot", seat_pipe_bot, radius=0.0048, ring_verts=5, mat=mats["mustard_piping"]))

    # Flush lower base welt snapped directly onto the actual Chair_BaseDeck perimeter (ZERO floating!)
    base_pipe_raw = rounded_rect_loop(
        cx=0.0, cy=-0.010, rx=0.318, ry=0.298, corner_r=0.044,
        z_fn=lambda x, y: 0.172, samples_per_corner=3, straight_samples=3,
    )
    base_pipe = project_points_to_mesh_surface(base_pipe_raw, [base], offset=0.0016)
    parts.append(add_piping_loop("Pipe_BaseLower", base_pipe, radius=0.0046, ring_verts=5, mat=mats["mustard_piping"]))

    # ------------------------------------------------------------------
    # 5. PLUMP SLOUCHED BACKREST READING PILLOW (Tailored cozy silhouette — matches Moodboard Plate 2!)
    # ------------------------------------------------------------------
    def deform_back_pillow(x, y, z, ux, uy, uz):
        h_frac = (uz + 1.0) * 0.5
        loft = 0.036 * (1.0 - ux * ux * 0.85) * (1.0 - uz * uz * 0.82)
        crease = 0.0
        if uy < 0:
            # Subtle central back-rest hollow & soft horizontal lumbar slouch fold
            dx = x / 0.165
            dz = (z - 0.020) / 0.145
            hollow = 0.015 * math.exp(-(dx * dx + dz * dz)) * (-uy)
            lumbar_fold = 0.010 * math.exp(-(((z + 0.105) / 0.048) ** 2)) * (1.0 - 0.35 * ux * ux) * (-uy)
            crease = hollow + lumbar_fold

        w_shape = 1.0 + 0.045 * (1.0 - h_frac) - 0.032 * (h_frac ** 2)
        top_arch = 0.022 * (1.0 - ux * ux) * max(0.0, uz)
        ear_pinch = 1.0 - 0.025 * (ux * ux) * (uz * uz)
        lx = x * w_shape * ear_pinch
        recline = 0.092 * h_frac
        ly = y + (loft if uy < 0 else -loft * 0.45) * (-1.0 if uy < 0 else 1.0) + crease + 0.168 + recline
        lz = z + 0.624 + top_arch
        return lx, ly, lz

    back_pillow = create_subdivided_grid_box(
        "Chair_BackPillow",
        size=(0.512, 0.154, 0.442),
        segs=(8, 4, 7),
        mat=mats["mustard_seat"],
        deform_fn=deform_back_pillow,
    )
    apply_subsurf(back_pillow, levels=1)
    parts.append(back_pillow)
    upholstery_targets.append(back_pillow)

    # Flush surface-snapped piping tracing the continuous backrest pillow front edge seam
    bp_raw = []
    bp_n = 36
    for i in range(bp_n):
        ang = (i / bp_n) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        sx_n = math.copysign(abs(ca) ** 0.56, ca)
        sz_n = math.copysign(abs(sa) ** 0.56, sa)
        px, py, pz = deform_back_pillow(sx_n * 0.252, -0.055, sz_n * 0.214, sx_n, -0.7, sz_n)
        bp_raw.append((px, py, pz))
    bp_snapped = project_points_to_mesh_surface(bp_raw, [back_pillow], offset=0.0036)
    parts.append(add_piping_loop("Pipe_BackPillow", bp_snapped, radius=0.0046, ring_verts=5, mat=mats["mustard_piping"]))

    # ------------------------------------------------------------------
    # 6. FOUR TAPERED SPLAYED WALNUT LEGS WITH FLUSH BRASS CAPS
    # ------------------------------------------------------------------
    leg_specs = [
        ("FL", -0.258, -0.252, -1.0, -1.0),
        ("FR", +0.258, -0.252, +1.0, -1.0),
        ("BL", -0.258, +0.238, -1.0, +1.0),
        ("BR", +0.258, +0.238, +1.0, +1.0),
    ]
    splay_rad = math.radians(5.5)
    leg_len = 0.168
    for tag, lx, ly, sx_dir, sy_dir in leg_specs:
        splay_e = Euler((sy_dir * splay_rad, -sx_dir * splay_rad, 0.0), "XYZ")
        parts.extend(
            add_turned_leg(
                f"Leg_{tag}",
                top_pos=(lx, ly, leg_len),
                splay_euler=splay_e,
                length=leg_len,
                r_top=0.022,
                r_bot=0.0135,
                mat_wood=mats["walnut"],
                mat_brass=mats["brass"],
                mat_felt=mats["felt"],
            )
        )

    # ------------------------------------------------------------------
    # 7. HERO STORY DETAIL — DRAPED CREAM CABLE-KNIT THROW (ZERO INTERSECTION!)
    # ------------------------------------------------------------------
    parts.extend(
        build_draped_knit_throw(
            [arm_objs["Left"], seat_cushion, base],
            mats["knit_throw"],
            mats["throw_fringe"],
        )
    )

    return parts


def join_and_normalize_mesh(parts):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    chair = bpy.context.active_object
    chair.name = "ArmchairMustard"
    chair.data.name = "ArmchairMustardMesh"

    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bm = bmesh.new()
    bm.from_mesh(chair.data)
    min_z = min(v.co.z for v in bm.verts)
    if abs(min_z) > 1e-6:
        for v in bm.verts:
            v.co.z -= min_z
    min_x = min(v.co.x for v in bm.verts)
    max_x = max(v.co.x for v in bm.verts)
    min_y = min(v.co.y for v in bm.verts)
    max_y = max(v.co.y for v in bm.verts)
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    for v in bm.verts:
        v.co.x -= cx
        v.co.y -= cy
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(chair.data)
    bm.free()
    chair.data.update()

    bpy.ops.object.select_all(action="DESELECT")
    chair.select_set(True)
    bpy.context.view_layer.objects.active = chair
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(62.0),
        margin_method="SCALED",
        island_margin=0.008,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )
    bpy.ops.uv.pack_islands(margin=0.008)
    bpy.ops.object.mode_set(mode="OBJECT")
    return chair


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


def bake_pbr_textures(chair):
    scene = bpy.context.scene
    used_gpu = configure_cycles_optix(scene, samples=32)
    print(f"[armchair_mustard] Baking {BAKE_RES}x{BAKE_RES} -> {OUT_TEX_RES}x{OUT_TEX_RES} PBR maps with Cycles GPU={used_gpu}...")

    def new_img(name, is_data=False):
        img = bpy.data.images.new(name, width=BAKE_RES, height=BAKE_RES, alpha=False, float_buffer=False)
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        return img

    img_albedo = new_img("armchair_albedo_raw", is_data=False)
    img_ao = new_img("armchair_ao", is_data=True)
    img_rough = new_img("armchair_rough", is_data=True)
    img_metal = new_img("armchair_metal", is_data=True)
    img_normal = new_img("armchair_normal", is_data=True)

    tex_nodes = []
    for mat in chair.data.materials:
        nt = mat.node_tree
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.name = "__BAKE_TARGET__"
        nt.nodes.active = tn
        tex_nodes.append((mat, tn))

    def set_bake_target(img):
        for _, tn in tex_nodes:
            tn.image = img
        bpy.ops.object.select_all(action="DESELECT")
        chair.select_set(True)
        bpy.context.view_layer.objects.active = chair

    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_albedo)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, margin=8, use_clear=True)

    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.light_settings.distance = 0.36
    set_bake_target(img_ao)
    bpy.ops.object.bake(type="AO", margin=8, use_clear=True)

    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_rough)
    bpy.ops.object.bake(type="ROUGHNESS", margin=8, use_clear=True)

    scene.cycles.samples = 16
    set_bake_target(img_normal)
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=8, use_clear=True)

    orig_links = []
    for mat, _ in tex_nodes:
        nt = mat.node_tree
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        orig_from = out.inputs["Surface"].links[0].from_socket
        orig_links.append((nt, out, orig_from))
        em = nt.nodes.new("ShaderNodeEmission")
        em.name = "__METAL_EMIT__"
        mv = bsdf.inputs["Metallic"].default_value
        em.inputs["Color"].default_value = (mv, mv, mv, 1.0)
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])

    scene.cycles.samples = 8
    set_bake_target(img_metal)
    bpy.ops.object.bake(type="EMIT", margin=8, use_clear=True)

    for nt, out, orig_from in orig_links:
        nt.links.new(orig_from, out.inputs["Surface"])

    def img_to_np(img):
        arr = np.empty(BAKE_RES * BAKE_RES * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        return arr.reshape((BAKE_RES, BAKE_RES, 4))

    albedo_np = img_to_np(img_albedo)
    ao_np = img_to_np(img_ao)
    rough_np = img_to_np(img_rough)
    metal_np = img_to_np(img_metal)
    normal_np = img_to_np(img_normal)

    ao_s = np.clip(ao_np[:, :, 0:1], 0.0, 1.0)
    albedo_final = albedo_np.copy()
    albedo_final[:, :, 0:1] = np.clip(albedo_np[:, :, 0:1] * (0.64 + 0.36 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 1:2] = np.clip(albedo_np[:, :, 1:2] * (0.58 + 0.42 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 2:3] = np.clip(albedo_np[:, :, 2:3] * (0.52 + 0.48 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 3] = 1.0

    orm_np = np.ones((BAKE_RES, BAKE_RES, 4), dtype=np.float32)
    orm_np[:, :, 0] = np.clip(ao_np[:, :, 0], 0.0, 1.0)
    orm_np[:, :, 1] = np.clip(rough_np[:, :, 0], 0.05, 0.99)
    orm_np[:, :, 2] = np.clip(metal_np[:, :, 0], 0.0, 1.0)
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

    final_base = save_np_image("Armchair_BaseColor", albedo_out, os.path.join(TEX_DIR, "armchair_basecolor.png"), is_data=False)
    final_orm = save_np_image("Armchair_ORM", orm_out, os.path.join(TEX_DIR, "armchair_orm.png"), is_data=True)
    final_norm = save_np_image("Armchair_Normal", normal_out, os.path.join(TEX_DIR, "armchair_normal.png"), is_data=True)

    for tmp in (img_albedo, img_ao, img_rough, img_metal, img_normal):
        bpy.data.images.remove(tmp, do_unlink=True)

    return final_base, final_orm, final_norm


def assign_single_baked_gltf_material(chair, img_base, img_orm, img_norm):
    mat = bpy.data.materials.new("Mat_ArmchairMustard_Baked")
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
    norm_map.inputs["Strength"].default_value = 0.68
    nt.links.new(tex_norm.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    chair.data.materials.clear()
    chair.data.materials.append(mat)
    for m in list(bpy.data.materials):
        if m != mat and m.users == 0:
            bpy.data.materials.remove(m)


def export_draco_glb(chair):
    bpy.ops.object.select_all(action="DESELECT")
    chair.select_set(True)
    bpy.context.view_layer.objects.active = chair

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
        export_image_quality=64,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=8,
        export_draco_position_quantization=10,
        export_draco_normal_quantization=8,
        export_draco_texcoord_quantization=10,
    )


def render_four_studio_views(chair):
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

    world = bpy.data.worlds.new("StudioWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.86, 0.80, 0.71, 1.0)
    bg.inputs["Strength"].default_value = 0.72
    scene.world = world

    bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0.0, 0.0, -0.0005))
    floor = bpy.context.active_object
    floor.name = "StudioFloor"
    fmat = bpy.data.materials.new("Mat_StudioFloor")
    fmat.use_nodes = True
    fbsdf = fmat.node_tree.nodes.get("Principled BSDF")
    fbsdf.inputs["Base Color"].default_value = (0.84, 0.77, 0.67, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.92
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
    studio_objs.append(add_area("KeyLight", (-1.6, -2.1, 2.3), (0.0, 0.0, 0.45), 230.0, 1.5, (1.0, 0.93, 0.82)))
    studio_objs.append(add_area("FillLight", (2.1, -1.4, 1.5), (0.0, 0.0, 0.44), 95.0, 2.0, (0.88, 0.94, 1.0)))
    studio_objs.append(add_area("RimLight", (0.7, 2.2, 2.0), (0.0, 0.0, 0.48), 130.0, 1.4, (1.0, 0.90, 0.76)))

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_obj = bpy.data.objects.new("StudioCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    studio_objs.append(cam_obj)

    views = [
        ("01_front_three_quarter.png", (1.28, -1.55, 1.05), (0.02, 0.0, 0.44), 52.0),
        ("02_back_three_quarter.png", (-1.28, 1.60, 1.05), (0.0, 0.0, 0.44), 52.0),
        ("03_side_profile_throw.png", (1.88, -0.05, 0.56), (0.0, 0.0, 0.44), 58.0),
        ("04_closeup_cushion_throw.png", (0.74, -0.96, 0.84), (0.14, -0.08, 0.49), 58.0),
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

    for so in studio_objs:
        bpy.data.objects.remove(so, do_unlink=True)
    return rendered


def main():
    clear_scene()
    mats = build_materials()
    parts = build_armchair_geometry(mats)
    chair = join_and_normalize_mesh(parts)

    bm = bmesh.new()
    bm.from_mesh(chair.data)
    tri_count = sum(len(f.verts) - 2 for f in bm.faces)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    bbox = (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))
    bm.free()

    img_base, img_orm, img_norm = bake_pbr_textures(chair)
    assign_single_baked_gltf_material(chair, img_base, img_orm, img_norm)

    export_draco_glb(chair)
    glb_kb = os.path.getsize(GLB_PATH) / 1024.0

    rendered = render_four_studio_views(chair)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    print("=== ARMCHAIR_MUSTARD BUILD SUMMARY ===")
    print(f"Triangles: {tri_count}")
    print(f"Materials / Draw Calls: {len(chair.data.materials)}")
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
