"""
Cozy Room — Auto-Framing 4-Angle + Close-Up + Silhouette Studio Audit Renderer

Generates deterministic studio turnaround PNGs for visual self-critique in
Blender 5.3+ (Cycles OptiX/CUDA or EEVEE) and cleans up every temporary camera,
light, backdrop, and override material afterward so the `.blend` stays spotless.

Usage inside `build_<catalog_id>.py` or Blender MCP `execute_blender_code`:
    import os, sys
    sys.path.insert(0, os.path.join(r"E:\\game", ".agents", "skills", "blender-visual-critique-loop", "scripts"))
    import render_turntable_audit as audit

    audit.render_audit_views(
        target_objects=[asset_obj],
        render_dir=r"E:\\game\\assets-src\\<catalog_id>\\renders",
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
    )
"""

from __future__ import annotations

import math
import os
from typing import Iterable, Optional

import bpy
from mathutils import Vector


def _compute_world_bounds(objs: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    mins = Vector((float("inf"), float("inf"), float("inf")))
    maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
    for obj in objs:
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    if not math.isfinite(mins.x):
        return Vector((-0.5, -0.5, 0.0)), Vector((0.5, 0.5, 1.0))
    return mins, maxs


def _set_render_engine(scene: bpy.types.Scene, engine: str, samples: int) -> None:
    if engine.upper() == "EEVEE":
        for candidate in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            try:
                scene.render.engine = candidate
                break
            except TypeError:
                continue
        if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = max(16, samples)
        return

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


def _add_area_light(
    scene: bpy.types.Scene,
    name: str,
    loc: Vector,
    target: Vector,
    energy: float,
    size: float,
    color: tuple[float, float, float],
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name, type="AREA")
    ldata.energy = energy
    ldata.size = size
    ldata.color = color
    lobj = bpy.data.objects.new(name, ldata)
    scene.collection.objects.link(lobj)
    lobj.location = loc
    lobj.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
    return lobj


def render_audit_views(
    target_objects: bpy.types.Object | Iterable[bpy.types.Object],
    render_dir: str,
    engine: str = "CYCLES",
    samples: int = 32,
    resolution: int = 768,
    include_silhouette: bool = True,
    closeup_focus: Optional[tuple[float, float, float]] = None,
) -> list[str]:
    """
    Auto-frames `target_objects` and renders:
      01_front_three_quarter.png
      02_back_three_quarter.png
      03_side_profile.png
      04_closeup_detail.png
      05_silhouette_check.png (when `include_silhouette=True`)
    Restores scene world, camera, and render settings cleanly afterward.
    """
    os.makedirs(render_dir, exist_ok=True)
    objs = (
        [target_objects]
        if isinstance(target_objects, bpy.types.Object)
        else list(target_objects)
    )
    if not objs:
        raise ValueError("render_audit_views requires at least one target object")

    scene = bpy.context.scene
    prev_world = scene.world
    prev_camera = scene.camera
    prev_res_x = scene.render.resolution_x
    prev_res_y = scene.render.resolution_y
    prev_pct = scene.render.resolution_percentage
    prev_fmt = scene.render.image_settings.file_format
    prev_trans = scene.render.film_transparent

    mins, maxs = _compute_world_bounds(objs)
    center = (mins + maxs) * 0.5
    extent = maxs - mins
    radius = max(extent.length * 0.5, 0.12)
    # Distance calibrated for 50mm lens on 36mm square sensor to fill ~68% of frame
    dist = radius * 3.15

    _set_render_engine(scene, engine=engine, samples=samples)
    scene.render.resolution_x = resolution
    scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.18

    studio_world = bpy.data.worlds.new("__AuditStudioWorld")
    studio_world.use_nodes = True
    bg = next(n for n in studio_world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.87, 0.81, 0.72, 1.0)
    bg.inputs["Strength"].default_value = 0.78
    scene.world = studio_world

    # Warm seamless studio floor just below Z_min
    floor_size = max(12.0, radius * 16.0)
    bpy.ops.mesh.primitive_plane_add(
        size=floor_size, location=(center.x, center.y, mins.z - 0.0005)
    )
    floor = bpy.context.active_object
    floor.name = "__AuditStudioFloor"
    fmat = bpy.data.materials.new("__AuditStudioFloorMat")
    fmat.use_nodes = True
    fbsdf = next(n for n in fmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    fbsdf.inputs["Base Color"].default_value = (0.84, 0.77, 0.67, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.92
    floor.data.materials.append(fmat)

    # Scale three-point studio light energy smoothly with object radius (true inverse-square for small tabletop props!)
    light_scale = max(0.025, (dist / 2.6) ** 2)
    key_l = _add_area_light(
        scene,
        "__AuditKeyLight",
        center + Vector((-0.62 * dist, -0.88 * dist, 0.72 * dist)),
        center,
        energy=360.0 * light_scale,
        size=max(0.8, radius * 2.2),
        color=(1.0, 0.93, 0.83),
    )
    fill_l = _add_area_light(
        scene,
        "__AuditFillLight",
        center + Vector((0.82 * dist, -0.62 * dist, 0.42 * dist)),
        center,
        energy=140.0 * light_scale,
        size=max(1.0, radius * 2.6),
        color=(0.88, 0.94, 1.0),
    )
    rim_l = _add_area_light(
        scene,
        "__AuditRimLight",
        center + Vector((-0.45 * dist, 0.95 * dist, 0.62 * dist)),
        center,
        energy=220.0 * light_scale,
        size=max(0.8, radius * 2.0),
        color=(1.0, 0.92, 0.80),
    )

    cam_data = bpy.data.cameras.new("__AuditStudioCam")
    cam_obj = bpy.data.objects.new("__AuditStudioCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    closeup_target = (
        Vector(closeup_focus)
        if closeup_focus is not None
        else Vector((center.x, mins.y + extent.y * 0.25, mins.z + extent.z * 0.62))
    )

    views = [
        (
            "01_front_three_quarter.png",
            center + Vector((0.58 * dist, -0.86 * dist, 0.44 * dist)),
            center,
            50.0,
        ),
        (
            "02_back_three_quarter.png",
            center + Vector((-0.60 * dist, 0.86 * dist, 0.42 * dist)),
            center,
            50.0,
        ),
        (
            "03_side_profile.png",
            center + Vector((1.02 * dist, -0.14 * dist, 0.08 * dist)),
            center,
            48.0,
        ),
        (
            "04_closeup_detail.png",
            closeup_target + Vector((0.24 * dist, -0.56 * dist, 0.16 * dist)),
            closeup_target,
            54.0,
        ),
    ]

    rendered_paths: list[str] = []
    temp_objs = [floor, key_l, fill_l, rim_l, cam_obj]
    temp_mats = [fmat]
    temp_worlds = [studio_world]

    try:
        for fname, loc, target, lens in views:
            cam_data.lens = lens
            cam_obj.location = loc
            cam_obj.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
            out_path = os.path.join(render_dir, fname)
            scene.render.filepath = out_path
            bpy.ops.render.render(write_still=True)
            rendered_paths.append(out_path)

        if include_silhouette:
            # Pure dark ink silhouette on warm paper background to verify instant readability!
            floor.hide_render = True
            for lgt_obj in (key_l, fill_l, rim_l):
                lgt_obj.hide_render = True

            sil_world = bpy.data.worlds.new("__AuditSilhouetteWorld")
            sil_world.use_nodes = True
            sbg = next(n for n in sil_world.node_tree.nodes if n.type == "BACKGROUND")
            sbg.inputs["Color"].default_value = (0.95, 0.91, 0.83, 1.0)
            sbg.inputs["Strength"].default_value = 1.0
            scene.world = sil_world
            temp_worlds.append(sil_world)

            sil_mat = bpy.data.materials.new("__AuditSilhouetteMat")
            sil_mat.use_nodes = True
            snt = sil_mat.node_tree
            snt.nodes.clear()
            sout = snt.nodes.new("ShaderNodeOutputMaterial")
            semit = snt.nodes.new("ShaderNodeEmission")
            semit.inputs["Color"].default_value = (0.04, 0.025, 0.018, 1.0)
            semit.inputs["Strength"].default_value = 1.0
            snt.links.new(semit.outputs["Emission"], sout.inputs["Surface"])
            temp_mats.append(sil_mat)

            prev_override = bpy.context.view_layer.material_override
            prev_samples = scene.cycles.samples if scene.render.engine == "CYCLES" else samples
            bpy.context.view_layer.material_override = sil_mat
            if scene.render.engine == "CYCLES":
                scene.cycles.samples = 8
            try:
                cam_data.lens = 50.0
                cam_obj.location = center + Vector((0.58 * dist, -0.86 * dist, 0.44 * dist))
                cam_obj.rotation_euler = (
                    (center - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
                )
                sil_path = os.path.join(render_dir, "05_silhouette_check.png")
                scene.render.filepath = sil_path
                bpy.ops.render.render(write_still=True)
                rendered_paths.append(sil_path)
            finally:
                bpy.context.view_layer.material_override = prev_override
                if scene.render.engine == "CYCLES":
                    scene.cycles.samples = prev_samples
    finally:
        scene.world = prev_world
        scene.camera = prev_camera
        scene.render.resolution_x = prev_res_x
        scene.render.resolution_y = prev_res_y
        scene.render.resolution_percentage = prev_pct
        scene.render.image_settings.file_format = prev_fmt
        scene.render.film_transparent = prev_trans

        for obj in temp_objs:
            if obj.name in bpy.data.objects:
                bpy.data.objects.remove(obj, do_unlink=True)
        for mat in temp_mats:
            if mat.name in bpy.data.materials:
                bpy.data.materials.remove(mat, do_unlink=True)
        for w in temp_worlds:
            if w.name in bpy.data.worlds:
                bpy.data.worlds.remove(w, do_unlink=True)

    return rendered_paths
