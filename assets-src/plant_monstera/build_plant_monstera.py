"""
Cozy Room — Phase 2 Golden Slice Asset G4: `plant_monstera` (Potted Monstera)
Reproducible Blender 5.3+ builder, Cycles OptiX 2x-supersampled PBR/AO baker,
Draco WebP GLB exporter, and 4-angle studio turnaround renderer.

Coordinate Standard:
  - Blender Z-up, front facing -Y -> glTF 2.0 export (export_yup=True) maps to Y-up, front +Z.
  - Footprint target in baseCatalog.ts: 2x2 cells (0.50m x 0.50m), heightMeters = 0.95m, mountType = floor.
  - Lush Moodboard-02 Proportions: X in [-0.245, +0.245] (~0.49m), Y in [-0.245, +0.238] (~0.48m),
    Z in [0.000, 0.800] -> ModelAssetMesh uniformScale === ~1.02 (renders at full 0.50m x 0.50m x 0.82m,
    matching the lush desk-to-armchair proportion of moodboard_02_golden_slice_corner.jpg with ZERO
    celery-bundle stem gap and ZERO North-wall clipping at gridZ = 0 in Room 02!).
  - Clean 2-mesh split (`MonsteraPot` static + `MonsteraFoliage` pivoted at soil crown for
    whisper-soft ambient breeze sway), baked as ONE unified zero-warning UV atlas before vertex-group
    split (ZERO UV cross-bleed!), sharing 1 single ORM PBR material (2 draw-call primitives <= 2 test cap),
    strictly < 100 KB Draco+WebP GLB, ~12k-14.8k Hero tris.

Art Direction Checklist (docs/ART_DIRECTION.md & docs/ASSET_LIST.md):
  - Unique Silhouette: Lush staked Monstera deliciosa with 13 cascading golden-spiral arched petioles
    and genuinely curved, velvety-smooth fenestrated cordate leaves (ZERO flat discs, ZERO bare stalk gap!).
  - Subtle Wear Marks: Chalky white mineral salt efflorescence band beneath the rolled Tuscan
    terracotta rim, damp darker waterline near the saucer, and tiny organic golden-tan leaf-edge wear.
  - Story Details: Hand-cut bamboo support stake with raised nodes & wrapped natural jute twine
    lashing + tied bow tails binding the climbing stem, smooth arched aerial roots dipping into
    rich bark-flecked mossy potting soil, a prominent bright spring-green unfurling baby scroll leaf,
    and damp tumbled river pebbles nestled visibly in the clay watering saucer.

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() when invoked via Blender MCP.
"""

import math
import os
import random
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ASSET_ID = "plant_monstera"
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


def set_smooth_by_angle(obj, angle_deg=52.0):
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


def set_smooth_all(obj):
    mesh = obj.data
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.update()


def link_mesh_obj(name, bm, mat=None, smooth_angle=52.0, matrix=None):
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
        set_smooth_all(obj)
    else:
        set_smooth_by_angle(obj, smooth_angle)
    return obj


def sample_catmull_rom(ctrl_pts, samples_per_seg=4):
    pts = [Vector(p) for p in ctrl_pts]
    n = len(pts)
    if n < 2:
        return pts
    out = []
    for i in range(n - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(n - 1, i + 2)]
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
            out.append(q)
    out.append(pts[-1])
    return out


def make_lathe(name, profile_rz, segments=36, mat=None, smooth_angle=55.0, matrix=None, wobble_amp=0.0):
    """Spins a 2D (radius, z) profile around +Z with clean cylinder UV seam."""
    bm = bmesh.new()
    rings = []
    n_prof = len(profile_rz)
    for p_idx, (r, z) in enumerate(profile_rz):
        if r < 1e-5:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for s in range(segments):
                ang = (s / segments) * math.tau
                wob = 1.0 + wobble_amp * (
                    0.55 * math.sin(ang * 3.0 + p_idx * 0.4)
                    + 0.45 * math.cos(ang * 5.0 - p_idx * 0.3)
                )
                ring.append(bm.verts.new((math.cos(ang) * r * wob, math.sin(ang) * r * wob, z)))
            rings.append(ring)

    bm.verts.ensure_lookup_table()
    for p_idx in range(n_prof - 1):
        r0 = rings[p_idx]
        r1 = rings[p_idx + 1]
        if len(r0) == 1 and len(r1) == 1:
            continue
        if len(r0) == 1:
            c = r0[0]
            for s in range(segments):
                s_next = (s + 1) % segments
                bm.faces.new((c, r1[s_next], r1[s]))
        elif len(r1) == 1:
            c = r1[0]
            for s in range(segments):
                s_next = (s + 1) % segments
                bm.faces.new((r0[s], r0[s_next], c))
        else:
            for s in range(segments):
                s_next = (s + 1) % segments
                bm.faces.new((r0[s], r0[s_next], r1[s_next], r1[s]))

    bm.edges.ensure_lookup_table()
    for p_idx in range(n_prof - 1):
        r0 = rings[p_idx]
        r1 = rings[p_idx + 1]
        if len(r0) > 1 and len(r1) > 1:
            e = bm.edges.get((r0[0], r1[0]))
            if e is not None:
                e.seam = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(58.0):
            e.seam = True

    return link_mesh_obj(name, bm, mat=mat, smooth_angle=smooth_angle, matrix=matrix)


def make_organic_pebble(name, rx, ry, rz, segs=10, rings_n=5, seed=0, mat=None, matrix=None, bump_amp=0.12):
    """Builds a smoothly tumbled, 100% cleanly UV-seamed organic river pebble or bark/moss mound (ZERO unwrap warnings!)."""
    bm = bmesh.new()
    rings = []
    # South pole -> latitude rings -> North pole
    p_bot = bm.verts.new((0.0, 0.0, -rz * 0.85))
    for r_i in range(1, rings_n):
        phi = -math.pi * 0.5 + (r_i / rings_n) * math.pi
        cp, sp = math.cos(phi), math.sin(phi)
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.tau
            x0 = math.cos(ang) * cp
            y0 = math.sin(ang) * cp
            z0 = sp
            n_val = 1.0 + bump_amp * (
                0.6 * math.sin(x0 * 3.4 + seed * 1.7) * math.cos(y0 * 2.9 - seed)
                + 0.4 * math.sin(ang * 3.0 + phi * 2.5 + seed)
            )
            ring.append(bm.verts.new((
                x0 * rx * n_val,
                y0 * ry * n_val,
                z0 * rz * (0.82 if z0 < 0 else 1.05) * n_val,
            )))
        rings.append(ring)
    p_top = bm.verts.new((0.0, 0.0, rz * 1.02))

    # Bottom cap
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((p_bot, rings[0][sn], rings[0][s]))
    # Mid quads
    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    # Top cap
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((rings[-1][s], rings[-1][sn], p_top))

    # Clean complete equator seam splitting pebble into top & bottom disks -> 100% clean ANGLE_BASED unwrap!
    eq_ring = rings[len(rings) // 2]
    for s in range(segs):
        sn = (s + 1) % segs
        e = bm.edges.get((eq_ring[s], eq_ring[sn]))
        if e is not None:
            e.seam = True

    return link_mesh_obj(name, bm, mat=mat, smooth_angle=None, matrix=matrix)


def make_tapered_tube(name, points, radii, ring_verts=8, mat=None, cap_start=True, cap_end=True, groove_amp=0.0):
    """Sweeps a parallel-transport tapered tube along 3D points with optional petiole top-groove."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    if isinstance(radii, (int, float)):
        rad_list = [float(radii)] * n
    else:
        rad_list = list(radii)

    tangents = []
    for i in range(n):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if t.length < 1e-6:
            t = Vector((0.0, 0.0, 1.0))
        tangents.append(t)

    up_ref = Vector((0.0, 0.0, 1.0))
    if abs(tangents[0].dot(up_ref)) > 0.92:
        up_ref = Vector((1.0, 0.0, 0.0))
    u_vec = tangents[0].cross(up_ref).normalized()
    v_vec = tangents[0].cross(u_vec).normalized()

    frames = [(u_vec, v_vec)]
    for i in range(1, n):
        t_prev = tangents[i - 1]
        t_cur = tangents[i]
        rot = t_prev.rotation_difference(t_cur)
        u_vec = (rot @ u_vec).normalized()
        u_vec = (u_vec - t_cur * u_vec.dot(t_cur)).normalized()
        v_vec = t_cur.cross(u_vec).normalized()
        frames.append((u_vec, v_vec))

    bm = bmesh.new()
    rings = []
    for i in range(n):
        p = pts[i]
        r = rad_list[i]
        u_v, v_v = frames[i]
        ring = []
        for k in range(ring_verts):
            ang = (k / ring_verts) * math.tau
            g = 1.0 - groove_amp * max(0.0, math.cos(ang)) ** 2
            offset = (u_v * math.cos(ang) * g + v_v * math.sin(ang)) * r
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(n - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for k in range(ring_verts):
            kn = (k + 1) % ring_verts
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    if cap_start:
        c0 = bm.verts.new(pts[0])
        for k in range(ring_verts):
            kn = (k + 1) % ring_verts
            bm.faces.new((c0, rings[0][kn], rings[0][k]))
    if cap_end:
        c1 = bm.verts.new(pts[-1])
        for k in range(ring_verts):
            kn = (k + 1) % ring_verts
            bm.faces.new((rings[-1][k], rings[-1][kn], c1))

    for i in range(n - 1):
        e = bm.edges.get((rings[i][0], rings[i + 1][0]))
        if e is not None:
            e.seam = True
    for k in range(ring_verts):
        kn = (k + 1) % ring_verts
        e0 = bm.edges.get((rings[0][k], rings[0][kn]))
        if e0 is not None:
            e0.seam = True
        e1 = bm.edges.get((rings[-1][k], rings[-1][kn]))
        if e1 is not None:
            e1.seam = True

    return link_mesh_obj(name, bm, mat=mat, smooth_angle=None)


# ---------------------------------------------------------------------------
# Procedural Stylized-Realism Source Materials (Rich Moodboard-02/03 Palette!)
# ---------------------------------------------------------------------------

def build_source_materials():
    """Rich Tuscan terracotta + waxy satin emerald-viridian Monstera source materials."""
    mats = {}

    def new_mat(name):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return m, nt, bsdf

    # 1. Weathered Hand-Thrown Tuscan Terracotta Pot
    m, nt, bsdf = new_mat("Src_TerracottaPot")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    noise_clay = nt.nodes.new("ShaderNodeTexNoise")
    noise_clay.inputs["Scale"].default_value = 18.0
    noise_clay.inputs["Detail"].default_value = 6.0
    noise_clay.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], noise_clay.inputs["Vector"])

    mix_clay = nt.nodes.new("ShaderNodeMix")
    mix_clay.data_type = "RGBA"
    mix_clay.inputs["A"].default_value = (0.255, 0.078, 0.038, 1.0)
    mix_clay.inputs["B"].default_value = (0.385, 0.132, 0.066, 1.0)
    nt.links.new(noise_clay.outputs["Fac"], mix_clay.inputs["Factor"])

    damp_ramp = nt.nodes.new("ShaderNodeValToRGB")
    damp_ramp.color_ramp.elements[0].position = 0.015
    damp_ramp.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
    damp_ramp.color_ramp.elements[1].position = 0.105
    damp_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(sep.outputs["Z"], damp_ramp.inputs["Fac"])

    mix_damp = nt.nodes.new("ShaderNodeMix")
    mix_damp.data_type = "RGBA"
    mix_damp.inputs["B"].default_value = (0.145, 0.044, 0.022, 1.0)
    nt.links.new(damp_ramp.outputs["Color"], mix_damp.inputs["Factor"])
    nt.links.new(mix_clay.outputs["Result"], mix_damp.inputs["A"])

    salt_noise = nt.nodes.new("ShaderNodeTexNoise")
    salt_noise.inputs["Scale"].default_value = 24.0
    salt_noise.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], salt_noise.inputs["Vector"])

    z_sub = nt.nodes.new("ShaderNodeMath")
    z_sub.operation = "SUBTRACT"
    z_sub.inputs[1].default_value = 0.232
    nt.links.new(sep.outputs["Z"], z_sub.inputs[0])

    z_abs = nt.nodes.new("ShaderNodeMath")
    z_abs.operation = "ABSOLUTE"
    nt.links.new(z_sub.outputs["Value"], z_abs.inputs[0])

    salt_band = nt.nodes.new("ShaderNodeValToRGB")
    salt_band.color_ramp.elements[0].position = 0.000
    salt_band.color_ramp.elements[0].color = (0.74, 0.74, 0.74, 1.0)
    salt_band.color_ramp.elements[1].position = 0.042
    salt_band.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(z_abs.outputs["Value"], salt_band.inputs["Fac"])

    salt_thresh = nt.nodes.new("ShaderNodeValToRGB")
    salt_thresh.color_ramp.elements[0].position = 0.42
    salt_thresh.color_ramp.elements[0].color = (0.12, 0.12, 0.12, 1.0)
    salt_thresh.color_ramp.elements[1].position = 0.70
    salt_thresh.color_ramp.elements[1].color = (0.82, 0.82, 0.82, 1.0)
    nt.links.new(salt_noise.outputs["Fac"], salt_thresh.inputs["Fac"])

    salt_fac = nt.nodes.new("ShaderNodeMath")
    salt_fac.operation = "MULTIPLY"
    nt.links.new(salt_band.outputs["Color"], salt_fac.inputs[0])
    nt.links.new(salt_thresh.outputs["Color"], salt_fac.inputs[1])

    mix_salt = nt.nodes.new("ShaderNodeMix")
    mix_salt.data_type = "RGBA"
    mix_salt.inputs["B"].default_value = (0.76, 0.67, 0.56, 1.0)
    nt.links.new(salt_fac.outputs["Value"], mix_salt.inputs["Factor"])
    nt.links.new(mix_damp.outputs["Result"], mix_salt.inputs["A"])
    nt.links.new(mix_salt.outputs["Result"], bsdf.inputs["Base Color"])

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.inputs["From Min"].default_value = 0.0
    r_map.inputs["From Max"].default_value = 1.0
    r_map.inputs["To Min"].default_value = 0.86
    r_map.inputs["To Max"].default_value = 0.64
    nt.links.new(damp_ramp.outputs["Color"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    ribs = nt.nodes.new("ShaderNodeTexWave")
    ribs.wave_type = "BANDS"
    ribs.bands_direction = "Z"
    ribs.inputs["Scale"].default_value = 15.0
    ribs.inputs["Distortion"].default_value = 1.4
    nt.links.new(tc.outputs["Object"], ribs.inputs["Vector"])

    bump_mix = nt.nodes.new("ShaderNodeMath")
    bump_mix.operation = "MULTIPLY_ADD"
    bump_mix.inputs[1].default_value = 0.38
    nt.links.new(ribs.outputs["Fac"], bump_mix.inputs[0])
    nt.links.new(noise_clay.outputs["Fac"], bump_mix.inputs[2])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.16
    bump.inputs["Distance"].default_value = 0.0022
    nt.links.new(bump_mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["terracotta_pot"] = m

    # 2. Clay Watering Saucer
    m, nt, bsdf = new_mat("Src_TerracottaSaucer")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise_s = nt.nodes.new("ShaderNodeTexNoise")
    noise_s.inputs["Scale"].default_value = 22.0
    noise_s.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], noise_s.inputs["Vector"])
    mix_s = nt.nodes.new("ShaderNodeMix")
    mix_s.data_type = "RGBA"
    mix_s.inputs["A"].default_value = (0.185, 0.056, 0.028, 1.0)
    mix_s.inputs["B"].default_value = (0.310, 0.102, 0.050, 1.0)
    nt.links.new(noise_s.outputs["Fac"], mix_s.inputs["Factor"])
    nt.links.new(mix_s.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.68
    bsdf.inputs["Metallic"].default_value = 0.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.0018
    nt.links.new(noise_s.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["terracotta_saucer"] = m

    # 3. Damp River Pebbles
    pebble_palettes = [
        ("pebble_slate", (0.075, 0.072, 0.068, 1.0), (0.165, 0.158, 0.148, 1.0), 0.34),
        ("pebble_sand",  (0.240, 0.165, 0.100, 1.0), (0.410, 0.305, 0.195, 1.0), 0.38),
        ("pebble_cream", (0.380, 0.335, 0.270, 1.0), (0.580, 0.515, 0.425, 1.0), 0.36),
    ]
    for key, c_a, c_b, rough in pebble_palettes:
        m, nt, bsdf = new_mat(f"Src_{key}")
        tc = nt.nodes.new("ShaderNodeTexCoord")
        n_p = nt.nodes.new("ShaderNodeTexNoise")
        n_p.inputs["Scale"].default_value = 26.0
        n_p.inputs["Detail"].default_value = 4.0
        nt.links.new(tc.outputs["Object"], n_p.inputs["Vector"])
        mix_p = nt.nodes.new("ShaderNodeMix")
        mix_p.data_type = "RGBA"
        mix_p.inputs["A"].default_value = c_a
        mix_p.inputs["B"].default_value = c_b
        nt.links.new(n_p.outputs["Fac"], mix_p.inputs["Factor"])
        nt.links.new(mix_p.outputs["Result"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = 0.0
        mats[key] = m

    # 4. Rich Loamy Potting Soil & Bark Nuggets
    m, nt, bsdf = new_mat("Src_Soil")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n_soil = nt.nodes.new("ShaderNodeTexNoise")
    n_soil.inputs["Scale"].default_value = 34.0
    n_soil.inputs["Detail"].default_value = 7.0
    n_soil.inputs["Roughness"].default_value = 0.78
    nt.links.new(tc.outputs["Object"], n_soil.inputs["Vector"])
    mix_soil = nt.nodes.new("ShaderNodeMix")
    mix_soil.data_type = "RGBA"
    mix_soil.inputs["A"].default_value = (0.032, 0.020, 0.012, 1.0)
    mix_soil.inputs["B"].default_value = (0.088, 0.052, 0.030, 1.0)
    nt.links.new(n_soil.outputs["Fac"], mix_soil.inputs["Factor"])
    nt.links.new(mix_soil.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.95
    bsdf.inputs["Metallic"].default_value = 0.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.38
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(n_soil.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["soil"] = m

    # 5. Deep Forest Bark Chips & Earthy Moss
    m, nt, bsdf = new_mat("Src_Bark")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n_bk = nt.nodes.new("ShaderNodeTexNoise")
    n_bk.inputs["Scale"].default_value = 28.0
    n_bk.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], n_bk.inputs["Vector"])
    mix_bk = nt.nodes.new("ShaderNodeMix")
    mix_bk.data_type = "RGBA"
    mix_bk.inputs["A"].default_value = (0.075, 0.042, 0.022, 1.0)
    mix_bk.inputs["B"].default_value = (0.145, 0.088, 0.048, 1.0)
    nt.links.new(n_bk.outputs["Fac"], mix_bk.inputs["Factor"])
    nt.links.new(mix_bk.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.93
    mats["bark"] = m

    m, nt, bsdf = new_mat("Src_Moss")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n_m = nt.nodes.new("ShaderNodeTexNoise")
    n_m.inputs["Scale"].default_value = 34.0
    n_m.inputs["Detail"].default_value = 7.0
    nt.links.new(tc.outputs["Object"], n_m.inputs["Vector"])
    mix_m = nt.nodes.new("ShaderNodeMix")
    mix_m.data_type = "RGBA"
    mix_m.inputs["A"].default_value = (0.032, 0.072, 0.020, 1.0)
    mix_m.inputs["B"].default_value = (0.088, 0.145, 0.038, 1.0)
    nt.links.new(n_m.outputs["Fac"], mix_m.inputs["Factor"])
    nt.links.new(mix_m.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.95
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(n_m.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["moss"] = m

    # 6. Seasoned Bamboo Plant Stake
    m, nt, bsdf = new_mat("Src_Bamboo")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (22.0, 22.0, 3.0)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    n_b = nt.nodes.new("ShaderNodeTexNoise")
    n_b.inputs["Scale"].default_value = 14.0
    n_b.inputs["Detail"].default_value = 5.0
    nt.links.new(mapping.outputs["Vector"], n_b.inputs["Vector"])
    mix_b = nt.nodes.new("ShaderNodeMix")
    mix_b.data_type = "RGBA"
    mix_b.inputs["A"].default_value = (0.28, 0.18, 0.072, 1.0)
    mix_b.inputs["B"].default_value = (0.48, 0.34, 0.150, 1.0)
    nt.links.new(n_b.outputs["Fac"], mix_b.inputs["Factor"])
    nt.links.new(mix_b.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.58
    bsdf.inputs["Metallic"].default_value = 0.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.10
    bump.inputs["Distance"].default_value = 0.0015
    nt.links.new(n_b.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["bamboo"] = m

    # 7. Natural Golden-Tan Jute Twine Tie
    m, nt, bsdf = new_mat("Src_Twine")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n_t = nt.nodes.new("ShaderNodeTexNoise")
    n_t.inputs["Scale"].default_value = 34.0
    n_t.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], n_t.inputs["Vector"])
    mix_t = nt.nodes.new("ShaderNodeMix")
    mix_t.data_type = "RGBA"
    mix_t.inputs["A"].default_value = (0.38, 0.27, 0.135, 1.0)
    mix_t.inputs["B"].default_value = (0.58, 0.44, 0.245, 1.0)
    nt.links.new(n_t.outputs["Fac"], mix_t.inputs["Factor"])
    nt.links.new(mix_t.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.92
    mats["twine"] = m

    # 8. Petioles & Central Climbing Cane
    m, nt, bsdf = new_mat("Src_Petiole")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n_st = nt.nodes.new("ShaderNodeTexNoise")
    n_st.inputs["Scale"].default_value = 18.0
    n_st.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], n_st.inputs["Vector"])
    mix_st = nt.nodes.new("ShaderNodeMix")
    mix_st.data_type = "RGBA"
    mix_st.inputs["A"].default_value = (0.036, 0.115, 0.028, 1.0)
    mix_st.inputs["B"].default_value = (0.082, 0.195, 0.048, 1.0)
    nt.links.new(n_st.outputs["Fac"], mix_st.inputs["Factor"])
    nt.links.new(mix_st.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.52
    mats["petiole"] = m

    # 9. Aerial Roots
    m, nt, bsdf = new_mat("Src_AerialRoot")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n_r = nt.nodes.new("ShaderNodeTexNoise")
    n_r.inputs["Scale"].default_value = 26.0
    nt.links.new(tc.outputs["Object"], n_r.inputs["Vector"])
    mix_r = nt.nodes.new("ShaderNodeMix")
    mix_r.data_type = "RGBA"
    mix_r.inputs["A"].default_value = (0.165, 0.105, 0.055, 1.0)
    mix_r.inputs["B"].default_value = (0.280, 0.190, 0.105, 1.0)
    nt.links.new(n_r.outputs["Fac"], mix_r.inputs["Factor"])
    nt.links.new(mix_r.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.85
    mats["aerial_root"] = m

    # 10. Waxy Satin Emerald-Viridian Monstera Leaves (ART_DIRECTION.md: roughness 0.42-0.58, crisp slender veins!)
    leaf_variants = [
        ("leaf_deep",   (0.015, 0.068, 0.018, 1.0), (0.036, 0.125, 0.026, 1.0), (0.072, 0.180, 0.038, 1.0), 0.45),
        ("leaf_rich",   (0.022, 0.088, 0.020, 1.0), (0.052, 0.155, 0.030, 1.0), (0.095, 0.215, 0.046, 1.0), 0.43),
        ("leaf_sunlit", (0.030, 0.106, 0.022, 1.0), (0.074, 0.188, 0.035, 1.0), (0.122, 0.255, 0.056, 1.0), 0.42),
        ("leaf_baby",   (0.072, 0.192, 0.032, 1.0), (0.158, 0.315, 0.054, 1.0), (0.215, 0.375, 0.088, 1.0), 0.40),
    ]
    for key, col_deep, col_tip, col_vein, base_rough in leaf_variants:
        m, nt, bsdf = new_mat(f"Src_{key}")
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "LeafMask"
        sep_vc = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(vc.outputs["Color"], sep_vc.inputs["Color"])

        tc = nt.nodes.new("ShaderNodeTexCoord")
        n_lf = nt.nodes.new("ShaderNodeTexNoise")
        n_lf.inputs["Scale"].default_value = 14.0
        n_lf.inputs["Detail"].default_value = 4.0
        n_lf.inputs["Roughness"].default_value = 0.55
        nt.links.new(tc.outputs["Object"], n_lf.inputs["Vector"])

        tip_mix_fac = nt.nodes.new("ShaderNodeMath")
        tip_mix_fac.operation = "MULTIPLY_ADD"
        tip_mix_fac.inputs[1].default_value = 0.70
        nt.links.new(sep_vc.outputs["Green"], tip_mix_fac.inputs[0])

        mottle_s = nt.nodes.new("ShaderNodeMath")
        mottle_s.operation = "MULTIPLY"
        mottle_s.inputs[1].default_value = 0.30
        nt.links.new(n_lf.outputs["Fac"], mottle_s.inputs[0])
        nt.links.new(mottle_s.outputs["Value"], tip_mix_fac.inputs[2])

        mix_blade = nt.nodes.new("ShaderNodeMix")
        mix_blade.data_type = "RGBA"
        mix_blade.clamp_factor = True
        mix_blade.inputs["A"].default_value = col_deep
        mix_blade.inputs["B"].default_value = col_tip
        nt.links.new(tip_mix_fac.outputs["Value"], mix_blade.inputs["Factor"])

        # Crisp, slender botanical midrib & subtle lateral veins (never an airbrushed spotlight!)
        vein_pow = nt.nodes.new("ShaderNodeMath")
        vein_pow.operation = "POWER"
        vein_pow.inputs[1].default_value = 2.4
        nt.links.new(sep_vc.outputs["Red"], vein_pow.inputs[0])

        vein_scale = nt.nodes.new("ShaderNodeMath")
        vein_scale.operation = "MULTIPLY"
        vein_scale.inputs[1].default_value = 0.68
        nt.links.new(vein_pow.outputs["Value"], vein_scale.inputs[0])

        mix_vein = nt.nodes.new("ShaderNodeMix")
        mix_vein.data_type = "RGBA"
        mix_vein.clamp_factor = True
        mix_vein.inputs["B"].default_value = col_vein
        nt.links.new(vein_scale.outputs["Value"], mix_vein.inputs["Factor"])
        nt.links.new(mix_blade.outputs["Result"], mix_vein.inputs["A"])

        mix_under = nt.nodes.new("ShaderNodeMix")
        mix_under.data_type = "RGBA"
        mix_under.clamp_factor = True
        mix_under.inputs["B"].default_value = (
            min(1.0, col_tip[0] * 1.40 + 0.022),
            min(1.0, col_tip[1] * 1.22 + 0.026),
            min(1.0, col_tip[2] * 1.35 + 0.016),
            1.0,
        )
        under_amt = nt.nodes.new("ShaderNodeMath")
        under_amt.operation = "MULTIPLY"
        under_amt.inputs[1].default_value = 0.36
        nt.links.new(sep_vc.outputs["Blue"], under_amt.inputs[0])
        nt.links.new(under_amt.outputs["Value"], mix_under.inputs["Factor"])
        nt.links.new(mix_vein.outputs["Result"], mix_under.inputs["A"])

        mix_wear = nt.nodes.new("ShaderNodeMix")
        mix_wear.data_type = "RGBA"
        mix_wear.clamp_factor = True
        mix_wear.inputs["B"].default_value = (0.28, 0.20, 0.075, 1.0)
        nt.links.new(vc.outputs["Alpha"], mix_wear.inputs["Factor"])
        nt.links.new(mix_under.outputs["Result"], mix_wear.inputs["A"])
        nt.links.new(mix_wear.outputs["Result"], bsdf.inputs["Base Color"])

        # Natural botanical satin roughness: 0.42-0.46 upper, ~0.58 matte underside
        r_under = nt.nodes.new("ShaderNodeMath")
        r_under.operation = "MULTIPLY_ADD"
        r_under.inputs[1].default_value = 0.14
        r_under.inputs[2].default_value = base_rough
        nt.links.new(sep_vc.outputs["Blue"], r_under.inputs[0])

        r_vein = nt.nodes.new("ShaderNodeMath")
        r_vein.operation = "MULTIPLY_ADD"
        r_vein.inputs[1].default_value = 0.07
        nt.links.new(vein_pow.outputs["Value"], r_vein.inputs[0])
        nt.links.new(r_under.outputs["Value"], r_vein.inputs[2])
        nt.links.new(r_vein.outputs["Value"], bsdf.inputs["Roughness"])
        bsdf.inputs["Metallic"].default_value = 0.0

        v_bump_h = nt.nodes.new("ShaderNodeMath")
        v_bump_h.operation = "MULTIPLY_ADD"
        v_bump_h.inputs[1].default_value = 0.78
        nt.links.new(vein_pow.outputs["Value"], v_bump_h.inputs[0])
        n_soft = nt.nodes.new("ShaderNodeMath")
        n_soft.operation = "MULTIPLY"
        n_soft.inputs[1].default_value = 0.22
        nt.links.new(n_lf.outputs["Fac"], n_soft.inputs[0])
        nt.links.new(n_soft.outputs["Value"], v_bump_h.inputs[2])

        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.15
        bump.inputs["Distance"].default_value = 0.0020
        nt.links.new(v_bump_h.outputs["Value"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        mats[key] = m

    return mats


# ---------------------------------------------------------------------------
# Silky-Smooth Sculpted 3D Fenestrated Monstera Leaf Generator
# ---------------------------------------------------------------------------

def build_monstera_leaf(
    name,
    length,
    width_ratio,
    left_slits,
    right_slits,
    inner_holes,
    arch_drop,
    cup_depth,
    twist_rad,
    tip_curl,
    seed,
    mat,
    has_wear_tip=False,
):
    """
    Constructs a lush, smoothly rounded, 100% manifold solid 3D Monstera deliciosa leaf:
      - Smooth curved cordate heart base & rounded botanical lobe fingers (4-pass boundary fairing!).
      - Zero sharp V-crease along midrib (C1 zero-derivative transverse dome at u = 0!).
      - Slender crisp midrib & lateral vein shading (never wide airbrushed center stripe!).
    """
    half_w_max = length * 0.5 * width_ratio

    n_v = 18 if length >= 0.18 else (14 if length >= 0.14 else 11)
    n_u = 4 if length >= 0.14 else 3
    v_vals = [i / n_v for i in range(n_v + 1)]
    u_vals = [j / n_u for j in range(n_u + 1)]

    def eval_heart_contour(s):
        if s >= 0.999:
            return 0.0, length
        w_env = (0.175 + 0.505 * math.sin(math.pi * (s ** 0.72))) * ((1.0 - (s ** 3.2)) ** 0.48)
        w = half_w_max * (w_env / 0.63)
        y_out = length * (
            -0.175 * ((1.0 - s) ** 2.8)
            + s
            + 0.130 * math.sin(math.pi * s) * (s ** 0.55)
        )
        return w, y_out

    def eval_point_2d(side, s, u):
        if s >= 0.999:
            return 0.0, length
        w_out, y_out = eval_heart_contour(s)
        y_mid = length * s
        x = side * w_out * (u ** 0.92)
        y = y_mid + (y_out - y_mid) * (u ** 1.08)
        # Smooth rounded heart basal lobe curve along s=0 so back of leaf is plush & round, never pointed diamond!
        if s < 0.08:
            t_b = 1.0 - s / 0.08
            y -= length * 0.045 * math.sin(math.pi * u) * t_b
        return x, y

    def resolve_slit_bands(slit_specs):
        bands = {}
        for s_pos, u_cut in slit_specs:
            idx = int(round(s_pos * n_v))
            idx = max(1, min(n_v - 3, idx))
            if (idx - 1) in bands or (idx + 1) in bands or idx in bands:
                continue
            bands[idx] = max(1, min(n_u - 1, u_cut))
        return bands

    slit_map = {
        -1: resolve_slit_bands(left_slits),
        +1: resolve_slit_bands(right_slits),
    }

    hole_set = set()
    for side, s_pos in inner_holes:
        idx = max(2, min(n_v - 4, int(round(s_pos * n_v))))
        if idx in slit_map[side] or (idx - 1) in slit_map[side] or (idx + 1) in slit_map[side]:
            continue
        if n_u >= 4:
            hole_set.add((side, idx, 1))

    sheet = bmesh.new()
    grid_v = {}
    pinned_verts = set()

    for i_v in range(n_v + 1):
        s = v_vals[i_v]
        x, y = eval_point_2d(0, s, 0.0)
        v = sheet.verts.new((x, y, 0.0))
        grid_v[(0, i_v, 0)] = (v, s, 0.0, 0)
        pinned_verts.add(v)

    for side in (-1, +1):
        s_bands = slit_map[side]
        for i_v in range(n_v):
            s = v_vals[i_v]
            for i_u in range(1, n_u + 1):
                u = u_vals[i_u]
                s_adj = s
                u_adj = u

                is_lower_of_slit = i_v in s_bands and i_u >= s_bands[i_v]
                is_upper_of_slit = (i_v - 1) in s_bands and i_u >= s_bands[i_v - 1]

                if is_lower_of_slit:
                    u_cut = s_bands[i_v]
                    if i_u == n_u:
                        s_adj -= 0.025
                        u_adj *= 0.88
                    elif i_u == u_cut:
                        s_adj += 0.018
                        u_adj = max(0.15, u_adj - 0.04)
                    else:
                        frac = (i_u - u_cut) / max(1, n_u - u_cut)
                        s_adj -= 0.010 * frac

                if is_upper_of_slit:
                    u_cut = s_bands[i_v - 1]
                    if i_u == n_u:
                        s_adj += 0.025
                        u_adj *= 0.88
                    elif i_u == u_cut:
                        s_adj -= 0.018
                        u_adj = max(0.15, u_adj - 0.04)
                    else:
                        frac = (i_u - u_cut) / max(1, n_u - u_cut)
                        s_adj += 0.010 * frac

                s_adj = max(0.0, min(0.985, s_adj))
                x, y = eval_point_2d(side, s_adj, u_adj)
                v = sheet.verts.new((x, y, 0.0))
                grid_v[(side, i_v, i_u)] = (v, s_adj, u_adj, side)

    def get_gv(side, i_v, i_u):
        if i_v == n_v:
            return grid_v[(0, n_v, 0)][0]
        if i_u == 0:
            return grid_v[(0, i_v, 0)][0]
        return grid_v[(side, i_v, i_u)][0]

    for side in (-1, +1):
        s_bands = slit_map[side]
        for i_v in range(n_v):
            for i_u in range(n_u):
                if i_v in s_bands and i_u >= s_bands[i_v]:
                    continue
                if (side, i_v, i_u) in hole_set:
                    continue
                if i_v == n_v - 1:
                    v00 = get_gv(side, i_v, i_u)
                    v01 = get_gv(side, i_v, i_u + 1)
                    vtip = get_gv(side, n_v, 0)
                    verts = (v00, v01, vtip) if side > 0 else (v00, vtip, v01)
                    sheet.faces.new(verts)
                else:
                    v00 = get_gv(side, i_v, i_u)
                    v01 = get_gv(side, i_v, i_u + 1)
                    v11 = get_gv(side, i_v + 1, i_u + 1)
                    v10 = get_gv(side, i_v + 1, i_u)
                    verts = (v00, v01, v11, v10) if side > 0 else (v00, v10, v11, v01)
                    sheet.faces.new(verts)

    loose = [v for v in sheet.verts if len(v.link_faces) == 0]
    if loose:
        bmesh.ops.delete(sheet, geom=loose, context="VERTS")

    # 4 gentle passes of 2D boundary fairing + subtle interior relaxation -> velvety curved Monstera fingers!
    for it_s in range(4):
        moves = {}
        for v in sheet.verts:
            if v in pinned_verts:
                continue
            b_neighbors = [e.other_vert(v) for e in v.link_edges if len(e.link_faces) == 1]
            if len(b_neighbors) == 2:
                mid = (b_neighbors[0].co + b_neighbors[1].co) * 0.5
                moves[v] = v.co.lerp(mid, 0.36 if it_s < 2 else 0.24)
            elif it_s == 1:
                nbrs = [e.other_vert(v) for e in v.link_edges]
                if nbrs:
                    avg = sum((n.co for n in nbrs), Vector((0.0, 0.0, 0.0))) / len(nbrs)
                    moves[v] = v.co.lerp(avg, 0.16)
        for v, new_co in moves.items():
            v.co = new_co

    # Apply smooth C1 botanical 3D arching, gentle zero-crease pillow cupping, twist & tip droop!
    v_meta = {}
    for key, (v, s_eff, u_eff, side_tag) in grid_v.items():
        if not v.is_valid:
            continue
        x, y, _ = v.co
        s_c = max(0.0, min(1.0, s_eff))
        u_c = max(0.0, min(1.0, abs(x) / max(half_w_max, 1e-4)))

        z_arch = length * (0.052 * math.sin(math.pi * s_c * 0.88) - arch_drop * (s_c ** 1.95))
        if s_c > 0.70:
            t_tip = (s_c - 0.70) / 0.30
            z_arch -= length * tip_curl * (t_tip ** 2.1)

        # C1-smooth zero-slope transverse dome at midrib (ZERO origami crease!)
        u2 = u_c * u_c
        z_cup = length * cup_depth * (0.50 * u2 - 0.86 * (u2 * u_c))

        vein_wave = math.sin(s_c * math.pi * 10.0)
        z_pillow = length * 0.0085 * (0.5 + 0.5 * vein_wave) * (math.sin(math.pi * min(1.0, u_eff)) ** 1.4)
        z_wave = length * 0.010 * math.sin(s_c * 7.2 + side_tag * 1.4 + seed * 0.7) * (u_eff ** 1.4)
        z_basal = length * 0.018 * ((1.0 - min(1.0, max(0.0, s_c * 3.6))) ** 2) * (u_c ** 1.2)

        z = z_arch + z_cup + z_pillow + z_wave + z_basal

        ang_tw = twist_rad * s_c
        ct, st = math.cos(ang_tw), math.sin(ang_tw)
        x_t = x * ct - z * st
        z_t = x * st + z * ct
        v.co = Vector((x_t, y, z_t))

        # Slender crisp midrib (narrow physical width u_c < 0.055!) + delicate branching lateral ribs!
        midrib_m = max(0.0, 1.0 - (u_c / 0.065)) ** 1.4 * (1.0 - 0.45 * s_c)
        lat_vein_m = (max(0.0, -vein_wave) ** 5.0) * (1.0 - 0.40 * u_c) * (0.52 if u_c > 0.05 else 0.0)
        vein_m = min(1.0, max(midrib_m, lat_vein_m))
        tip_m = min(1.0, max(0.0, 0.35 * s_c + 0.65 * (u_eff ** 1.25)))
        wear_m = 0.0
        if has_wear_tip and side_tag == 1 and 0.52 < s_c < 0.74 and u_eff > 0.76:
            wear_m = min(0.85, (u_eff - 0.76) / 0.24)
        v_meta[v] = (s_c, u_eff, vein_m, tip_m, wear_m)

    bmesh.ops.recalc_face_normals(sheet, faces=list(sheet.faces))
    sheet.normal_update()

    # Solidify cleanly into a closed 3D thin fleshy leaf blade with raised underside midrib
    solid = bmesh.new()
    vc_layer = solid.loops.layers.color.new("LeafMask")

    top_map = {}
    bot_map = {}
    for v in sheet.verts:
        s_c, u_eff, vein_m, tip_m, wear_m = v_meta[v]
        n = v.normal.normalized()
        if n.length < 1e-5:
            n = Vector((0.0, 0.0, 1.0))

        base_half_t = 0.00140 * (1.0 - 0.44 * u_eff) * (1.0 - 0.36 * s_c)
        midrib_extra = 0.0024 * (max(0.0, 1.0 - u_eff / 0.10) ** 1.8) * (1.0 - 0.75 * s_c)

        vt = solid.verts.new(v.co + n * (base_half_t + 0.16 * midrib_extra))
        vb = solid.verts.new(v.co - n * (base_half_t + midrib_extra))
        top_map[v] = (vt, (vein_m, tip_m, 0.0, wear_m))
        bot_map[v] = (vb, (vein_m * 1.05, tip_m * 0.82, 1.0, wear_m * 0.7))

    for f in sheet.faces:
        tvs = [top_map[v][0] for v in f.verts]
        bvs = [bot_map[v][0] for v in reversed(f.verts)]
        ft = solid.faces.new(tvs)
        fb = solid.faces.new(bvs)
        for lp, v in zip(ft.loops, f.verts):
            lp[vc_layer] = top_map[v][1]
        for lp, v in zip(fb.loops, reversed(f.verts)):
            lp[vc_layer] = bot_map[v][1]

    seam_pairs = []
    for e in sheet.edges:
        if len(e.link_faces) == 1:
            f = e.link_faces[0]
            fverts = list(f.verts)
            v0, v1 = e.verts[0], e.verts[1]
            idx0 = fverts.index(v0)
            if fverts[(idx0 + 1) % len(fverts)] != v1:
                v0, v1 = v1, v0
            t0, c_t0 = top_map[v0]
            t1, c_t1 = top_map[v1]
            b1, c_b1 = bot_map[v1]
            b0, c_b0 = bot_map[v0]
            fr = solid.faces.new((t0, b0, b1, t1))
            for lp, col in zip(fr.loops, (c_t0, c_b0, c_b1, c_t1)):
                lp[vc_layer] = col
            seam_pairs.append((t0, t1))
            seam_pairs.append((b0, b1))

    solid.edges.ensure_lookup_table()
    for a, b in seam_pairs:
        se = solid.edges.get((a, b))
        if se is not None:
            se.seam = True

    sheet.free()
    return link_mesh_obj(name, solid, mat=mat, smooth_angle=68.0)


def build_unfurling_baby_leaf(name, height, radius, mat):
    """Sculpts a charming freshly unfurling coiled spring-green Monstera scroll shoot!"""
    bm = bmesh.new()
    n_z = 10
    n_t = 12
    rings = []
    for iz in range(n_z):
        tz = iz / (n_z - 1)
        z = height * tz
        cx = 0.012 * math.sin(tz * math.pi * 0.85)
        cy = -0.020 * (tz ** 1.35)
        r_base = radius * (0.48 + 0.65 * math.sin(math.pi * (tz ** 0.72))) * (1.0 - 0.80 * (tz ** 2.6))
        ring = []
        for it in range(n_t):
            tt = it / (n_t - 1)
            ang = tt * math.tau * 1.25 + tz * 0.45
            r_spir = r_base * (0.46 + 0.58 * tt)
            x = cx + math.cos(ang) * r_spir
            y = cy + math.sin(ang) * r_spir
            ring.append((bm.verts.new((x, y, z)), tz, tt))
        rings.append(ring)

    solid = bmesh.new()
    vc_s = solid.loops.layers.color.new("LeafMask")
    thick = 0.0011

    top_grid = []
    bot_grid = []
    for iz in range(n_z):
        t_row = []
        b_row = []
        for it in range(n_t):
            v_orig, tz, tt = rings[iz][it]
            ang = tt * math.tau * 1.25 + tz * 0.45
            n = Vector((math.cos(ang), math.sin(ang), 0.15)).normalized()
            vt = solid.verts.new(v_orig.co + n * thick)
            vb = solid.verts.new(v_orig.co - n * thick)
            t_row.append((vt, (0.25 * (1.0 - tt), tz, 0.0, 0.0)))
            b_row.append((vb, (0.20, tz * 0.8, 0.55, 0.0)))
        top_grid.append(t_row)
        bot_grid.append(b_row)

    for iz in range(n_z - 1):
        for it in range(n_t - 1):
            a0, ca0 = top_grid[iz][it]
            a1, ca1 = top_grid[iz][it + 1]
            a2, ca2 = top_grid[iz + 1][it + 1]
            a3, ca3 = top_grid[iz + 1][it]
            ft = solid.faces.new((a0, a1, a2, a3))
            for lp, c in zip(ft.loops, (ca0, ca1, ca2, ca3)):
                lp[vc_s] = c

            b0, cb0 = bot_grid[iz][it]
            b1, cb1 = bot_grid[iz][it + 1]
            b2, cb2 = bot_grid[iz + 1][it + 1]
            b3, cb3 = bot_grid[iz + 1][it]
            fb = solid.faces.new((b0, b3, b2, b1))
            for lp, c in zip(fb.loops, (cb0, cb3, cb2, cb1)):
                lp[vc_s] = c

    def stitch_edge(p0, p1):
        t0, c0 = p0[0]
        b0, _ = p0[1]
        t1, c1 = p1[0]
        b1, _ = p1[1]
        f = solid.faces.new((t0, b0, b1, t1))
        for lp in f.loops:
            lp[vc_s] = c0
        e_top = solid.edges.get((t0, t1))
        if e_top:
            e_top.seam = True

    for it in range(n_t - 1):
        stitch_edge((top_grid[0][it], bot_grid[0][it]), (top_grid[0][it + 1], bot_grid[0][it + 1]))
        stitch_edge((top_grid[-1][it + 1], bot_grid[-1][it + 1]), (top_grid[-1][it], bot_grid[-1][it]))
    for iz in range(n_z - 1):
        stitch_edge((top_grid[iz + 1][0], bot_grid[iz + 1][0]), (top_grid[iz][0], bot_grid[iz][0]))
        stitch_edge((top_grid[iz][-1], bot_grid[iz][-1]), (top_grid[iz + 1][-1], bot_grid[iz + 1][-1]))

    bm.free()
    return link_mesh_obj(name, solid, mat=mat, smooth_angle=60.0)


# ---------------------------------------------------------------------------
# Assemble Chunky Terracotta Pot Base (`MonsteraPot`) & Golden-Spiral Foliage
# ---------------------------------------------------------------------------

def build_pot_parts(mats):
    parts = []
    rng = random.Random(404)

    # 1. Chunky Clay Watering Saucer
    saucer_profile = [
        (0.000, 0.000),
        (0.106, 0.000),
        (0.115, 0.003),
        (0.138, 0.026),
        (0.144, 0.039),
        (0.139, 0.044),
        (0.131, 0.043),
        (0.124, 0.036),
        (0.105, 0.014),
        (0.000, 0.013),
    ]
    parts.append(make_lathe(
        "Pot_Saucer", saucer_profile, segments=28, mat=mats["terracotta_saucer"], smooth_angle=52.0
    ))

    # 2. Substantial Hand-Thrown Tuscan Terracotta Pot
    pot_profile = [
        (0.000, 0.012),
        (0.090, 0.012),
        (0.096, 0.018),
        (0.103, 0.060),
        (0.113, 0.115),
        (0.123, 0.172),
        (0.132, 0.226),
        (0.134, 0.236),
        (0.145, 0.239),
        (0.148, 0.258),
        (0.147, 0.276),
        (0.141, 0.283),
        (0.130, 0.283),
        (0.123, 0.274),
        (0.119, 0.236),
        (0.000, 0.236),
    ]
    parts.append(make_lathe(
        "Pot_Terracotta", pot_profile, segments=32, mat=mats["terracotta_pot"], smooth_angle=52.0, wobble_amp=0.004
    ))

    # 3. 15 Damp River Pebbles (clean equator-seamed UV-spheres -> 0 unwrap warnings!)
    pebble_mats = [mats["pebble_slate"], mats["pebble_sand"], mats["pebble_cream"]]
    n_pebbles = 15
    for idx in range(n_pebbles):
        ang = (idx / n_pebbles) * math.tau + rng.uniform(-0.12, 0.12)
        r_ring = rng.uniform(0.107, 0.122)
        px = math.cos(ang) * r_ring
        py = math.sin(ang) * r_ring
        rx = rng.uniform(0.011, 0.016)
        ry = rng.uniform(0.009, 0.013)
        rz = rng.uniform(0.006, 0.009)
        pz = 0.015 + (r_ring - 0.104) * 0.55 + rz * 0.58
        rot = Matrix.Rotation(rng.uniform(0, math.tau), 4, "Z") @ Matrix.Rotation(rng.uniform(-0.18, 0.18), 4, "X")
        mtx = Matrix.Translation((px, py, pz)) @ rot
        parts.append(make_organic_pebble(
            f"Pot_Pebble_{idx:02d}", rx, ry, rz, segs=8, rings_n=4, seed=idx + 1,
            mat=pebble_mats[idx % len(pebble_mats)], matrix=mtx, bump_amp=0.10
        ))

    # 4. Textured Organic Potting Soil Mound
    bm_soil = bmesh.new()
    rings_soil = []
    soil_r = [0.000, 0.036, 0.072, 0.102, 0.122]
    soil_z = [0.265, 0.263, 0.258, 0.251, 0.244]
    segs_s = 22
    for r, z_b in zip(soil_r, soil_z):
        if r < 1e-5:
            rings_soil.append([bm_soil.verts.new((0.0, 0.0, z_b))])
        else:
            ring = []
            for s in range(segs_s):
                ang = (s / segs_s) * math.tau
                lumpy = 0.0055 * math.sin(ang * 4.0 + r * 26.0) + 0.0035 * math.cos(ang * 7.0 - r * 34.0)
                ring.append(bm_soil.verts.new((math.cos(ang) * r, math.sin(ang) * r, z_b + lumpy * (1.0 - r / 0.135))))
            rings_soil.append(ring)
    for ri in range(len(rings_soil) - 1):
        r0, r1 = rings_soil[ri], rings_soil[ri + 1]
        if len(r0) == 1:
            for s in range(segs_s):
                bm_soil.faces.new((r0[0], r1[s], r1[(s + 1) % segs_s]))
        else:
            for s in range(segs_s):
                sn = (s + 1) % segs_s
                bm_soil.faces.new((r0[s], r1[s], r1[sn], r0[sn]))
    parts.append(link_mesh_obj("Pot_Soil", bm_soil, mat=mats["soil"], smooth_angle=None))

    # 5. Scattered Organic Bark Chips & Low Textured Forest-Moss Tufts (clean equator seams!)
    bark_specs = [
        ((-0.052, -0.044, 0.256), (0.018, 0.011, 0.0045), 0.5),
        ((0.058, -0.028, 0.254),  (0.016, 0.010, 0.0045), -0.9),
        ((0.036, 0.054, 0.253),   (0.020, 0.012, 0.0045), 1.3),
        ((-0.048, 0.046, 0.254),  (0.015, 0.009, 0.0045), 0.2),
        ((0.008, -0.068, 0.252),  (0.017, 0.010, 0.0045), -0.4),
    ]
    for b_idx, (loc, sc, rz_ang) in enumerate(bark_specs):
        mtx = Matrix.Translation(loc) @ Matrix.Rotation(rz_ang, 4, "Z") @ Matrix.Rotation(0.16, 4, "X")
        parts.append(make_organic_pebble(
            f"Pot_Bark_{b_idx}", sc[0], sc[1], sc[2], segs=7, rings_n=3, seed=50 + b_idx,
            mat=mats["bark"], matrix=mtx, bump_amp=0.18
        ))

    moss_specs = [
        ((-0.044, -0.026, 0.256), (0.034, 0.024, 0.0075), 0.4),
        ((0.046, 0.020, 0.255),   (0.028, 0.021, 0.0068), -0.7),
    ]
    for m_idx, (loc, sc, rz_ang) in enumerate(moss_specs):
        mtx = Matrix.Translation(loc) @ Matrix.Rotation(rz_ang, 4, "Z")
        parts.append(make_organic_pebble(
            f"Pot_Moss_{m_idx}", sc[0], sc[1], sc[2], segs=10, rings_n=4, seed=90 + m_idx,
            mat=mats["moss"], matrix=mtx, bump_amp=0.22
        ))

    # 6. Hand-Cut Bamboo Support Stake with Raised Nodes (Z = 0.22 -> 0.56m)
    stake_profile = [
        (0.000, 0.220),
        (0.0095, 0.220),
        (0.0092, 0.318),
        (0.0110, 0.325),
        (0.0090, 0.332),
        (0.0088, 0.422),
        (0.0106, 0.429),
        (0.0086, 0.436),
        (0.0084, 0.520),
        (0.0100, 0.527),
        (0.0082, 0.534),
        (0.0078, 0.562),
        (0.0066, 0.568),
        (0.0038, 0.567),
        (0.0032, 0.556),
        (0.000, 0.556),
    ]
    stake_mtx = (
        Matrix.Translation((-0.022, 0.022, 0.0))
        @ Matrix.Rotation(math.radians(-3.0), 4, "X")
        @ Matrix.Rotation(math.radians(-2.5), 4, "Y")
    )
    parts.append(make_lathe(
        "Story_BambooStake", stake_profile, segments=12, mat=mats["bamboo"], smooth_angle=50.0, matrix=stake_mtx
    ))

    # 7. Natural Golden-Tan Jute Twine Lashings + Bow Tails
    twine_ties = [
        ("Story_TwineLower", Vector((-0.010, 0.014, 0.352)), 0.024, 0.017, 2.5),
        ("Story_TwineUpper", Vector((-0.014, 0.016, 0.450)), 0.022, 0.016, 2.2),
    ]
    for t_name, center, rx, ry, turns in twine_ties:
        pts = []
        steps = 24
        for i in range(steps):
            t = i / (steps - 1)
            ang = t * turns * math.tau
            x = center.x + math.cos(ang) * rx
            y = center.y + math.sin(ang) * ry
            z = center.z + (t - 0.5) * 0.016 + 0.002 * math.sin(ang * 2.0)
            pts.append(Vector((x, y, z)))
        tail_root = pts[-1]
        parts.append(make_tapered_tube(t_name, pts, radii=0.0028, ring_verts=6, mat=mats["twine"]))
        tail1 = sample_catmull_rom([
            tail_root,
            tail_root + Vector((-0.011, -0.013, -0.004)),
            tail_root + Vector((-0.019, -0.023, -0.022)),
            tail_root + Vector((-0.022, -0.026, -0.042)),
        ], samples_per_seg=3)
        tail2 = sample_catmull_rom([
            tail_root,
            tail_root + Vector((0.009, -0.015, -0.005)),
            tail_root + Vector((0.015, -0.025, -0.024)),
            tail_root + Vector((0.014, -0.029, -0.038)),
        ], samples_per_seg=3)
        parts.append(make_tapered_tube(f"{t_name}_TailA", tail1, radii=0.0024, ring_verts=5, mat=mats["twine"]))
        parts.append(make_tapered_tube(f"{t_name}_TailB", tail2, radii=0.0024, ring_verts=5, mat=mats["twine"]))

    return parts


def build_foliage_parts(mats):
    parts = []

    # 1. Central Stout Climbing Monstera Cane emerging from soil (Z = 0.23 -> 0.465m)
    cane_pts = sample_catmull_rom([
        (0.004,  0.004, 0.235),
        (0.001,  0.007, 0.298),
        (-0.005, 0.009, 0.365),
        (-0.008, 0.010, 0.425),
        (-0.006, 0.006, 0.470),
    ], samples_per_seg=3)
    cane_r = [0.0165 - 0.0068 * (i / (len(cane_pts) - 1)) for i in range(len(cane_pts))]
    parts.append(make_tapered_tube("Foliage_CentralCane", cane_pts, cane_r, ring_verts=10, mat=mats["petiole"]))

    # 2. Smoothly Curved Catmull-Rom Aerial Roots dipping softly into mossy soil
    aerial_ctrl = [
        [
            (-0.002, 0.005, 0.365),
            (0.026, -0.016, 0.358),
            (0.056, -0.034, 0.310),
            (0.068, -0.042, 0.248),
        ],
        [
            (-0.006, 0.012, 0.405),
            (-0.032, -0.010, 0.394),
            (-0.058, -0.028, 0.330),
            (-0.060, -0.034, 0.250),
        ],
        [
            (0.002, 0.012, 0.326),
            (0.030, 0.034, 0.318),
            (0.052, 0.048, 0.282),
            (0.058, 0.052, 0.248),
        ],
    ]
    for r_idx, ctrl in enumerate(aerial_ctrl):
        rpts = sample_catmull_rom(ctrl, samples_per_seg=4)
        rads = [0.0040 - 0.0012 * (i / (len(rpts) - 1)) for i in range(len(rpts))]
        parts.append(make_tapered_tube(f"Foliage_AerialRoot_{r_idx}", rpts, rads, ring_verts=6, mat=mats["aerial_root"]))

    # 3. 13 Lush Continuously-Staggered Golden-Spiral Monstera Leaves (ZERO celery-bundle stem gap!)
    # Every leaf smoothly climbs from Z=0.39m -> 0.42 -> 0.46 -> 0.50 -> 0.54 -> 0.58 -> 0.61 -> 0.64 ->
    # 0.68 -> 0.71 -> 0.75 -> 0.78m, fanning outward gracefully like a true fountain bouquet!
    #
    # Tuple fields:
    #   (tag, cane_z, radial_dist, leaf_z, yaw_deg, pitch_deg, roll_deg,
    #    length, width_ratio, left_slits, right_slits, inner_holes,
    #    arch_drop, cup_depth, twist_rad, tip_curl, mat_key, has_wear)
    leaf_specs = [
        # --- Continuous Cascading Spiral (Lower Skirt -> Mid Hero -> Upper Sculptural Dome!) ---
        (
            "S01_LowFrontLeft", 0.292, 0.098, 0.392, -142.0, 20.0, -10.0,
            0.162, 0.90, [(0.42, 1)], [(0.50, 2)], [],
            0.26, 0.13, -0.08, 0.08, "leaf_deep", True
        ),
        (
            "S02_LowFrontRight", 0.298, 0.102, 0.415, 130.0, 18.0, 11.0,
            0.166, 0.92, [(0.48, 2)], [(0.38, 1)], [],
            0.25, 0.13, 0.08, 0.08, "leaf_deep", False
        ),
        (
            "S03_LowBackRight", 0.308, 0.095, 0.440, 46.0, 16.0, -8.0,
            0.155, 0.88, [], [(0.46, 2)], [],
            0.24, 0.12, -0.06, 0.07, "leaf_deep", False
        ),
        (
            "S04_LowBackLeft", 0.315, 0.096, 0.468, -54.0, 15.0, 8.0,
            0.160, 0.89, [(0.46, 2)], [(0.38, 2)], [],
            0.24, 0.12, 0.06, 0.07, "leaf_deep", False
        ),
        (
            "S05_MidHeroFront", 0.348, 0.112, 0.505, 174.0, 14.0, -5.0,
            0.228, 0.94,
            [(0.26, 1), (0.48, 1), (0.68, 1)],
            [(0.32, 1), (0.54, 1), (0.74, 2)],
            [(-1, 0.38), (1, 0.44)],
            0.27, 0.14, 0.05, 0.09, "leaf_rich", False
        ),
        (
            "S06_MidHeroLeft", 0.360, 0.114, 0.542, -104.0, 12.0, -9.0,
            0.220, 0.93,
            [(0.25, 1), (0.48, 1), (0.70, 1)],
            [(0.33, 1), (0.56, 1), (0.76, 2)],
            [(-1, 0.37)],
            0.27, 0.14, 0.07, 0.08, "leaf_rich", False
        ),
        (
            "S07_MidHeroRight", 0.372, 0.116, 0.578, 98.0, 11.0, 8.0,
            0.224, 0.94,
            [(0.28, 1), (0.52, 1), (0.72, 2)],
            [(0.24, 1), (0.46, 1), (0.68, 1)],
            [(1, 0.36)],
            0.26, 0.14, -0.08, 0.09, "leaf_sunlit", True
        ),
        (
            "S08_UpperMidBackLeft", 0.385, 0.106, 0.608, -36.0, 10.0, 7.0,
            0.205, 0.91,
            [(0.28, 1), (0.52, 1), (0.72, 2)],
            [(0.34, 1), (0.58, 1)],
            [],
            0.25, 0.13, 0.06, 0.07, "leaf_rich", False
        ),
        (
            "S09_UpperMidFrontCenter", 0.402, 0.092, 0.635, -148.0, 8.0, -6.0,
            0.218, 0.93,
            [(0.26, 1), (0.48, 1), (0.68, 1)],
            [(0.32, 1), (0.54, 1), (0.74, 1)],
            [(-1, 0.37), (1, 0.44)],
            0.26, 0.14, -0.05, 0.08, "leaf_sunlit", False
        ),
        (
            "S10_UpperMidBackRight", 0.415, 0.104, 0.665, 34.0, 8.0, -6.0,
            0.208, 0.91,
            [(0.30, 1), (0.54, 1)],
            [(0.26, 1), (0.50, 1), (0.72, 2)],
            [],
            0.25, 0.13, -0.05, 0.07, "leaf_rich", False
        ),
        (
            "S11_CrownRight", 0.432, 0.092, 0.702, 138.0, 4.0, 8.0,
            0.220, 0.93,
            [(0.28, 1), (0.52, 1), (0.72, 2)],
            [(0.25, 1), (0.48, 1), (0.68, 1)],
            [(1, 0.38)],
            0.26, 0.14, 0.06, 0.08, "leaf_sunlit", False
        ),
        (
            "S12_CrownLeft", 0.445, 0.088, 0.735, -78.0, 2.0, -7.0,
            0.214, 0.92,
            [(0.27, 1), (0.50, 1), (0.70, 1)],
            [(0.32, 1), (0.55, 1)],
            [(-1, 0.38)],
            0.25, 0.13, -0.06, 0.08, "leaf_sunlit", False
        ),
        (
            "S13_CrownPeak", 0.460, 0.056, 0.772, 28.0, -4.0, 4.0,
            0.224, 0.94,
            [(0.25, 1), (0.47, 1), (0.68, 1)],
            [(0.30, 1), (0.52, 1), (0.72, 1)],
            [(-1, 0.36), (1, 0.42)],
            0.26, 0.14, 0.04, 0.08, "leaf_sunlit", False
        ),
    ]

    for idx, spec in enumerate(leaf_specs):
        (
            tag, cane_z, r_dist, leaf_z, yaw_deg, pitch_deg, roll_deg,
            length, w_ratio, l_slits, r_slits, holes,
            arch_drop, cup_depth, twist_rad, tip_curl, mat_key, has_wear
        ) = spec

        yaw_rad = math.radians(yaw_deg)
        dir_xy = Vector((math.sin(yaw_rad), math.cos(yaw_rad), 0.0)).normalized()

        # Fan petioles outward cleanly right from the cane (graceful sweeping botanical fountain arc!)
        p0 = Vector((-0.003, 0.006, cane_z)) + dir_xy * 0.008
        p_attach = Vector((0.0, 0.0, leaf_z)) + dir_xy * r_dist

        rot_z = Matrix.Rotation(math.radians(-yaw_deg), 4, "Z")
        rot_x = Matrix.Rotation(math.radians(-pitch_deg), 4, "X")
        rot_y = Matrix.Rotation(math.radians(roll_deg), 4, "Y")
        rot_leaf = rot_z @ rot_x @ rot_y

        leaf_fwd = (rot_leaf.to_3x3() @ Vector((0.0, 1.0, 0.0))).normalized()
        leaf_up = (rot_leaf.to_3x3() @ Vector((0.0, 0.0, 1.0))).normalized()

        p_end = p_attach + leaf_fwd * 0.016 - leaf_up * 0.003
        # Smooth continuous botanical arch (monotonic outward sweep -> zero zig-zag elbow under top leaves!)
        p_mid2 = p_attach - dir_xy * 0.022 - Vector((0.0, 0.0, 0.024))
        p_mid1 = p0.lerp(p_mid2, 0.50) + dir_xy * 0.012 + Vector((0.0, 0.0, 0.018))

        stem_pts = sample_catmull_rom([p0, p_mid1, p_mid2, p_attach - leaf_up * 0.004, p_end], samples_per_seg=3)

        base_r = 0.0076 if length >= 0.19 else 0.0064
        n_s = len(stem_pts)
        stem_rads = []
        for s_i in range(n_s):
            t = s_i / max(1, n_s - 1)
            r = base_r * (1.0 - 0.50 * t)
            if s_i == n_s - 2:
                r *= 1.10
            elif s_i == n_s - 1:
                r *= 0.65
            stem_rads.append(r)

        parts.append(make_tapered_tube(
            f"Petiole_{tag}", stem_pts, stem_rads, ring_verts=6, mat=mats["petiole"], groove_amp=0.12
        ))

        leaf_obj = build_monstera_leaf(
            name=f"Leaf_{tag}",
            length=length,
            width_ratio=w_ratio,
            left_slits=l_slits,
            right_slits=r_slits,
            inner_holes=holes,
            arch_drop=arch_drop,
            cup_depth=cup_depth,
            twist_rad=twist_rad,
            tip_curl=tip_curl,
            seed=300 + idx * 19,
            mat=mats[mat_key],
            has_wear_tip=has_wear,
        )
        leaf_obj.matrix_world = Matrix.Translation(p_attach) @ rot_leaf
        parts.append(leaf_obj)

    # 4. Story Detail: Prominent Freshly Unfurling Spring-Green Baby Scroll Shoot peeking front-right!
    baby_pts = sample_catmull_rom([
        (0.004, -0.002, 0.380),
        (0.036, -0.042, 0.468),
        (0.068, -0.074, 0.532),
    ], samples_per_seg=3)
    parts.append(make_tapered_tube(
        "Petiole_BabyShoot", baby_pts, [0.0054 - 0.0014 * (i / (len(baby_pts) - 1)) for i in range(len(baby_pts))],
        ring_verts=6, mat=mats["leaf_baby"]
    ))
    baby_scroll = build_unfurling_baby_leaf("Leaf_BabyShoot", height=0.118, radius=0.0155, mat=mats["leaf_baby"])
    baby_scroll.matrix_world = (
        Matrix.Translation(baby_pts[-1] - Vector((0.0, 0.0, 0.005)))
        @ Matrix.Rotation(math.radians(38.0), 4, "Z")
        @ Matrix.Rotation(math.radians(24.0), 4, "X")
        @ Matrix.Rotation(math.radians(-18.0), 4, "Y")
    )
    parts.append(baby_scroll)

    return parts


# ---------------------------------------------------------------------------
# Unified Build, Exact Normalization, Single-Atlas UV Pack, Bake & Clean Split!
# ---------------------------------------------------------------------------

def join_with_group(parts, name, group_name):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    obj.data.name = f"{name}Mesh"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vg = obj.vertex_groups.new(name=group_name)
    vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
    return obj


def normalize_and_merge_for_bake(pot_obj, foliage_obj):
    all_pts = [v.co.copy() for v in pot_obj.data.vertices] + [v.co.copy() for v in foliage_obj.data.vertices]
    min_z = min(p.z for p in all_pts)
    max_z = max(p.z for p in all_pts)
    min_x = min(p.x for p in all_pts)
    max_x = max(p.x for p in all_pts)
    min_y = min(p.y for p in all_pts)
    max_y = max(p.y for p in all_pts)

    print(
        f"[{ASSET_ID}] Raw bounds before norm: "
        f"X=[{min_x:.3f}, {max_x:.3f}] ({max_x-min_x:.3f}m), "
        f"Y=[{min_y:.3f}, {max_y:.3f}] ({max_y-min_y:.3f}m), "
        f"Z=[{min_z:.3f}, {max_z:.3f}] ({max_z-min_z:.3f}m)"
    )

    fol_xy_over = max(
        max(abs(v.co.x) for v in foliage_obj.data.vertices),
        max(abs(v.co.y) for v in foliage_obj.data.vertices),
    )
    if fol_xy_over > 0.245:
        xy_shrink = 0.245 / fol_xy_over
        for v in foliage_obj.data.vertices:
            v.co.x *= xy_shrink
            v.co.y *= xy_shrink
        foliage_obj.data.update()

    max_y_back = max(v.co.y for v in foliage_obj.data.vertices)
    if max_y_back > 0.238:
        compress_back = 0.238 / max_y_back
        for v in foliage_obj.data.vertices:
            if v.co.y > 0.0:
                v.co.y *= compress_back
        foliage_obj.data.update()

    for obj in (pot_obj, foliage_obj):
        for v in obj.data.vertices:
            v.co.z -= min_z
        obj.data.update()

    bpy.ops.object.select_all(action="DESELECT")
    pot_obj.select_set(True)
    foliage_obj.select_set(True)
    bpy.context.view_layer.objects.active = pot_obj
    bpy.ops.object.join()
    master = bpy.context.active_object
    master.name = "PlantMonstera_BakeMaster"
    master.data.name = "PlantMonstera_BakeMasterMesh"

    xs = [v.co.x for v in master.data.vertices]
    ys = [v.co.y for v in master.data.vertices]
    zs = [v.co.z for v in master.data.vertices]
    print(
        f"[{ASSET_ID}] Final world bounds: "
        f"X=[{min(xs):.4f}, {max(xs):.4f}] ({max(xs)-min(xs):.4f}m), "
        f"Y=[{min(ys):.4f}, {max(ys):.4f}] ({max(ys)-min(ys):.4f}m), "
        f"Z=[{min(zs):.4f}, {max(zs):.4f}] ({max(zs)-min(zs):.4f}m)"
    )

    bpy.ops.object.select_all(action="DESELECT")
    master.select_set(True)
    bpy.context.view_layer.objects.active = master
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.012)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.012)
    bpy.ops.object.mode_set(mode="OBJECT")
    return master


# ---------------------------------------------------------------------------
# Cycles OptiX 2x Supersampled PBR + AO Baking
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
    scene.render.bake.margin = 16
    scene.render.bake.use_clear = True
    return used_gpu


def bake_master_pbr_textures(master):
    scene = bpy.context.scene
    used_gpu = configure_cycles_optix(scene, samples=32)
    print(f"[{ASSET_ID}] Baking {BAKE_RES}x{BAKE_RES} -> {OUT_TEX_RES}x{OUT_TEX_RES} unified PBR/AO with Cycles GPU={used_gpu}...")

    def new_img(name, is_data=False):
        img = bpy.data.images.new(name, width=BAKE_RES, height=BAKE_RES, alpha=False, float_buffer=False)
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        return img

    img_albedo = new_img("monstera_albedo_raw", is_data=False)
    img_ao = new_img("monstera_ao", is_data=True)
    img_rough = new_img("monstera_rough", is_data=True)
    img_normal = new_img("monstera_normal", is_data=True)

    tex_nodes = []
    orig_links = []
    for mat in master.data.materials:
        if not mat:
            continue
        nt = mat.node_tree
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.name = "__BAKE_TARGET__"
        nt.nodes.active = tn
        tex_nodes.append((mat, tn))
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        orig_from = out.inputs["Surface"].links[0].from_socket
        orig_links.append((nt, out, bsdf, orig_from))

    def set_bake_target(img):
        for _, tn in tex_nodes:
            tn.image = img
        bpy.ops.object.select_all(action="DESELECT")
        master.select_set(True)
        bpy.context.view_layer.objects.active = master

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

    tmp_col = route_socket_to_emit("Base Color")
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_albedo)
    bpy.ops.object.bake(type="EMIT", margin=48, use_clear=True)
    restore_orig(tmp_col)

    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.light_settings.distance = 0.22
    set_bake_target(img_ao)
    bpy.ops.object.bake(type="AO", margin=48, use_clear=True)

    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_rough)
    bpy.ops.object.bake(type="ROUGHNESS", margin=48, use_clear=True)

    scene.cycles.samples = 16
    set_bake_target(img_normal)
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=48, use_clear=True)

    def img_to_np(img):
        arr = np.empty(BAKE_RES * BAKE_RES * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        return arr.reshape((BAKE_RES, BAKE_RES, 4))

    albedo_np = img_to_np(img_albedo)
    ao_np = img_to_np(img_ao)
    rough_np = img_to_np(img_rough)
    normal_np = img_to_np(img_normal)

    ao_s = np.clip(ao_np[:, :, 0:1], 0.0, 1.0)
    albedo_final = albedo_np.copy()
    albedo_final[:, :, 0:1] = np.clip(albedo_np[:, :, 0:1] * (0.62 + 0.38 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 1:2] = np.clip(albedo_np[:, :, 1:2] * (0.64 + 0.36 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 2:3] = np.clip(albedo_np[:, :, 2:3] * (0.55 + 0.45 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 3] = 1.0

    orm_np = np.ones((BAKE_RES, BAKE_RES, 4), dtype=np.float32)
    orm_np[:, :, 0] = np.clip(ao_s[:, :, 0], 0.0, 1.0)
    orm_np[:, :, 1] = np.clip(rough_np[:, :, 0], 0.32, 0.96)
    orm_np[:, :, 2] = 0.0
    orm_np[:, :, 3] = 1.0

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

    final_base = save_np_image("Monstera_BaseColor", albedo_out, os.path.join(TEX_DIR, "monstera_basecolor.png"), is_data=False)
    final_orm = save_np_image("Monstera_ORM", orm_out, os.path.join(TEX_DIR, "monstera_orm.png"), is_data=True)
    final_norm = save_np_image("Monstera_Normal", normal_out, os.path.join(TEX_DIR, "monstera_normal.png"), is_data=True)

    for tmp in (img_albedo, img_ao, img_rough, img_normal):
        bpy.data.images.remove(tmp, do_unlink=True)

    return final_base, final_orm, final_norm


def assign_material_and_split_sway_pair(master, img_base, img_orm, img_norm):
    mat = bpy.data.materials.new("Mat_PlantMonstera_Baked")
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
    bsdf.inputs["Metallic"].default_value = 0.0

    gltf_ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    gltf_ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gltf_node = nt.nodes.new("ShaderNodeGroup")
    gltf_node.node_tree = gltf_ng
    nt.links.new(sep.outputs["Red"], gltf_node.inputs["Occlusion"])

    tex_norm = nt.nodes.new("ShaderNodeTexImage")
    tex_norm.image = img_norm
    norm_map = nt.nodes.new("ShaderNodeNormalMap")
    norm_map.inputs["Strength"].default_value = 0.65
    nt.links.new(tex_norm.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    for col_attr in list(master.data.color_attributes):
        master.data.color_attributes.remove(col_attr)
    master.data.materials.clear()
    master.data.materials.append(mat)
    for m in list(bpy.data.materials):
        if m != mat and m.users == 0:
            bpy.data.materials.remove(m)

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
    foliage_obj = next(o for o in bpy.context.selected_objects if o != pot_obj)

    pot_obj.name = "MonsteraPot"
    pot_obj.data.name = "MonsteraPotMesh"
    foliage_obj.name = "MonsteraFoliage"
    foliage_obj.data.name = "MonsteraFoliageMesh"

    pot_obj.vertex_groups.clear()
    foliage_obj.vertex_groups.clear()

    sway_pivot_z = 0.258
    for v in foliage_obj.data.vertices:
        v.co.z -= sway_pivot_z
    foliage_obj.location = Vector((0.0, 0.0, sway_pivot_z))
    foliage_obj.data.update()

    return pot_obj, foliage_obj, mat


def export_draco_glb(pot_obj, foliage_obj, quality=72):
    bpy.ops.object.select_all(action="DESELECT")
    pot_obj.select_set(True)
    foliage_obj.select_set(True)
    bpy.context.view_layer.objects.active = pot_obj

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


def render_four_studio_views():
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

    world = bpy.data.worlds.new("StudioWorld")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.84, 0.78, 0.69, 1.0)
    bg.inputs["Strength"].default_value = 0.68
    scene.world = world

    bpy.ops.mesh.primitive_plane_add(size=10.0, location=(0.0, 0.0, -0.0005))
    floor = bpy.context.active_object
    floor.name = "StudioFloor"
    fmat = bpy.data.materials.new("Mat_StudioFloor")
    fmat.use_nodes = True
    fbsdf = next(n for n in fmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    fbsdf.inputs["Base Color"].default_value = (0.77, 0.70, 0.60, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.86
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
    studio_objs.append(add_area("KeyLight", (-1.35, -1.55, 1.85), (0.0, 0.0, 0.42), 130.0, 1.25, (1.0, 0.93, 0.80)))
    studio_objs.append(add_area("FillLight", (1.65, -1.10, 1.20), (0.0, 0.0, 0.42), 54.0, 1.45, (0.88, 0.95, 1.0)))
    studio_objs.append(add_area("RimLight", (0.50, 1.75, 1.48), (0.0, 0.0, 0.48), 78.0, 1.05, (1.0, 0.89, 0.72)))

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_obj = bpy.data.objects.new("StudioCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    studio_objs.append(cam_obj)

    views = [
        ("01_front_three_quarter.png", (0.98, -1.18, 0.82), (0.0, 0.0, 0.40), 54.0),
        ("02_back_three_quarter.png",  (-0.96, 1.18, 0.80), (0.0, 0.0, 0.40), 54.0),
        ("03_side_profile.png",        (1.42, -0.08, 0.48), (0.0, 0.0, 0.41), 58.0),
        ("04_closeup_pot_stake_leaves.png", (0.42, -0.74, 0.42), (0.0, 0.0, 0.30), 54.0),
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
        print(f"[{ASSET_ID}] Rendered {out_path}")

    for obj in studio_objs:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.worlds.remove(world, do_unlink=True)
    return rendered


# ---------------------------------------------------------------------------
# Main Pipeline Execution
# ---------------------------------------------------------------------------

def main():
    clear_scene()
    mats = build_source_materials()

    pot_parts = build_pot_parts(mats)
    foliage_parts = build_foliage_parts(mats)

    pot_pre = join_with_group(pot_parts, "MonsteraPot_Pre", "GRP_POT")
    foliage_pre = join_with_group(foliage_parts, "MonsteraFoliage_Pre", "GRP_FOLIAGE")

    master = normalize_and_merge_for_bake(pot_pre, foliage_pre)

    img_base, img_orm, img_norm = bake_master_pbr_textures(master)
    pot_obj, foliage_obj, _ = assign_material_and_split_sway_pair(master, img_base, img_orm, img_norm)

    pot_tris = sum(len(p.vertices) - 2 for p in pot_obj.data.polygons)
    fol_tris = sum(len(p.vertices) - 2 for p in foliage_obj.data.polygons)
    total_tris = pot_tris + fol_tris
    print(f"[{ASSET_ID}] Triangles: pot={pot_tris}, foliage={fol_tris}, total={total_tris}")

    glb_bytes = 0
    used_q = 74
    for q in (74, 68, 62, 56, 50, 44):
        export_draco_glb(pot_obj, foliage_obj, quality=q)
        glb_bytes = os.path.getsize(GLB_PATH)
        used_q = q
        print(f"[{ASSET_ID}] Exported GLB (WebP q={q}): {glb_bytes} bytes ({glb_bytes / 1024:.1f} KB)")
        if glb_bytes < 100 * 1024:
            break

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[{ASSET_ID}] Saved {BLEND_PATH}")

    render_four_studio_views()
    print(
        f"[{ASSET_ID}] DONE | tris={total_tris} (pot={pot_tris}, foliage={fol_tris}) | "
        f"glb={glb_bytes} B ({glb_bytes / 1024:.1f} KB, q={used_q})"
    )


if __name__ == "__main__":
    main()
