"""
Cozy Room — Phase 4 P4-3: `side_table_round` (Round Beech Side Table)
Secondary Tier Asset:
  - Footprint: 2x2 cells (0.50m x 0.50m x 0.550m), mountType='floor',
    canStackOnTop=True, surfaceTopHeightMeters=0.550
  - Exact bounds: diameter=0.470m (inside 0.50m), Z=[0.0000, 0.5500m]
    -> flat tabletop plane at exact Z=0.5500m, ModelAssetMesh uniformScale == 1.0000!
  - Budget: 1,000–4,000 tris, 1 draw call (1 glTF ORM material), 1 UV channel, <= 65 KB Draco+WebP
  - Craft (3-Layer Architecture):
      * Sculpted satin-beech round tabletop with chamfered bullnose & graceful undercut taper
      * Under-table joinery hub + 3 beveled radial apron stretchers (clean 360-degree underside)
      * 3 gracefully splayed tapered beech legs with brushed antique-brass ferrules, collar rings & felt pads
      * Lower steamed-beech hoop shelf with baked woven rattan/cane lattice + brass leg mounting studs
      * Wear mark: subtle warm chestnut teacup ring patina off-center on the beech tabletop + rubbed front edge
      * Story detail: two stacked stoneware & cork coasters + folded ochre-stripe linen cloth resting neatly on
        the lower rattan shelf (never obstructing the Z=0.550m host tabletop!)
  - Uses `cozy_pbr_kit.py` (orm_ao_floor=0.56) & `render_turntable_audit.py`.
  - NEVER calls `bpy.ops.wm.read_factory_settings()`.
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = r"E:\game"
ASSET_ID = "side_table_round"
SRC_DIR = os.path.join(ROOT, "assets-src", ASSET_ID)
TEX_DIR = os.path.join(SRC_DIR, "textures")
RENDER_DIR = os.path.join(SRC_DIR, "renders")
BLEND_PATH = os.path.join(SRC_DIR, f"{ASSET_ID}.blend")
GLB_PATH = os.path.join(ROOT, "public", "models", f"{ASSET_ID}.glb")

sys.path.insert(
    0, os.path.join(ROOT, ".agents", "skills", "stylized-pbr-and-baking", "scripts")
)
sys.path.insert(
    0, os.path.join(ROOT, ".agents", "skills", "blender-visual-critique-loop", "scripts")
)
sys.path.insert(
    0, os.path.join(ROOT, ".agents", "skills", "blender-asset-pipeline", "scripts")
)

import cozy_pbr_kit as kit
import render_turntable_audit as audit
import validate_asset as validator


TOP_RADIUS = 0.235      # 0.470m diameter inside 0.50m (2x2 cells)
TOP_Z = 0.5500          # Exact surfaceTopHeightMeters
SHELF_Z = 0.185         # Lower woven rattan gallery shelf height
SHELF_R = 0.156         # Lower shelf radius (intersects splayed legs cleanly)


# ==============================================================================
# MATERIALS (SATIN BEECH W/ TEACUP RING + WOVEN RATTAN + ANTIQUE BRASS + STORY PROPS)
# ==============================================================================


def make_beech_tabletop_material() -> bpy.types.Material:
    """
    Satin honey-beech tabletop with directional fine plank grain, subtle perimeter
    decorative groove accent, rubbed front edge sheen, and a faint warm chestnut
    teacup ring wear mark off-center (via LocalArt xy_top UV).
    """
    mat = bpy.data.materials.new("Mat_Beech_Top")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.6, 16.0, 16.0)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.0
    noise.inputs["Detail"].default_value = 7.0
    noise.inputs["Roughness"].default_value = 0.60
    noise.inputs["Distortion"].default_value = 0.40
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Y"
    wave.wave_profile = "SIN"
    wave.inputs["Scale"].default_value = 4.0
    wave.inputs["Distortion"].default_value = 4.2
    wave.inputs["Detail"].default_value = 3.5
    nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])

    mix_g = nt.nodes.new("ShaderNodeMix")
    mix_g.data_type = "FLOAT"
    mix_g.inputs["Factor"].default_value = 0.45
    nt.links.new(noise.outputs["Fac"], mix_g.inputs["A"])
    nt.links.new(wave.outputs["Fac"], mix_g.inputs["B"])

    # Warm golden satin beech palette (harmonizes with desk_oak & armchair_mustard!)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = kit.hex_to_linear("#99683D")
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = kit.hex_to_linear("#C99560")
    nt.links.new(mix_g.outputs["Result"], ramp.inputs["Fac"])

    # --- Faint Warm Teacup Ring Wear Mark via LocalArt UV ---
    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "LocalArt"
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv.outputs["UV"], sep.inputs["Vector"])

    def _m(op, a, b=None):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        if isinstance(a, (int, float)):
            n.inputs[0].default_value = float(a)
        else:
            nt.links.new(a, n.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)):
                n.inputs[1].default_value = float(b)
            else:
                nt.links.new(b, n.inputs[1])
        return n.outputs["Value"]

    def _mr(val, f0, f1, t0=0.0, t1=1.0):
        n = nt.nodes.new("ShaderNodeMapRange")
        n.clamp = True
        n.inputs["From Min"].default_value = f0
        n.inputs["From Max"].default_value = f1
        n.inputs["To Min"].default_value = t0
        n.inputs["To Max"].default_value = t1
        nt.links.new(val, n.inputs["Value"])
        return n.outputs["Result"]

    # Center of mug ring at u=0.64, v=0.38 (front-right of tabletop)
    du = _m("SUBTRACT", sep.outputs["X"], 0.64)
    dv = _m("SUBTRACT", sep.outputs["Y"], 0.38)
    dist_ring = _m("SQRT", _m("ADD", _m("MULTIPLY", du, du), _m("MULTIPLY", dv, dv)))
    # Ring radius ~0.095 UV (= ~4.4cm real mug base!), ring thickness ~0.015 UV
    ring_err = _m("ABSOLUTE", _m("SUBTRACT", dist_ring, 0.095))
    ring_band = _mr(ring_err, 0.004, 0.020, 1.0, 0.0)
    # Break ring organically with noise so it looks like a faint lived-in water/tea mark
    ring_break = _mr(noise.outputs["Fac"], 0.30, 0.72, 0.25, 1.0)
    # Only appear on top face (normal.z > 0.7)
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    nsep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], nsep.inputs["Vector"])
    top_only = _mr(nsep.outputs["Z"], 0.65, 0.85, 0.0, 1.0)

    ring_fac = _m("MULTIPLY", _m("MULTIPLY", ring_band, ring_break), _m("MULTIPLY", top_only, 0.46))

    # Subtle radial decorative wood-turning groove near outer rim (r ~ 0.445 UV)
    cu = _m("SUBTRACT", sep.outputs["X"], 0.5)
    cv = _m("SUBTRACT", sep.outputs["Y"], 0.5)
    rc = _m("SQRT", _m("ADD", _m("MULTIPLY", cu, cu), _m("MULTIPLY", cv, cv)))
    groove = _m("MULTIPLY", _mr(_m("ABSOLUTE", _m("SUBTRACT", rc, 0.445)), 0.003, 0.013, 0.34, 0.0), top_only)

    # Blend subtle teacup ring & rim groove into wood
    mix_ring = nt.nodes.new("ShaderNodeMix")
    mix_ring.data_type = "RGBA"
    mix_ring.inputs["B"].default_value = kit.hex_to_linear("#683F20")
    nt.links.new(ring_fac, mix_ring.inputs["Factor"])
    nt.links.new(ramp.outputs["Color"], mix_ring.inputs["A"])

    mix_groove = nt.nodes.new("ShaderNodeMix")
    mix_groove.data_type = "RGBA"
    mix_groove.inputs["B"].default_value = kit.hex_to_linear("#784C29")
    nt.links.new(groove, mix_groove.inputs["Factor"])
    nt.links.new(mix_ring.outputs["Result"], mix_groove.inputs["A"])

    col_out = kit._add_subtle_edge_lift(nt, mix_groove.outputs["Result"], "#E5B988", 0.12)
    nt.links.new(col_out, bsdf.inputs["Base Color"])

    # Satin wood roughness (slightly more matte along teacup ring patina!)
    r_wood = _mr(wave.outputs["Fac"], 0.0, 1.0, 0.43, 0.53)
    r_final = _m("ADD", r_wood, _m("MULTIPLY", ring_fac, 0.28))
    nt.links.new(r_final, bsdf.inputs["Roughness"])

    bump_h = _m("SUBTRACT", _m("MULTIPLY", mix_g.outputs["Result"], 0.7), _m("MULTIPLY", groove, 1.4))
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.0018
    nt.links.new(bump_h, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_woven_rattan_material() -> bpy.types.Material:
    """
    Warm golden woven rattan / French cane webbing shader for the lower gallery shelf:
    criss-cross over/under woven reed bands with dark espresso shadow pores between reeds.
    """
    mat = bpy.data.materials.new("Mat_Woven_Rattan")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Orthogonal woven reed bands (X & Y) + diagonal cane strand for classic rattan texture
    wx = nt.nodes.new("ShaderNodeTexWave")
    wx.wave_type = "BANDS"
    wx.bands_direction = "X"
    wx.wave_profile = "SIN"
    wx.inputs["Scale"].default_value = 34.0
    wx.inputs["Distortion"].default_value = 0.45
    nt.links.new(tc.outputs["Object"], wx.inputs["Vector"])

    wy = nt.nodes.new("ShaderNodeTexWave")
    wy.wave_type = "BANDS"
    wy.bands_direction = "Y"
    wy.wave_profile = "SIN"
    wy.inputs["Scale"].default_value = 34.0
    wy.inputs["Distortion"].default_value = 0.45
    nt.links.new(tc.outputs["Object"], wy.inputs["Vector"])

    wd = nt.nodes.new("ShaderNodeTexWave")
    wd.wave_type = "BANDS"
    wd.bands_direction = "DIAGONAL"
    wd.wave_profile = "SIN"
    wd.inputs["Scale"].default_value = 24.0
    wd.inputs["Distortion"].default_value = 0.35
    nt.links.new(tc.outputs["Object"], wd.inputs["Vector"])

    def _m(op, a, b=None):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        if isinstance(a, (int, float)):
            n.inputs[0].default_value = float(a)
        else:
            nt.links.new(a, n.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)):
                n.inputs[1].default_value = float(b)
            else:
                nt.links.new(b, n.inputs[1])
        return n.outputs["Value"]

    # High values = woven reed strands, low troughs = recessed cane gaps
    cane_cross = _m("MAXIMUM", wx.outputs["Fac"], wy.outputs["Fac"])
    cane_h = _m("ADD", _m("MULTIPLY", cane_cross, 0.72), _m("MULTIPLY", wd.outputs["Fac"], 0.28))

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.26
    ramp.color_ramp.elements[0].color = kit.hex_to_linear("#6E4B2B")
    e_mid = ramp.color_ramp.elements.new(0.52)
    e_mid.color = kit.hex_to_linear("#BD9158")
    ramp.color_ramp.elements[2].position = 0.85
    ramp.color_ramp.elements[2].color = kit.hex_to_linear("#DFBC82")
    nt.links.new(cane_h, ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.76
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.42
    bump.inputs["Distance"].default_value = 0.003
    nt.links.new(cane_h, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# ==============================================================================
# GEOMETRY BUILDERS
# ==============================================================================


def add_lathed_profile(
    parts: list[bpy.types.Object],
    name: str,
    profile_rz: list[tuple[float, float]],
    segs: int = 32,
    mat: bpy.types.Material | None = None,
    center_xy: tuple[float, float] = (0.0, 0.0),
    local_art_mode: str | None = None,
) -> bpy.types.Object:
    """Revolves a closed (radius, z) profile cleanly around Z with zero degenerate poles."""
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    cx, cy = center_xy

    for r, z in profile_rz:
        ring = []
        for k in range(segs):
            ang = (2.0 * math.pi * k) / segs
            ring.append(bm.verts.new((cx + math.cos(ang) * r, cy + math.sin(ang) * r, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = True

    # Cap bottom & top cleanly as single clean ngons (triangulated cleanly by glTF export)
    f_bot = bm.faces.new(list(reversed(rings[0])))
    f_bot.smooth = False
    f_top = bm.faces.new(rings[-1])
    f_top.smooth = False

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    kit.set_smooth_by_angle(obj, 42.0)
    if local_art_mode:
        kit.stamp_local_art_uv(obj, local_art_mode)
    parts.append(obj)
    return obj


def add_tapered_limb(
    parts: list[bpy.types.Object],
    name: str,
    p_start: Vector,
    p_end: Vector,
    r_start: float,
    r_end: float,
    segs: int = 12,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Creates a smooth tapered cylindrical limb between two exact 3D endpoints."""
    vec = p_end - p_start
    length = vec.length
    mid = (p_start + p_end) * 0.5
    quat = vec.normalized().to_track_quat("Z", "Y")
    return kit.add_beveled_cylinder(
        parts,
        name,
        center=(mid.x, mid.y, mid.z),
        r_bottom=r_start,
        r_top=r_end,
        depth=length,
        verts=segs,
        bevel_width=0.0014,
        mat=mat,
        rotation=tuple(quat.to_euler("XYZ")),
    )


def build() -> None:
    os.makedirs(SRC_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    os.makedirs(RENDER_DIR, exist_ok=True)

    kit.clear_scene()

    # 6-Family Shared Material Kit
    mat_top = make_beech_tabletop_material()
    mat_beech_leg = kit.make_wood_material(
        "Mat_Beech_Legs",
        col_light_hex="#BE8856",
        col_dark_hex="#885B34",
        grain_axis="Z",
        rough_base=0.48,
        edge_lift_hex="#DFB07E",
        edge_lift_strength=0.12,
        plank_seed=1.4,
    )
    mat_beech_apron = kit.make_wood_material(
        "Mat_Beech_Apron",
        col_light_hex="#B57E4E",
        col_dark_hex="#7E522E",
        grain_axis="X",
        rough_base=0.52,
        edge_lift_hex="#D6A574",
        edge_lift_strength=0.10,
        plank_seed=2.7,
    )
    mat_rattan = make_woven_rattan_material()
    mat_brass = kit.make_metal_material(
        "Mat_Antique_Brass",
        light_hex="#E2C16A",
        dark_hex="#A88236",
        metallic=0.84,
        roughness=0.33,
    )
    mat_felt = kit.make_fabric_material(
        "Mat_Felt_Pad",
        base_hex="#47382D",
        weave_scale=60.0,
        roughness=0.95,
        bump_strength=0.04,
    )
    mat_coaster_ceramic = kit.make_ceramic_material(
        "Mat_Coaster_Stoneware",
        glaze_hex="#7C9A7A",
        speckle_hex="#465D45",
        roughness=0.28,
    )
    mat_coaster_cork = kit.make_paper_material(
        "Mat_Coaster_Cork",
        base_hex="#C2905B",
        roughness=0.86,
    )
    mat_napkin = kit.make_fabric_material(
        "Mat_Linen_Cloth",
        base_hex="#E7DAC4",
        weave_scale=88.0,
        roughness=0.91,
        bump_strength=0.10,
    )
    mat_ribbon = kit.make_fabric_material(
        "Mat_Ochre_Trim",
        base_hex="#C86D4E",
        weave_scale=75.0,
        roughness=0.89,
        bump_strength=0.08,
    )

    parts: list[bpy.types.Object] = []

    # ------------------------------------------------------------------
    # 1. SCULPTED ROUND BEECH TABLETOP (exact top plane at Z = 0.5500m!)
    #    Graceful bullnose top lip + Scandinavian chamfered undercut taper
    # ------------------------------------------------------------------
    top_profile = [
        (0.188, 0.5220),   # recessed underside face
        (0.212, 0.5245),   # chamfered undercut taper
        (0.231, 0.5345),   # lower bullnose curve
        (0.235, 0.5425),   # widest smooth bullnose rim
        (0.233, 0.5478),   # upper bullnose bevel
        (0.228, TOP_Z),    # crisp top perimeter flush at Z=0.5500m
    ]
    add_lathed_profile(
        parts,
        "TableTop",
        top_profile,
        segs=32,
        mat=mat_top,
        local_art_mode="xy_top",
    )

    # ------------------------------------------------------------------
    # 2. UNDER-TABLE JOINERY HUB + 3 BEVELED RADIAL STRETCHER APRONS
    # ------------------------------------------------------------------
    kit.add_beveled_cylinder(
        parts,
        "UnderHub",
        center=(0.0, 0.0, 0.512),
        r_bottom=0.068,
        r_top=0.078,
        depth=0.022,
        verts=18,
        bevel_width=0.003,
        mat=mat_beech_apron,
    )

    leg_angles_deg = (30.0, 150.0, 270.0)   # Symmetrical 3-leg tripod (1 front-back balance)

    for idx, deg in enumerate(leg_angles_deg):
        ang = math.radians(deg)
        ux, uy = math.cos(ang), math.sin(ang)

        # Sculpted radial mounting apron beam linking hub cleanly into leg tenon (zero outer poke-through!)
        kit.add_beveled_box(
            parts,
            f"ApronBeam_{idx}",
            center=(ux * 0.088, uy * 0.088, 0.512),
            size=(0.118, 0.028, 0.022),
            bevel_width=0.0035,
            segments=1,
            mat=mat_beech_apron,
            rotation=(0.0, 0.0, ang),
        )

        # ------------------------------------------------------------------
        # 3. SPLAYED TAPERED BEECH LEG + ANTIQUE BRASS FERRULE + COLLAR + FELT PAD
        # ------------------------------------------------------------------
        p_top = Vector((ux * 0.146, uy * 0.146, 0.522))
        p_foot = Vector((ux * 0.194, uy * 0.194, 0.000))

        # Split along the splayed leg axis:
        #   t in [0.000 .. 0.010]: felt foot pad (Z=0.0000..0.005)
        #   t in [0.010 .. 0.112]: brushed antique brass tapered ferrule (~5.3cm tall)
        #   t in [0.112 .. 1.000]: satin tapered beech leg shaft
        def _lerp(t: float) -> Vector:
            return p_foot.lerp(p_top, t)

        p_pad_top = _lerp(0.012)
        p_ferrule_top = _lerp(0.115)

        # Dark felt pad resting flat at Z = 0.0000
        kit.add_beveled_cylinder(
            parts,
            f"FeltPad_{idx}",
            center=(p_foot.x, p_foot.y, 0.0025),
            r_bottom=0.0115,
            r_top=0.0120,
            depth=0.0050,
            verts=12,
            bevel_width=0.0008,
            mat=mat_felt,
        )

        # Brushed antique-brass ferrule boot
        add_tapered_limb(
            parts,
            f"BrassFerrule_{idx}",
            p_pad_top,
            p_ferrule_top,
            r_start=0.0122,
            r_end=0.0146,
            segs=12,
            mat=mat_brass,
        )

        # Tiny sculpted brass transition collar bead where wood meets ferrule
        collar_p = _lerp(0.115)
        leg_dir = (p_top - p_foot).normalized()
        leg_rot = tuple(leg_dir.to_track_quat("Z", "Y").to_euler("XYZ"))
        kit.add_beveled_cylinder(
            parts,
            f"BrassCollar_{idx}",
            center=(collar_p.x, collar_p.y, collar_p.z),
            r_bottom=0.0156,
            r_top=0.0156,
            depth=0.0055,
            verts=12,
            bevel_width=0.0012,
            mat=mat_brass,
            rotation=leg_rot,
        )

        # Main tapered beech wooden leg shaft
        add_tapered_limb(
            parts,
            f"BeechLeg_{idx}",
            p_ferrule_top,
            p_top,
            r_start=0.0145,
            r_end=0.0225,
            segs=14,
            mat=mat_beech_leg,
        )

        # Brass shelf-mount stud pin piercing each leg at lower shelf height
        t_shelf = SHELF_Z / 0.522
        p_leg_shelf = _lerp(t_shelf)
        stud_pos = p_leg_shelf + Vector((ux * 0.015, uy * 0.015, 0.0))
        kit.add_beveled_cylinder(
            parts,
            f"BrassShelfPin_{idx}",
            center=(stud_pos.x, stud_pos.y, stud_pos.z),
            r_bottom=0.0055,
            r_top=0.0055,
            depth=0.007,
            verts=10,
            bevel_width=0.0012,
            mat=mat_brass,
            rotation=(0.0, math.pi * 0.5, ang),
        )

    # ------------------------------------------------------------------
    # 4. LOWER STEAMED-BEECH HOOP + WOVEN RATTAN CANE SHELF (z = 0.185m)
    # ------------------------------------------------------------------
    # Outer turned steamed-beech gallery hoop ring (hollow ring built as beveled annulus)
    bm_hoop = bmesh.new()
    segs_h = 28
    r_in = SHELF_R - 0.012
    r_out = SHELF_R + 0.012
    z0 = SHELF_Z - 0.010
    z1 = SHELF_Z + 0.011
    ring_pts = [
        (r_in, z0 + 0.002),
        (r_out - 0.002, z0),
        (r_out, z0 + 0.003),
        (r_out, z1 - 0.003),
        (r_out - 0.002, z1),
        (r_in + 0.002, z1),
        (r_in, z1 - 0.002),
        (r_in, z0 + 0.002),
    ]
    hoop_rings = []
    for r, z in ring_pts[:-1]:
        row = []
        for k in range(segs_h):
            a = (2.0 * math.pi * k) / segs_h
            row.append(bm_hoop.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        hoop_rings.append(row)
    n_hr = len(hoop_rings)
    for i in range(n_hr):
        r_a = hoop_rings[i]
        r_b = hoop_rings[(i + 1) % n_hr]
        for k in range(segs_h):
            kn = (k + 1) % segs_h
            f = bm_hoop.faces.new((r_a[k], r_a[kn], r_b[kn], r_b[k]))
            f.smooth = True
    bmesh.ops.recalc_face_normals(bm_hoop, faces=list(bm_hoop.faces))
    m_hoop = bpy.data.meshes.new("LowerShelfHoop")
    bm_hoop.to_mesh(m_hoop)
    bm_hoop.free()
    o_hoop = bpy.data.objects.new("LowerShelfHoop", m_hoop)
    bpy.context.scene.collection.objects.link(o_hoop)
    o_hoop.data.materials.append(mat_beech_apron)
    kit.set_smooth_by_angle(o_hoop, 45.0)
    parts.append(o_hoop)

    # Woven rattan/cane circular shelf panel seated inside the hoop
    kit.add_beveled_cylinder(
        parts,
        "RattanShelfPanel",
        center=(0.0, 0.0, SHELF_Z - 0.001),
        r_bottom=r_in + 0.003,
        r_top=r_in + 0.003,
        depth=0.008,
        verts=24,
        bevel_width=0.001,
        mat=mat_rattan,
    )

    # ------------------------------------------------------------------
    # 5. STORY DETAIL ON LOWER RATTAN SHELF (Zero obstruction of Z=0.550 top!):
    #    - Softly folded cream-linen cloth with terracotta woven border stripe
    #    - Two slightly offset stacked stoneware & cork teacup coasters
    # ------------------------------------------------------------------
    shelf_top_z = SHELF_Z + 0.003

    # Folded linen reading cloth tucked slightly left-of-center on lower shelf
    kit.add_beveled_box(
        parts,
        "FoldedLinenBase",
        center=(-0.032, 0.012, shelf_top_z + 0.0065),
        size=(0.118, 0.092, 0.012),
        bevel_width=0.0042,
        segments=2,
        mat=mat_napkin,
        rotation=(0.0, 0.0, math.radians(18.0)),
    )
    # Terracotta woven edge stripe across the folded linen
    kit.add_beveled_box(
        parts,
        "FoldedLinenStripe",
        center=(-0.044, -0.016, shelf_top_z + 0.0072),
        size=(0.116, 0.018, 0.0112),
        bevel_width=0.0032,
        segments=1,
        mat=mat_ribbon,
        rotation=(0.0, 0.0, math.radians(18.0)),
    )

    # Two slightly offset hand-thrown stoneware + cork coasters (echoing the teacup ring upstairs!)
    # Coaster 1 (bottom cork + cream ceramic top)
    kit.add_beveled_cylinder(
        parts,
        "Coaster1Cork",
        center=(0.048, -0.028, shelf_top_z + 0.003),
        r_bottom=0.042,
        r_top=0.042,
        depth=0.005,
        verts=18,
        bevel_width=0.001,
        mat=mat_coaster_cork,
    )
    kit.add_beveled_cylinder(
        parts,
        "Coaster1Ceramic",
        center=(0.048, -0.028, shelf_top_z + 0.007),
        r_bottom=0.043,
        r_top=0.043,
        depth=0.004,
        verts=18,
        bevel_width=0.0014,
        mat=mat_coaster_ceramic,
    )
    # Coaster 2 resting slightly askew on top of Coaster 1
    kit.add_beveled_cylinder(
        parts,
        "Coaster2Cork",
        center=(0.056, -0.020, shelf_top_z + 0.0115),
        r_bottom=0.041,
        r_top=0.041,
        depth=0.0045,
        verts=18,
        bevel_width=0.001,
        mat=mat_coaster_cork,
    )
    kit.add_beveled_cylinder(
        parts,
        "Coaster2Ceramic",
        center=(0.056, -0.020, shelf_top_z + 0.0155),
        r_bottom=0.042,
        r_top=0.042,
        depth=0.004,
        verts=18,
        bevel_width=0.0014,
        mat=mat_coaster_ceramic,
    )

    # ------------------------------------------------------------------
    # JOIN, CLEAN TOPOLOGY, EXACT GROUNDING (Z=[0.0000, 0.5500m]) & BAKE
    # ------------------------------------------------------------------
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    table = bpy.context.active_object
    table.name = "RoundBeechSideTable"

    bm = bmesh.new()
    bm.from_mesh(table.data)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=list(bm.edges))
    tiny = [f for f in bm.faces if f.calc_area() < 1e-8]
    if tiny:
        bmesh.ops.delete(bm, geom=tiny, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(table.data)
    bm.free()
    table.data.update()

    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    coords = [v.co for v in table.data.vertices]
    min_x, max_x = min(c.x for c in coords), max(c.x for c in coords)
    min_y, max_y = min(c.y for c in coords), max(c.y for c in coords)
    min_z, max_z = min(c.z for c in coords), max(c.z for c in coords)

    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5
    cur_h = max(max_z - min_z, 1e-5)
    z_scale = TOP_Z / cur_h

    for v in table.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z = (v.co.z - min_z) * z_scale
    table.data.update()

    # Clean BakeUV prioritizing tabletop & rattan shelf texel density
    bake_uv = table.data.uv_layers.new(name="BakeUV")
    table.data.uv_layers.active = bake_uv
    bake_uv.active_render = True

    bpy.ops.object.select_all(action="DESELECT")
    table.select_set(True)
    bpy.context.view_layer.objects.active = table
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(62.0),
        island_margin=0.014,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.005)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 2x SSAA Cycles OptiX ORM Bake (1024 -> 512 BaseColor, 256 ORM & 256 Normal)
    # Lifted orm_ao_floor=0.56 keeps the lower rattan shelf & underside luminous in Three.js!
    img_base, img_orm, img_norm = kit.bake_cozy_orm_maps(
        table,
        asset_id=ASSET_ID,
        tex_dir=TEX_DIR,
        bake_res=1024,
        base_res=512,
        orm_res=256,
        normal_res=256,
        ao_distance=0.35,
        ao_samples=48,
        warm_ao_floor=(0.72, 0.67, 0.62),
        orm_ao_floor=0.56,
        strip_local_art_uv=True,
    )

    kit.assign_single_orm_material(
        table,
        asset_id=ASSET_ID,
        img_base=img_base,
        img_orm=img_orm,
        img_norm=img_norm,
        normal_strength=0.65,
    )

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    chosen_q, size_kb = kit.export_budget_draco_glb(
        table,
        glb_path=GLB_PATH,
        max_kb=62.0,
        qualities=(80, 72, 64, 56, 48, 42),
    )

    print(f"[{ASSET_ID}] Exported GLB: {size_kb:.1f} KB (WebP q={chosen_q})")
    rep = validator.validate_blender_object(
        table,
        tier="secondary",
        cells=(2, 2),
        height_m=TOP_Z,
        mount="floor",
        glb_path=GLB_PATH,
    )
    rep.print_summary()

    paths = audit.render_audit_views(
        target_objects=[table],
        render_dir=RENDER_DIR,
        engine="CYCLES",
        samples=32,
        resolution=768,
        include_silhouette=True,
        closeup_focus=(0.04, -0.04, 0.42),
    )
    print(f"[{ASSET_ID}] Rendered {len(paths)} audit views to {RENDER_DIR}")


if __name__ == "__main__":
    build()
