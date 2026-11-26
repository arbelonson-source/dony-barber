"""Dony Barber hero sequence: chrome barber scissors snipping a lock of hair.

Usage:
  blender -b -P blender_scene.py -- <profile.json> <hdri> <out_dir> <mode> [frames] [res] [samples]
    mode = render  -> renders RGBA PNG frames (frames like "1-150" or "1,40,95")
    mode = glb     -> exports the scissors (two halves + screw) as GLB to <out_dir>/scissors.glb
"""
import bpy, json, math, random, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
PROFILE, HDRI, OUT, MODE = argv[:4]
FRAMES = argv[4] if len(argv) > 4 else "1-150"
RES = int(argv[5]) if len(argv) > 5 else 1080
SAMPLES = int(argv[6]) if len(argv) > 6 else 64

random.seed(7)
FPS = 24
F_END = 150
F_CUT = 94

# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 1, F_END


def link(obj):
    scene.collection.objects.link(obj)
    return obj


def mat_principled(name, color, metallic=0.0, rough=0.5, **extra):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    for k, v in extra.items():
        b.inputs[k].default_value = v
    return m


def mat_emission(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*color, 1)
    e.inputs["Strength"].default_value = strength
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


STEEL = mat_principled("Steel", (0.93, 0.93, 0.95), metallic=1.0, rough=0.085)
GOLD = mat_principled("Gold", (1.0, 0.72, 0.34), metallic=1.0, rough=0.16)
HAIR = mat_principled("Hair", (0.045, 0.028, 0.018), rough=0.32,
                      **{"Coat Weight": 0.35, "Coat Roughness": 0.25})


def select_only(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


# ---------------------------------------------------------------- scissors
TH = 0.046        # blade thickness
BEV = 0.0105      # rounded edge radius
profile = json.load(open(PROFILE))


def make_piece(name, loops, z_center):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = TH / 2
    for loop in loops:
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for p, (x, y) in zip(sp.points, loop):
            p.co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    ob = link(bpy.data.objects.new(name, cu))
    ob.location.z = z_center
    select_only(ob)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.view_layer.objects.active
    # bake the z offset into the mesh so the object origin stays on the pivot
    for v in ob.data.vertices:
        v.co.z += z_center
    ob.location.z = 0
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(32))
    bev = ob.modifiers.new("bevel", "BEVEL")
    bev.width = BEV
    bev.segments = 4
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(40)
    bev.harden_normals = True
    ob.modifiers.new("wn", "WEIGHTED_NORMAL").keep_sharp = True
    ob.data.materials.append(STEEL)
    return ob


piece_a = make_piece("PieceA", profile["A"], TH / 2 + 0.002)
piece_b = make_piece("PieceB", profile["B"], -(TH / 2 + 0.002))

# pivot screw: shaft + domed gold heads + slot
bpy.ops.mesh.primitive_cylinder_add(radius=0.058, depth=TH * 2 + 0.03, vertices=48)
shaft = bpy.context.active_object
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.078, segments=48, ring_count=24, location=(0, 0, TH + 0.004))
head = bpy.context.active_object
head.scale.z = 0.42
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, segments=48, ring_count=24, location=(0, 0, -(TH + 0.004)))
nut = bpy.context.active_object
nut.scale.z = 0.38
for o in (head, nut):
    select_only(o)
    bpy.ops.object.transform_apply(scale=True)
select_only(shaft)
head.select_set(True)
nut.select_set(True)
bpy.ops.object.join()
screw = bpy.context.active_object
screw.name = "Screw"
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, TH + 0.04))
slot = bpy.context.active_object
slot.scale = (0.17, 0.016, 0.06)
mod = screw.modifiers.new("slot", "BOOLEAN")
mod.operation = "DIFFERENCE"
mod.object = slot
select_only(screw)
bpy.ops.object.modifier_apply(modifier="slot")
bpy.data.objects.remove(slot)
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
screw.data.materials.clear()
screw.data.materials.append(GOLD)

if MODE == "glb":
    for o in list(scene.objects):
        if o not in (piece_a, piece_b, screw):
            bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/scissors.glb", use_selection=True, export_apply=True,
                              export_yup=False, export_animations=False, export_format="GLB")
    print("GLB exported")
    sys.exit(0)

rig = link(bpy.data.objects.new("Rig", None))
for o in (piece_a, piece_b, screw):
    o.parent = rig


def key_angle(frame, deg, interp="BEZIER"):
    r = math.radians(deg)
    piece_a.rotation_euler.z = r
    piece_b.rotation_euler.z = -r
    for o in (piece_a, piece_b):
        o.keyframe_insert("rotation_euler", index=2, frame=frame)
    for o in (piece_a, piece_b):
        for fc in o.animation_data.action.fcurves:
            for kp in fc.keyframe_points:
                if int(kp.co.x) == frame:
                    kp.interpolation = interp


key_angle(1, 2.5)
key_angle(28, 6)
key_angle(66, 21)
key_angle(86, 22.5, "QUAD")      # tension, then the snip accelerates shut
for kp_owner in (piece_a, piece_b):
    for kp in kp_owner.animation_data.action.fcurves[0].keyframe_points:
        if int(kp.co.x) == 86:
            kp.easing = "EASE_IN"
key_angle(96, 0)
key_angle(112, 0)
key_angle(140, 13)
key_angle(150, 14)


def key_rig(frame, rot_deg, loc=(0, 0, 0)):
    rig.rotation_euler = [math.radians(a) for a in rot_deg]
    rig.location = loc
    rig.keyframe_insert("rotation_euler", frame=frame)
    rig.keyframe_insert("location", frame=frame)


key_rig(1, (0, 0, -8))
key_rig(60, (0, 0, 0))
key_rig(110, (0, 0, 0))
key_rig(150, (77, -6, 0), (0.05, 0.0, 0.25))

# ---------------------------------------------------------------- hair lock
LOCK_X, LOCK_RX, LOCK_RY = 0.8, 0.075, 0.1
N_STRANDS = 140
STRAND_R = 0.0026
TOP, BOTTOM = 3.4, -1.55


def strand_points(x0, y0, z_from, z_to, n, phase):
    pts = []
    a1, a2, f1, f2, p1, p2, p3 = phase
    for i in range(n):
        z = z_from + (z_to - z_from) * i / (n - 1)
        spread = 1 + 0.18 * max(0.0, -z)          # ends fan out a little
        pinch = 1 - 0.25 * max(0.0, z) / TOP      # lock narrows toward the top
        s = spread * pinch
        x = LOCK_X + 0.07 * math.sin(0.55 * z + 0.4) + x0 * s + a1 * math.sin(f1 * z + p1) + a2 * math.sin(f2 * z + p2)
        y = y0 * s + a1 * math.cos(f1 * z + p3) + a2 * 0.7 * math.sin(f2 * z + p1)
        pts.append((x, y, z))
    return pts


def curve_object(name, strands, radius, mat):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 1
    cu.use_fill_caps = True
    for pts in strands:
        sp = cu.splines.new("NURBS")
        sp.points.add(len(pts) - 1)
        for p, co in zip(sp.points, pts):
            p.co = (*co, 1)
        sp.use_endpoint_u = True
        sp.order_u = 3
        # taper the free ends
    ob = link(bpy.data.objects.new(name, cu))
    ob.data.materials.append(mat)
    return ob


strands = []
for i in range(N_STRANDS):
    r = math.sqrt(random.random())
    a = random.random() * math.tau
    x0, y0 = r * LOCK_RX * math.cos(a), r * LOCK_RY * math.sin(a)
    phase = (random.uniform(0.016, 0.04), random.uniform(0.004, 0.014), random.uniform(2.4, 4.2),
             random.uniform(7, 12), random.uniform(0, 6.3), random.uniform(0, 6.3), random.uniform(0, 6.3))
    strands.append((x0, y0, phase, random.uniform(-1.62, -1.1)))

upper = curve_object("HairUpper", [strand_points(x0, y0, 0.0, TOP, 30, ph) for x0, y0, ph, _ in strands], STRAND_R, HAIR)

# lower parts grouped into falling tufts
tufts = []
order = list(range(N_STRANDS))
random.shuffle(order)
for t in range(0, N_STRANDS, 4):
    members = order[t:t + 4]
    pts_list = [strand_points(strands[m][0], strands[m][1], strands[m][3], -0.001, 18, strands[m][2]) for m in members]
    cx = sum(p[len(p) // 2][0] for p in pts_list) / len(pts_list)
    cy = sum(p[len(p) // 2][1] for p in pts_list) / len(pts_list)
    cz = sum(p[len(p) // 2][2] for p in pts_list) / len(pts_list)
    local = [[(x - cx, y - cy, z - cz) for x, y, z in p] for p in pts_list]
    ob = curve_object(f"Tuft{t}", local, STRAND_R, HAIR)
    ob.location = (cx, cy, cz)
    tufts.append(ob)


def bake_fall(ob, start, g, vx, vy, vz, spin):
    base = ob.location.copy()
    ob.keyframe_insert("location", frame=1)
    ob.keyframe_insert("rotation_euler", frame=1)
    ob.keyframe_insert("location", frame=start)
    ob.keyframe_insert("rotation_euler", frame=start)
    for f in range(start + 2, F_END + 3, 2):
        t = (f - start) / FPS
        ob.location = base + Vector((vx * t, vy * t, vz * t - 0.5 * g * t * t))
        ob.rotation_euler = (spin[0] * t, spin[1] * t, spin[2] * t)
        ob.keyframe_insert("location", frame=f)
        ob.keyframe_insert("rotation_euler", frame=f)
    for fc in ob.animation_data.action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


for ob in tufts:
    bake_fall(ob, F_CUT + random.randint(0, 3), random.uniform(3.2, 4.4),
              random.uniform(-0.16, 0.16), random.uniform(-0.12, 0.12), random.uniform(-0.35, -0.1),
              (random.uniform(-0.45, 0.45), random.uniform(-0.45, 0.45), random.uniform(-0.3, 0.3)))

# tiny clippings bursting from the cut point
for i in range(70):
    bits = []
    for _ in range(2):
        L = random.uniform(0.02, 0.07)
        a = random.uniform(0, math.tau)
        e = random.uniform(-1.2, 1.2)
        d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) * L
        o = Vector((random.uniform(-0.02, 0.02), random.uniform(-0.02, 0.02), random.uniform(-0.02, 0.02)))
        bits.append([tuple(o - d / 2), tuple(o), tuple(o + d / 2)])
    ob = curve_object(f"Bit{i}", bits, STRAND_R * 0.9, HAIR)
    r = math.sqrt(random.random())
    a = random.random() * math.tau
    ob.location = (LOCK_X + r * LOCK_RX * math.cos(a), r * LOCK_RY * math.sin(a), random.uniform(-0.02, 0.02))
    sp = random.uniform(0.35, 1.2)
    ang = random.uniform(0, math.tau)
    bake_fall(ob, F_CUT, random.uniform(1.6, 2.6), math.cos(ang) * sp, math.sin(ang) * sp * 0.6,
              random.uniform(0.2, 0.9), (random.uniform(-9, 9), random.uniform(-9, 9), random.uniform(-9, 9)))

# upper lock: tiny recoil after the cut, then lifted out of frame
upper.keyframe_insert("location", frame=1)
upper.keyframe_insert("location", frame=F_CUT)
upper.location.z = 0.09
upper.keyframe_insert("location", frame=F_CUT + 4)
upper.location.z = 0.05
upper.keyframe_insert("location", frame=F_CUT + 10)
upper.keyframe_insert("location", frame=114)
upper.location.z = 3.2
upper.keyframe_insert("location", frame=146)

# ---------------------------------------------------------------- lights & world
world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
wn = world.node_tree
env = wn.nodes.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(HDRI)
mapping = wn.nodes.new("ShaderNodeMapping")
mapping.inputs["Rotation"].default_value = (0, 0, math.radians(120))
coord = wn.nodes.new("ShaderNodeTexCoord")
wn.links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
wn.links.new(mapping.outputs["Vector"], env.inputs["Vector"])
bg = wn.nodes["Background"]
bg.inputs["Strength"].default_value = 0.35
wn.links.new(env.outputs["Color"], bg.inputs["Color"])


def light_panel(name, size, loc, rot, color, strength):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=[math.radians(a) for a in rot])
    p = bpy.context.active_object
    p.name = name
    p.scale = (*size, 1)
    p.data.materials.append(mat_emission(name + "Mat", color, strength))
    p.visible_camera = False
    p.visible_shadow = False
    return p


# panels face the scissors; the chrome picks them up as barber-pole coloured streaks
# wall of red / white / blue panels behind the scissors: the mirror-flat blades sweep across them
light_panel("WallRed", (2.6, 1.7), (-2.6, 4.6, 2.7), (-62, 0, 0), (1.0, 0.012, 0.01), 2.6)
light_panel("WallWhite", (2.0, 1.7), (-0.2, 4.6, 2.7), (-62, 0, 0), (1, 0.98, 0.95), 4.0)
light_panel("WallBlue", (2.6, 1.7), (2.2, 4.6, 2.7), (-62, 0, 0), (0.02, 0.16, 1.0), 4.0)
# panels behind the camera for the final face-on pose
light_panel("FrontSoft", (4.5, 1.6), (0.2, -7.5, 3.2), (-70, 0, 0), (1, 0.98, 0.95), 2.6)
light_panel("FrontRed", (1.6, 3.2), (-3.4, -6.2, 0.4), (90, 0, -30), (1.0, 0.012, 0.01), 2.4)
light_panel("FrontBlue", (1.6, 3.2), (3.6, -6.2, 0.4), (90, 0, 30), (0.02, 0.16, 1.0), 3.6)
light_panel("SoftTop", (5.0, 1.2), (0.3, 1.0, 4.2), (-160, 0, 0), (1, 1, 1), 3.0)
light_panel("RedStrip", (0.22, 5.0), (-3.6, 0.6, 0.6), (90, 0, 70), (1.0, 0.012, 0.01), 4)
light_panel("BlueStrip", (0.22, 5.0), (4.2, 0.8, 0.6), (90, 0, -65), (0.02, 0.16, 1.0), 6)
light_panel("Floor", (8, 8), (0.5, 0, -2.6), (0, 0, 0), (0.9, 0.9, 1), 0.25)

key = bpy.data.lights.new("Key", "AREA")
key.energy = 260
key.size = 2.2
key.color = (1, 0.96, 0.9)
kob = link(bpy.data.objects.new("Key", key))
kob.location = (-1.6, -2.6, 3.4)
kob.rotation_euler = (math.radians(38), 0, math.radians(-28))

# ---------------------------------------------------------------- camera
cam_data = bpy.data.cameras.new("Cam")
cam = link(bpy.data.objects.new("Cam", cam_data))
scene.camera = cam
target = link(bpy.data.objects.new("Target", None))
c = cam.constraints.new("TRACK_TO")
c.target = target
c.track_axis = "TRACK_NEGATIVE_Z"
c.up_axis = "UP_Y"
cam_data.sensor_width = 36
cam_data.dof.use_dof = True
cam_data.dof.focus_object = target


def key_cam(frame, loc, tgt, lens, fstop):
    cam.location = loc
    target.location = tgt
    cam_data.lens = lens
    cam_data.dof.aperture_fstop = fstop
    cam.keyframe_insert("location", frame=frame)
    target.keyframe_insert("location", frame=frame)
    cam_data.keyframe_insert("lens", frame=frame)
    cam_data.dof.keyframe_insert("aperture_fstop", frame=frame)


def key_orbit(frame, tgt, dist, az, el, lens, fstop):
    az, el = math.radians(az), math.radians(el)
    loc = (tgt[0] + dist * math.cos(el) * math.sin(az), tgt[1] - dist * math.cos(el) * math.cos(az),
           tgt[2] + dist * math.sin(el))
    key_cam(frame, loc, tgt, lens, fstop)


key_cam(1, (0.95, -1.0, 0.55), (0.02, 0.0, 0.02), 55, 0.9)
key_orbit(34, (0.4, 0, 0), 2.6, 35, 22, 50, 1.8)
key_orbit(72, (0.05, 0, -0.1), 4.7, 18, 30, 45, 4.0)
key_orbit(100, (0.05, 0, -0.22), 4.6, 14, 31, 45, 5.0)
key_orbit(150, (0.05, 0, 0.25), 4.6, 4, 12, 45, 5.0)

# ---------------------------------------------------------------- render settings
r = scene.render
r.engine = "CYCLES"
r.resolution_x = r.resolution_y = RES
r.resolution_percentage = 100
r.film_transparent = True
r.use_motion_blur = True
r.motion_blur_shutter = 0.45
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
cy = scene.cycles
cy.device = "CPU"
cy.samples = SAMPLES
cy.use_adaptive_sampling = True
cy.use_denoising = True
cy.denoiser = "OPENIMAGEDENOISE"
cy.max_bounces = 10
cy.glossy_bounces = 8
cy.transparent_max_bounces = 8
cy.sample_clamp_indirect = 8
cy.caustics_reflective = False
cy.caustics_refractive = False
scene.view_settings.view_transform = "Standard"   # keeps the barber red/blue saturated
try:
    scene.view_settings.look = "Medium High Contrast"
except TypeError:
    pass


def frame_list(spec):
    out = []
    for part in spec.split(","):
        if "-" in part:
            a, b = part.split("-")
            out += list(range(int(a), int(b) + 1))
        else:
            out.append(int(part))
    return out


for f in frame_list(FRAMES):
    scene.frame_set(f)
    r.filepath = f"{OUT}/f{f:04d}.png"
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED {f}", flush=True)
