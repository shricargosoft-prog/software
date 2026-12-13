"""
Shree Express Cargo – looping hero video: the crew loading parcels into the truck.

Builds the static scene with build_scene.py, adds 4 animated workers and the parcels they pass
along, then renders one seamless loop (T seconds) frame by frame (geometry is updated by code
for every frame, so no rig is needed).

  blender -b -P animate_scene.py -- --assets <dir> --frames <outdir> [--start 0 --end 95] [--test]

Parcel chain (repeats every T seconds, a new parcel each cycle):
  picker lifts it from behind the pallet  ->  walker carries it to the truck  ->
  lifter raises it to the container       ->  taker pulls it in and pushes it deep inside.
A parcel appears behind the pallet and disappears deep in the container, both hidden from the camera.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

FRAMES_DIR = arg('--frames', os.path.join(HERE, 'frames'))
TEST = '--test' in argv
FPS = 24
T = 4.0                         # loop length in seconds
NFRAMES = int(T * FPS)          # 96
START = int(arg('--start', 0))
END = int(arg('--end', NFRAMES - 1))
ONLY = [int(x) for x in arg('--only', '').split(',') if x != '']

# ---------------------------------------------------------------- static scene
g = {'__name__': 'build_scene', '__file__': os.path.join(HERE, 'build_scene.py'), 'BUILD_STATIC_ONLY': True}
exec(compile(open(g['__file__']).read(), g['__file__'], 'exec'), g)
M, chain_obj, sphere, box, parcel, link, CZ0 = (g[k] for k in ('M', 'chain_obj', 'sphere', 'box', 'parcel', 'link', 'CZ0'))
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

def two_bone(a, target, l1, l2, pole):
    """Elbow/knee position for a 2-bone limb from a towards target, bending towards pole."""
    d = target - a
    dist = max(1e-4, min(d.length, l1 + l2 - 1e-3))
    u = d.normalized()
    t = a + u * dist
    cos_a = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)
    cos_a = max(-1.0, min(1.0, cos_a))
    sin_a = math.sqrt(1 - cos_a * cos_a)
    pv = pole - u * pole.dot(u)
    if pv.length < 1e-5:
        pv = Vector((0, 0, -1)) - u * u.z
    pv.normalize()
    mid = a + u * (l1 * cos_a) + pv * (l1 * sin_a)
    return mid, t

# ---------------------------------------------------------------- worker rig (code-driven)
class Worker:
    """A person built like build_scene.worker(), but re-posed every frame."""

    def __init__(self, name, shirt, pants, skin, cap=False):
        self.name = name
        self.root = Vector((0, 0, 0))
        self.heading = 0.0
        self.bend = 0.0         # 0 upright … 1 bent forward + squatting
        self.gait = 0.0         # walking amount 0..1
        self.gait_phase = 0.0
        self.hand_targets = None  # world (L, R) or None = arms relaxed
        j = self.joints()
        sl = lambda e, h: e.lerp(h, 0.12)
        shirt_j = [j['pelvis'], j['spine'], j['chest'], j['neck'], j['sh_L'], j['elbow_L'], sl(j['elbow_L'], j['hand_L']),
                   j['sh_R'], j['elbow_R'], sl(j['elbow_R'], j['hand_R'])]
        self.shirt = chain_obj(name + '_shirt', shirt_j, [(0, 1), (1, 2), (2, 3), (2, 4), (4, 5), (5, 6), (2, 7), (7, 8), (8, 9)],
                               [(0.165, 0.12), (0.155, 0.11), (0.19, 0.125), (0.07, 0.07), (0.075, 0.075), (0.062, 0.062),
                                (0.06, 0.06), (0.075, 0.075), (0.062, 0.062), (0.06, 0.06)], shirt)
        self.arms = {}
        for s in ('L', 'R'):
            e, h = j['elbow_' + s], j['hand_' + s]
            self.arms[s] = chain_obj(f'{name}_arm_{s}', [sl(e, h), h, e.lerp(h, 1.18)], [(0, 1), (1, 2)],
                                     [(0.048, 0.048), (0.04, 0.03), (0.045, 0.028)], skin)
        self.neck = chain_obj(name + '_neck', [j['neck'], j['neck'].lerp(j['head'], 0.55)], [(0, 1)], [(0.055, 0.055), (0.05, 0.05)], skin)
        self.pants = chain_obj(name + '_pants', [j['pelvis'], j['hip_L'], j['knee_L'], j['ankle_L'], j['hip_R'], j['knee_R'], j['ankle_R']],
                               [(0, 1), (1, 2), (2, 3), (0, 4), (4, 5), (5, 6)],
                               [(0.16, 0.115), (0.1, 0.1), (0.07, 0.07), (0.058, 0.058), (0.1, 0.1), (0.07, 0.07), (0.058, 0.058)], pants)
        # head group, parented to an empty that is moved/rotated every frame
        self.head = bpy.data.objects.new(name + '_headpivot', None)
        link(self.head)
        parts = [sphere(name + '_head', 0.1, (0, 0, 0), skin, scale=(0.95, 1.08, 1.18)),
                 sphere(name + '_nose', 0.022, (0, 0.105, -0.01), skin, scale=(0.8, 1.2, 1.3))]
        for k in (-1, 1):
            parts.append(sphere(f'{name}_ear{k}', 0.025, (k * 0.093, 0, -0.005), skin, scale=(0.5, 1, 1.4)))
        if cap:
            parts.append(sphere(name + '_cap', 0.108, (0, -0.005, 0.045), M['cap'], scale=(1.0, 1.1, 0.75)))
            parts.append(box(name + '_brim', (0.17, 0.12, 0.012), (0, 0.12, 0.04), M['cap'], bevel=0.02))
        else:
            parts.append(sphere(name + '_hair', 0.104, (0, -0.012, 0.035), M['hair'], scale=(0.98, 1.08, 1.05)))
        for p in parts:
            p.parent = self.head
        self.shoes = {s: box(f'{name}_shoe_{s}', (0.11, 0.27, 0.09), (0, 0, 0), M['shoe'], bevel=0.035) for s in ('L', 'R')}

    # local → world
    def rot(self):
        return Matrix.Rotation(self.heading, 3, 'Z')

    def to_world(self, v):
        return self.root + self.rot() @ v

    def to_local(self, v):
        return self.rot().transposed() @ (v - self.root)

    def fwd(self):
        return self.rot() @ Vector((0, 1, 0))

    def carry_point(self, height=1.12, reach=0.44):
        """where a parcel sits when held at chest height"""
        return self.to_world(Vector((0, reach + 0.12 * self.bend, height - 0.25 * self.bend)))

    def joints(self):
        b = self.bend
        th = math.radians(58) * b
        up = Vector((0, math.sin(th), math.cos(th)))
        ph = self.gait_phase
        bob = 0.018 * self.gait * math.cos(2 * ph)
        pelvis = Vector((0, -0.1 * b, 0.98 - 0.24 * b + bob))
        J = {'pelvis': pelvis, 'spine': pelvis + up * 0.19, 'chest': pelvis + up * 0.38, 'neck': pelvis + up * 0.54,
             'head': pelvis + up * 0.66 + Vector((0, 0.015, 0))}
        side = {'L': -1, 'R': 1}
        # legs: feet on the ground, stepping when walking; knees bend forward
        for s, k in side.items():
            phase = ph + (0 if s == 'L' else math.pi)
            stride = 0.26 * self.gait
            ankle = Vector((k * 0.1, stride * math.sin(phase) - 0.04 * b, 0.09 + 0.07 * self.gait * max(0.0, math.cos(phase))))
            hip = pelvis + Vector((k * 0.1, 0, -0.05))
            knee, ankle = two_bone(hip, ankle, 0.45, 0.43, Vector((0, 1, 0)))
            J['hip_' + s], J['knee_' + s], J['ankle_' + s] = hip, knee, ankle
        # arms: reach for hand targets (world) or hang relaxed, swinging while walking
        for s, k in side.items():
            sh = J['chest'] + up * 0.07 + Vector((k * 0.2, 0, 0))
            J['sh_' + s] = sh
            if self.hand_targets is not None:
                tgt = self.to_local(self.hand_targets[0 if s == 'L' else 1])
            else:
                swing = -0.16 * self.gait * math.sin(ph + (0 if s == 'L' else math.pi))
                tgt = sh + Vector((k * 0.05, 0.06 + swing + 0.25 * b, -0.53 + 0.1 * b))
            elbow, hand = two_bone(sh, tgt, 0.29, 0.27, Vector((k * 0.7, -0.4, -1.0)))
            J['elbow_' + s], J['hand_' + s] = elbow, hand
        return J

    def update(self):
        J = {k: self.to_world(v) for k, v in self.joints().items()}
        sl = lambda e, h: e.lerp(h, 0.12)
        def setv(obj, pts):
            for v, p in zip(obj.data.vertices, pts):
                v.co = p
            obj.data.update()
        setv(self.shirt, [J['pelvis'], J['spine'], J['chest'], J['neck'], J['sh_L'], J['elbow_L'], sl(J['elbow_L'], J['hand_L']),
                          J['sh_R'], J['elbow_R'], sl(J['elbow_R'], J['hand_R'])])
        for s in ('L', 'R'):
            e, h = J['elbow_' + s], J['hand_' + s]
            setv(self.arms[s], [sl(e, h), h, e.lerp(h, 1.18)])
        setv(self.neck, [J['neck'], J['neck'].lerp(J['head'], 0.55)])
        setv(self.pants, [J['pelvis'], J['hip_L'], J['knee_L'], J['ankle_L'], J['hip_R'], J['knee_R'], J['ankle_R']])
        self.head.location = J['head']
        self.head.rotation_euler = (-math.radians(45) * self.bend, 0, self.heading)
        for s in ('L', 'R'):
            self.shoes[s].location = J['ankle_' + s] + self.rot() @ Vector((0, 0.07, -0.045))
            self.shoes[s].rotation_euler = (0, 0, self.heading)

# ---------------------------------------------------------------- cast
picker = Worker('a_pick', M['shirt_grey'], M['pants2'], M['skin'], cap=True)
walker = Worker('a_walk', M['shirt_orange'], M['pants'], M['skin2'])
lifter = Worker('a_lift', M['shirt_navy'], M['pants'], M['skin'], cap=True)
taker = Worker('a_take', M['shirt_white'], M['pants2'], M['skin2'])

BOX = (0.5, 0.42, 0.4)
def make_parcel(name):
    b = parcel(name, BOX, (0, 0, 0), rotz=0.0, mat=M['box'])
    for o in list(bpy.data.objects):
        if o.name.startswith(name + '_'):
            o.parent = b
    return b
parcels = [make_parcel('p_a'), make_parcel('p_b')]

def set_visible(obj, on):
    obj.hide_render = not on
    for c in obj.children:
        c.hide_render = not on

# fixed places (world)
PICK_ROOT = V(8.0, 0.32, 0)
SPAWN = V(8.0, -0.2, 0.56)                # on the pallet behind the stack: hidden from the camera
OVER_STACK = V(8.0, -0.25, 1.45)
H1 = V(7.95, -0.5, 1.38)                  # picker → walker
A = V(7.8, -1.22, 0)                      # walker stands here to receive
B = V(6.55, -0.92, 0)                      # walker stands here to hand over
H2 = V(6.1, -0.56, 1.18)                  # walker → lifter
LIFT_ROOT = V(5.55, -0.35, 0)
LIFT_TOP = V(5.18, -0.35, 1.78)           # raised to the container floor
TAKE_ROOT = V(4.5, -0.3, CZ0)
TAKE_GRAB = V(4.98, -0.3, 1.9)
DEEP = V(3.2, 0.25, 1.7)                  # deep inside: hidden behind the container wall

dir_stack = heading_of(*(H1 - A).xy)
dir_ab = heading_of(*(B - A).xy)
dir_ba = heading_of(*(A - B).xy)
dir_h2 = heading_of(*(H2 - B).xy)
dir_truck = heading_of(-1, 0)
dir_walker = heading_of(*(H2 - LIFT_ROOT).xy)
dir_out = heading_of(1, 0)
dir_in = heading_of(-1, 0.35)

def pose_workers(t):
    p = t % T
    # picker: bent behind the pallet at the start of each cycle, lifts the parcel over the stack, hands it on
    picker.root = PICK_ROOT
    picker.heading = heading_of(0, -1)
    picker.bend = keyed(p, [(0.0, 1.0), (0.9, 0.12), (1.3, 0.0), (3.1, 0.0), (4.0, 1.0)], 'num')
    picker.gait = 0.0
    # walker: receive at A, carry to B, hand over, walk back
    walker.root = keyed(p, [(0.9, A), (1.5, A), (2.9, B), (3.3, B), (4.9, A)])
    walker.heading = keyed(p, [(0.9, dir_ba), (1.15, dir_stack), (1.5, dir_stack), (1.7, dir_ab), (2.75, dir_ab),
                               (2.95, dir_h2), (3.3, dir_h2), (3.5, dir_ba), (4.9, dir_ba)], 'angle')
    moving = ramp(p, 1.45, 1.7, 2.7, 2.95) + ramp(p, 3.25, 3.5, 4.65, 4.9)
    walker.gait = min(1.0, moving)
    walker.gait_phase = 2 * math.pi * t      # one stride per second: 4 per loop → seamless
    walker.bend = 0.0
    # lifter: turns to the walker, takes the parcel, turns back and raises it to the container
    lifter.root = LIFT_ROOT
    lifter.heading = keyed(p, [(0.9, dir_truck), (2.4, dir_walker), (3.3, dir_walker), (3.8, dir_truck), (4.9, dir_truck)], 'angle')
    lifter.bend = keyed(p, [(0.9, 0.0), (2.6, 0.12), (3.0, 0.12), (3.6, 0.0), (4.9, 0.0)], 'num')
    # taker: bent at the rear edge to take it, straightens, turns in and pushes it deep, comes back
    taker.root = TAKE_ROOT
    taker.heading = keyed(p, [(0.0, dir_out), (1.6, dir_out), (2.3, dir_in), (3.0, dir_in), (3.7, dir_out), (4.0, dir_out)], 'angle')
    taker.bend = keyed(p, [(0.3, 0.75), (0.9, 0.75), (1.6, 0.0), (2.4, 0.0), (2.9, 0.35), (3.4, 0.0), (4.3, 0.75)], 'num')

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

def grip(worker, box_pos, weight):
    """hands on the parcel sides (blended with weight); None when not holding"""
    if box_pos is None or weight <= 0.001:
        worker.hand_targets = None
        return
    right = worker.rot() @ Vector((1, 0, 0))
    targets = (box_pos - right * (BOX[0] / 2 + 0.03) + Vector((0, 0, -0.04)),
               box_pos + right * (BOX[0] / 2 + 0.03) + Vector((0, 0, -0.04)))
    if weight >= 0.999:
        worker.hand_targets = targets
        return
    worker.hand_targets = None
    rest = worker.joints()
    worker.hand_targets = tuple(worker.to_world(rest['hand_' + s]).lerp(targets[i], weight) for i, s in enumerate(('L', 'R')))

def frame(f):
    t = f / FPS
    pose_workers(t)
    p = t % T
    # two parcels in flight: one born at the start of this cycle, one from the previous cycle
    boxes = [parcel_pos(p), parcel_pos(p + T)]
    for obj, pos in zip(parcels, boxes):
        set_visible(obj, pos is not None)
        if pos is not None:
            obj.location = pos
    cur, prev = boxes
    # who holds which parcel at this phase
    grip(picker, cur, ramp(p, 0.0, 0.05, 1.3, 1.5))
    grip(walker, cur if p >= 1.0 else prev, ramp(p, 1.15, 1.45, 3.25, 3.45))
    grip(lifter, cur if p >= 2.5 else prev, ramp(p, 3.1, 3.3, 4.75, 4.95))
    grip(taker, prev, ramp(p, 4.55, 4.85, 6.4, 6.8))
    for w in (picker, walker, lifter, taker):
        w.update()

# ---------------------------------------------------------------- render settings
r = scene.render
r.resolution_x, r.resolution_y = (800, 450) if TEST else (1600, 900)
r.use_persistent_data = True
scene.cycles.samples = 16 if TEST else 32
r.fps = FPS
os.makedirs(FRAMES_DIR, exist_ok=True)
for f in (ONLY or range(START, END + 1)):
    frame(f)
    r.filepath = os.path.join(FRAMES_DIR, f'frame_{f:03d}.png')
    bpy.ops.render.render(write_still=True)
    print('FRAME', f, flush=True)
print('DONE')
