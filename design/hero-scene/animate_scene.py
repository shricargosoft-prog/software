"""
Shree Express Cargo – looping hero video: the crew loading parcels into the truck.

Builds the static scene with build_scene.py, adds 4 realistic workers (MPFB / MakeHuman, see
humans.py) and the parcels they pass along, bakes one seamless loop (T seconds) as keyframes
(IK for arms and legs, planted feet, hips/spine bending, head following the parcel), then renders it.

  blender -b -P animate_scene.py -- --assets <dir> --frames <outdir> [--start 0 --end 95]
          [--only 10,40] [--test] [--closeup] [--save baked.blend] [--no-render]

Parcel chain (repeats every T seconds, a new parcel each cycle):
  picker lifts it from behind the pallet  ->  walker carries it to the truck  ->
  lifter raises it to the container       ->  taker pulls it in and pushes it deep inside.
A parcel appears behind the pallet and disappears deep in the container, both hidden from the camera.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import humans  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

FRAMES_DIR = arg('--frames', os.path.join(HERE, 'frames'))
TEST = '--test' in argv
CLOSEUP = '--closeup' in argv
SAVE = arg('--save')
FPS = 24
T = 4.0                         # loop length in seconds
NFRAMES = int(T * FPS)          # 96
START = int(arg('--start', 0))
END = int(arg('--end', NFRAMES - 1))
ONLY = [int(x) for x in arg('--only', '').split(',') if x != '']
CURL_SIGN = float(arg('--curl', 1))
STRIDE_HZ = 1.25                # steps per foot per second (5 per loop → seamless)

# ---------------------------------------------------------------- static scene
g = {'__name__': 'build_scene', '__file__': os.path.join(HERE, 'build_scene.py'), 'BUILD_STATIC_ONLY': True}
exec(compile(open(g['__file__']).read(), g['__file__'], 'exec'), g)
M, parcel, link, CZ0 = (g[k] for k in ('M', 'parcel', 'link', 'CZ0'))
scene = bpy.context.scene

# ---------------------------------------------------------------- small maths helpers
def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)

def V(*a):
    return Vector(a)

def heading_of(dx, dy):
    """z-rotation that turns local +Y towards (dx, dy)"""
    return math.atan2(-dx, dy)

def lerp_angle(a, b, s):
    d = (b - a + math.pi) % (2 * math.pi) - math.pi
    return a + d * s

def keyed(p, keys, kind='vec', periodic=True):
    """Value at time p from [(time, value)] keys with smoothstep easing.
    Values may be callables (evaluated now), so a key can follow a moving point."""
    if periodic and p < keys[0][0]:
        p += T
    if p <= keys[0][0]:
        v = keys[0][1]
        return v() if callable(v) else v
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if p <= t1:
            s = smooth((p - t0) / (t1 - t0)) if t1 > t0 else 1.0
            a = v0() if callable(v0) else v0
            b = v1() if callable(v1) else v1
            if kind == 'angle':
                return lerp_angle(a, b, s)
            if kind == 'num':
                return a + (b - a) * s
            return a.lerp(b, s)
    v = keys[-1][1]
    return v() if callable(v) else v

def ramp(p, on0, on1, off0, off1):
    """0 → 1 between on0..on1, stays 1, 1 → 0 between off0..off1 (handles wrap-around)."""
    def inside(x, a, b):
        return (a <= x <= b) if a <= b else (x >= a or x <= b)
    x = p % T
    if inside(x, on0 % T, on1 % T):
        return smooth(((x - on0) % T) / ((on1 - on0) % T or 1e-6))
    if inside(x, on1 % T, off0 % T):
        return 1.0
    if inside(x, off0 % T, off1 % T):
        return 1.0 - smooth(((x - off0) % T) / ((off1 - off0) % T or 1e-6))
    return 0.0

def rot_about(axis, angle):
    return Matrix.Rotation(angle, 3, axis)

FINGERS = [f'{f}_0{i}' for f in ('index', 'middle', 'ring', 'pinky') for i in (1, 2, 3)]

# ---------------------------------------------------------------- a rigged MakeHuman worker
class Human:
    """MPFB human with the game_engine rig. Worker space: +Y forward, +X right, feet on z = floor.
    The armature itself faces -Y, so its z-rotation is heading + pi and worker (x, y) = armature (-x, -y)."""

    def __init__(self, name, look, floor=0.0):
        self.name, self.floor = name, floor
        self.arm, self.meshes = humans.make_worker(name, look)
        a = self.arm
        a.rotation_mode = 'XYZ'
        self.root, self.heading, self.bend = Vector((0, 0, floor)), 0.0, 0.0
        self.hand_targets, self.grip_w, self.hold_w, self.look_at, self.look_w = None, 0.0, 0.0, None, 0.0
        self.E = {}
        for k in ('hand_L', 'hand_R', 'foot_L', 'foot_R', 'pole_arm_L', 'pole_arm_R', 'pole_leg_L', 'pole_leg_R', 'look'):
            e = bpy.data.objects.new(f'{name}_{k}', None)
            link(e)
            self.E[k] = e
        pb = a.pose.bones
        for b in pb:
            b.rotation_mode = 'QUATERNION'
        self.ik = {}
        for s, sd in (('L', 'l'), ('R', 'r')):
            c = pb[f'lowerarm_{sd}'].constraints.new('IK')
            c.target, c.pole_target, c.chain_count = self.E['hand_' + s], self.E['pole_arm_' + s], 2
            self.ik['arm_' + s] = c
            c = pb[f'calf_{sd}'].constraints.new('IK')
            c.target, c.pole_target, c.chain_count = self.E['foot_' + s], self.E['pole_leg_' + s], 2
            self.ik['leg_' + s] = c
        self.look_c = pb['head'].constraints.new('DAMPED_TRACK')
        self.look_c.target, self.look_c.track_axis, self.look_c.influence = self.E['look'], 'TRACK_Z', 0.0
        bones = a.data.bones
        self.ankle_h = bones['foot_l'].head_local.z
        self.shoulder_h = bones['upperarm_l'].head_local.z
        self.prev_q = {}
        self.prev_rz = None
        self._calibrate_poles()

    # -- worker space <-> world
    def R(self):
        return rot_about('Z', self.heading)

    def W(self, v):
        """worker-space point → world"""
        return self.root + self.R() @ Vector(v)

    def fwd(self):
        return self.R() @ Vector((0, 1, 0))

    def carry_point(self, height=1.06, reach=0.4):
        return self.W((0, reach + 0.12 * self.bend, height - 0.3 * self.bend))

    # -- IK pole angles depend on the rig's bone rolls: pick the one that bends towards the pole
    def _calibrate_poles(self):
        a, E = self.arm, self.E
        a.location, a.rotation_euler = (0, 0, 0), (0, 0, 0)
        tests = {}
        for s, k, sd in (('L', 1, 'l'), ('R', -1, 'r')):      # armature space: left is +X, forward is -Y
            E['foot_' + s].location = (k * 0.12, -0.05, self.ankle_h + 0.3)
            E['pole_leg_' + s].location = (k * 0.12, -1.5, 0.6)
            tests['leg_' + s] = ('calf_' + sd, 'thigh_' + sd, E['foot_' + s], E['pole_leg_' + s])
            E['hand_' + s].location = (k * 0.25, -0.3, 1.05)
            E['pole_arm_' + s].location = (k * 0.7, 0.8, 0.8)
            tests['arm_' + s] = ('lowerarm_' + sd, 'upperarm_' + sd, E['hand_' + s], E['pole_arm_' + s])
        for key, (mid_b, top_b, tgt, pole) in tests.items():
            best = None
            for deg in range(-180, 180, 15):
                self.ik[key].pole_angle = math.radians(deg)
                bpy.context.view_layer.update()
                ev = a.evaluated_get(bpy.context.evaluated_depsgraph_get()).pose.bones
                top, joint = ev[top_b].head, ev[mid_b].head
                m = (top + tgt.location) / 2
                score = (joint - m).normalized().dot((pole.location - m).normalized())
                if best is None or score > best[0]:
                    best = (score, deg)
            self.ik[key].pole_angle = math.radians(best[1])

    # -- bone helpers (armature space)
    def _set_rot(self, bone, R_arm):
        """rotate a bone by R_arm (armature-space rotation applied on top of its rest orientation)"""
        rest = self.arm.data.bones[bone].matrix_local.to_3x3()
        q = (rest.transposed() @ R_arm @ rest).to_quaternion()
        self._key_q(bone, q)

    def _key_q(self, bone, q):
        prev = self.prev_q.get(bone)
        if prev is not None and prev.dot(q) < 0:
            q.negate()
        self.prev_q[bone] = q.copy()
        pb = self.arm.pose.bones[bone]
        pb.rotation_quaternion = q
        pb.keyframe_insert('rotation_quaternion')

    def pose(self, t, plan_at):
        """Set and key the whole pose for time t. plan_at(t') -> (root, heading) for foot planting."""
        a, E = self.arm, self.E
        rz = self.heading + math.pi
        if self.prev_rz is not None:
            rz = self.prev_rz + ((rz - self.prev_rz + math.pi) % (2 * math.pi) - math.pi)
        self.prev_rz = rz
        a.location = self.root
        a.rotation_euler = (0, 0, rz)
        a.keyframe_insert('location')
        a.keyframe_insert('rotation_euler')
        b = self.bend
        # speed (for arm swing)
        r0, _ = plan_at(t - 0.05)
        r1, _ = plan_at(t + 0.05)
        speed = min(1.0, (r1 - r0).length / 0.1 / 1.0)
        ph = 2 * math.pi * STRIDE_HZ * t
        # hips: drop + push back + hinge forward; spine and neck follow; small idle sway
        sway = 0.008 * math.sin(2 * math.pi * t / 2.0)
        drop = 0.22 * b + 0.025 * speed * (1 + math.cos(2 * ph)) / 2
        delta = Vector((sway, 0.1 * b, -drop))                     # armature space (+Y is backwards)
        pel = self.arm.data.bones['pelvis'].matrix_local.to_3x3()
        pbp = a.pose.bones['pelvis']
        pbp.location = pel.transposed() @ delta
        pbp.keyframe_insert('location')
        self._set_rot('pelvis', rot_about('X', math.radians(32) * b + math.radians(3) * speed))
        for sb in ('spine_01', 'spine_02', 'spine_03'):
            self._set_rot(sb, rot_about('X', math.radians(9) * b) @ rot_about('Z', math.radians(4) * speed * math.sin(ph)))
        self._set_rot('neck_01', rot_about('X', -math.radians(22) * b))
        # head looks at the parcel while handling it
        if self.look_at is not None:
            E['look'].location = self.look_at
        E['look'].keyframe_insert('location')
        self.look_c.influence = 0.55 * self.look_w
        self.look_c.keyframe_insert('influence')
        # fingers curl round the parcel
        for s in ('l', 'r'):
            for fb in FINGERS:
                curl = math.radians(12 + 38 * self.grip_w) * (0.8 if fb.endswith('1') else 1.0)
                self._key_q(f'{fb}_{s}', Quaternion((1, 0, 0), CURL_SIGN * curl))
        # feet: planted while in stance, stepping to the next plant in swing (no sliding)
        self.feet = {}
        for s, k, off in (('L', -1, 0.0), ('R', 1, 0.5)):
            u_all = STRIDE_HZ * t + off
            n = math.floor(u_all)
            u = u_all - n
            def plant(i):
                tt = (i + 0.3 - off) / STRIDE_HZ
                root, hd = plan_at(tt)
                return root + rot_about('Z', hd) @ Vector((k * 0.11, 0.02, 0)), hd
            p0, h0 = plant(n)
            if u < 0.6:
                pos, hd, pitch = p0, h0, 0.0
            else:
                p1, h1 = plant(n + 1)
                sw = (u - 0.6) / 0.4
                dist = (p1 - p0).length
                pos = p0.lerp(p1, smooth(sw)) + Vector((0, 0, min(0.11, 0.4 * dist) * math.sin(math.pi * sw)))
                hd = lerp_angle(h0, h1, smooth(sw))
                pitch = -math.radians(18) * min(1.0, dist / 0.3) * math.sin(math.pi * sw)
            E['foot_' + s].location = pos + Vector((0, 0, self.ankle_h))
            E['foot_' + s].keyframe_insert('location')
            E['pole_leg_' + s].location = pos + rot_about('Z', hd) @ Vector((0, 1.6, 0.6 + self.ankle_h))
            E['pole_leg_' + s].keyframe_insert('location')
            self.feet[s] = (hd, pitch)
        # arms: hold the parcel, or hang and swing
        for i, (s, k) in enumerate((('L', -1), ('R', 1))):
            relaxed = self.W((k * 0.21, 0.04 + 0.3 * b - 0.17 * speed * math.sin(ph + (0 if s == 'R' else math.pi)),
                              0.8 - drop + 0.12 * b))
            tgt = relaxed if self.hand_targets is None else relaxed.lerp(self.hand_targets[i], self.hold_w)
            E['hand_' + s].location = tgt
            E['hand_' + s].keyframe_insert('location')
            E['pole_arm_' + s].location = self.W((k * 0.75, -0.7 + 0.5 * self.hold_w, 0.9))
            E['pole_arm_' + s].keyframe_insert('location')

    def fix_feet(self, depsgraph):
        """after IK is evaluated: keep each foot flat on the ground, turned to its own heading"""
        ev = self.arm.evaluated_get(depsgraph).pose.bones
        for s, sd in (('L', 'l'), ('R', 'r')):
            hd, pitch = self.feet[s]
            bone = self.arm.data.bones['foot_' + sd]
            rel = hd - self.heading                                      # foot turn relative to the body
            want = rot_about('Z', rel) @ rot_about('X', pitch) @ bone.matrix_local.to_3x3()
            parent_pose = ev['calf_' + sd].matrix.to_3x3()
            parent_rest = bone.parent.matrix_local.to_3x3()
            rest_rel = parent_rest.transposed() @ bone.matrix_local.to_3x3()
            basis = (parent_pose @ rest_rel).transposed() @ want
            self._key_q('foot_' + sd, basis.to_quaternion())


# ---------------------------------------------------------------- cast
picker = Human('w_pick', 'c')
walker = Human('w_walk', 'a')
lifter = Human('w_lift', 'b')
taker = Human('w_take', 'd', floor=CZ0)
CREW = (picker, walker, lifter, taker)

BOX = (0.5, 0.42, 0.4)
def make_parcel(name):
    b = parcel(name, BOX, (0, 0, 0), rotz=0.0, mat=M['box'])
    for o in list(bpy.data.objects):
        if o.name.startswith(name + '_'):
            o.parent = b
    return b
parcels = [make_parcel('p_a'), make_parcel('p_b')]

def key_visible(obj, on):
    for o in (obj, *obj.children):
        o.hide_render = not on
        o.keyframe_insert('hide_render')

# fixed places (world)
PICK_ROOT = V(8.0, 0.32, 0)
SPAWN = V(8.0, -0.2, 0.56)                # on the pallet behind the stack: hidden from the camera
OVER_STACK = V(8.0, -0.25, 1.4)
H1 = V(7.95, -0.55, 1.3)                  # picker → walker
A = V(7.8, -1.22, 0)                      # walker stands here to receive
B = V(6.55, -0.92, 0)                     # walker stands here to hand over
H2 = V(6.1, -0.56, 1.12)                  # walker → lifter
LIFT_ROOT = V(5.55, -0.35, 0)
LIFT_TOP = V(5.18, -0.35, 1.72)           # raised to the container floor
TAKE_ROOT = V(4.5, -0.3, CZ0)
TAKE_GRAB = V(4.98, -0.3, 1.84)
DEEP = V(3.2, 0.25, 1.7)                  # deep inside: hidden behind the container wall

dir_stack = heading_of(*(H1 - A).xy)
dir_ab = heading_of(*(B - A).xy)
dir_ba = heading_of(*(A - B).xy)
dir_h2 = heading_of(*(H2 - B).xy)
dir_truck = heading_of(-1, 0)
dir_walker = heading_of(*(H2 - LIFT_ROOT).xy)
dir_out = heading_of(1, 0)
dir_in = heading_of(-1, 0.35)

def plan(t):
    """root, heading, bend of every worker at time t"""
    p = t % T
    out = {}
    out[picker] = (PICK_ROOT, heading_of(0, -1),
                   keyed(p, [(0.0, 1.0), (0.9, 0.12), (1.3, 0.0), (3.1, 0.0), (4.0, 1.0)], 'num'))
    out[walker] = (keyed(p, [(0.9, A), (1.5, A), (2.9, B), (3.3, B), (4.9, A)]),
                   keyed(p, [(0.9, dir_ba), (1.15, dir_stack), (1.5, dir_stack), (1.7, dir_ab), (2.75, dir_ab),
                             (2.95, dir_h2), (3.3, dir_h2), (3.5, dir_ba), (4.9, dir_ba)], 'angle'),
                   0.0)
    out[lifter] = (LIFT_ROOT,
                   keyed(p, [(0.9, dir_truck), (2.4, dir_walker), (3.3, dir_walker), (3.8, dir_truck), (4.9, dir_truck)], 'angle'),
                   keyed(p, [(0.9, 0.0), (2.6, 0.15), (3.0, 0.15), (3.6, 0.0), (4.9, 0.0)], 'num'))
    out[taker] = (TAKE_ROOT,
                  keyed(p, [(0.0, dir_out), (1.6, dir_out), (2.3, dir_in), (3.0, dir_in), (3.7, dir_out), (4.0, dir_out)], 'angle'),
                  keyed(p, [(0.3, 0.8), (0.9, 0.8), (1.6, 0.0), (2.4, 0.0), (2.9, 0.4), (3.4, 0.0), (4.3, 0.8)], 'num'))
    return out

def apply_plan(t):
    for w, (root, hd, bend) in plan(t).items():
        w.root, w.heading, w.bend = root.copy(), hd, bend

def plan_of(w):
    def at(t):
        root, hd, _ = plan(t)[w]
        return root, hd
    return at

def parcel_pos(u):
    """parcel position u seconds after it appears (None = not in the scene)"""
    if u < 0 or u >= 7.0:
        return None
    return keyed(u, [
        (0.0, SPAWN), (0.9, OVER_STACK), (1.3, H1),
        (1.55, lambda: walker.carry_point()), (2.9, lambda: walker.carry_point()), (3.3, H2),
        (3.5, lambda: lifter.carry_point()), (3.8, lambda: lifter.carry_point()), (4.6, LIFT_TOP), (4.9, TAKE_GRAB),
        (5.6, lambda: taker.carry_point()), (6.3, lambda: taker.carry_point()), (7.0, DEEP),
    ], periodic=False)

def grip(w, box_pos, weight):
    """wrists on the parcel's sides (blended in with weight)"""
    w.hold_w = weight
    w.grip_w = weight
    if box_pos is None or weight <= 0.001:
        w.hand_targets, w.look_w = None, 0.0
        return
    right = w.R() @ Vector((1, 0, 0))
    back = -w.fwd() * 0.07
    down = Vector((0, 0, -0.06))
    w.hand_targets = (box_pos - right * (BOX[0] / 2 + 0.035) + back + down,
                      box_pos + right * (BOX[0] / 2 + 0.035) + back + down)
    w.look_at, w.look_w = box_pos.copy(), weight

def bake(f):
    t = f / FPS
    scene.frame_set(f)
    apply_plan(t)
    p = t % T
    boxes = [parcel_pos(p), parcel_pos(p + T)]           # this cycle's parcel + the previous one
    for obj, pos in zip(parcels, boxes):
        key_visible(obj, pos is not None)
        if pos is not None:
            obj.location = pos
        obj.keyframe_insert('location')
    cur, prev = boxes
    grip(picker, cur, ramp(p, 0.0, 0.05, 1.3, 1.5))
    grip(walker, cur if p >= 1.0 else prev, ramp(p, 1.15, 1.45, 3.25, 3.45))
    grip(lifter, cur if p >= 2.5 else prev, ramp(p, 3.1, 3.3, 4.75, 4.95))
    grip(taker, prev, ramp(p, 4.55, 4.85, 6.4, 6.8))
    for w in CREW:
        w.pose(t, plan_of(w))
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for w in CREW:
        w.fix_feet(dg)

for f in range(-2, NFRAMES + 2):        # a little extra on both sides for motion blur at the seam
    bake(f)
    if f % 12 == 0:
        print('BAKED', f, flush=True)

# ---------------------------------------------------------------- render settings
r = scene.render
r.resolution_x, r.resolution_y = (800, 450) if TEST else (1600, 900)
r.use_persistent_data = True
r.use_motion_blur = True
r.motion_blur_shutter = 0.5
scene.cycles.samples = 16 if TEST else 48
r.fps = FPS
scene.frame_start, scene.frame_end = 0, NFRAMES - 1
if CLOSEUP:
    cam = scene.camera
    cam.location = (8.6, -4.6, 1.5)
    cam.rotation_euler = (Vector((6.4, -0.4, 1.1)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 32
    cam.data.dof.use_dof = False
if SAVE:
    bpy.ops.wm.save_as_mainfile(filepath=SAVE)
if '--no-render' not in argv:
    os.makedirs(FRAMES_DIR, exist_ok=True)
    for f in (ONLY or range(START, END + 1)):
        scene.frame_set(f)
        r.filepath = os.path.join(FRAMES_DIR, f'frame_{f:03d}.png')
        bpy.ops.render.render(write_still=True)
        print('FRAME', f, flush=True)
print('DONE')
