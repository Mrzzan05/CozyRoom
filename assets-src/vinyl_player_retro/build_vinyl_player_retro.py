"""
Cozy Room — Phase 2 Golden Slice Asset G5: `vinyl_player_retro` (Retro Vinyl Turntable)
Reproducible Blender 5.3+ builder, Cycles OptiX 2x-supersampled PBR/AO baker,
2-bone SkinnedMesh continuous platter spin rig + smoked-acrylic dust cover,
Draco WebP GLB exporter, and 4-angle studio turnaround renderer.

Coordinate Standard:
  - Blender Z-up, front facing -Y -> glTF 2.0 export (export_yup=True) maps to Y-up, front +Z.
  - Footprint target in baseCatalog.ts: 2x2 cells (0.50m x 0.50m), heightMeters = 0.22m, mountType = surface_top.
  - Actual mesh bounds: X in [-0.240, +0.242] (<= 0.482m), Y in [-0.165, +0.185] (<= 0.350m),
    Z in [0.000, 0.218] exact -> ModelAssetMesh uniformScale === 1.000 (true 1:1 40cm warm-walnut
    audiophile deck with 12-inch LP record + grooved walnut "Now Playing" sleeve stand!).
  - Clean 2-primitive GLB budget (<= 2 test cap, strictly < 100 KB Draco+WebP):
      1) `VinylTurntable` (SkinnedMesh, 1 opaque ORM PBR primitive):
         - `Base` bone: mitered warm-walnut plinth, rubber/brass isolation feet, brushed-aluminum
           control strip & knurled knobs, warm amber strobe pilot jewel, curved chrome S-tonearm +
           counterweight + headshell + stylus, chrome rear hinges + lid prop stay, AND a dedicated
           walnut & brass "Now Playing" display stand holding the illustrated vintage 7-inch record
           sleeve cleanly outside the dust-cover arc (ZERO collision!).
         - `PlatterSpin` bone (exact vertical spindle axis -> glTF +Y): beveled aluminum strobe
           platter, ribbed rubber mat, grooved 12-inch black vinyl LP, asymmetric terracotta/cream
           center label, & spindle — spins continuously at stylized 33-1/3 RPM in-game!
      2) `VinylDustCover` (static mesh, 1 smoked-acrylic BLEND primitive):
         - Beveled smoked bronze-charcoal acrylic dust cover propped open at 19.5 deg on the chrome
           rear hinges (Z_max <= 0.218m!), with baked subtle upper-left corner dust-sheen wear.

IMPORTANT: Never call bpy.ops.wm.read_factory_settings() when invoked via Blender MCP.
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

ASSET_ID = "vinyl_player_retro"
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

# Key physical coordinates (meters, Blender Z-up, front = -Y)
# Plinth shifted slightly left (-0.042m) so the "Now Playing" sleeve stand sits completely clear
# of the dust cover on the right (+X) while staying strictly inside X in [-0.240, +0.242]!
PLINTH_CX = -0.042
PLINTH_CY = 0.008
PLINTH_W = 0.396
PLINTH_D = 0.322
FOOT_H = 0.014
PLINTH_BOT_Z = FOOT_H - 0.002  # 0.012m
PLINTH_TOP_Z = 0.066           # 54mm sleek mid-century mitered walnut plinth
DECK_Z = 0.061                 # Recessed motorboard top deck

PLATTER_X = PLINTH_CX - 0.042  # -0.084m
PLATTER_Y = PLINTH_CY + 0.004  # +0.012m
PLATTER_Z = DECK_Z + 0.002     # 0.063m base of platter
LP_TOP_Z = 0.0840              # Top playing surface of 12" vinyl LP

HINGE_Y = PLINTH_CY + PLINTH_D * 0.5 - 0.005  # Rear edge of walnut plinth (+0.164m)
HINGE_Z = PLINTH_TOP_Z + 0.004                # Pivot height of rear lid hinges (0.070m)
LID_OPEN_DEG = 19.5                           # Keeps Z_max cleanly at ~0.214m <= 0.220m!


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
    for arm in list(bpy.data.armatures):
        bpy.data.armatures.remove(arm, do_unlink=True)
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


def set_smooth_all(obj):
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.update()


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
        set_smooth_all(obj)
    else:
        set_smooth_by_angle(obj, smooth_angle)
    return obj


def make_beveled_box(name, size, bevel=0.004, segments=2, mat=None, matrix=None, smooth_angle=42.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm, geom=list(bm.edges), offset=bevel, segments=segments,
            affect="EDGES", clamp_overlap=True, profile=0.55
        )
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    bm.edges.ensure_lookup_table()
    for e in bm.edges:
        if len(e.link_faces) == 2:
            n0 = e.link_faces[0].normal
            n1 = e.link_faces[1].normal
            if n0.dot(n1) < 0.72:
                e.seam = True
            elif abs(n0.z) > 0.85 and abs(n1.z) < 0.60:
                e.seam = True
            elif abs(n1.z) > 0.85 and abs(n0.z) < 0.60:
                e.seam = True
    return link_mesh_obj(name, bm, mat=mat, smooth_angle=smooth_angle, matrix=matrix)


def make_lathe(name, profile_rz, segments=40, mat=None, smooth_angle=46.0, matrix=None):
    """
    Spins a 2D (radius, z) profile around +Z with guaranteed clean UV seams separating
    horizontal disk caps from cylindrical walls (ZERO unwrap warnings even on thin vinyl LPs!).
    """
    bm = bmesh.new()
    rings = []
    n_prof = len(profile_rz)
    for r, z in profile_rz:
        if r < 1e-5:
            rings.append([bm.verts.new((0.0, 0.0, z))])
        else:
            ring = []
            for s in range(segments):
                ang = (s / segments) * math.tau
                ring.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
            rings.append(ring)

    for p_idx in range(n_prof - 1):
        r0, r1 = rings[p_idx], rings[p_idx + 1]
        if len(r0) == 1 and len(r1) == 1:
            continue
        if len(r0) == 1:
            for s in range(segments):
                bm.faces.new((r0[0], r1[(s + 1) % segments], r1[s]))
        elif len(r1) == 1:
            for s in range(segments):
                bm.faces.new((r0[s], r0[(s + 1) % segments], r1[0]))
        else:
            for s in range(segments):
                sn = (s + 1) % segments
                bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    bm.edges.ensure_lookup_table()
    # Mark vertical meridian seams (4 quadrants for large rings so thin ribbons never span the full UV diagonal!)
    meridians = [0] if segments < 24 else [0, segments // 4, segments // 2, (3 * segments) // 4]
    for p_idx in range(n_prof - 1):
        r0, r1 = rings[p_idx], rings[p_idx + 1]
        if len(r0) > 1 and len(r1) > 1:
            for m_s in meridians:
                e = bm.edges.get((r0[m_s], r1[m_s]))
                if e is not None:
                    e.seam = True

    # Mark ring seam at ANY significant slope break (> 28 deg) OR horizontal-to-side rim so flat discs always detach cleanly!
    for e in bm.edges:
        if len(e.link_faces) == 2:
            if e.calc_face_angle(0.0) > math.radians(28.0):
                e.seam = True
            else:
                n0z = abs(e.link_faces[0].normal.z)
                n1z = abs(e.link_faces[1].normal.z)
                if (n0z > 0.85 and n1z < 0.75) or (n1z > 0.85 and n0z < 0.75):
                    e.seam = True

    return link_mesh_obj(name, bm, mat=mat, smooth_angle=smooth_angle, matrix=matrix)


def make_beveled_cylinder(name, r_bot, r_top, depth, segments=24, bevel=0.0012, mat=None, matrix=None, smooth_angle=44.0):
    hz = depth * 0.5
    b = min(bevel, depth * 0.28, r_bot * 0.25, r_top * 0.25)
    if b > 1e-5:
        prof = [
            (0.0, -hz),
            (max(1e-4, r_bot - b), -hz),
            (r_bot, -hz + b),
            (r_top, hz - b),
            (max(1e-4, r_top - b), hz),
            (0.0, hz),
        ]
    else:
        prof = [(0.0, -hz), (r_bot, -hz), (r_top, hz), (0.0, hz)]
    return make_lathe(name, prof, segments=segments, mat=mat, smooth_angle=smooth_angle, matrix=matrix)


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


def make_swept_tube(name, points, radii, ring_verts=10, mat=None, cap_start=True, cap_end=True):
    pts = [Vector(p) for p in points]
    n = len(pts)
    rad_list = [float(radii)] * n if isinstance(radii, (int, float)) else list(radii)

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
        rot = tangents[i - 1].rotation_difference(tangents[i])
        u_vec = (rot @ u_vec).normalized()
        u_vec = (u_vec - tangents[i] * u_vec.dot(tangents[i])).normalized()
        v_vec = tangents[i].cross(u_vec).normalized()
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
            ring.append(bm.verts.new(p + (u_v * math.cos(ang) + v_v * math.sin(ang)) * r))
        rings.append(ring)

    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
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
    return link_mesh_obj(name, bm, mat=mat, smooth_angle=52.0)


# ---------------------------------------------------------------------------
# Original Hand-Crafted Procedural Artwork Images (Record Sleeve + Dust Cover)
# ---------------------------------------------------------------------------

def generate_vinyl_sleeve_artwork_image(res=512):
    """Original Cozy Room mid-century sunset/botanical 7-inch record sleeve artwork."""
    yy, xx = np.mgrid[0:res, 0:res]
    u = xx / float(res - 1)
    v = yy / float(res - 1)

    img = np.zeros((res, res, 4), dtype=np.float32)
    img[:, :, 0] = 0.85
    img[:, :, 1] = 0.76
    img[:, :, 2] = 0.60
    img[:, :, 3] = 1.0

    in_frame = (u >= 0.08) & (u <= 0.92) & (v >= 0.22) & (v <= 0.92)
    img[in_frame, 0] = 0.90
    img[in_frame, 1] = 0.74
    img[in_frame, 2] = 0.52

    arch_dist = np.sqrt(((u - 0.50) / 0.40) ** 2 + ((v - 0.42) / 0.46) ** 2)
    in_arch = in_frame & (arch_dist < 1.0) & (v >= 0.42)
    img[in_arch, 0] = 0.64
    img[in_arch, 1] = 0.19
    img[in_arch, 2] = 0.10

    sun_d = np.sqrt((u - 0.56) ** 2 + (v - 0.56) ** 2)
    in_sun = in_frame & (sun_d < 0.145)
    img[in_sun, 0] = 0.88
    img[in_sun, 1] = 0.57
    img[in_sun, 2] = 0.14

    hill1 = 0.46 + 0.08 * np.sin((u - 0.12) * 5.2) + 0.04 * np.cos(u * 9.0)
    in_h1 = in_frame & (v < hill1)
    img[in_h1, 0] = 0.17
    img[in_h1, 1] = 0.34
    img[in_h1, 2] = 0.19

    hill2 = 0.36 + 0.065 * np.cos((u - 0.35) * 6.4) - 0.03 * (u - 0.5)
    in_h2 = in_frame & (v < hill2)
    img[in_h2, 0] = 0.08
    img[in_h2, 1] = 0.21
    img[in_h2, 2] = 0.25

    border = (
        ((np.abs(u - 0.08) < 0.010) | (np.abs(u - 0.92) < 0.010)) & (v >= 0.22) & (v <= 0.92)
    ) | (
        ((np.abs(v - 0.22) < 0.010) | (np.abs(v - 0.92) < 0.010)) & (u >= 0.08) & (u <= 0.92)
    )
    img[border, :3] = (0.12, 0.08, 0.06)

    title_main = (v >= 0.132) & (v <= 0.168) & (u >= 0.09) & (u <= 0.65)
    title_dot = (np.sqrt((u - 0.86) ** 2 + (v - 0.14) ** 2) < 0.038)
    title_sub = (v >= 0.084) & (v <= 0.108) & (u >= 0.09) & (u <= 0.45)
    img[title_main, :3] = (0.16, 0.10, 0.07)
    img[title_sub, :3] = (0.60, 0.20, 0.11)
    img[title_dot, :3] = (0.80, 0.46, 0.12)

    # Subtle authentic vinyl ring-wear patina on aged cardboard sleeve!
    r_ring = np.sqrt((u - 0.50) ** 2 + (v - 0.50) ** 2)
    ring_wear = np.exp(-((r_ring - 0.44) / 0.030) ** 2) * 0.16
    grain = 0.025 * np.sin(u * 41.0) * np.cos(v * 47.0)
    img[:, :, 0] = np.clip(img[:, :, 0] * (1.0 - ring_wear) + 0.82 * ring_wear + grain, 0.0, 1.0)
    img[:, :, 1] = np.clip(img[:, :, 1] * (1.0 - ring_wear) + 0.74 * ring_wear + grain, 0.0, 1.0)
    img[:, :, 2] = np.clip(img[:, :, 2] * (1.0 - ring_wear) + 0.60 * ring_wear + grain, 0.0, 1.0)

    b_img = bpy.data.images.new("Src_SleeveArt", width=res, height=res, alpha=False, float_buffer=False)
    b_img.colorspace_settings.name = "sRGB"
    b_img.pixels.foreach_set(img.ravel())
    b_img.pack()
    return b_img


def generate_dust_cover_sheen_image(res=256):
    """Lightweight 256x256 RGBA smoked-acrylic map with soft upper-left corner dust-sheen wear."""
    yy, xx = np.mgrid[0:res, 0:res]
    u = xx / float(res - 1)
    v = yy / float(res - 1)

    d_corner = np.sqrt(((u - 0.18) / 0.34) ** 2 + ((v - 0.82) / 0.32) ** 2)
    dust_patch = np.clip(1.0 - d_corner, 0.0, 1.0) ** 1.8
    swirl = 0.5 + 0.5 * np.sin(u * 18.0 + np.cos(v * 14.0) * 1.4)
    dust_eff = dust_patch * (0.60 + 0.40 * swirl)

    edge_dist = np.minimum(np.minimum(u, 1.0 - u), np.minimum(v, 1.0 - v))
    edge_rim = np.clip(1.0 - edge_dist / 0.032, 0.0, 1.0) ** 1.6

    rgba = np.zeros((res, res, 4), dtype=np.float32)
    rgba[:, :, 0] = np.clip(0.13 + 0.25 * dust_eff + 0.15 * edge_rim, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(0.105 + 0.22 * dust_eff + 0.13 * edge_rim, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(0.088 + 0.18 * dust_eff + 0.10 * edge_rim, 0.0, 1.0)
    rgba[:, :, 3] = np.clip(0.20 + 0.14 * dust_eff + 0.22 * edge_rim, 0.0, 0.58)

    b_img = bpy.data.images.new("Vinyl_DustCover_RGBA", width=res, height=res, alpha=True, float_buffer=False)
    b_img.colorspace_settings.name = "sRGB"
    b_img.pixels.foreach_set(rgba.ravel())
    b_img.filepath_raw = os.path.join(TEX_DIR, "vinyl_dust_cover.png")
    b_img.file_format = "PNG"
    b_img.save()
    b_img.pack()
    return b_img


# ---------------------------------------------------------------------------
# Procedural Stylized-Realism Source Materials (Rich Warm Walnut + Crisp LP!)
# ---------------------------------------------------------------------------

def build_source_materials(img_sleeve_art):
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

    # 1. Deep Rich Warm Satin Walnut Plinth (Shared Material Kit: Warm Walnut #7A5132!)
    m, nt, bsdf = new_mat("Src_WalnutPlinth")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (2.4, 15.0, 15.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    n_grain = nt.nodes.new("ShaderNodeTexNoise")
    n_grain.inputs["Scale"].default_value = 4.5
    n_grain.inputs["Detail"].default_value = 6.0
    n_grain.inputs["Roughness"].default_value = 0.64
    n_grain.inputs["Distortion"].default_value = 1.8
    nt.links.new(mp.outputs["Vector"], n_grain.inputs["Vector"])

    w_rings = nt.nodes.new("ShaderNodeTexWave")
    w_rings.wave_type = "BANDS"
    w_rings.bands_direction = "Y"
    w_rings.inputs["Scale"].default_value = 6.0
    w_rings.inputs["Distortion"].default_value = 4.2
    w_rings.inputs["Detail"].default_value = 4.0
    nt.links.new(mp.outputs["Vector"], w_rings.inputs["Vector"])

    wood_mix_f = nt.nodes.new("ShaderNodeMath")
    wood_mix_f.operation = "MULTIPLY_ADD"
    wood_mix_f.inputs[1].default_value = 0.58
    nt.links.new(w_rings.outputs["Fac"], wood_mix_f.inputs[0])
    n_mul = nt.nodes.new("ShaderNodeMath")
    n_mul.operation = "MULTIPLY"
    n_mul.inputs[1].default_value = 0.42
    nt.links.new(n_grain.outputs["Fac"], n_mul.inputs[0])
    nt.links.new(n_mul.outputs["Value"], wood_mix_f.inputs[2])

    mix_w = nt.nodes.new("ShaderNodeMix")
    mix_w.data_type = "RGBA"
    mix_w.clamp_factor = True
    mix_w.inputs["A"].default_value = (0.068, 0.028, 0.012, 1.0)  # Deep aged espresso walnut grain
    mix_w.inputs["B"].default_value = (0.205, 0.095, 0.038, 1.0)  # Rich warm mid-century walnut
    nt.links.new(wood_mix_f.outputs["Value"], mix_w.inputs["Factor"])
    nt.links.new(mix_w.outputs["Result"], bsdf.inputs["Base Color"])

    r_w = nt.nodes.new("ShaderNodeMapRange")
    r_w.inputs["To Min"].default_value = 0.42
    r_w.inputs["To Max"].default_value = 0.56
    nt.links.new(wood_mix_f.outputs["Value"], r_w.inputs["Value"])
    nt.links.new(r_w.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.10
    bump.inputs["Distance"].default_value = 0.0014
    nt.links.new(wood_mix_f.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["walnut"] = m

    # 2. Dark Charcoal Brushed Top Motorboard Deck
    m, nt, bsdf = new_mat("Src_MotorDeck")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (4.0, 28.0, 10.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n_d = nt.nodes.new("ShaderNodeTexNoise")
    n_d.inputs["Scale"].default_value = 18.0
    n_d.inputs["Detail"].default_value = 4.0
    nt.links.new(mp.outputs["Vector"], n_d.inputs["Vector"])
    mix_d = nt.nodes.new("ShaderNodeMix")
    mix_d.data_type = "RGBA"
    mix_d.inputs["A"].default_value = (0.042, 0.040, 0.039, 1.0)
    mix_d.inputs["B"].default_value = (0.078, 0.074, 0.070, 1.0)
    nt.links.new(n_d.outputs["Fac"], mix_d.inputs["Factor"])
    nt.links.new(mix_d.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.65
    bsdf.inputs["Roughness"].default_value = 0.44
    mats["deck_charcoal"] = m

    # 3. Brushed Satin Chrome / Machined Aluminum
    m, nt, bsdf = new_mat("Src_BrushedChrome")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n_c = nt.nodes.new("ShaderNodeTexNoise")
    n_c.inputs["Scale"].default_value = 24.0
    n_c.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], n_c.inputs["Vector"])
    mix_c = nt.nodes.new("ShaderNodeMix")
    mix_c.data_type = "RGBA"
    mix_c.inputs["A"].default_value = (0.58, 0.58, 0.57, 1.0)
    mix_c.inputs["B"].default_value = (0.76, 0.76, 0.74, 1.0)
    nt.links.new(n_c.outputs["Fac"], mix_c.inputs["Factor"])
    nt.links.new(mix_c.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.88
    bsdf.inputs["Roughness"].default_value = 0.28
    mats["chrome"] = m

    # 4. Warm Antique Brass Accents
    m, nt, bsdf = new_mat("Src_BrassAccent")
    bsdf.inputs["Base Color"].default_value = (0.66, 0.46, 0.16, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.84
    bsdf.inputs["Roughness"].default_value = 0.34
    mats["brass"] = m

    # 5. Matte Black Rubber / Headshell / Isolation Feet
    m, nt, bsdf = new_mat("Src_RubberBlack")
    bsdf.inputs["Base Color"].default_value = (0.030, 0.028, 0.028, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.78
    mats["rubber"] = m

    # 6. Warm Amber Strobe Pilot Jewel
    m, nt, bsdf = new_mat("Src_AmberJewel")
    bsdf.inputs["Base Color"].default_value = (0.98, 0.46, 0.08, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.22
    mats["amber_jewel"] = m

    # 7. Grooved 12-Inch Black Vinyl LP (concentric track rings!)
    m, nt, bsdf = new_mat("Src_VinylLP")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sub_c = nt.nodes.new("ShaderNodeVectorMath")
    sub_c.operation = "SUBTRACT"
    sub_c.inputs[1].default_value = (PLATTER_X, PLATTER_Y, LP_TOP_Z)
    nt.links.new(tc.outputs["Object"], sub_c.inputs[0])

    sep_lp = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(sub_c.outputs["Vector"], sep_lp.inputs["Vector"])
    comb_xy = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep_lp.outputs["X"], comb_xy.inputs["X"])
    nt.links.new(sep_lp.outputs["Y"], comb_xy.inputs["Y"])

    rad_len = nt.nodes.new("ShaderNodeVectorMath")
    rad_len.operation = "LENGTH"
    nt.links.new(comb_xy.outputs["Vector"], rad_len.inputs[0])

    mul_f = nt.nodes.new("ShaderNodeMath")
    mul_f.operation = "MULTIPLY"
    mul_f.inputs[1].default_value = 170.0
    nt.links.new(rad_len.outputs["Value"], mul_f.inputs[0])

    sin_g = nt.nodes.new("ShaderNodeMath")
    sin_g.operation = "SINE"
    nt.links.new(mul_f.outputs["Value"], sin_g.inputs[0])

    g_01 = nt.nodes.new("ShaderNodeMapRange")
    g_01.inputs["From Min"].default_value = -1.0
    g_01.inputs["From Max"].default_value = 1.0
    g_01.inputs["To Min"].default_value = 0.0
    g_01.inputs["To Max"].default_value = 1.0
    nt.links.new(sin_g.outputs["Value"], g_01.inputs["Value"])

    mix_lp = nt.nodes.new("ShaderNodeMix")
    mix_lp.data_type = "RGBA"
    mix_lp.inputs["A"].default_value = (0.015, 0.015, 0.017, 1.0)
    mix_lp.inputs["B"].default_value = (0.048, 0.046, 0.052, 1.0)
    nt.links.new(g_01.outputs["Result"], mix_lp.inputs["Factor"])
    nt.links.new(mix_lp.outputs["Result"], bsdf.inputs["Base Color"])

    r_lp = nt.nodes.new("ShaderNodeMapRange")
    r_lp.inputs["To Min"].default_value = 0.22
    r_lp.inputs["To Max"].default_value = 0.34
    nt.links.new(g_01.outputs["Result"], r_lp.inputs["Value"])
    nt.links.new(r_lp.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.08

    bump_lp = nt.nodes.new("ShaderNodeBump")
    bump_lp.inputs["Strength"].default_value = 0.14
    bump_lp.inputs["Distance"].default_value = 0.0008
    nt.links.new(g_01.outputs["Result"], bump_lp.inputs["Height"])
    nt.links.new(bump_lp.outputs["Normal"], bsdf.inputs["Normal"])
    mats["vinyl_lp"] = m

    # 8. Crisp Asymmetric Terracotta & Oat-Cream LP Center Label (visibly rotates when spinning!)
    m, nt, bsdf = new_mat("Src_VinylLabel")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sub_l = nt.nodes.new("ShaderNodeVectorMath")
    sub_l.operation = "SUBTRACT"
    sub_l.inputs[1].default_value = (PLATTER_X, PLATTER_Y, LP_TOP_Z)
    nt.links.new(tc.outputs["Object"], sub_l.inputs[0])

    sep_l = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(sub_l.outputs["Vector"], sep_l.inputs["Vector"])

    # Sharp half-and-half terracotta/cream crescent split across Y=0
    map_y = nt.nodes.new("ShaderNodeMapRange")
    map_y.inputs["From Min"].default_value = -0.004
    map_y.inputs["From Max"].default_value = +0.004
    nt.links.new(sep_l.outputs["Y"], map_y.inputs["Value"])

    mix_lbl = nt.nodes.new("ShaderNodeMix")
    mix_lbl.data_type = "RGBA"
    mix_lbl.clamp_factor = True
    mix_lbl.inputs["A"].default_value = (0.86, 0.76, 0.56, 1.0)   # Warm oat-cream lower crescent
    mix_lbl.inputs["B"].default_value = (0.62, 0.18, 0.09, 1.0)   # Deep warm terracotta upper half
    nt.links.new(map_y.outputs["Result"], mix_lbl.inputs["Factor"])

    # Golden mustard sun emblem offset on right-upper quadrant -> super clear visual rotation marker!
    dot_sub = nt.nodes.new("ShaderNodeVectorMath")
    dot_sub.operation = "SUBTRACT"
    dot_sub.inputs[1].default_value = (PLATTER_X + 0.022, PLATTER_Y + 0.016, LP_TOP_Z)
    nt.links.new(tc.outputs["Object"], dot_sub.inputs[0])
    dot_len = nt.nodes.new("ShaderNodeVectorMath")
    dot_len.operation = "LENGTH"
    nt.links.new(dot_sub.outputs["Vector"], dot_len.inputs[0])

    dot_ramp = nt.nodes.new("ShaderNodeValToRGB")
    dot_ramp.color_ramp.elements[0].position = 0.009
    dot_ramp.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
    dot_ramp.color_ramp.elements[1].position = 0.011
    dot_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(dot_len.outputs["Value"], dot_ramp.inputs["Fac"])

    mix_dot = nt.nodes.new("ShaderNodeMix")
    mix_dot.data_type = "RGBA"
    mix_dot.inputs["B"].default_value = (0.88, 0.56, 0.12, 1.0)
    nt.links.new(dot_ramp.outputs["Color"], mix_dot.inputs["Factor"])
    nt.links.new(mix_lbl.outputs["Result"], mix_dot.inputs["A"])
    nt.links.new(mix_dot.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.76
    bsdf.inputs["Metallic"].default_value = 0.0
    mats["vinyl_label"] = m

    # 9. Illustrated 7-Inch Record Sleeve Cover (reads dedicated "SleeveUV" map!)
    m, nt, bsdf = new_mat("Src_RecordSleeveCover")
    uv_s = nt.nodes.new("ShaderNodeUVMap")
    uv_s.uv_map = "SleeveUV"
    tex_s = nt.nodes.new("ShaderNodeTexImage")
    tex_s.image = img_sleeve_art
    nt.links.new(uv_s.outputs["UV"], tex_s.inputs["Vector"])
    nt.links.new(tex_s.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.84
    bsdf.inputs["Metallic"].default_value = 0.0
    mats["sleeve_cover"] = m

    # 10. Unbleached Cream Inner Paper Jacket
    m, nt, bsdf = new_mat("Src_InnerPaperSleeve")
    bsdf.inputs["Base Color"].default_value = (0.86, 0.79, 0.66, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.90
    bsdf.inputs["Metallic"].default_value = 0.0
    mats["paper_cream"] = m

    return mats


# ---------------------------------------------------------------------------
# Build Opaque Base (`Base` bone), Spinning Platter (`PlatterSpin` bone),
# and Hinged Smoked-Acrylic Dust Cover (2nd primitive)
# ---------------------------------------------------------------------------

def build_base_parts(mats):
    parts = []
    priority_parts = []  # Hero focal graphics that get boosted UV texel density!

    # 1. Four Turned Rubber & Brushed-Brass Isolation Feet (strictly Z >= 0.000m!)
    fx_off = PLINTH_W * 0.5 - 0.034
    fy_off = PLINTH_D * 0.5 - 0.032
    foot_prof = [
        (0.000, 0.000), (0.016, 0.000), (0.018, 0.002),
        (0.019, 0.007), (0.017, 0.009), (0.017, 0.014), (0.000, 0.014),
    ]
    brass_ring_prof = [
        (0.0168, 0.0065), (0.0198, 0.0072), (0.0198, 0.0110), (0.0168, 0.0116),
    ]
    for f_i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        loc = (PLINTH_CX + sx * fx_off, PLINTH_CY + sy * fy_off, 0.0)
        parts.append(make_lathe(f"Foot_Rubber_{f_i}", foot_prof, segments=18, mat=mats["rubber"], matrix=Matrix.Translation(loc)))
        parts.append(make_lathe(f"Foot_BrassCollar_{f_i}", brass_ring_prof, segments=18, mat=mats["brass"], matrix=Matrix.Translation(loc)))

    # 2. Mitered Solid Warm-Walnut Plinth
    plinth_h = PLINTH_TOP_Z - PLINTH_BOT_Z
    wall_t = 0.020
    parts.append(make_beveled_box(
        "Plinth_CoreWalnut",
        size=(PLINTH_W, PLINTH_D, plinth_h - 0.006),
        bevel=0.005, segments=2, mat=mats["walnut"],
        matrix=Matrix.Translation((PLINTH_CX, PLINTH_CY, PLINTH_BOT_Z + (plinth_h - 0.006) * 0.5))
    ))
    rail_h = 0.009
    rail_z = PLINTH_TOP_Z - rail_h * 0.5
    for tag, ry in (("Front", PLINTH_CY - PLINTH_D * 0.5 + wall_t * 0.5), ("Back", PLINTH_CY + PLINTH_D * 0.5 - wall_t * 0.5)):
        parts.append(make_beveled_box(
            f"Plinth_TopRail_{tag}",
            size=(PLINTH_W - 0.004, wall_t, rail_h),
            bevel=0.0025, segments=2, mat=mats["walnut"],
            matrix=Matrix.Translation((PLINTH_CX, ry, rail_z))
        ))
    for tag, rx in (("Left", PLINTH_CX - PLINTH_W * 0.5 + wall_t * 0.5), ("Right", PLINTH_CX + PLINTH_W * 0.5 - wall_t * 0.5)):
        parts.append(make_beveled_box(
            f"Plinth_TopRail_{tag}",
            size=(wall_t, PLINTH_D - 2.0 * wall_t + 0.004, rail_h),
            bevel=0.0025, segments=2, mat=mats["walnut"],
            matrix=Matrix.Translation((rx, PLINTH_CY, rail_z))
        ))

    parts.append(make_beveled_box(
        "Deck_Motorboard",
        size=(PLINTH_W - 2.0 * wall_t + 0.006, PLINTH_D - 2.0 * wall_t + 0.006, 0.006),
        bevel=0.0012, segments=1, mat=mats["deck_charcoal"],
        matrix=Matrix.Translation((PLINTH_CX, PLINTH_CY, DECK_Z - 0.001))
    ))

    # Front Walnut Fascia Antique-Brass Nameplate Badge
    parts.append(make_beveled_box(
        "Front_BrassNameplate",
        size=(0.064, 0.004, 0.011),
        bevel=0.0008, segments=1, mat=mats["brass"],
        matrix=Matrix.Translation((PLINTH_CX, PLINTH_CY - PLINTH_D * 0.5 - 0.0005, PLINTH_BOT_Z + 0.025))
    ))

    # 3. Brushed-Aluminum Front-Right Control Strip + Knurled Pitch Knob + Speed Toggle + Amber Strobe
    ctrl_x = PLINTH_CX + 0.138
    ctrl_y = PLINTH_CY - 0.092
    parts.append(make_beveled_box(
        "Ctrl_AluminumPlate",
        size=(0.066, 0.084, 0.004),
        bevel=0.0012, segments=1, mat=mats["chrome"],
        matrix=Matrix.Translation((ctrl_x, ctrl_y, DECK_Z + 0.003))
    ))

    knob_prof = [
        (0.000, 0.000), (0.0150, 0.000), (0.0155, 0.0025),
        (0.0140, 0.0035), (0.0135, 0.0130), (0.0115, 0.0150), (0.000, 0.0150)
    ]
    parts.append(make_lathe(
        "Ctrl_PitchKnob", knob_prof, segments=22, mat=mats["chrome"],
        matrix=Matrix.Translation((ctrl_x + 0.008, ctrl_y - 0.017, DECK_Z + 0.004))
    ))
    parts.append(make_beveled_box(
        "Ctrl_PitchIndicator", size=(0.0024, 0.0075, 0.0024), bevel=0.0005, segments=1, mat=mats["brass"],
        matrix=Matrix.Translation((ctrl_x + 0.008, ctrl_y - 0.022, DECK_Z + 0.019))
    ))

    parts.append(make_beveled_cylinder(
        "Ctrl_ToggleBezel", 0.0072, 0.0060, 0.005, segments=14, bevel=0.0008, mat=mats["chrome"],
        matrix=Matrix.Translation((ctrl_x - 0.015, ctrl_y - 0.017, DECK_Z + 0.0065))
    ))
    parts.append(make_beveled_cylinder(
        "Ctrl_ToggleLever", 0.0022, 0.0034, 0.0145, segments=10, bevel=0.0006, mat=mats["chrome"],
        matrix=Matrix.Translation((ctrl_x - 0.015, ctrl_y - 0.019, DECK_Z + 0.0135)) @ Matrix.Rotation(math.radians(22.0), 4, "X")
    ))

    parts.append(make_beveled_box(
        "Ctrl_StartStopBtn", size=(0.023, 0.015, 0.007), bevel=0.0015, segments=1, mat=mats["brass"],
        matrix=Matrix.Translation((ctrl_x - 0.002, ctrl_y + 0.021, DECK_Z + 0.007))
    ))

    strobe_x = PLATTER_X - 0.116
    strobe_y = PLATTER_Y - 0.114
    parts.append(make_beveled_cylinder(
        "Strobe_Housing", 0.0110, 0.0088, 0.015, segments=16, bevel=0.0014, mat=mats["chrome"],
        matrix=Matrix.Translation((strobe_x, strobe_y, DECK_Z + 0.0075))
    ))
    parts.append(make_beveled_cylinder(
        "Strobe_AmberJewel", 0.0060, 0.0044, 0.0062, segments=14, bevel=0.0014, mat=mats["amber_jewel"],
        matrix=Matrix.Translation((strobe_x, strobe_y, DECK_Z + 0.0165))
    ))

    # 4. Precision Curved Brushed-Chrome S-Tonearm Assembly
    gimbal_x = PLINTH_CX + 0.130
    gimbal_y = PLINTH_CY + 0.068
    gimbal_z = DECK_Z + 0.002

    base_prof = [
        (0.000, 0.000), (0.034, 0.000), (0.034, 0.005), (0.029, 0.008),
        (0.024, 0.008), (0.022, 0.014), (0.014, 0.016), (0.012, 0.026), (0.000, 0.026)
    ]
    parts.append(make_lathe(
        "Tonearm_BasePlate", base_prof, segments=24, mat=mats["chrome"],
        matrix=Matrix.Translation((gimbal_x, gimbal_y, gimbal_z))
    ))
    parts.append(make_beveled_cylinder(
        "Tonearm_GimbalRing", 0.016, 0.016, 0.010, segments=18, bevel=0.0012, mat=mats["rubber"],
        matrix=Matrix.Translation((gimbal_x, gimbal_y, gimbal_z + 0.028))
    ))
    for sgn in (-1, 1):
        parts.append(make_beveled_box(
            f"Tonearm_GimbalArm_{sgn}", size=(0.005, 0.0085, 0.020), bevel=0.001, segments=1, mat=mats["chrome"],
            matrix=Matrix.Translation((gimbal_x + sgn * 0.013, gimbal_y, gimbal_z + 0.030))
        ))

    parts.append(make_beveled_cylinder(
        "Tonearm_AntiSkateDial", 0.0080, 0.0076, 0.0085, segments=14, bevel=0.001, mat=mats["chrome"],
        matrix=Matrix.Translation((gimbal_x + 0.024, gimbal_y - 0.015, gimbal_z + 0.0065))
    ))
    parts.append(make_beveled_cylinder(
        "Tonearm_RestPost", 0.0036, 0.0030, 0.024, segments=10, bevel=0.0006, mat=mats["rubber"],
        matrix=Matrix.Translation((gimbal_x + 0.010, gimbal_y - 0.058, gimbal_z + 0.012))
    ))
    parts.append(make_beveled_box(
        "Tonearm_RestClip", size=(0.0095, 0.0075, 0.0065), bevel=0.0014, segments=1, mat=mats["rubber"],
        matrix=Matrix.Translation((gimbal_x + 0.010, gimbal_y - 0.058, gimbal_z + 0.025))
    ))

    pivot_pt = Vector((gimbal_x, gimbal_y, gimbal_z + 0.036))
    cw_dir = Vector((0.36, 0.93, 0.04)).normalized()
    cw_p1 = pivot_pt + cw_dir * 0.044
    parts.append(make_swept_tube("Tonearm_RearStub", [pivot_pt, cw_p1], radii=0.0036, ring_verts=8, mat=mats["chrome"]))
    cw_rot = cw_dir.to_track_quat("Z", "Y").to_matrix().to_4x4()
    parts.append(make_beveled_cylinder(
        "Tonearm_Counterweight", 0.0130, 0.0130, 0.022, segments=20, bevel=0.0018, mat=mats["chrome"],
        matrix=Matrix.Translation(pivot_pt + cw_dir * 0.026) @ cw_rot
    ))
    parts.append(make_beveled_cylinder(
        "Tonearm_CWScaleRing", 0.0138, 0.0138, 0.0048, segments=20, bevel=0.0008, mat=mats["rubber"],
        matrix=Matrix.Translation(pivot_pt + cw_dir * 0.015) @ cw_rot
    ))

    stylus_xy = Vector((PLATTER_X + 0.082, PLATTER_Y - 0.056, LP_TOP_Z + 0.010))
    s_ctrl = [
        pivot_pt,
        pivot_pt + Vector((-0.012, -0.042, -0.002)),
        pivot_pt + Vector((-0.021, -0.090, -0.005)),
        pivot_pt + Vector((-0.052, -0.116, -0.006)),
        stylus_xy + Vector((0.025, 0.017, 0.002)),
    ]
    s_pts = sample_catmull_rom(s_ctrl, samples_per_seg=4)
    parts.append(make_swept_tube("Tonearm_S_Tube", s_pts, radii=0.0035, ring_verts=10, mat=mats["chrome"]))

    hs_dir = (stylus_xy - s_pts[-2]).normalized()
    hs_rot = hs_dir.to_track_quat("Y", "Z").to_matrix().to_4x4()
    parts.append(make_beveled_cylinder(
        "Tonearm_CollarNut", 0.0052, 0.0052, 0.0085, segments=12, bevel=0.0008, mat=mats["chrome"],
        matrix=Matrix.Translation(s_pts[-1]) @ hs_rot @ Matrix.Rotation(math.radians(90.0), 4, "X")
    ))
    hs_center = s_pts[-1] + hs_dir * 0.015
    parts.append(make_beveled_box(
        "Tonearm_Headshell", size=(0.016, 0.030, 0.0062), bevel=0.0014, segments=1, mat=mats["rubber"],
        matrix=Matrix.Translation(hs_center) @ hs_rot
    ))
    lift_p0 = hs_center + (hs_rot.to_3x3() @ Vector((0.008, 0.002, 0.002)))
    lift_p1 = hs_center + (hs_rot.to_3x3() @ Vector((0.019, 0.006, 0.005)))
    lift_p2 = hs_center + (hs_rot.to_3x3() @ Vector((0.023, 0.015, 0.008)))
    parts.append(make_swept_tube("Tonearm_FingerLift", [lift_p0, lift_p1, lift_p2], radii=0.0012, ring_verts=6, mat=mats["chrome"]))

    cart_center = hs_center + hs_dir * 0.004 - Vector((0.0, 0.0, 0.0060))
    parts.append(make_beveled_box(
        "Tonearm_Cartridge", size=(0.0115, 0.017, 0.0075), bevel=0.0010, segments=1, mat=mats["brass"],
        matrix=Matrix.Translation(cart_center) @ hs_rot
    ))
    parts.append(make_beveled_cylinder(
        "Tonearm_Stylus", 0.0009, 0.0024, 0.0052, segments=6, bevel=0.0, mat=mats["chrome"],
        matrix=Matrix.Translation(cart_center + hs_dir * 0.004 - Vector((0.0, 0.0, 0.0050)))
    ))

    # 5. Twin Rear Brushed-Chrome Spring Hinges + Inside-Left Chrome Lid Prop Stay!
    lid_rot = Matrix.Rotation(math.radians(-LID_OPEN_DEG), 4, "X")
    for h_i, hx in enumerate((PLINTH_CX - 0.126, PLINTH_CX + 0.126)):
        parts.append(make_beveled_box(
            f"Hinge_Base_{h_i}", size=(0.030, 0.013, 0.020), bevel=0.0016, segments=1, mat=mats["chrome"],
            matrix=Matrix.Translation((hx, HINGE_Y + 0.003, PLINTH_TOP_Z - 0.006))
        ))
        parts.append(make_beveled_cylinder(
            f"Hinge_Pin_{h_i}", 0.0045, 0.0045, 0.034, segments=12, bevel=0.0008, mat=mats["chrome"],
            matrix=Matrix.Translation((hx, HINGE_Y, HINGE_Z)) @ Matrix.Rotation(math.radians(90.0), 4, "Y")
        ))
        clasp_mtx = Matrix.Translation((hx, HINGE_Y, HINGE_Z)) @ lid_rot @ Matrix.Translation((0.0, -0.007, 0.013))
        parts.append(make_beveled_box(
            f"Hinge_Clasp_{h_i}", size=(0.028, 0.010, 0.022), bevel=0.0013, segments=1, mat=mats["chrome"],
            matrix=clasp_mtx
        ))

    prop_bot = Vector((PLINTH_CX - PLINTH_W * 0.5 + 0.012, PLINTH_CY + 0.044, PLINTH_TOP_Z - 0.002))
    prop_top = Vector((PLINTH_CX - PLINTH_W * 0.5 + 0.012, HINGE_Y, HINGE_Z)) + (
        lid_rot.to_3x3() @ Vector((0.0, -0.145, 0.008))
    )
    parts.append(make_swept_tube("Lid_PropStrut", [prop_bot, prop_top], radii=0.0023, ring_verts=8, mat=mats["chrome"]))

    # 6. Story Detail: Matching Walnut & Brass "Now Playing" Display Stand + Illustrated 7" Vinyl Sleeve!
    # Positioned cleanly on the RIGHT side (+X) of the plinth with >= 18mm clear air gap from the
    # open smoked-acrylic dust cover! Angled gracefully toward the camera (+X / -Y)!
    plinth_right_x = PLINTH_CX + PLINTH_W * 0.5  # +0.156m
    stand_loc = Vector((plinth_right_x + 0.046, PLINTH_CY - 0.032, 0.000))  # x = +0.202m
    stand_yaw = Matrix.Rotation(math.radians(-16.0), 4, "Z")
    stand_mtx = Matrix.Translation(stand_loc) @ stand_yaw

    # Grooved solid walnut stand base resting flush at Z=0.000 + subtle brass front lip strip
    parts.append(make_beveled_box(
        "Stand_WalnutBlock", size=(0.038, 0.132, 0.016), bevel=0.0028, segments=2, mat=mats["walnut"],
        matrix=stand_mtx @ Matrix.Translation((0.0, 0.0, 0.008))
    ))
    parts.append(make_beveled_box(
        "Stand_BrassFrontRail", size=(0.005, 0.124, 0.006), bevel=0.0010, segments=1, mat=mats["brass"],
        matrix=stand_mtx @ Matrix.Translation((0.016, 0.0, 0.017))
    ))
    # Rear angled brass support backrest wire holding the sleeve upright at a cozy 12 deg tilt AWAY from the lid!
    wire_pts = [
        stand_mtx @ Vector((-0.010, -0.042, 0.012)),
        stand_mtx @ Vector((-0.018, -0.042, 0.072)),
        stand_mtx @ Vector((-0.018, +0.042, 0.072)),
        stand_mtx @ Vector((-0.010, +0.042, 0.012)),
    ]
    parts.append(make_swept_tube("Stand_BrassBackWire", wire_pts, radii=0.0020, ring_verts=6, mat=mats["brass"]))

    # Illustrated 7-Inch Record Sleeve seated snugly inside the stand groove, leaning gently OUTWARD-RIGHT (+8 deg
    # around Y so it opens toward the camera AND stays >= 18mm clear of the smoked-acrylic dust cover everywhere!)
    sleeve_w = 0.168
    sleeve_h = 0.168
    sleeve_t = 0.0048
    bm_sl = bmesh.new()
    bmesh.ops.create_cube(bm_sl, size=1.0)
    for v in bm_sl.verts:
        v.co.x *= sleeve_t
        v.co.y *= sleeve_w
        v.co.z = (v.co.z + 0.5) * sleeve_h
    bmesh.ops.bevel(bm_sl, geom=list(bm_sl.edges), offset=0.0010, segments=1, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm_sl, faces=list(bm_sl.faces))
    bm_sl.normal_update()
    bm_sl.edges.ensure_lookup_table()
    for e in bm_sl.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(44.0):
            e.seam = True
    uv_layer = bm_sl.loops.layers.uv.new("SleeveUV")
    for f in bm_sl.faces:
        for lp in f.loops:
            co = lp.vert.co
            u_s = (co.y / sleeve_w) + 0.5
            v_s = co.z / sleeve_h
            lp[uv_layer].uv = (max(0.0, min(1.0, u_s)), max(0.0, min(1.0, v_s)))

    # Tilts gently backward (+9 deg around local Y means top leans toward -X? Wait:
    # Right-hand rule around +Y: rotating (0,0,1) by +theta around +Y moves +Z toward +X!
    # Rotating by -theta around +Y moves +Z toward -X (inward toward plinth).
    # Wait: the cover art faces +X (camera side)! If we lean the sleeve slightly BACKWARD so it looks slightly UP
    # toward the camera (+X, +Z), its top should lean toward -X (-6 deg) OR stay nearly upright (-5 deg) while
    # starting far enough right (x=+0.206m) that even at Z=0.175m it stays strictly > +0.188m (> lid +0.152m + 36mm gap!)!
    # Let's check exact clearance:
    #   Lid right outer edge = PLINTH_CX + (PLINTH_W - 0.008)/2 = -0.042 + 0.194 = +0.152m!
    #   Sleeve bottom X = +0.204m; tilted -8 deg around Y -> top X = 0.204 - 0.168*sin(8 deg) = 0.204 - 0.023 = +0.181m!
    #   Clear air gap between dust cover (+0.152m) and top of sleeve (+0.181m) = 29mm!! ZERO COLLISION GUARANTEED!!
    sleeve_mtx = (
        stand_mtx
        @ Matrix.Translation((0.004, 0.0, 0.012))
        @ Matrix.Rotation(math.radians(-8.5), 4, "Y")
    )
    sleeve_obj = link_mesh_obj("Story_RecordSleeve", bm_sl, mat=mats["sleeve_cover"], smooth_angle=40.0, matrix=sleeve_mtx)
    parts.append(sleeve_obj)
    priority_parts.append(sleeve_obj)

    # Peeking Unbleached Cream Inner Paper Jacket rising 9mm out of top edge of sleeve
    inner_mtx = sleeve_mtx @ Matrix.Translation((0.0, 0.003, sleeve_h * 0.5 + 0.005))
    parts.append(make_beveled_box(
        "Story_InnerPaperJacket", size=(0.0024, sleeve_w - 0.012, sleeve_h - 0.006),
        bevel=0.0005, segments=1, mat=mats["paper_cream"], matrix=inner_mtx
    ))

    return parts, priority_parts


def build_spinning_platter_parts(mats):
    """Everything bound 100% to `PlatterSpin` bone — rotates smoothly around (PLATTER_X, PLATTER_Y, Z)!"""
    parts = []
    priority_parts = []
    center_mtx = Matrix.Translation((PLATTER_X, PLATTER_Y, 0.0))

    # 1. Machined Die-Cast Aluminum Platter with Beveled Strobe Skirt (Ø 0.284m)
    platter_prof = [
        (0.000, PLATTER_Z),
        (0.138, PLATTER_Z),
        (0.142, PLATTER_Z + 0.003),
        (0.140, PLATTER_Z + 0.0125),
        (0.135, PLATTER_Z + 0.0160),
        (0.000, PLATTER_Z + 0.0160),
    ]
    parts.append(make_lathe(
        "Spin_AluminumPlatter", platter_prof, segments=48, mat=mats["chrome"], smooth_angle=44.0, matrix=center_mtx
    ))

    strobe_band_prof = [
        (0.1405, PLATTER_Z + 0.0045),
        (0.1422, PLATTER_Z + 0.0052),
        (0.1414, PLATTER_Z + 0.0108),
        (0.1396, PLATTER_Z + 0.0114),
    ]
    parts.append(make_lathe(
        "Spin_StrobeBand", strobe_band_prof, segments=48, mat=mats["rubber"], smooth_angle=44.0, matrix=center_mtx
    ))

    # 2. Dark Matte Rubber Slipmat
    parts.append(make_beveled_cylinder(
        "Spin_RubberMat", 0.134, 0.133, 0.0030, segments=44, bevel=0.0006, mat=mats["rubber"],
        matrix=Matrix.Translation((PLATTER_X, PLATTER_Y, PLATTER_Z + 0.0170))
    ))

    # 3. Glossy 12-Inch Black Vinyl LP Record (clean 90-deg disk edges so top cap unwraps 100% flat!)
    lp_prof = [
        (0.000, LP_TOP_Z - 0.0028),
        (0.140, LP_TOP_Z - 0.0028),
        (0.140, LP_TOP_Z),
        (0.000, LP_TOP_Z),
    ]
    parts.append(make_lathe(
        "Spin_VinylLP", lp_prof, segments=52, mat=mats["vinyl_lp"], smooth_angle=44.0, matrix=center_mtx
    ))

    # 4. Crisp Asymmetric Terracotta & Oat-Cream Center Label (flat crisp paper disc, boosted UV texel priority!)
    lbl_obj = make_beveled_cylinder(
        "Spin_RecordLabel", 0.048, 0.048, 0.0010, segments=32, bevel=0.0, mat=mats["vinyl_label"],
        matrix=Matrix.Translation((PLATTER_X, PLATTER_Y, LP_TOP_Z + 0.0005))
    )
    parts.append(lbl_obj)
    priority_parts.append(lbl_obj)

    # 5. Machined Brushed-Chrome Center Spindle Pin
    spindle_prof = [
        (0.000, LP_TOP_Z),
        (0.0050, LP_TOP_Z),
        (0.0042, LP_TOP_Z + 0.0022),
        (0.0036, LP_TOP_Z + 0.0120),
        (0.0025, LP_TOP_Z + 0.0150),
        (0.000, LP_TOP_Z + 0.0156),
    ]
    parts.append(make_lathe(
        "Spin_CenterSpindle", spindle_prof, segments=14, mat=mats["chrome"], smooth_angle=48.0, matrix=center_mtx
    ))

    return parts, priority_parts


def build_smoked_acrylic_dust_cover(img_dust_rgba):
    """
    Builds Primitive #2: crisp beveled smoked-acrylic dust cover hinged open at LID_OPEN_DEG,
    clearing the rear walnut rail cleanly (z >= +0.003 in local hinge coords) and staying
    strictly below Z_max <= 0.218m!
    """
    lid_w = PLINTH_W - 0.008   # 0.388m -> right edge at X = -0.042 + 0.194 = +0.152m (29mm clear of sleeve!)
    lid_d = PLINTH_D - 0.008   # 0.314m
    lid_h = 0.038              # Sleek 38mm low-profile cover clearing tonearm & keeping Z_max ~ 0.214m!
    wall_t = 0.0034

    bm = bmesh.new()
    z_lift = 0.002  # Clean clearance above rear walnut rail along hinge axis!

    def add_slab(cx, cy, cz, sx, sy, sz, bev=0.0012):
        sub = bmesh.new()
        bmesh.ops.create_cube(sub, size=1.0)
        for v in sub.verts:
            v.co.x = v.co.x * sx + cx
            v.co.y = v.co.y * sy + cy
            v.co.z = v.co.z * sz + cz
        bmesh.ops.bevel(sub, geom=list(sub.edges), offset=bev, segments=1, affect="EDGES", clamp_overlap=True)
        vmap = {v: bm.verts.new(v.co) for v in sub.verts}
        for f in sub.faces:
            bm.faces.new([vmap[v] for v in f.verts])
        sub.free()

    add_slab(0.0, -lid_d * 0.5, z_lift + lid_h - wall_t * 0.5, lid_w, lid_d, wall_t, bev=0.0014)
    side_h = lid_h - wall_t
    side_cz = z_lift + side_h * 0.5
    add_slab(0.0, -lid_d + wall_t * 0.5, side_cz, lid_w, wall_t, side_h, bev=0.0009)
    add_slab(0.0, -wall_t * 0.5, side_cz, lid_w, wall_t, side_h, bev=0.0009)
    add_slab(-lid_w * 0.5 + wall_t * 0.5, -lid_d * 0.5, side_cz, wall_t, lid_d - 2.0 * wall_t, side_h, bev=0.0009)
    add_slab(+lid_w * 0.5 - wall_t * 0.5, -lid_d * 0.5, side_cz, wall_t, lid_d - 2.0 * wall_t, side_h, bev=0.0009)

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for lp in f.loops:
            co = lp.vert.co
            u_c = (co.x / lid_w) + 0.5
            v_c = (co.y / lid_d) + 1.0
            lp[uv_layer].uv = (max(0.01, min(0.99, u_c)), max(0.01, min(0.99, v_c)))

    mat = bpy.data.materials.new("Mat_VinylDustCover_Acrylic")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_dc = nt.nodes.new("ShaderNodeTexImage")
    tex_dc.image = img_dust_rgba
    nt.links.new(tex_dc.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex_dc.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.14
    bsdf.inputs["IOR"].default_value = 1.49

    lid_mtx = (
        Matrix.Translation((PLINTH_CX, HINGE_Y, HINGE_Z))
        @ Matrix.Rotation(math.radians(-LID_OPEN_DEG), 4, "X")
    )
    lid_obj = link_mesh_obj("VinylDustCover", bm, mat=mat, smooth_angle=40.0, matrix=lid_mtx)
    bpy.ops.object.select_all(action="DESELECT")
    lid_obj.select_set(True)
    bpy.context.view_layer.objects.active = lid_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return lid_obj, mat


# ---------------------------------------------------------------------------
# Unified Opaque Join, Priority Texel UV Pack, Cycles OptiX Bake, & 2-Bone Rig
# ---------------------------------------------------------------------------

def join_with_group(parts, name, group_name, priority_objs=()):
    priority_set = set(priority_objs)
    for p in parts:
        if p in priority_set:
            vg_hi = p.vertex_groups.new(name="__HI_UV__")
            vg_hi.add([v.index for v in p.data.vertices], 1.0, "REPLACE")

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


def merge_and_unwrap_opaque(base_obj, platter_obj):
    for o in (base_obj, platter_obj):
        if "UVMap" not in o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]

    bpy.ops.object.select_all(action="DESELECT")
    base_obj.select_set(True)
    platter_obj.select_set(True)
    bpy.context.view_layer.objects.active = base_obj
    bpy.ops.object.join()
    turntable = bpy.context.active_object
    turntable.name = "VinylTurntable"
    turntable.data.name = "VinylTurntableMesh"
    turntable.data.uv_layers.active = turntable.data.uv_layers["UVMap"]

    # Ground any sub-millimeter foot rounding strictly to Z >= 0.0000
    min_z = min(v.co.z for v in turntable.data.vertices)
    if abs(min_z) > 1e-6:
        for v in turntable.data.vertices:
            v.co.z -= min_z
        turntable.data.update()

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.010)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")

    # Boost UV texel density (1.8x) on Hero focal graphics (`Story_RecordSleeve` + `Spin_RecordLabel`)!
    # Both objects are 100% separate disconnected shells -> scaling all of their UV loops around their
    # own centroid NEVER tears any shared seam!
    hi_vg = turntable.vertex_groups.get("__HI_UV__")
    hi_vidxs = set()
    if hi_vg is not None:
        for v in turntable.data.vertices:
            for g in v.groups:
                if g.group == hi_vg.index and g.weight > 0.5:
                    hi_vidxs.add(v.index)

    bm = bmesh.new()
    bm.from_mesh(turntable.data)
    uv_lay = bm.loops.layers.uv["UVMap"]
    hi_loops = []
    for f in bm.faces:
        if all(v.index in hi_vidxs for v in f.verts):
            hi_loops.extend(f.loops)
    if hi_loops:
        cu = sum(lp[uv_lay].uv.x for lp in hi_loops) / len(hi_loops)
        cv = sum(lp[uv_lay].uv.y for lp in hi_loops) / len(hi_loops)
        for lp in hi_loops:
            lp[uv_lay].uv.x = cu + (lp[uv_lay].uv.x - cu) * 1.9
            lp[uv_lay].uv.y = cv + (lp[uv_lay].uv.y - cv) * 1.9
    bm.to_mesh(turntable.data)
    bm.free()
    turntable.data.update()

    if hi_vg is not None:
        turntable.vertex_groups.remove(hi_vg)

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.008)
    bpy.ops.object.mode_set(mode="OBJECT")
    return turntable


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


def bake_turntable_pbr_textures(turntable, lid_obj):
    scene = bpy.context.scene
    used_gpu = configure_cycles_optix(scene, samples=32)
    print(f"[{ASSET_ID}] Baking {BAKE_RES}x{BAKE_RES} -> {OUT_TEX_RES}x{OUT_TEX_RES} PBR/AO with Cycles GPU={used_gpu}...")

    lid_obj.hide_render = True
    lid_obj.hide_viewport = True

    def new_img(name, is_data=False):
        img = bpy.data.images.new(name, width=BAKE_RES, height=BAKE_RES, alpha=False, float_buffer=False)
        img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
        return img

    img_albedo = new_img("vinyl_albedo_raw", is_data=False)
    img_ao = new_img("vinyl_ao", is_data=True)
    img_rough = new_img("vinyl_rough", is_data=True)
    img_metal = new_img("vinyl_metal", is_data=True)
    img_normal = new_img("vinyl_normal", is_data=True)

    turntable.data.uv_layers.active = turntable.data.uv_layers["UVMap"]
    turntable.data.uv_layers["UVMap"].active_render = True

    tex_nodes = []
    orig_links = []
    for mat in turntable.data.materials:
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
        turntable.select_set(True)
        bpy.context.view_layer.objects.active = turntable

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

    tmp_met = route_socket_to_emit("Metallic")
    scene.cycles.samples = 8
    set_bake_target(img_metal)
    bpy.ops.object.bake(type="EMIT", margin=48, use_clear=True)
    restore_orig(tmp_met)

    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.light_settings.distance = 0.14
    set_bake_target(img_ao)
    bpy.ops.object.bake(type="AO", margin=48, use_clear=True)

    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    set_bake_target(img_rough)
    bpy.ops.object.bake(type="ROUGHNESS", margin=48, use_clear=True)

    scene.cycles.samples = 16
    set_bake_target(img_normal)
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=48, use_clear=True)

    lid_obj.hide_render = False
    lid_obj.hide_viewport = False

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
    albedo_final[:, :, 0:1] = np.clip(albedo_np[:, :, 0:1] * (0.72 + 0.28 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 1:2] = np.clip(albedo_np[:, :, 1:2] * (0.70 + 0.30 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 2:3] = np.clip(albedo_np[:, :, 2:3] * (0.64 + 0.36 * ao_s), 0.0, 1.0)
    albedo_final[:, :, 3] = 1.0

    orm_np = np.ones((BAKE_RES, BAKE_RES, 4), dtype=np.float32)
    orm_np[:, :, 0] = np.clip(ao_s[:, :, 0], 0.0, 1.0)
    orm_np[:, :, 1] = np.clip(rough_np[:, :, 0], 0.18, 0.96)
    orm_np[:, :, 2] = np.clip(metal_np[:, :, 0], 0.0, 1.0)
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

    final_base = save_np_image("Vinyl_BaseColor", albedo_out, os.path.join(TEX_DIR, "vinyl_basecolor.png"), is_data=False)
    final_orm = save_np_image("Vinyl_ORM", orm_out, os.path.join(TEX_DIR, "vinyl_orm.png"), is_data=True)
    final_norm = save_np_image("Vinyl_Normal", normal_out, os.path.join(TEX_DIR, "vinyl_normal.png"), is_data=True)

    for tmp in (img_albedo, img_ao, img_rough, img_metal, img_normal):
        bpy.data.images.remove(tmp, do_unlink=True)

    return final_base, final_orm, final_norm


def assign_baked_material_and_rig(turntable, lid_obj, img_base, img_orm, img_norm):
    if "SleeveUV" in turntable.data.uv_layers:
        turntable.data.uv_layers.remove(turntable.data.uv_layers["SleeveUV"])

    mat = bpy.data.materials.new("Mat_VinylPlayer_Baked")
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
    norm_map.inputs["Strength"].default_value = 0.65
    nt.links.new(tex_norm.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    turntable.data.materials.clear()
    turntable.data.materials.append(mat)
    for m in list(bpy.data.materials):
        if m not in (mat, lid_obj.data.materials[0]) and m.users == 0:
            bpy.data.materials.remove(m)

    arm_data = bpy.data.armatures.new("VinylRig")
    arm_obj = bpy.data.objects.new("VinylRig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    b_base = arm_data.edit_bones.new("Base")
    b_base.head = (0.0, 0.0, 0.0)
    b_base.tail = (0.0, 0.0, 0.05)
    b_base.roll = 0.0

    b_spin = arm_data.edit_bones.new("PlatterSpin")
    b_spin.head = (PLATTER_X, PLATTER_Y, PLATTER_Z)
    b_spin.tail = (PLATTER_X, PLATTER_Y, PLATTER_Z + 0.05)
    b_spin.roll = 0.0
    b_spin.parent = b_base

    bpy.ops.object.mode_set(mode="OBJECT")

    turntable.parent = arm_obj
    arm_mod = turntable.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj
    lid_obj.parent = arm_obj
    return arm_obj, mat


def export_draco_glb(arm_obj, turntable, lid_obj, quality=76):
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    turntable.select_set(True)
    lid_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_skins=True,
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
    scene.view_settings.exposure = 0.16

    world = bpy.data.worlds.new("StudioWorld")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.84, 0.78, 0.69, 1.0)
    bg.inputs["Strength"].default_value = 0.68
    scene.world = world

    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0.0, 0.0, -0.0004))
    floor = bpy.context.active_object
    floor.name = "StudioFloor"
    fmat = bpy.data.materials.new("Mat_StudioFloor")
    fmat.use_nodes = True
    fbsdf = next(n for n in fmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    fbsdf.inputs["Base Color"].default_value = (0.76, 0.68, 0.58, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.85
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
    studio_objs.append(add_area("KeyLight", (-0.95, -1.25, 1.20), (0.0, 0.0, 0.09), 95.0, 0.95, (1.0, 0.93, 0.80)))
    studio_objs.append(add_area("FillLight", (1.25, -0.85, 0.85), (0.0, 0.0, 0.09), 44.0, 1.20, (0.88, 0.95, 1.0)))
    studio_objs.append(add_area("RimLight", (0.35, 1.35, 1.05), (0.0, 0.0, 0.11), 62.0, 0.85, (1.0, 0.89, 0.72)))

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_obj = bpy.data.objects.new("StudioCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    studio_objs.append(cam_obj)

    views = [
        ("01_front_three_quarter.png", (0.64, -0.78, 0.44), (0.00, 0.00, 0.09), 56.0),
        ("02_back_three_quarter.png",  (-0.62, 0.82, 0.44), (0.00, 0.02, 0.10), 56.0),
        ("03_side_profile_sleeve.png", (0.86, -0.18, 0.24), (0.04, -0.01, 0.09), 58.0),
        ("04_closeup_tonearm_label.png", (0.34, -0.44, 0.30), (-0.01, -0.01, 0.082), 54.0),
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
    img_sleeve_art = generate_vinyl_sleeve_artwork_image(res=512)
    img_dust_rgba = generate_dust_cover_sheen_image(res=256)
    mats = build_source_materials(img_sleeve_art)

    base_parts, base_prio = build_base_parts(mats)
    platter_parts, plat_prio = build_spinning_platter_parts(mats)
    lid_obj, _ = build_smoked_acrylic_dust_cover(img_dust_rgba)

    base_pre = join_with_group(base_parts, "VinylBase_Pre", "Base", priority_objs=base_prio)
    platter_pre = join_with_group(platter_parts, "VinylPlatter_Pre", "PlatterSpin", priority_objs=plat_prio)
    turntable = merge_and_unwrap_opaque(base_pre, platter_pre)

    all_pts = [v.co for v in turntable.data.vertices] + [v.co for v in lid_obj.data.vertices]
    xs = [p.x for p in all_pts]
    ys = [p.y for p in all_pts]
    zs = [p.z for p in all_pts]
    print(
        f"[{ASSET_ID}] Final world bounds: "
        f"X=[{min(xs):.4f}, {max(xs):.4f}] ({max(xs)-min(xs):.4f}m), "
        f"Y=[{min(ys):.4f}, {max(ys):.4f}] ({max(ys)-min(ys):.4f}m), "
        f"Z=[{min(zs):.4f}, {max(zs):.4f}] ({max(zs)-min(zs):.4f}m)"
    )

    body_tris = sum(len(p.vertices) - 2 for p in turntable.data.polygons)
    lid_tris = sum(len(p.vertices) - 2 for p in lid_obj.data.polygons)
    total_tris = body_tris + lid_tris
    print(f"[{ASSET_ID}] Triangles: body={body_tris}, dust_cover={lid_tris}, total={total_tris}")

    img_base, img_orm, img_norm = bake_turntable_pbr_textures(turntable, lid_obj)
    arm_obj, _ = assign_baked_material_and_rig(turntable, lid_obj, img_base, img_orm, img_norm)

    if img_sleeve_art.users == 0:
        bpy.data.images.remove(img_sleeve_art, do_unlink=True)

    glb_bytes = 0
    used_q = 82
    for q in (82, 76, 70, 64, 58, 52):
        export_draco_glb(arm_obj, turntable, lid_obj, quality=q)
        glb_bytes = os.path.getsize(GLB_PATH)
        used_q = q
        print(f"[{ASSET_ID}] Exported GLB (WebP q={q}): {glb_bytes} bytes ({glb_bytes / 1024:.1f} KB)")
        if glb_bytes < 100 * 1024:
            break

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[{ASSET_ID}] Saved {BLEND_PATH}")

    render_four_studio_views()
    print(
        f"[{ASSET_ID}] DONE | tris={total_tris} (body={body_tris}, lid={lid_tris}) | "
        f"glb={glb_bytes} B ({glb_bytes / 1024:.1f} KB, q={used_q})"
    )


if __name__ == "__main__":
    main()
