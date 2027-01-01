"""
Offline studio thumbnail renderer for all 22 placeable Cozy Room catalog items.
Imports the 6 real sculpted .glb Hero models directly and builds faithful matching
stylized-realism studio props for the remaining 16 procedural items so every card
in the Phase 3 Renovation Notebook Decor Catalog shows a crisp 224x224 WebP 3D render.

Usage (inside Blender 5.3 via official Blender Lab MCP — NEVER calls read_factory_settings):
  exec(open(r"e:\game\assets-src\catalog_thumbnails\render_catalog_thumbnails.py", encoding="utf-8").read())
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

ROOT = r"e:\game"
MODELS_DIR = os.path.join(ROOT, "public", "models")
OUT_DIR = os.path.join(ROOT, "public", "textures", "thumbnails")
SRC_DIR = os.path.join(ROOT, "assets-src", "catalog_thumbnails")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(SRC_DIR, exist_ok=True)

STUDIO_COL_NAME = "CozyThumbStudio"
ITEM_COL_NAME = "CozyThumbItem"


def hex_to_linear(hex_str: str):
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))

    def srgb_to_lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


def clear_collection(col_name: str):
    col = bpy.data.collections.get(col_name)
    if col is None:
        return
    for obj in list(col.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    if col.name in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.unlink(col)
    bpy.data.collections.remove(col)


def clear_all_scene_objects():
    # Safe cleanup without ever calling read_factory_settings()
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        if col.name in bpy.context.scene.collection.children:
            bpy.context.scene.collection.children.unlink(col)
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)


def get_or_create_col(name: str):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    return col


def make_mat(name: str, hex_color: str, roughness=0.58, metallic=0.0, emission_hex=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_linear(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission_hex and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = hex_to_linear(emission_hex)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_box(col, name, size, loc, rot=(0, 0, 0), mat=None, bevel=0.012):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=min(bevel, min(size) * 0.3),
            segments=2,
            affect="EDGES",
            clamp_overlap=True,
        )
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def add_cyl(col, name, radius, depth, loc, rot=(0, 0, 0), mat=None, segs=24, radius2=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    r2 = radius if radius2 is None else radius2
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=radius,
        radius2=r2,
        depth=depth,
    )
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def add_sphere(col, name, scale, loc, rot=(0, 0, 0), mat=None, segs=20):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=segs // 2, radius=1.0)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def setup_studio():
    clear_all_scene_objects()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type in ("OPTIX", "CUDA")
        scene.cycles.device = "GPU"
    except Exception:
        scene.cycles.device = "CPU"

    scene.cycles.samples = 28
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 4

    scene.render.resolution_x = 224
    scene.render.resolution_y = 224
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 82
    scene.render.film_transparent = True

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.05

    # Warm cream sketchbook studio world — uniform bright paper background with zero horizon band
    world = scene.world
    if world is None:
        world = bpy.data.worlds.new("CozyThumbWorld")
        scene.world = world
    world.use_nodes = True
    wnodes = world.node_tree.nodes
    wnodes.clear()
    bg = wnodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = hex_to_linear("#F6EFE2")
    bg.inputs["Strength"].default_value = 1.0
    wout = wnodes.new("ShaderNodeOutputWorld")
    world.node_tree.links.new(bg.outputs["Background"], wout.inputs["Surface"])

    studio_col = get_or_create_col(STUDIO_COL_NAME)

    # Seamless shadow catcher over transparent RGBA film -> floats seamlessly on any paper card!
    scene.render.film_transparent = True
    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.name = "StudioShadowCatcher"
    floor.is_shadow_catcher = True
    for c in list(floor.users_collection):
        c.objects.unlink(floor)
    studio_col.objects.link(floor)

    # 3-point warm cozy studio lights
    def add_area(name, loc, target, energy, color_hex, size_x, size_y):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.color = hex_to_linear(color_hex)[:3]
        ldata.shape = "RECTANGLE"
        ldata.size = size_x
        ldata.size_y = size_y
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        studio_col.objects.link(lobj)
        return lobj

    add_area("KeyWarm", (2.6, -2.8, 3.2), (0, 0, 0.35), 240.0, "#FFF1D6", 2.2, 2.2)
    add_area("FillSoft", (-3.0, -1.8, 2.2), (0, 0, 0.3), 85.0, "#EBF2FA", 2.8, 2.0)
    add_area("RimAmber", (-1.4, 2.8, 2.6), (0, 0, 0.35), 110.0, "#FFD9A6", 2.0, 1.4)

    # Studio Camera
    cdata = bpy.data.cameras.new("ThumbCam")
    cdata.lens = 58.0
    cam = bpy.data.objects.new("ThumbCam", cdata)
    studio_col.objects.link(cam)
    scene.camera = cam
    return cam


def get_collection_bounds(col):
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    found = False
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in col.objects:
        if obj.type != "MESH":
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        for corner in eval_obj.bound_box:
            wc = eval_obj.matrix_world @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)
            found = True
    if not found:
        return Vector((0, 0, 0)), Vector((0.5, 0.5, 0.5))
    return min_v, max_v


def center_and_ground_collection(col):
    min_v, max_v = get_collection_bounds(col)
    cx = (min_v.x + max_v.x) * 0.5
    cy = (min_v.y + max_v.y) * 0.5
    min_z = min_v.z
    offset = Vector((-cx, -cy, -min_z))
    roots = [o for o in col.objects if o.parent is None]
    for r in roots:
        r.location += offset
    bpy.context.view_layer.update()


def frame_camera(cam, col, yaw_deg=36.0, pitch_deg=24.0, fill=0.76):
    min_v, max_v = get_collection_bounds(col)
    center = (min_v + max_v) * 0.5
    size = max_v - min_v
    radius = max(size.length * 0.5, 0.08)

    fov = cam.data.angle
    dist = (radius / math.sin(fov * 0.5)) / fill
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)

    # Blender coordinates: -Y is front (glTF +Z maps to Blender +Y or -Y depending on import; adjust via yaw)
    dir_vec = Vector((
        math.sin(yaw) * math.cos(pitch),
        -math.cos(yaw) * math.cos(pitch),
        math.sin(pitch),
    ))
    cam.location = center + dir_vec * dist
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()


def build_procedural_item(col, item_id: str):
    if item_id == "bookshelf_tall":
        wood = make_mat("BS_Wood", "#9E6B40", 0.52)
        back = make_mat("BS_Back", "#754C2C", 0.62)
        # Side panels, top, bottom, back
        add_box(col, "SideL", (0.04, 0.36, 1.82), (-0.46, 0, 0.91), mat=wood)
        add_box(col, "SideR", (0.04, 0.36, 1.82), (0.46, 0, 0.91), mat=wood)
        add_box(col, "Back", (0.90, 0.02, 1.80), (0, 0.17, 0.91), mat=back, bevel=0.002)
        for z in (0.06, 0.48, 0.90, 1.32, 1.80):
            add_box(col, f"Shelf_{z}", (0.94, 0.36, 0.035), (0, 0, z), mat=wood, bevel=0.008)
        book_colors = ["#4E6E75", "#B85D43", "#D9A441", "#5E8058", "#8B5E6B", "#E6D7BE", "#C97B63"]
        b_mats = [make_mat(f"Bk_{i}", c, 0.82) for i, c in enumerate(book_colors)]
        idx = 0
        for row_i, z in enumerate((0.498, 0.918, 1.338)):
            x = -0.37
            for b in range(11):
                w = 0.044 + ((b * 7 + row_i * 3) % 3) * 0.012
                h = 0.22 + ((b * 5 + row_i * 2) % 4) * 0.03
                if x + w > 0.38:
                    break
                tilt = math.radians(-12) if (b == 8 and row_i == 1) else 0.0
                add_box(col, f"Book_{row_i}_{b}", (w, 0.21, h), (x + w * 0.5, -0.02, z + h * 0.5), rot=(0, tilt, 0), mat=b_mats[idx % len(b_mats)], bevel=0.005)
                x += w + 0.012
                idx += 1
        return (30.0, 16.0, 0.78)

    if item_id == "rug_woven_warm":
        terra = make_mat("Rug_Terra", "#C97B63", 0.92)
        cream = make_mat("Rug_Cream", "#EFE4D4", 0.92)
        ochre = make_mat("Rug_Ochre", "#D9A441", 0.90)
        add_box(col, "RugBase", (1.6, 1.12, 0.026), (0, 0, 0.013), mat=terra, bevel=0.01)
        add_box(col, "RugBorder", (1.38, 0.90, 0.029), (0, 0, 0.015), mat=cream, bevel=0.004)
        add_box(col, "RugInner", (1.24, 0.76, 0.031), (0, 0, 0.016), mat=terra, bevel=0.004)
        add_box(col, "RugDiamond", (0.34, 0.34, 0.034), (0, 0, 0.018), rot=(0, 0, math.radians(45)), mat=ochre, bevel=0.004)
        for i in range(-5, 6):
            y = i * 0.095
            add_box(col, f"FringeL_{i}", (0.09, 0.016, 0.012), (-0.84, y, 0.008), mat=cream, bevel=0.003)
            add_box(col, f"FringeR_{i}", (0.09, 0.016, 0.012), (0.84, y, 0.008), mat=cream, bevel=0.003)
        return (34.0, 44.0, 0.76)

    if item_id == "side_table_round":
        beech = make_mat("ST_Beech", "#D4A373", 0.48)
        dark = make_mat("ST_Dark", "#9C6F44", 0.55)
        add_cyl(col, "Top", 0.27, 0.032, (0, 0, 0.535), mat=beech, segs=36)
        add_cyl(col, "Apron", 0.16, 0.025, (0, 0, 0.505), mat=dark, segs=24)
        for i in range(3):
            ang = math.radians(i * 120 + 25)
            lx = math.cos(ang) * 0.15
            ly = math.sin(ang) * 0.15
            tilt_x = -math.sin(ang) * math.radians(8)
            tilt_y = math.cos(ang) * math.radians(8)
            add_cyl(col, f"Leg_{i}", 0.018, 0.52, (lx, ly, 0.26), rot=(tilt_x, tilt_y, 0), mat=dark, radius2=0.025)
        return (32.0, 24.0, 0.76)

    if item_id == "plant_pothos_small":
        pot = make_mat("Pothos_Pot", "#EFE5D5", 0.36)
        soil = make_mat("Pothos_Soil", "#47362A", 0.94)
        leaf1 = make_mat("Pothos_L1", "#4F7E4C", 0.44)
        leaf2 = make_mat("Pothos_L2", "#6FA064", 0.46)
        stem = make_mat("Pothos_Stem", "#3E663C", 0.65)
        add_cyl(col, "Pot", 0.068, 0.125, (0, 0, 0.063), mat=pot, radius2=0.088, segs=32)
        add_cyl(col, "Rim", 0.092, 0.018, (0, 0, 0.12), mat=pot, segs=32)
        add_cyl(col, "Soil", 0.082, 0.015, (0, 0, 0.115), mat=soil, segs=24)
        # Crown leaves rising densely from soil
        for i in range(12):
            a = i * 2.399
            r = 0.02 + (i % 3) * 0.028
            z = 0.145 + (i % 4) * 0.024
            add_sphere(col, f"CrownL_{i}", (0.044, 0.032, 0.008), (math.cos(a) * r, math.sin(a) * r, z), rot=(math.radians(24), math.radians(-18), a), mat=leaf1 if i % 2 == 0 else leaf2)
        # 3 lush trailing vine strands cascading down the front/sides
        for strand_i, base_ang in enumerate((-1.15, -0.55, 0.25)):
            for step in range(5):
                t = step / 4.0
                ang = base_ang + t * 0.25
                rad = 0.072 + t * 0.055
                z = 0.135 - t * 0.105
                px = math.cos(ang) * rad
                py = math.sin(ang) * rad
                add_sphere(col, f"VineStem_{strand_i}_{step}", (0.007, 0.007, 0.02), (px * 0.92, py * 0.92, z + 0.01), mat=stem, segs=8)
                add_sphere(col, f"VineLeaf_{strand_i}_{step}", (0.038 * (1.0 - t * 0.2), 0.028 * (1.0 - t * 0.2), 0.007), (px, py, z), rot=(math.radians(52), math.radians(15), ang), mat=leaf2 if step % 2 else leaf1)
        return (35.0, 24.0, 0.84)

    if item_id == "mug_ceramic":
        cream = make_mat("Mug_Cream", "#F4ECE0", 0.26)
        trim = make_mat("Mug_Trim", "#B16249", 0.30)
        coffee = make_mat("Mug_Coffee", "#4A2E1E", 0.14)
        add_cyl(col, "Body", 0.046, 0.104, (0, 0, 0.052), mat=cream, radius2=0.049, segs=36)
        # Open top lip torus so rich coffee inside is clearly visible!
        bpy.ops.mesh.primitive_torus_add(major_radius=0.0465, minor_radius=0.006, location=(0, 0, 0.103))
        lip = bpy.context.active_object
        lip.data.materials.append(trim)
        for c in list(lip.users_collection):
            c.objects.unlink(lip)
        col.objects.link(lip)
        add_cyl(col, "Coffee", 0.043, 0.004, (0, 0, 0.097), mat=coffee, segs=28)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.03, minor_radius=0.0085, location=(0.051, 0, 0.054), rotation=(math.radians(90), 0, 0))
        h = bpy.context.active_object
        h.data.materials.append(trim)
        for c in list(h.users_collection):
            c.objects.unlink(h)
        col.objects.link(h)
        return (28.0, 28.0, 0.80)

    if item_id == "books_stack":
        m1 = make_mat("BS1", "#4E6E75", 0.84)
        m2 = make_mat("BS2", "#C87D55", 0.84)
        m3 = make_mat("BS3", "#D9A441", 0.82)
        pages = make_mat("Pages", "#F5ECE0", 0.90)
        specs = [
            (0.24, 0.17, 0.048, 0.024, 0.0, m1),
            (0.22, 0.16, 0.042, 0.069, 9.0, m2),
            (0.20, 0.145, 0.038, 0.109, -11.0, m3),
        ]
        for i, (w, d, h, z, yaw, mat) in enumerate(specs):
            add_box(col, f"Cover_{i}", (w, d, h), (0, 0, z), rot=(0, 0, math.radians(yaw)), mat=mat, bevel=0.006)
            add_box(col, f"Pages_{i}", (w * 0.94, d * 0.90, h * 0.76), (0.005, -0.005, z), rot=(0, 0, math.radians(yaw)), mat=pages, bevel=0.002)
        return (34.0, 26.0, 0.75)

    if item_id == "frame_art_large":
        frame = make_mat("Fr_Wood", "#7A5638", 0.50)
        mat_p = make_mat("Fr_Mat", "#F3ECDE", 0.88)
        art_bg = make_mat("Fr_Bg", "#DCE3D3", 0.85)
        leaf = make_mat("Fr_Leaf", "#486E4A", 0.70)
        sun = make_mat("Fr_Sun", "#D9944C", 0.72)
        add_box(col, "Outer", (0.62, 0.035, 0.74), (0, 0, 0.37), mat=frame, bevel=0.008)
        add_box(col, "Mat", (0.52, 0.038, 0.64), (0, -0.003, 0.37), mat=mat_p, bevel=0.002)
        add_box(col, "ArtBg", (0.40, 0.040, 0.50), (0, -0.005, 0.37), mat=art_bg, bevel=0.001)
        add_cyl(col, "Sun", 0.075, 0.004, (0.08, -0.026, 0.48), rot=(math.radians(90), 0, 0), mat=sun)
        add_sphere(col, "Leaf1", (0.09, 0.005, 0.14), (-0.04, -0.027, 0.34), rot=(0, math.radians(18), 0), mat=leaf)
        add_sphere(col, "Leaf2", (0.07, 0.005, 0.11), (0.07, -0.027, 0.28), rot=(0, math.radians(-26), 0), mat=leaf)
        return (18.0, 14.0, 0.78)

    if item_id == "frame_photo_small":
        frame = make_mat("FP_Wood", "#9C7248", 0.48)
        mat_p = make_mat("FP_Mat", "#F7F1E5", 0.88)
        sky = make_mat("FP_Sky", "#EAB987", 0.84)
        roof = make_mat("FP_Roof", "#7A4C3A", 0.78)
        add_box(col, "Outer", (0.46, 0.03, 0.38), (0, 0, 0.19), mat=frame, bevel=0.007)
        add_box(col, "Mat", (0.38, 0.033, 0.30), (0, -0.003, 0.19), mat=mat_p, bevel=0.002)
        add_box(col, "Sky", (0.30, 0.035, 0.22), (0, -0.005, 0.19), mat=sky, bevel=0.001)
        add_box(col, "Roof", (0.30, 0.006, 0.09), (0, -0.024, 0.13), mat=roof, bevel=0.001)
        return (18.0, 14.0, 0.76)

    if item_id == "sofa_boucle":
        boucle = make_mat("Sofa_Boucle", "#EFE7DA", 0.92)
        pillow = make_mat("Sofa_Pillow", "#C97B63", 0.90)
        walnut = make_mat("Sofa_Walnut", "#7A5132", 0.50)
        add_box(col, "Base", (1.42, 0.72, 0.18), (0, 0, 0.25), mat=boucle, bevel=0.04)
        add_box(col, "SeatL", (0.64, 0.64, 0.16), (-0.33, -0.04, 0.40), mat=boucle, bevel=0.055)
        add_box(col, "SeatR", (0.64, 0.64, 0.16), (0.33, -0.04, 0.40), mat=boucle, bevel=0.055)
        add_box(col, "BackL", (0.64, 0.22, 0.40), (-0.33, 0.24, 0.62), rot=(math.radians(-10), 0, 0), mat=boucle, bevel=0.06)
        add_box(col, "BackR", (0.64, 0.22, 0.40), (0.33, 0.24, 0.62), rot=(math.radians(-10), 0, 0), mat=boucle, bevel=0.06)
        add_box(col, "ArmL", (0.18, 0.72, 0.42), (-0.68, 0, 0.44), mat=boucle, bevel=0.06)
        add_box(col, "ArmR", (0.18, 0.72, 0.42), (0.68, 0, 0.44), mat=boucle, bevel=0.06)
        add_box(col, "ThrowPillow", (0.28, 0.11, 0.26), (0.45, 0.08, 0.58), rot=(math.radians(-18), math.radians(-14), math.radians(-22)), mat=pillow, bevel=0.045)
        for sx in (-0.62, 0.62):
            for sy in (-0.28, 0.28):
                add_cyl(col, f"Leg_{sx}_{sy}", 0.022, 0.17, (sx, sy, 0.085), mat=walnut, radius2=0.032)
        return (32.0, 22.0, 0.78)

    if item_id == "coffee_table_walnut":
        walnut = make_mat("CT_Walnut", "#8B5A34", 0.46)
        dark = make_mat("CT_Dark", "#633E22", 0.54)
        add_box(col, "Top", (1.0, 0.52, 0.045), (0, 0, 0.40), mat=walnut, bevel=0.015)
        add_box(col, "Shelf", (0.82, 0.36, 0.025), (0, 0, 0.16), mat=dark, bevel=0.008)
        for sx in (-0.42, 0.42):
            for sy in (-0.20, 0.20):
                add_cyl(col, f"Leg_{sx}_{sy}", 0.018, 0.39, (sx, sy, 0.195), mat=dark, radius2=0.028)
        return (34.0, 26.0, 0.76)

    if item_id == "lamp_floor_arc":
        brass = make_mat("FL_Brass", "#C9A449", 0.34, metallic=0.80)
        shade = make_mat("FL_Shade", "#FAF0DC", 0.85, emission_hex="#FFE1AE", emission_strength=0.75)
        add_cyl(col, "Base", 0.19, 0.035, (-0.12, 0, 0.018), mat=brass, segs=32)
        add_cyl(col, "Pole", 0.018, 1.38, (-0.12, 0, 0.70), mat=brass)
        add_cyl(col, "Arm", 0.015, 0.44, (0.04, 0, 1.48), rot=(0, math.radians(66), 0), mat=brass)
        add_cyl(col, "Shade", 0.20, 0.27, (0.20, 0, 1.35), mat=shade, radius2=0.13, segs=32)
        return (26.0, 16.0, 0.84)

    if item_id == "candle_cluster_amber":
        tray = make_mat("Cn_Tray", "#D9CCBC", 0.42)
        wax1 = make_mat("Cn_W1", "#F3D28B", 0.56)
        wax2 = make_mat("Cn_W2", "#E6B96E", 0.58)
        flame = make_mat("Cn_Fl", "#FFF2CC", 0.2, emission_hex="#FFAA44", emission_strength=4.5)
        add_cyl(col, "Tray", 0.115, 0.016, (0, 0, 0.008), mat=tray, segs=32)
        candles = [(-0.032, 0.015, 0.03, 0.14, wax1), (0.036, 0.018, 0.026, 0.105, wax2), (0.004, -0.04, 0.024, 0.075, wax1)]
        for i, (cx, cy, r, h, m) in enumerate(candles):
            add_cyl(col, f"Wax_{i}", r, h, (cx, cy, 0.016 + h * 0.5), mat=m, segs=24)
            add_sphere(col, f"Flame_{i}", (0.009, 0.009, 0.018), (cx, cy, 0.016 + h + 0.02), mat=flame)
        return (32.0, 26.0, 0.74)

    if item_id == "cushion_floor_pouf":
        knit = make_mat("Pouf_Knit", "#D68C6B", 0.94)
        cream = make_mat("Pouf_Trim", "#F1E3D0", 0.92)
        add_sphere(col, "Body", (0.28, 0.28, 0.16), (0, 0, 0.16), mat=knit, segs=28)
        for i in range(12):
            a = math.radians(i * 30)
            add_sphere(col, f"Rib_{i}", (0.055, 0.26, 0.155), (math.cos(a) * 0.04, math.sin(a) * 0.04, 0.16), rot=(0, 0, a), mat=knit, segs=16)
        add_sphere(col, "Button", (0.04, 0.04, 0.018), (0, 0, 0.315), mat=cream, segs=16)
        return (32.0, 28.0, 0.74)

    if item_id == "shelf_wall_oak":
        oak = make_mat("WS_Oak", "#AE7A4A", 0.48)
        pot = make_mat("WS_Pot", "#EFE5D5", 0.38)
        leaf = make_mat("WS_Leaf", "#648C60", 0.50)
        b1 = make_mat("WS_B1", "#54747A", 0.84)
        b2 = make_mat("WS_B2", "#C97B63", 0.84)
        add_box(col, "Plank", (0.96, 0.22, 0.042), (0, 0, 0.04), mat=oak, bevel=0.008)
        add_cyl(col, "MiniPot", 0.052, 0.085, (-0.28, 0, 0.104), mat=pot, radius2=0.062)
        for i in range(6):
            a = math.radians(i * 60)
            add_sphere(col, f"ML_{i}", (0.042, 0.028, 0.015), (-0.28 + math.cos(a) * 0.045, math.sin(a) * 0.045, 0.165), rot=(0.4, 0, a), mat=leaf)
        add_box(col, "SB1", (0.04, 0.15, 0.19), (0.14, 0, 0.155), mat=b1, bevel=0.005)
        add_box(col, "SB2", (0.042, 0.15, 0.175), (0.21, 0, 0.147), rot=(0, math.radians(-14), 0), mat=b2, bevel=0.005)
        return (26.0, 22.0, 0.78)

    if item_id == "cat_bed_cozy":
        reed = make_mat("CB_Reed", "#C79B68", 0.84)
        fleece = make_mat("CB_Fleece", "#F5ECE0", 0.96)
        yarn = make_mat("CB_Yarn", "#C97355", 0.92)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.22, minor_radius=0.068, location=(0, 0, 0.095))
        rim = bpy.context.active_object
        rim.data.materials.append(reed)
        for c in list(rim.users_collection):
            c.objects.unlink(rim)
        col.objects.link(rim)
        add_cyl(col, "Base", 0.24, 0.06, (0, 0, 0.03), mat=reed, segs=28)
        add_sphere(col, "Cushion", (0.18, 0.18, 0.065), (0, 0, 0.08), mat=fleece, segs=24)
        add_sphere(col, "Yarn", (0.048, 0.048, 0.048), (0.07, -0.05, 0.135), mat=yarn, segs=18)
        return (32.0, 32.0, 0.75)

    if item_id == "easel_artist_wood":
        wood = make_mat("Ea_Wood", "#A87444", 0.50)
        canvas = make_mat("Ea_Canvas", "#F5EEE0", 0.88)
        green = make_mat("Ea_Green", "#5A8259", 0.72)
        ochre = make_mat("Ea_Ochre", "#DDA04A", 0.72)
        add_box(col, "LegL", (0.042, 0.042, 1.48), (-0.20, -0.06, 0.72), rot=(math.radians(-10), math.radians(-8), 0), mat=wood, bevel=0.006)
        add_box(col, "LegR", (0.042, 0.042, 1.48), (0.20, -0.06, 0.72), rot=(math.radians(-10), math.radians(8), 0), mat=wood, bevel=0.006)
        add_box(col, "LegBack", (0.04, 0.04, 1.38), (0, 0.28, 0.66), rot=(math.radians(22), 0, 0), mat=wood, bevel=0.006)
        add_box(col, "Ledge", (0.62, 0.07, 0.042), (0, -0.14, 0.62), rot=(math.radians(-10), 0, 0), mat=wood, bevel=0.006)
        add_box(col, "Canvas", (0.50, 0.028, 0.64), (0, -0.11, 0.96), rot=(math.radians(-10), 0, 0), mat=canvas, bevel=0.004)
        add_sphere(col, "Stroke1", (0.11, 0.005, 0.14), (-0.06, -0.128, 0.96), rot=(math.radians(-10), math.radians(15), 0), mat=green)
        add_cyl(col, "Stroke2", 0.065, 0.004, (0.08, -0.14, 1.07), rot=(math.radians(80), 0, 0), mat=ochre)
        return (28.0, 18.0, 0.78)

    if item_id == "teapot_ceramic_set":
        oak = make_mat("TP_Oak", "#B47D4A", 0.48)
        celadon = make_mat("TP_Celadon", "#7A9A78", 0.24)
        cream = make_mat("TP_Cream", "#EFE8DC", 0.28)
        brass = make_mat("TP_Brass", "#C9A449", 0.34, metallic=0.8)
        add_cyl(col, "Tray", 0.165, 0.016, (0, 0, 0.008), mat=oak, segs=32)
        # Teapot body + spout + lid + handle
        add_sphere(col, "PotBody", (0.072, 0.072, 0.06), (-0.025, 0.01, 0.068), mat=celadon, segs=24)
        add_cyl(col, "PotLid", 0.036, 0.016, (-0.025, 0.01, 0.128), mat=cream, segs=20)
        add_sphere(col, "PotKnob", (0.013, 0.013, 0.013), (-0.025, 0.01, 0.144), mat=brass, segs=12)
        add_cyl(col, "Spout", 0.016, 0.065, (-0.095, 0.01, 0.095), rot=(0, math.radians(-58), 0), mat=celadon, radius2=0.009, segs=16)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.042, minor_radius=0.008, location=(0.042, 0.01, 0.075), rotation=(math.radians(90), 0, 0))
        hdl = bpy.context.active_object
        hdl.data.materials.append(celadon)
        for c in list(hdl.users_collection):
            c.objects.unlink(hdl)
        col.objects.link(hdl)
        # Two matching teacups
        add_cyl(col, "Cup1", 0.024, 0.042, (0.065, -0.055, 0.037), mat=cream, radius2=0.028, segs=20)
        add_cyl(col, "Cup2", 0.024, 0.042, (0.015, -0.09, 0.037), mat=celadon, radius2=0.028, segs=20)
        return (34.0, 26.0, 0.74)

    raise ValueError(f"Unknown procedural thumbnail id: {item_id}")


HERO_BLENDS = [
    ("desk_oak", 34.0, 24.0, 0.84),
    ("armchair_mustard", 34.0, 22.0, 0.84),
    ("lamp_desk_warm", 32.0, 18.0, 0.82),
    ("plant_monstera", 32.0, 20.0, 0.84),
    ("vinyl_player_retro", 34.0, 28.0, 0.84),
    ("bookshelf_tall", 28.0, 14.0, 0.86),
    ("rug_woven_warm", 32.0, 46.0, 0.78),
    ("side_table_round", 32.0, 22.0, 0.84),
    ("frame_art_large", 22.0, 12.0, 0.84),
    ("frame_photo_small", 22.0, 12.0, 0.84),
    ("plant_pothos_small", 32.0, 22.0, 0.84),
    ("mug_ceramic", 34.0, 22.0, 0.82),
    ("books_stack", 34.0, 24.0, 0.84),
]

PROCEDURAL_ITEMS = [
    "teapot_ceramic_set",
    "sofa_boucle",
    "coffee_table_walnut",
    "lamp_floor_arc",
    "candle_cluster_amber",
    "cushion_floor_pouf",
    "shelf_wall_oak",
    "cat_bed_cozy",
    "easel_artist_wood",
]


SKIP_BLEND_OBJ_PREFIXES = ("Studio", "Backdrop", "Ground", "Floor", "Cam", "Key", "Fill", "Rim", "Light", "Sun", "TurntableStage")


def append_hero_from_blend(item_col, item_id: str):
    blend_path = os.path.join(ROOT, "assets-src", item_id, f"{item_id}.blend")
    with bpy.data.libraries.load(blend_path, link=False) as (data_from, data_to):
        names = [
            n
            for n in data_from.objects
            if not any(n.startswith(p) for p in SKIP_BLEND_OBJ_PREFIXES)
        ]
        data_to.objects = names

    kept = []
    for obj in data_to.objects:
        if obj is None:
            continue
        if obj.type not in ("MESH", "ARMATURE", "EMPTY"):
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        # Skip huge stage planes if named differently
        if obj.type == "MESH" and max(obj.dimensions) > 3.0:
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        obj.hide_render = False
        obj.hide_viewport = False
        item_col.objects.link(obj)
        kept.append(obj)
        if item_id == "lamp_desk_warm" and obj.type == "MESH":
            for mat in obj.data.materials:
                if mat and mat.use_nodes:
                    for node in mat.node_tree.nodes:
                        if node.type == "BSDF_PRINCIPLED":
                            node.inputs["Emission Strength"].default_value = 3.2
    return kept


def render_all():
    cam = setup_studio()
    scene = bpy.context.scene
    rendered = []

    # 1) Render the 5 real sculpted Hero .blend models
    for item_id, yaw, pitch, fill in HERO_BLENDS:
        clear_collection(ITEM_COL_NAME)
        item_col = get_or_create_col(ITEM_COL_NAME)
        append_hero_from_blend(item_col, item_id)
        bpy.context.view_layer.update()
        center_and_ground_collection(item_col)
        frame_camera(cam, item_col, yaw_deg=yaw, pitch_deg=pitch, fill=fill)

        out_path = os.path.join(OUT_DIR, f"{item_id}.webp")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        rendered.append((item_id, os.path.getsize(out_path)))

    # 2) Render teapot + 16 matching stylized studio props
    for item_id in PROCEDURAL_ITEMS:
        clear_collection(ITEM_COL_NAME)
        item_col = get_or_create_col(ITEM_COL_NAME)
        yaw, pitch, fill = build_procedural_item(item_col, item_id)
        bpy.context.view_layer.update()
        center_and_ground_collection(item_col)
        frame_camera(cam, item_col, yaw_deg=yaw, pitch_deg=pitch, fill=fill)

        out_path = os.path.join(OUT_DIR, f"{item_id}.webp")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        rendered.append((item_id, os.path.getsize(out_path)))

    clear_collection(ITEM_COL_NAME)
    total_kb = sum(sz for _, sz in rendered) / 1024.0
    print(f"Rendered {len(rendered)} catalog thumbnails ({total_kb:.1f} KB total):")
    for item_id, sz in rendered:
        print(f"  {item_id}.webp: {sz / 1024.0:.1f} KB")

    # Build a 6x4 contact sheet PNG for visual QA inspection
    try:
        import numpy as np

        cols, rows, tile = 6, 4, 224
        # Warm cream cotton paper backdrop for contact sheet preview
        bg_rgb = np.array([246 / 255.0, 239 / 255.0, 226 / 255.0], dtype=np.float32)
        sheet = np.ones((rows * tile, cols * tile, 4), dtype=np.float32)
        sheet[:, :, :3] = bg_rgb
        for idx, (item_id, _) in enumerate(rendered):
            r = idx // cols
            c = idx % cols
            img_path = os.path.join(OUT_DIR, f"{item_id}.webp")
            img = bpy.data.images.load(img_path, check_existing=False)
            pix = np.array(img.pixels[:], dtype=np.float32).reshape((tile, tile, 4))
            alpha = pix[:, :, 3:4]
            comp_rgb = pix[:, :, :3] * alpha + bg_rgb * (1.0 - alpha)
            y0 = (rows - 1 - r) * tile
            x0 = c * tile
            sheet[y0 : y0 + tile, x0 : x0 + tile, :3] = np.clip(comp_rgb, 0.0, 1.0)
            bpy.data.images.remove(img)

        out_img = bpy.data.images.new("ThumbContactSheet", width=cols * tile, height=rows * tile, alpha=False)
        out_img.pixels.foreach_set(sheet.ravel())
        out_img.filepath_raw = os.path.join(SRC_DIR, "contact_sheet_22.png")
        out_img.file_format = "PNG"
        out_img.save()
        bpy.data.images.remove(out_img)
        print("Saved contact sheet: assets-src/catalog_thumbnails/contact_sheet_22.png")
    except Exception as exc:
        print(f"Contact sheet skipped: {exc}")


def render_single_hero(item_id: str):
    match = next((h for h in HERO_BLENDS if h[0] == item_id), None)
    if match is None:
        raise ValueError(f"Unknown hero blend id: {item_id}")
    _, yaw, pitch, fill = match
    cam = setup_studio()
    scene = bpy.context.scene
    clear_collection(ITEM_COL_NAME)
    item_col = get_or_create_col(ITEM_COL_NAME)
    append_hero_from_blend(item_col, item_id)
    bpy.context.view_layer.update()
    center_and_ground_collection(item_col)
    frame_camera(cam, item_col, yaw_deg=yaw, pitch_deg=pitch, fill=fill)
    out_path = os.path.join(OUT_DIR, f"{item_id}.webp")
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    clear_collection(ITEM_COL_NAME)
    print(f"Refreshed single hero thumbnail: {out_path} ({os.path.getsize(out_path)/1024.0:.1f} KB)")


if __name__ == "__main__":
    render_all()
