"""
Cozy Room — Phase 2 Golden Slice: Room 01 (Cozy Attic Nook) Static Shell
Architectural AO + 3-Mood Indirect GI Lightmap Baker (Blender 5.3 Cycles OPTIX).

Atlas Layout (512x512 WebP):
  PAD = 10 / 512, SPAN = 236 / 512
  Q0 Bottom-Left  (u: [0.0, 0.5], v: [0.0, 0.5]): floor      (su = X/4, sv = Z/4)
  Q1 Bottom-Right (u: [0.5, 1.0], v: [0.0, 0.5]): wall_north (su = X/4, sv = Y/2.8)
  Q2 Top-Left     (u: [0.0, 0.5], v: [0.5, 1.0]): wall_west  (su = Z/4, sv = Y/2.8)
  Q3 Top-Right    (u: [0.5, 1.0], v: [0.5, 1.0]): wall_south (su = X/4, sv = Y/2.8)

Coordinate mapping Three.js (X, Y, Z) -> Blender (bx = X, by = -Z, bz = Y).
NEVER calls read_factory_settings() so the live Blender Lab MCP add-on stays active.
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Euler, Vector

OUT_DIR = r"E:\game\public\textures\lightmaps"
SRC_DIR = r"E:\game\assets-src\room_01_lightmaps"
BLEND_PATH = os.path.join(SRC_DIR, "room_01_lightmaps.blend")

ROOM_W = 4.0
ROOM_D = 4.0
WALL_H = 2.8
WALL_T = 0.16
BASEBOARD_H = 0.11
BASEBOARD_T = 0.022

# North window cutout matching room01AtticNook.ts:
# gridStart=7, widthCells=4, cellSize=0.25 -> X in [1.75, 2.75], Y in [1.10, 2.10]
WIN_X0 = 1.75
WIN_X1 = 2.75
WIN_Y0 = 1.10
WIN_Y1 = 2.10

BAKE_RES = 512
PAD_PX = 10
PAD = PAD_PX / float(BAKE_RES)
SPAN = 0.5 - 2.0 * PAD


def map_atlas_uv(quad: str, su: float, sv: float) -> tuple[float, float]:
    su = max(0.0, min(1.0, su))
    sv = max(0.0, min(1.0, sv))
    if quad == "floor":
        return (PAD + su * SPAN, PAD + sv * SPAN)
    if quad == "wall_north":
        return (0.5 + PAD + su * SPAN, PAD + sv * SPAN)
    if quad == "wall_west":
        return (PAD + su * SPAN, 0.5 + PAD + sv * SPAN)
    return (0.5 + PAD + su * SPAN, 0.5 + PAD + sv * SPAN)


def clear_scene_safely() -> None:
    if bpy.context.active_object and bpy.context.active_object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    for block in list(bpy.data.meshes):
        if block.users == 0:
            bpy.data.meshes.remove(block)
    for block in list(bpy.data.materials):
        if block.users == 0:
            bpy.data.materials.remove(block)
    for block in list(bpy.data.lights):
        if block.users == 0:
            bpy.data.lights.remove(block)
    for block in list(bpy.data.cameras):
        if block.users == 0:
            bpy.data.cameras.remove(block)
    for block in list(bpy.data.images):
        if block.users == 0:
            bpy.data.images.remove(block)


def configure_cycles(samples: int = 64) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons.get("cycles")
    used_gpu = False
    if prefs:
        cp = prefs.preferences
        for dev_type in ("OPTIX", "CUDA", "HIP", "METAL"):
            try:
                cp.compute_device_type = dev_type
                cp.get_devices()
                for d in cp.devices:
                    if d.type == dev_type:
                        d.use = True
                        used_gpu = True
                if used_gpu:
                    break
            except Exception:
                continue
    scene.cycles.device = "GPU" if used_gpu else "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 1
    scene.cycles.sample_clamp_indirect = 2.0
    scene.render.bake.margin = 14
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.use_clear = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    print(f"[bake] Cycles device={scene.cycles.device}, samples={samples}")


def add_subdivided_quad(
    bm: bmesh.types.BMesh,
    uv_layer,
    quad_name: str,
    p00: Vector,
    p10: Vector,
    p11: Vector,
    p01: Vector,
    u0: float,
    u1: float,
    v0: float,
    v1: float,
    nx: int,
    ny: int,
    mat_idx: int,
) -> None:
    grid = []
    for j in range(ny + 1):
        ty = j / ny
        row = []
        for i in range(nx + 1):
            tx = i / nx
            pos = (
                p00 * ((1 - tx) * (1 - ty))
                + p10 * (tx * (1 - ty))
                + p11 * (tx * ty)
                + p01 * ((1 - tx) * ty)
            )
            v = bm.verts.new(pos)
            row.append((v, u0 + (u1 - u0) * tx, v0 + (v1 - v0) * ty))
        grid.append(row)

    for j in range(ny):
        for i in range(nx):
            v00, su00, sv00 = grid[j][i]
            v10, su10, sv10 = grid[j][i + 1]
            v11, su11, sv11 = grid[j + 1][i + 1]
            v01, su01, sv01 = grid[j + 1][i]
            face = bm.faces.new((v00, v10, v11, v01))
            face.material_index = mat_idx
            face.smooth = False
            coords = [
                map_atlas_uv(quad_name, su00, sv00),
                map_atlas_uv(quad_name, su10, sv10),
                map_atlas_uv(quad_name, su11, sv11),
                map_atlas_uv(quad_name, su01, sv01),
            ]
            for loop, uv in zip(face.loops, coords):
                loop[uv_layer].uv = uv


def make_bake_material(name: str, base_rgb: tuple[float, float, float], roughness: float):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Specular IOR Level"].default_value = 0.06
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # AO shader branch (distance 1.15m for velvety cozy corner, eaves & baseboard depth)
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = 1.15
    ao.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)

    gamma = nt.nodes.new("ShaderNodeGamma")
    gamma.inputs["Gamma"].default_value = 1.25

    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.clamp = True
    ramp.inputs["From Min"].default_value = 0.0
    ramp.inputs["From Max"].default_value = 1.0
    ramp.inputs["To Min"].default_value = 0.36
    ramp.inputs["To Max"].default_value = 1.0

    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = 1.0

    nt.links.new(ao.outputs["AO"], gamma.inputs["Color"])
    nt.links.new(gamma.outputs["Color"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], emit.inputs["Color"])

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.name = "BakeTarget"
    tex.select = True
    nt.nodes.active = tex

    return mat, bsdf, emit, out, tex


def add_box(
    name: str,
    loc_three: tuple[float, float, float],
    size_three: tuple[float, float, float],
    mat,
    rot_x_three: float = 0.0,
):
    bx, by, bz = loc_three[0], -loc_three[2], loc_three[1]
    sx, sy, sz = size_three[0], size_three[2], size_three[1]
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(bx, by, bz))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx, sy, sz)
    if abs(rot_x_three) > 1e-6:
        obj.rotation_euler = Euler((rot_x_three, 0.0, 0.0), "XYZ")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    return obj


def build_shell_and_occluders():
    mat_floor, bsdf_f, emit_f, out_f, tex_f = make_bake_material(
        "BakeFloorOak", (0.50, 0.28, 0.13), 0.58
    )
    mat_wall, bsdf_w, emit_w, out_w, tex_w = make_bake_material(
        "BakeWallPlaster", (0.74, 0.69, 0.62), 0.90
    )

    mat_wood_trim = bpy.data.materials.new("OccluderWood")
    mat_wood_trim.use_nodes = True
    mat_wood_trim.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (
        0.38, 0.23, 0.12, 1.0
    )
    mat_wood_trim.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.72

    mat_cream_trim = bpy.data.materials.new("OccluderCreamTrim")
    mat_cream_trim.use_nodes = True
    mat_cream_trim.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (
        0.82, 0.77, 0.69, 1.0
    )
    mat_cream_trim.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.65

    mat_brick = bpy.data.materials.new("OccluderBrick")
    mat_brick.use_nodes = True
    mat_brick.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (
        0.42, 0.16, 0.10, 1.0
    )
    mat_brick.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # 1. Floor (bz = 0, normal +Z)
    add_subdivided_quad(
        bm, uv_layer, "floor",
        Vector((0.0, -ROOM_D, 0.0)),
        Vector((ROOM_W, -ROOM_D, 0.0)),
        Vector((ROOM_W, 0.0, 0.0)),
        Vector((0.0, 0.0, 0.0)),
        0.0, 1.0, 1.0, 0.0,
        12, 12, 0,
    )

    # 2. North Wall (by = 0, inward normal -Y) with clean rectangular window cutout
    add_subdivided_quad(
        bm, uv_layer, "wall_north",
        Vector((0.0, 0.0, 0.0)),
        Vector((WIN_X0, 0.0, 0.0)),
        Vector((WIN_X0, 0.0, WALL_H)),
        Vector((0.0, 0.0, WALL_H)),
        0.0, WIN_X0 / ROOM_W, 0.0, 1.0,
        6, 8, 1,
    )
    add_subdivided_quad(
        bm, uv_layer, "wall_north",
        Vector((WIN_X1, 0.0, 0.0)),
        Vector((ROOM_W, 0.0, 0.0)),
        Vector((ROOM_W, 0.0, WALL_H)),
        Vector((WIN_X1, 0.0, WALL_H)),
        WIN_X1 / ROOM_W, 1.0, 0.0, 1.0,
        5, 8, 1,
    )
    add_subdivided_quad(
        bm, uv_layer, "wall_north",
        Vector((WIN_X0, 0.0, 0.0)),
        Vector((WIN_X1, 0.0, 0.0)),
        Vector((WIN_X1, 0.0, WIN_Y0)),
        Vector((WIN_X0, 0.0, WIN_Y0)),
        WIN_X0 / ROOM_W, WIN_X1 / ROOM_W, 0.0, WIN_Y0 / WALL_H,
        4, 4, 1,
    )
    add_subdivided_quad(
        bm, uv_layer, "wall_north",
        Vector((WIN_X0, 0.0, WIN_Y1)),
        Vector((WIN_X1, 0.0, WIN_Y1)),
        Vector((WIN_X1, 0.0, WALL_H)),
        Vector((WIN_X0, 0.0, WALL_H)),
        WIN_X0 / ROOM_W, WIN_X1 / ROOM_W, WIN_Y1 / WALL_H, 1.0,
        4, 3, 1,
    )

    # 3. West Wall (bx = 0, inward normal +X)
    add_subdivided_quad(
        bm, uv_layer, "wall_west",
        Vector((0.0, -ROOM_D, 0.0)),
        Vector((0.0, 0.0, 0.0)),
        Vector((0.0, 0.0, WALL_H)),
        Vector((0.0, -ROOM_D, WALL_H)),
        1.0, 0.0, 0.0, 1.0,
        12, 8, 1,
    )

    # 4. South Wall (by = -4, inward normal +Y)
    add_subdivided_quad(
        bm, uv_layer, "wall_south",
        Vector((ROOM_W, -ROOM_D, 0.0)),
        Vector((0.0, -ROOM_D, 0.0)),
        Vector((0.0, -ROOM_D, WALL_H)),
        Vector((ROOM_W, -ROOM_D, WALL_H)),
        1.0, 0.0, 0.0, 1.0,
        10, 8, 1,
    )

    mesh = bpy.data.meshes.new("ShellBakeTargetMesh")
    bm.to_mesh(mesh)
    bm.free()

    shell_obj = bpy.data.objects.new("ShellBakeTarget", mesh)
    bpy.context.collection.objects.link(shell_obj)
    shell_obj.data.materials.append(mat_floor)
    shell_obj.data.materials.append(mat_wall)

    # Non-intersecting window reveal + exterior brick + raised attic eaves
    win_cx = (WIN_X0 + WIN_X1) * 0.5
    win_cy = (WIN_Y0 + WIN_Y1) * 0.5
    win_w = WIN_X1 - WIN_X0
    win_h = WIN_Y1 - WIN_Y0

    # Keep window casing strictly behind z = -0.004 so zero coplanar shadow cuts onto North wall
    add_box("WinRevealLeft", (WIN_X0 + 0.024, win_cy, -WALL_T * 0.5 - 0.004),
            (0.048, win_h, WALL_T), mat_cream_trim)
    add_box("WinRevealRight", (WIN_X1 - 0.024, win_cy, -WALL_T * 0.5 - 0.004),
            (0.048, win_h, WALL_T), mat_cream_trim)
    add_box("WinRevealTop", (win_cx, WIN_Y1 - 0.024, -WALL_T * 0.5 - 0.004),
            (win_w + 0.04, 0.048, WALL_T), mat_cream_trim)
    # Interior oak window sill detached 6mm from wall face so it casts soft realistic sill shadow (not black clip)
    add_box("WinOakSill", (win_cx, WIN_Y0 + 0.015, 0.046),
            (win_w + 0.12, 0.044, 0.080), mat_wood_trim)

    # Exterior brick backing cleanly behind North wall (z <= -0.018)
    add_box("BrickNorthLeft", (WIN_X0 * 0.5 - 0.08, WALL_H * 0.5, -WALL_T * 0.5 - 0.02),
            (WIN_X0 + 0.16, WALL_H, WALL_T), mat_brick)
    add_box("BrickNorthRight", (WIN_X1 + (ROOM_W - WIN_X1 + 0.16) * 0.5, WALL_H * 0.5, -WALL_T * 0.5 - 0.02),
            (ROOM_W - WIN_X1 + 0.16, WALL_H, WALL_T), mat_brick)
    add_box("BrickNorthBottom", (win_cx, WIN_Y0 * 0.5, -WALL_T * 0.5 - 0.02),
            (win_w, WIN_Y0, WALL_T), mat_brick)
    add_box("BrickNorthTop", (win_cx, (WIN_Y1 + WALL_H) * 0.5, -WALL_T * 0.5 - 0.02),
            (win_w, WALL_H - WIN_Y1, WALL_T), mat_brick)

    # Attic Roof Overhang cleanly ABOVE WALL_H (zero clipping into West wall corner!)
    add_box("AtticHeaderBeam", (ROOM_W * 0.5, WALL_H + 0.045, -WALL_T * 0.5),
            (ROOM_W + WALL_T * 2 + 0.04, 0.075, WALL_T + 0.04), mat_wood_trim)
    add_box("AtticRoofEaves", (ROOM_W * 0.5, WALL_H + 0.24, 0.16),
            (ROOM_W + WALL_T * 2 + 0.16, 0.055, 0.92), mat_wood_trim, rot_x_three=0.40)

    # Soft cutaway East bounce proxy so GI bounces naturally
    east_proxy = add_box(
        "EastBounceProxy", (ROOM_W + 0.05, WALL_H * 0.5, ROOM_D * 0.5),
        (0.08, WALL_H, ROOM_D), mat_wall
    )
    east_proxy.visible_shadow = False

    return shell_obj, [
        (mat_floor, bsdf_f, emit_f, out_f, tex_f),
        (mat_wall, bsdf_w, emit_w, out_w, tex_w),
    ]


def clear_lights():
    for obj in list(bpy.data.objects):
        if obj.type == "LIGHT":
            bpy.data.objects.remove(obj, do_unlink=True)
    for light in list(bpy.data.lights):
        if light.users == 0:
            bpy.data.lights.remove(light)


def add_area_light(
    name: str,
    loc_three: tuple[float, float, float],
    target_three: tuple[float, float, float],
    color: tuple[float, float, float],
    energy: float,
    size_x: float,
    size_y: float,
    spread_deg: float = 130.0,
):
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.shape = "RECTANGLE"
    ldata.size = size_x
    ldata.size_y = size_y
    ldata.color = color
    ldata.energy = energy
    ldata.spread = math.radians(spread_deg)
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    bpy.context.collection.objects.link(lobj)
    p = Vector((loc_three[0], -loc_three[2], loc_three[1]))
    t = Vector((target_three[0], -target_three[2], target_three[1]))
    lobj.location = p
    direction = (t - p).normalized()
    lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return lobj


def add_point_light(
    name: str,
    loc_three: tuple[float, float, float],
    color: tuple[float, float, float],
    energy: float,
    radius: float,
):
    ldata = bpy.data.lights.new(name=name, type="POINT")
    ldata.color = color
    ldata.energy = energy
    ldata.shadow_soft_size = radius
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = Vector((loc_three[0], -loc_three[2], loc_three[1]))
    return lobj


def set_world_color(rgb: tuple[float, float, float], strength: float):
    world = bpy.context.scene.world
    if not world:
        world = bpy.data.worlds.new("World")
        bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (*rgb, 1.0)
    bg.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def gaussian_kernel_1d(sigma: float) -> np.ndarray:
    radius = max(1, int(math.ceil(sigma * 2.5)))
    x = np.arange(-radius, radius + 1, dtype=np.float32)
    k = np.exp(-0.5 * (x / sigma) ** 2)
    k /= np.sum(k)
    return k


def smooth_quadrant(arr: np.ndarray, x0: int, x1: int, y0: int, y1: int, sigma: float, mask: np.ndarray | None = None) -> None:
    """Separable edge-preserving Gaussian blur strictly inside one atlas quadrant,
    preserving valid texels around window cutouts and extending borders cleanly into PAD gutter."""
    sub = arr[y0:y1, x0:x1, :3].copy()
    k = gaussian_kernel_1d(sigma)
    r = len(k) // 2

    if mask is not None:
        w = mask[y0:y1, x0:x1].astype(np.float32)
    else:
        w = np.ones((y1 - y0, x1 - x0), dtype=np.float32)

    # Fill masked-out pixels (window hole) with nearest horizontal/vertical valid average before blurring
    weighted = sub * w[:, :, None]

    # Horizontal pass
    pad_w = np.pad(w, ((0, 0), (r, r)), mode="edge")
    pad_rgb = np.pad(weighted, ((0, 0), (r, r), (0, 0)), mode="edge")
    h_rgb = np.zeros_like(sub)
    h_w = np.zeros_like(w)
    for i, ki in enumerate(k):
        h_rgb += pad_rgb[:, i : i + (x1 - x0), :] * ki
        h_w += pad_w[:, i : i + (x1 - x0)] * ki

    # Vertical pass
    pad_hw = np.pad(h_w, ((r, r), (0, 0)), mode="edge")
    pad_hrgb = np.pad(h_rgb, ((r, r), (0, 0), (0, 0)), mode="edge")
    v_rgb = np.zeros_like(sub)
    v_w = np.zeros_like(w)
    for i, ki in enumerate(k):
        v_rgb += pad_hrgb[i : i + (y1 - y0), :, :] * ki
        v_w += pad_hw[i : i + (y1 - y0), :] * ki

    safe_w = np.maximum(v_w, 1e-5)[:, :, None]
    out_rgb = v_rgb / safe_w
    arr[y0:y1, x0:x1, :3] = np.clip(out_rgb, 0.0, 1.0)


def denoise_and_extend_atlas(img: bpy.types.Image, sigma: float, soft_tonemap: bool) -> None:
    w, h = img.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = buf.reshape((h, w, 4))

    # Optional gentle Reinhard highlight roll-off so irradiance stays rich and unclipped in [0, 1]
    if soft_tonemap:
        rgb = arr[:, :, :3]
        arr[:, :, :3] = rgb / (1.0 + 0.35 * rgb)

    # Identify valid baked pixels (nonzero luminance; window hole in Q1 is pure black 0.0)
    lum = np.max(arr[:, :, :3], axis=2)
    valid_mask = (lum > 0.002).astype(np.float32)

    half = w // 2
    p = PAD_PX
    quads = [
        (0, half, 0, half),         # Q0 floor
        (half, w, 0, half),         # Q1 wall_north (has window hole)
        (0, half, half, h),         # Q2 wall_west
        (half, w, half, h),         # Q3 wall_south
    ]

    for qx0, qx1, qy0, qy1 in quads:
        ix0, ix1 = qx0 + p, qx1 - p
        iy0, iy1 = qy0 + p, qy1 - p
        smooth_quadrant(arr, ix0, ix1, iy0, iy1, sigma=sigma, mask=valid_mask)
        # Re-extend clean gutter border strictly from smoothed quadrant edge (zero cross-quadrant bleed!)
        arr[iy0:iy1, qx0:ix0, :3] = arr[iy0:iy1, ix0 : ix0 + 1, :3]
        arr[iy0:iy1, ix1:qx1, :3] = arr[iy0:iy1, ix1 - 1 : ix1, :3]
        arr[qy0:iy0, qx0:qx1, :3] = arr[iy0 : iy0 + 1, qx0:qx1, :3]
        arr[iy1:qy1, qx0:qx1, :3] = arr[iy1 - 1 : iy1, qx0:qx1, :3]

    arr[:, :, 3] = 1.0
    img.pixels.foreach_set(arr.ravel())
    img.update()


def save_image_as_webp(img: bpy.types.Image, out_path: str, quality: int = 86) -> int:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    buf = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = buf.reshape((img.size[1], img.size[0], 4))
    rgb = arr[:, :, :3]
    print(
        f"[bake] {os.path.basename(out_path)} stats: "
        f"avg=({rgb[:,:,0].mean():.3f},{rgb[:,:,1].mean():.3f},{rgb[:,:,2].mean():.3f}) "
        f"min={rgb.min():.3f} max={rgb.max():.3f}"
    )

    scene = bpy.context.scene
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.quality = quality
    img.filepath_raw = out_path
    img.file_format = "WEBP"
    img.save()
    size = os.path.getsize(out_path)
    print(f"[bake] Wrote {out_path} ({size:,} bytes)")
    return size


def run_bake_pass(
    shell_obj,
    mat_bundles,
    pass_name: str,
    bake_type: str,
    out_filename: str,
    use_emit_ao: bool = False,
    smooth_sigma: float = 4.2,
    soft_tonemap: bool = True,
):
    img = bpy.data.images.new(
        name=f"BakeImg_{pass_name}",
        width=BAKE_RES,
        height=BAKE_RES,
        alpha=False,
        float_buffer=True,
    )
    img.colorspace_settings.name = "sRGB"

    for mat, bsdf, emit, out, tex in mat_bundles:
        nt = mat.node_tree
        tex.image = img
        for n in nt.nodes:
            n.select = False
        tex.select = True
        nt.nodes.active = tex
        for link in list(out.inputs["Surface"].links):
            nt.links.remove(link)
        if use_emit_ao:
            nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
        else:
            nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bpy.ops.object.select_all(action="DESELECT")
    shell_obj.select_set(True)
    bpy.context.view_layer.objects.active = shell_obj

    scene = bpy.context.scene
    if bake_type == "DIFFUSE":
        scene.render.bake.use_pass_direct = True
        scene.render.bake.use_pass_indirect = True
        scene.render.bake.use_pass_color = False
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
    else:
        bpy.ops.object.bake(type="EMIT")

    denoise_and_extend_atlas(img, sigma=smooth_sigma, soft_tonemap=soft_tonemap)
    out_path = os.path.join(OUT_DIR, out_filename)
    size = save_image_as_webp(img, out_path, quality=84)
    bpy.data.images.remove(img)
    return size


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(SRC_DIR, exist_ok=True)

    clear_scene_safely()
    configure_cycles(samples=64)
    shell_obj, mat_bundles = build_shell_and_occluders()

    # 1. Architectural AO pass (velvety corner crevices, eaves, window reveal)
    clear_lights()
    set_world_color((1.0, 1.0, 1.0), 1.0)
    run_bake_pass(
        shell_obj, mat_bundles, "ao", "EMIT",
        "room_01_attic_nook_ao.webp", use_emit_ao=True,
        smooth_sigma=2.0, soft_tonemap=False,
    )

    # 2. Morning Indirect GI Lightmap (fresh cool-warm daylight + warm oak floor bounce)
    clear_lights()
    set_world_color((0.86, 0.92, 1.0), 0.20)
    add_area_light(
        "MorningWindowPortal",
        loc_three=(2.30, 1.66, -0.35),
        target_three=(1.80, 0.45, 2.35),
        color=(1.0, 0.96, 0.88),
        energy=44.0,
        size_x=1.05,
        size_y=1.05,
        spread_deg=122.0,
    )
    add_area_light(
        "MorningTopSkySoft",
        loc_three=(2.2, 2.90, 2.2),
        target_three=(1.8, 0.0, 1.8),
        color=(0.94, 0.96, 1.0),
        energy=22.0,
        size_x=3.2,
        size_y=3.2,
        spread_deg=155.0,
    )
    run_bake_pass(
        shell_obj, mat_bundles, "morning", "DIFFUSE",
        "room_01_attic_nook_morning.webp", use_emit_ao=False,
        smooth_sigma=4.8, soft_tonemap=True,
    )

    # 3. Golden Hour Indirect GI Lightmap (honey-amber sunset sweep + apricot floor-to-wall bounce)
    clear_lights()
    set_world_color((0.92, 0.56, 0.32), 0.17)
    add_area_light(
        "GoldenWindowPortal",
        loc_three=(2.58, 1.54, -0.38),
        target_three=(0.95, 0.25, 2.65),
        color=(1.0, 0.64, 0.26),
        energy=68.0,
        size_x=1.08,
        size_y=1.02,
        spread_deg=108.0,
    )
    add_area_light(
        "GoldenTopBounce",
        loc_three=(2.1, 2.85, 2.1),
        target_three=(1.8, 0.0, 1.8),
        color=(1.0, 0.72, 0.44),
        energy=14.0,
        size_x=3.0,
        size_y=3.0,
        spread_deg=155.0,
    )
    run_bake_pass(
        shell_obj, mat_bundles, "golden_hour", "DIFFUSE",
        "room_01_attic_nook_golden_hour.webp", use_emit_ao=False,
        smooth_sigma=4.8, soft_tonemap=True,
    )

    # 4. Rainy Night Indirect GI Lightmap (cool moonlit window vs gentle warm fairy-lights & desk corner)
    clear_lights()
    set_world_color((0.14, 0.22, 0.42), 0.16)
    add_area_light(
        "NightMoonPortal",
        loc_three=(2.20, 1.65, -0.35),
        target_three=(2.10, 0.35, 2.30),
        color=(0.45, 0.66, 1.0),
        energy=32.0,
        size_x=1.06,
        size_y=1.04,
        spread_deg=124.0,
    )
    add_area_light(
        "NightFairyWash",
        loc_three=(2.0, 2.52, 0.22),
        target_three=(2.0, 1.75, 0.0),
        color=(1.0, 0.66, 0.26),
        energy=11.0,
        size_x=3.35,
        size_y=0.22,
        spread_deg=155.0,
    )
    add_point_light(
        "NightDeskCornerBounce",
        loc_three=(0.76, 1.15, 0.65),
        color=(1.0, 0.68, 0.32),
        energy=13.0,
        radius=0.65,
    )
    add_point_light(
        "NightCornerMoonFill",
        loc_three=(3.15, 1.45, 0.95),
        color=(0.42, 0.58, 0.92),
        energy=8.5,
        radius=0.85,
    )
    run_bake_pass(
        shell_obj, mat_bundles, "rainy_night", "DIFFUSE",
        "room_01_attic_nook_rainy_night.webp", use_emit_ao=False,
        smooth_sigma=5.2, soft_tonemap=True,
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print(f"[bake] Saved source blend: {BLEND_PATH}")


main()
