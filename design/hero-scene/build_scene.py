"""
Shree Express Cargo – hero image scene (Blender 4.2+ / 5.x, Cycles).

A container truck with the company name on the container, rear doors open, and
workers loading parcels. Everything is built from code (no add-ons needed).

Run (from this folder):
  blender -b -P build_scene.py -- --assets <dir> --out hero.png [--preview] [--save scene.blend]

<dir> must contain: sky.hdr (Poly Haven, CC0), concrete_diff.jpg / concrete_rough.jpg /
concrete_nor_gl.jpg (Poly Haven "concrete_floor_worn_001", CC0), zalando800.ttf (Zalando Sans 800, OFL),
emblem.png (our emblem, frontend/public/brand/emblem.svg made into a 2048 px PNG, e.g. qlmanage -t -s 2048).
"""
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

ASSETS = arg('--assets', os.path.dirname(os.path.abspath(__file__)))
OUT = arg('--out', os.path.join(ASSETS, 'hero.png'))
PREVIEW = '--preview' in argv
SAVE = arg('--save')
# animate_scene.py sets this to build only the static scene (no workers, no render)
STATIC_ONLY = globals().get('BUILD_STATIC_ONLY', False)

# ---------------------------------------------------------------- reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

def link(obj):
    col.objects.link(obj)
    return obj

def hexcol(h, a=1.0):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)

# ---------------------------------------------------------------- materials
def principled(name, color, rough=0.5, metal=0.0, coat=0.0, emit=None, emit_strength=0.0, transmission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hexcol(color) if isinstance(color, str) else color
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = hexcol(emit)
        b.inputs['Emission Strength'].default_value = emit_strength
    if transmission:
        b.inputs['Transmission Weight'].default_value = transmission
    return m

def add_bump(m, kind='noise', scale=40.0, strength=0.15, wave_axis='X', distance=0.02):
    """Adds a procedural bump (noise grain or corrugation waves) to a principled material."""
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    coord = nt.nodes.new('ShaderNodeTexCoord')
    if kind == 'wave':
        tex = nt.nodes.new('ShaderNodeTexWave')
        tex.wave_type = 'BANDS'
        tex.bands_direction = wave_axis
        tex.wave_profile = 'SIN'
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Distortion'].default_value = 0.0
        nt.links.new(coord.outputs['Object'], tex.inputs['Vector'])
    else:
        tex = nt.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 8
        nt.links.new(coord.outputs['Object'], tex.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = distance
    nt.links.new(tex.outputs['Fac'] if kind == 'wave' else tex.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def add_dirt(m, color2, scale=3.0, amount=0.35):
    """Mixes a second colour in with noise so surfaces are not perfectly clean."""
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    base = tuple(b.inputs['Base Color'].default_value)
    coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 10
    nt.links.new(coord.outputs['Object'], noise.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.45
    ramp.color_ramp.elements[1].position = 0.75
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = base
    mix.inputs['B'].default_value = hexcol(color2)
    math_n = nt.nodes.new('ShaderNodeMath')
    math_n.operation = 'MULTIPLY'
    math_n.inputs[1].default_value = amount
    nt.links.new(ramp.outputs['Color'], math_n.inputs[0])
    nt.links.new(math_n.outputs['Value'], mix.inputs['Factor'])
    nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    return m

M = {}
M['cab'] = add_dirt(principled('cab', '#ff3d0a', rough=0.32, coat=0.6), '#8a3a1a', scale=2.5, amount=0.18)
M['container'] = add_bump(add_dirt(principled('container', '#eeeae4', rough=0.45), '#a69a8a', scale=1.6, amount=0.35),
                          kind='wave', scale=9.0, strength=0.6, wave_axis='X', distance=0.03)
M['rail'] = principled('rail', '#d9d4cc', rough=0.5, metal=0.3)
M['interior'] = add_dirt(principled('interior', '#cfc8bd', rough=0.7), '#6b6052', scale=4, amount=0.4)
M['floor_wood'] = add_bump(principled('floor_wood', '#5a3a22', rough=0.7), kind='wave', scale=30, strength=0.3, wave_axis='Y')
M['dark'] = principled('dark', '#1a1a1c', rough=0.55)
M['chassis'] = principled('chassis', '#222224', rough=0.6, metal=0.4)
M['tire'] = add_bump(principled('tire', '#121213', rough=0.85), kind='noise', scale=200, strength=0.3)
M['rim'] = add_dirt(principled('rim', '#8f9296', rough=0.45, metal=0.6), '#4a4036', scale=9, amount=0.5)
M['rubber'] = add_bump(principled('rubber', '#0e0e0f', rough=0.8), kind='noise', scale=150, strength=0.1)
M['plastic'] = add_bump(principled('plastic', '#19191b', rough=0.6), kind='noise', scale=220, strength=0.12)
M['amber'] = principled('amber', '#ff9a1a', rough=0.2, emit='#ff8a00', emit_strength=1.5)
M['glass'] = principled('glass', '#0c1418', rough=0.05, metal=0.0, coat=1.0)
M['chrome'] = principled('chrome', '#dddddd', rough=0.12, metal=1.0)
M['headlight'] = principled('headlight', '#ffffff', rough=0.1, emit='#fff3d6', emit_strength=4.0)
M['taillight'] = principled('taillight', '#d01a00', rough=0.2, emit='#ff2a00', emit_strength=2.0)
M['text'] = principled('text', '#121213', rough=0.95)
M['brand'] = principled('brand', '#ff3401', rough=0.85)
M['white'] = principled('white', '#f4f2ee', rough=0.5)
M['box'] = add_bump(add_dirt(principled('box', '#b07d4a', rough=0.8), '#7d5530', scale=6, amount=0.45), kind='noise', scale=60, strength=0.08)
M['box2'] = add_bump(add_dirt(principled('box2', '#c29261', rough=0.8), '#8a6038', scale=6, amount=0.4), kind='noise', scale=60, strength=0.08)
M['tape'] = principled('tape', '#ff3401', rough=0.35)
M['label'] = principled('label', '#f7f5f0', rough=0.6)
M['pallet'] = add_dirt(principled('pallet', '#8c6a45', rough=0.85), '#4d3a26', scale=8, amount=0.5)
M['skin'] = add_bump(principled('skin', '#8d5a3c', rough=0.45), kind='noise', scale=120, strength=0.05)
M['skin2'] = add_bump(principled('skin2', '#6e4329', rough=0.45), kind='noise', scale=120, strength=0.05)
M['hair'] = principled('hair', '#0d0b0a', rough=0.6)
M['shirt_navy'] = add_bump(principled('shirt_navy', '#1f2b44', rough=0.85), kind='noise', scale=300, strength=0.15)
M['shirt_orange'] = add_bump(principled('shirt_orange', '#e8501a', rough=0.85), kind='noise', scale=300, strength=0.15)
M['shirt_grey'] = add_bump(principled('shirt_grey', '#8a8c90', rough=0.85), kind='noise', scale=300, strength=0.15)
M['shirt_white'] = add_bump(principled('shirt_white', '#e9e6df', rough=0.85), kind='noise', scale=300, strength=0.15)
M['vest'] = principled('vest', '#ff5a00', rough=0.6, emit='#ff5a00', emit_strength=0.15)
M['reflective'] = principled('reflective', '#e6e6e6', rough=0.2, metal=0.6)
M['pants'] = add_bump(principled('pants', '#2b2f36', rough=0.85), kind='noise', scale=300, strength=0.15)
M['pants2'] = add_bump(principled('pants2', '#3a3328', rough=0.85), kind='noise', scale=300, strength=0.15)
M['shoe'] = principled('shoe', '#151515', rough=0.6)
M['cap'] = principled('cap', '#ff3401', rough=0.7)
M['shed'] = add_bump(add_dirt(principled('shed', '#9da3a8', rough=0.5, metal=0.4), '#5c6066', scale=1.2, amount=0.4),
                     kind='wave', scale=4.0, strength=0.5, wave_axis='X', distance=0.05)
M['shutter'] = add_bump(principled('shutter', '#5b6066', rough=0.5, metal=0.5), kind='wave', scale=12, strength=0.5, wave_axis='Z')
M['pole'] = principled('pole', '#4a4d52', rough=0.5, metal=0.7)

# concrete ground from Poly Haven textures
def ground_material():
    m = bpy.data.materials.new('ground')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    coord = nt.nodes.new('ShaderNodeTexCoord')
    mapn = nt.nodes.new('ShaderNodeMapping')
    mapn.inputs['Scale'].default_value = (0.22, 0.22, 0.22)
    nt.links.new(coord.outputs['Object'], mapn.inputs['Vector'])
    def img(fname, noncolor=False):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(os.path.join(ASSETS, fname))
        if noncolor:
            t.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mapn.outputs['Vector'], t.inputs['Vector'])
        return t
    d = img('concrete_diff.jpg')
    r = img('concrete_rough.jpg', True)
    n = img('concrete_nor_gl.jpg', True)
    lift = nt.nodes.new('ShaderNodeBrightContrast')
    lift.inputs['Bright'].default_value = 0.12
    nt.links.new(d.outputs['Color'], lift.inputs['Color'])
    nt.links.new(lift.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(r.outputs['Color'], b.inputs['Roughness'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(n.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m
M['ground'] = ground_material()

# ---------------------------------------------------------------- geometry helpers
def box(name, size, loc, mat, bevel=0.0, rot=(0, 0, 0), segments=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
        for p in o.data.polygons:
            p.use_smooth = True
        wn = o.modifiers.new('wn', 'WEIGHTED_NORMAL')
        wn.keep_sharp = True
    o.data.materials.append(mat)
    return o

def cylinder(name, r, depth, loc, mat, rot=(0, 0, 0), verts=48, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    for p in o.data.polygons:
        p.use_smooth = True
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 4
        mod.limit_method = 'ANGLE'
    o.data.materials.append(mat)
    return o

def sphere(name, r, loc, mat, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=48, ring_count=24)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.materials.append(mat)
    return o

# ---------------------------------------------------------------- ground + environment
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0))
ground = bpy.context.active_object
ground.name = 'ground'
ground.data.materials.append(M['ground'])

world = bpy.data.worlds.new('world')
scene.world = world
world.use_nodes = True
wn = world.node_tree
env = wn.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(os.path.join(ASSETS, 'sky.hdr'))
mapw = wn.nodes.new('ShaderNodeMapping')
mapw.inputs['Rotation'].default_value = (0, 0, math.radians(200))
cw = wn.nodes.new('ShaderNodeTexCoord')
wn.links.new(cw.outputs['Generated'], mapw.inputs['Vector'])
wn.links.new(mapw.outputs['Vector'], env.inputs['Vector'])
bg = wn.nodes['Background']
bg.inputs['Strength'].default_value = 0.4
wn.links.new(env.outputs['Color'], bg.inputs['Color'])

# low warm sun from behind-right (rim light) + soft fill from camera side
bpy.ops.object.light_add(type='SUN', location=(0, 0, 10), rotation=(math.radians(80), 0, math.radians(-42)))
sun = bpy.context.active_object
sun.data.energy = 6.5
sun.data.angle = math.radians(1.5)
sun.data.color = (1.0, 0.74, 0.5)
bpy.ops.object.light_add(type='AREA', location=(10, -16, 9), rotation=(math.radians(55), 0, math.radians(30)))
fill = bpy.context.active_object
fill.data.energy = 2500
fill.data.size = 12
fill.data.color = (0.85, 0.9, 1.0)

# ---------------------------------------------------------------- truck
# Truck runs along X; cab at -X, container rear (open doors) at +X; camera sees the -Y side.
CX0, CX1 = -3.7, 5.0          # container length
CW = 2.5                      # container width
CZ0, CZ1 = 1.25, 3.95         # container floor / roof
Y0, Y1 = -CW / 2, CW / 2

# chassis
box('chassis_L', (11.2, 0.18, 0.28), (-0.4, -0.45, 1.0), M['chassis'], bevel=0.02)
box('chassis_R', (11.2, 0.18, 0.28), (-0.4, 0.45, 1.0), M['chassis'], bevel=0.02)
for x in (-5.2, -3.0, 0.0, 2.6, 4.6):
    box(f'cross_{x}', (0.15, 1.0, 0.18), (x, 0, 1.0), M['chassis'])
# side under-run guard + fuel tank + toolbox
box('guard', (4.6, 0.06, 0.08), (-0.4, Y0 + 0.05, 0.72), M['chassis'], bevel=0.01)
box('guard2', (4.6, 0.06, 0.08), (-0.4, Y0 + 0.05, 0.95), M['chassis'], bevel=0.01)
cylinder('fuel', 0.32, 1.3, (-2.95, Y0 + 0.4, 0.9), M['chrome'], rot=(0, math.radians(90), 0), bevel=0.03)
box('toolbox', (0.8, 0.5, 0.5), (-1.6, Y0 + 0.35, 0.9), M['dark'], bevel=0.03)

# wheels: front axle + tandem rear axles (dual tyres at rear)
def wheel(x, y, dual=False):
    for k, dy in enumerate((0.0, 0.34) if dual else (0.0,)):
        yy = y + (dy if y > 0 else -dy) * -1
        t = cylinder(f'tyre_{x}_{y}_{k}', 0.53, 0.3, (x, yy, 0.53), M['tire'], rot=(math.radians(90), 0, 0), verts=64, bevel=0.07)
    side = -1 if y < 0 else 1
    rim = cylinder(f'rim_{x}_{y}', 0.32, 0.04, (x, y + side * 0.15, 0.53), M['rim'], rot=(math.radians(90), 0, 0), verts=48, bevel=0.01)
    hub = cylinder(f'hub_{x}_{y}', 0.12, 0.08, (x, y + side * 0.18, 0.53), M['chrome'], rot=(math.radians(90), 0, 0), verts=32, bevel=0.01)
    for i in range(8):
        a = i * math.pi / 4
        cylinder(f'nut_{x}_{y}_{i}', 0.022, 0.05, (x + 0.2 * math.cos(a), y + side * 0.18, 0.53 + 0.2 * math.sin(a)), M['chrome'], rot=(math.radians(90), 0, 0), verts=12)
for x, dual in ((-4.65, False), (2.55, True), (3.75, True)):
    wheel(x, Y0 + 0.15, dual)
    wheel(x, Y1 - 0.15, dual)
# mud flaps behind the rear wheels + rear under-run bar with red/white reflective tape (Indian trucks)
for y in (Y0 + 0.3, Y1 - 0.3):
    box(f'flap_{y}', (0.025, 0.62, 0.6), (4.5, y, 0.5), M['rubber'], bevel=0.01)
box('rear_bar', (0.12, 2.3, 0.14), (CX1 - 0.05, 0, 0.55), M['chassis'], bevel=0.02)
for i in range(8):
    box(f'rear_tape_{i}', (0.005, 0.28, 0.1), (CX1 + 0.015, -1.05 + i * 0.3, 0.55), M['taillight'] if i % 2 == 0 else M['white'])
for k, y in enumerate((-0.6, 0.6)):
    box(f'rear_bar_leg_{k}', (0.1, 0.1, 0.45), (CX1 - 0.1, y, 0.8), M['chassis'])
# air tanks + battery box under the chassis (camera side)
for x in (0.6, 1.5):
    cylinder(f'airtank_{x}', 0.16, 0.8, (x, Y0 + 0.55, 0.78), M['chassis'], rot=(0, math.radians(90), 0), bevel=0.02)
box('battery', (0.6, 0.45, 0.4), (-0.6, Y0 + 0.4, 0.8), M['rubber'], bevel=0.03)

def quad(name, pts, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts, [], [list(range(len(pts)))])
    o = bpy.data.objects.new(name, me)
    link(o)
    me.materials.append(mat)
    return o
# cab: a modern cab-over (forward-control) truck cab, built from a side profile and rounded off
import bmesh
def profile_solid(name, pts, y0, y1, mat, bevel=0.1, segments=5, top_taper=1.0, top_z=None):
    """Extrudes a side profile [(x, z), ...] across y0..y1 and rounds every edge."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in pts]
    b = [bm.verts.new((x, y1, z)) for x, z in pts]
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if top_taper != 1.0:
        zmin = min(z for _, z in pts)
        zmax = top_z or max(z for _, z in pts)
        mid = (y0 + y1) / 2
        for v in bm.verts:
            s = 1.0 - (1.0 - top_taper) * max(0.0, (v.co.z - zmin) / (zmax - zmin)) ** 2
            v.co.y = mid + (v.co.y - mid) * s
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    link(o)
    for p in me.polygons:
        p.use_smooth = True
    mod = o.modifiers.new('bevel', 'BEVEL')
    mod.width = bevel
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.harden_normals = True
    o.modifiers.new('wn', 'WEIGHTED_NORMAL').keep_sharp = True
    me.materials.append(mat)
    return o

CAB_X0, CAB_X1 = -6.3, -4.1          # front face / back wall
CAB_Z0, CAB_Z1 = 1.18, 3.3           # cab floor line / roof
def cab_y(z, off=0.004):
    """y of the cab's (slightly tapered) left side at height z, plus a small offset outwards"""
    k = max(0.0, (z - CAB_Z0) / (CAB_Z1 - CAB_Z0))
    return -1.2 * (1 - 0.07 * k * k) - off
cab = profile_solid('cab', [(CAB_X0, CAB_Z0), (CAB_X1, CAB_Z0), (CAB_X1, CAB_Z1), (CAB_X0 + 0.32, CAB_Z1),
                            (CAB_X0 + 0.12, 2.95), (CAB_X0, 2.2)], -1.2, 1.2, M['cab'], bevel=0.14, segments=6, top_taper=0.93)
# roof air deflector (rises to the container height)
profile_solid('deflector', [(-5.75, CAB_Z1 - 0.05), (-4.15, CAB_Z1 - 0.05), (-4.15, 3.93), (-4.55, 3.95), (-5.75, 3.42)],
              -1.1, 1.1, M['cab'], bevel=0.1, segments=5, top_taper=0.9)
# lower black trim + front bumper (wrap round the corner) + corner step-well
box('cab_trim', (2.15, 2.44, 0.26), ((CAB_X0 + CAB_X1) / 2, 0, CAB_Z0 + 0.1), M['rubber'], bevel=0.06)
profile_solid('bumper', [(CAB_X0 - 0.08, 0.72), (CAB_X0 + 0.55, 0.72), (CAB_X0 + 0.55, 1.22), (CAB_X0 - 0.06, 1.22)],
              -1.24, 1.24, M['plastic'], bevel=0.06, segments=4)
for k, z in enumerate((0.62, 0.95)):
    box(f'step_{k}', (0.5, 0.22, 0.05), (-5.55, Y0 + 0.02, z), M['chrome'], bevel=0.01)
box('step_frame', (0.56, 0.05, 0.5), (-5.55, Y0 + 0.1, 0.82), M['plastic'])
# front wheel fender (arc band over the front wheel)
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.66, depth=0.42, end_fill_type='NOTHING',
                                    location=(-4.65, Y0 + 0.2, 0.53), rotation=(math.radians(90), 0, 0))
fender = bpy.context.active_object
fender.name = 'fender'
fender.modifiers.new('solid', 'SOLIDIFY').thickness = 0.035
cut = fender.modifiers.new('cut', 'BOOLEAN')
cutter = box('fender_cut', (3, 3, 1.0), (-4.65, Y0 + 0.2, 0.53 - 0.5 + 0.08), M['dark'])
cutter.hide_render = cutter.hide_viewport = True
cut.object = cutter
cut.operation = 'DIFFERENCE'
fender.data.materials.append(M['plastic'])
for p in fender.data.polygons:
    p.use_smooth = True
# side window (black rubber frame + tinted glass, front edge follows the windscreen rake) + quarter glass
def window(name, pts, mat_glass):
    quad(name + '_frame', [(x, cab_y(z), z) for x, z in pts], M['rubber'])
    cx = sum(p[0] for p in pts) / len(pts)
    cz = sum(p[1] for p in pts) / len(pts)
    inset = [(cx + (x - cx) * 0.94, cz + (z - cz) * 0.9) for x, z in pts]
    quad(name, [(x, cab_y(z, 0.008), z) for x, z in inset], mat_glass)
window('side_window', [(-5.88, 2.32), (-5.12, 2.32), (-5.12, 3.06), (-5.74, 3.06), (-5.96, 2.48)], M['glass'])
window('rear_quarter', [(-4.95, 2.45), (-4.42, 2.45), (-4.42, 3.05), (-4.95, 3.05)], M['glass'])
# door: seams, handle, grab bar, mirror on its arm
for x in (-6.0, -5.02):                       # door seams follow the curved side
    for i in range(8):
        z = 1.3 + i * 0.235
        box(f'door_seam_{x}_{i}', (0.012, 0.008, 0.24), (x, cab_y(z, 0.0), z), M['rubber'])
box('door_handle', (0.2, 0.04, 0.05), (-5.2, cab_y(2.12, 0.015), 2.12), M['plastic'], bevel=0.015)
cylinder('grab_bar', 0.018, 1.0, (-4.92, cab_y(1.95, 0.05), 1.95), M['chrome'], verts=16)
cylinder('mirror_arm', 0.025, 0.34, (CAB_X0 + 0.12, Y0 - 0.1, 2.9), M['plastic'], rot=(math.radians(90), 0, 0), verts=12)
cylinder('mirror_arm_low', 0.022, 0.3, (CAB_X0 + 0.1, Y0 - 0.1, 2.15), M['plastic'], rot=(math.radians(90), 0, 0), verts=12)
box('mirror', (0.1, 0.2, 0.55), (CAB_X0 + 0.1, Y0 - 0.3, 2.62), M['plastic'], bevel=0.04)
box('mirror_small', (0.08, 0.16, 0.22), (CAB_X0 + 0.1, Y0 - 0.28, 2.22), M['plastic'], bevel=0.03)
cylinder('mirror_stem', 0.015, 0.8, (CAB_X0 + 0.1, Y0 - 0.25, 2.52), M['plastic'], verts=10)
# windscreen + grille + lamps on the front (seen only at the edge, kept for reflections)
quad('windshield', [(CAB_X0 + 0.005, -1.05, 2.3), (CAB_X0 + 0.005, 1.05, 2.3), (CAB_X0 + 0.29, 1.0, 3.2), (CAB_X0 + 0.29, -1.0, 3.2)], M['glass'])
box('grille', (0.04, 1.6, 0.55), (CAB_X0 - 0.01, 0, 1.75), M['plastic'], bevel=0.02)
for y in (-0.95, 0.95):
    box(f'headlight_{y}', (0.06, 0.4, 0.2), (CAB_X0 - 0.03, y, 1.08), M['headlight'], bevel=0.03)
# amber marker lamps on the deflector, side indicator, small brand text on the door
for y in (-0.8, -0.3, 0.3, 0.8):
    box(f'marker_{y}', (0.05, 0.12, 0.05), (-4.6, y, 3.97), M['amber'], bevel=0.01)
box('side_indicator', (0.12, 0.02, 0.05), (-6.0, cab_y(1.6, 0.008), 1.6), M['amber'], bevel=0.008)

# container shell (open at the rear)
box('c_floor', (CX1 - CX0, CW, 0.14), ((CX0 + CX1) / 2, 0, CZ0 - 0.07), M['chassis'])
box('c_floor_in', (CX1 - CX0 - 0.1, CW - 0.12, 0.02), ((CX0 + CX1) / 2, 0, CZ0 + 0.01), M['floor_wood'])
box('c_roof', (CX1 - CX0, CW, 0.08), ((CX0 + CX1) / 2, 0, CZ1 - 0.04), M['container'])
box('c_front', (0.08, CW, CZ1 - CZ0), (CX0 + 0.04, 0, (CZ0 + CZ1) / 2), M['container'])
side_L = box('c_side_L', (CX1 - CX0, 0.06, CZ1 - CZ0), ((CX0 + CX1) / 2, Y0 + 0.03, (CZ0 + CZ1) / 2), M['container'])
box('c_side_R', (CX1 - CX0, 0.06, CZ1 - CZ0), ((CX0 + CX1) / 2, Y1 - 0.03, (CZ0 + CZ1) / 2), M['container'])
# inside walls (slightly darker, so the open rear reads as a deep box)
box('c_in_L', (CX1 - CX0 - 0.1, 0.01, CZ1 - CZ0 - 0.1), ((CX0 + CX1) / 2, Y0 + 0.065, (CZ0 + CZ1) / 2), M['interior'])
box('c_in_R', (CX1 - CX0 - 0.1, 0.01, CZ1 - CZ0 - 0.1), ((CX0 + CX1) / 2, Y1 - 0.065, (CZ0 + CZ1) / 2), M['interior'])
box('c_in_top', (CX1 - CX0 - 0.1, CW - 0.12, 0.01), ((CX0 + CX1) / 2, 0, CZ1 - 0.085), M['interior'])
# frame: rails + corner posts
for z in (CZ0 + 0.04, CZ1 - 0.06):
    box(f'rail_L_{z}', (CX1 - CX0 + 0.04, 0.12, 0.14), ((CX0 + CX1) / 2, Y0, z), M['rail'], bevel=0.015)
for x in (CX0 + 0.06, CX1 - 0.06):
    box(f'post_{x}', (0.14, 0.14, CZ1 - CZ0 + 0.04), (x, Y0, (CZ0 + CZ1) / 2), M['rail'], bevel=0.015)
    box(f'post_R_{x}', (0.14, 0.14, CZ1 - CZ0 + 0.04), (x, Y1, (CZ0 + CZ1) / 2), M['rail'], bevel=0.015)
box('rear_header', (0.14, CW, 0.18), (CX1 - 0.06, 0, CZ1 - 0.09), M['rail'], bevel=0.015)
box('rear_sill', (0.16, CW, 0.12), (CX1 - 0.06, 0, CZ0 - 0.02), M['rail'], bevel=0.015)
for y in (-0.7, 0.7):
    box(f'tail_{y}', (0.05, 0.3, 0.12), (CX1 + 0.02, y, 1.0), M['taillight'], bevel=0.02)

# rear doors swung fully open against the sides (270°)
DOORS_CLOSED = globals().get('BUILD_DOORS_CLOSED', False)   # road_scene.py: doors shut, on the move
def door(side):
    sgn = -1 if side == 'L' else 1
    w, h = CW / 2, CZ1 - CZ0 - 0.1
    if DOORS_CLOSED:
        y = sgn * w / 2
        box(f'door_{side}', (0.05, w - 0.02, h), (CX1 + 0.01, y, (CZ0 + CZ1) / 2), M['container'], bevel=0.01)
        for k in range(2):
            yy = sgn * (0.25 + k * 0.6)
            cylinder(f'lockbar_{side}_{k}', 0.025, h - 0.1, (CX1 + 0.06, yy, (CZ0 + CZ1) / 2), M['chrome'], verts=16)
            box(f'lockhandle_{side}_{k}', (0.04, 0.22, 0.04), (CX1 + 0.08, yy + sgn * 0.1, CZ0 + 1.0), M['chrome'], bevel=0.01)
        return
    d = box(f'door_{side}', (w, 0.05, h), (CX1 - w / 2 + 0.05, sgn * (CW / 2 + 0.1), (CZ0 + CZ1) / 2), M['container'], bevel=0.01)
    for k in range(2):
        cylinder(f'lockbar_{side}_{k}', 0.025, h - 0.1, (CX1 - 0.25 - k * 0.6, sgn * (CW / 2 + 0.14), (CZ0 + CZ1) / 2), M['chrome'], verts=16)
door('L')
door('R')
if DOORS_CLOSED:
    box('door_split', (0.06, 0.02, CZ1 - CZ0 - 0.1), (CX1 + 0.04, 0, (CZ0 + CZ1) / 2), M['rail'])

# brand on the container side facing the camera (-Y)
def text(name, body, size, loc, mat, align='LEFT', extrude=0.004, rot=(math.radians(90), 0, 0), spacing=1.0):
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body = body
    curve.font = FONT
    curve.size = size
    curve.extrude = extrude
    curve.align_x = align
    curve.space_character = spacing
    o = bpy.data.objects.new(name, curve)
    o.location = loc
    o.rotation_euler = rot
    link(o)
    o.data.materials.append(mat)
    return o

FONT = bpy.data.fonts.load(os.path.join(ASSETS, 'zalando800.ttf'))
YS = Y0 - 0.006  # just in front of the side wall
text('brand_name', 'SHREE EXPRESS', 0.82, (-2.35, YS, 2.62), M['text'], spacing=0.96)
text('brand_cargo', 'CARGO', 0.82, (-2.35, YS, 1.78), M['brand'], spacing=0.96)
text('brand_tag', 'BHIWANDI  ·  ALL INDIA', 0.17, (0.75, YS, 1.86), M['text'], spacing=1.1)
# company emblem (frontend/public/brand/emblem.svg as emblem.png) on a white rounded plate
box('logo_tile', (1.2, 0.02, 1.2), (-3.05, Y0 - 0.012, 2.6), M['white'], bevel=0.12, segments=6)
M['emblem'] = principled('emblem', '#ffffff', rough=0.8)
_n = M['emblem'].node_tree.nodes
_img = _n.new('ShaderNodeTexImage')
_img.image = bpy.data.images.load(os.path.join(ASSETS, 'emblem.png'))
_img.interpolation = 'Cubic'
M['emblem'].node_tree.links.new(_img.outputs['Color'], _n['Principled BSDF'].inputs['Base Color'])
bpy.ops.mesh.primitive_plane_add(size=1.04, location=(-3.05, Y0 - 0.024, 2.6), rotation=(math.radians(90), 0, 0))
bpy.context.active_object.name = 'emblem'
bpy.context.active_object.data.materials.append(M['emblem'])
# orange stripe along the bottom of the container + docket/website line
box('c_stripe', (CX1 - CX0 - 0.3, 0.01, 0.16), ((CX0 + CX1) / 2, Y0 - 0.008, 1.5), M['brand'])
# small text on the cab door
text('cab_name', 'SHREE EXPRESS CARGO', 0.1, (-5.92, cab_y(1.8, 0.006), 1.8), M['white'])

# ---------------------------------------------------------------- parcels
import random
random.seed(7)
def parcel(name, size, loc, rotz=0.0, mat=None):
    mat = mat or random.choice((M['box'], M['box2']))
    b = box(name, size, loc, mat, bevel=0.012, rot=(0, 0, rotz), segments=2)
    sx, sy, sz = size
    # orange brand tape across the top + a white shipping label on one side
    t = box(name + '_tape', (sx + 0.004, 0.07, 0.004), (loc[0], loc[1], loc[2] + sz / 2 + 0.002), M['tape'], rot=(0, 0, rotz))
    t2 = box(name + '_tape2', (0.004, 0.07, sz * 0.4), (loc[0] - sx / 2 - 0.002, loc[1], loc[2] + sz * 0.3), M['tape'], rot=(0, 0, rotz))
    t2.location = (Vector(loc) + Vector((-(sx / 2 + 0.002) * math.cos(rotz), -(sx / 2 + 0.002) * math.sin(rotz), sz * 0.3)))
    lab = box(name + '_label', (sx * 0.35, 0.003, sz * 0.3), (0, 0, 0), M['label'], rot=(0, 0, rotz))
    lab.location = Vector(loc) + Vector((math.sin(rotz) * (sy / 2 + 0.002), -math.cos(rotz) * (sy / 2 + 0.002), -sz * 0.1))
    return b

# stacked parcels inside the container (already loaded)
for i in range(7):
    for j in range(4):
        for k in range(4):
            if k == 3 and (i + j) % 3 == 0:
                continue
            sx, sy, sz = 0.62, 0.55, 0.55
            parcel(f'in_{i}_{j}_{k}', (sx, sy, sz), (CX0 + 0.45 + i * 0.66, Y0 + 0.42 + j * 0.57, CZ0 + 0.29 + k * 0.57),
                   rotz=random.uniform(-0.04, 0.04))
# pallet with a stack of parcels behind the truck
PX, PY = 8.0, -0.4
box('pallet_top', (1.25, 1.05, 0.04), (PX, PY, 0.14), M['pallet'])
for dy in (-0.45, 0, 0.45):
    box(f'pallet_block_{dy}', (1.25, 0.12, 0.1), (PX, PY + dy, 0.06), M['pallet'])
for i in range(2):
    for j in range(1 if STATIC_ONLY else 2):
        for k in range(2 if STATIC_ONLY else (3 if (i + j) % 2 == 0 else 2)):
            parcel(f'stack_{i}_{j}_{k}', (0.58, 0.48, 0.46), (PX - 0.3 + i * 0.6, PY - 0.25 + j * 0.5, 0.39 + k * 0.47),
                   rotz=random.uniform(-0.08, 0.08))
# a few loose parcels on the ground
parcel('loose1', (0.5, 0.42, 0.4), (9.05, -1.75, 0.2), rotz=0.4)
parcel('loose2', (0.42, 0.36, 0.34), (9.5, -2.2, 0.17), rotz=-0.3)
parcel('loose3', (0.5, 0.42, 0.4), (9.1, -1.8, 0.61), rotz=0.25)

# ---------------------------------------------------------------- workers
# Bodies are built from joint chains with the Skin modifier (then subdivided), dressed with
# separate shirt / pants / skin pieces. Each pose lists joint positions in the worker's own space
# (facing +Y, feet on z=0, height ~1.72 m).
def chain_obj(name, joints, edges, radii, mat, roots=(0,), subsurf=2):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(j) for j in joints], edges, [])
    o = bpy.data.objects.new(name, me)
    link(o)
    sk = o.modifiers.new('skin', 'SKIN')
    sk.use_smooth_shade = True
    sk.branch_smoothing = 0.6
    for i, r in enumerate(radii):
        o.data.skin_vertices[0].data[i].radius = r
    for r in roots:
        o.data.skin_vertices[0].data[r].use_root = True
    ss = o.modifiers.new('subsurf', 'SUBSURF')
    ss.levels = subsurf
    ss.render_levels = subsurf
    o.data.materials.append(mat)
    return o

def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

def worker(name, pose, loc, rotz, shirt, pants, skin, cap=False, vest=False, carry=None):
    P = pose
    parts = []
    # torso + upper arms (shirt): pelvis, spine, chest, neck-base, shoulders, elbows, sleeve ends
    sl_L = lerp(P['elbow_L'], P['hand_L'], 0.12)
    sl_R = lerp(P['elbow_R'], P['hand_R'], 0.12)
    joints = [P['pelvis'], P['spine'], P['chest'], P['neck'], P['sh_L'], P['elbow_L'], sl_L, P['sh_R'], P['elbow_R'], sl_R]
    edges = [(0, 1), (1, 2), (2, 3), (2, 4), (4, 5), (5, 6), (2, 7), (7, 8), (8, 9)]
    radii = [(0.165, 0.12), (0.155, 0.11), (0.19, 0.125), (0.07, 0.07), (0.075, 0.075), (0.062, 0.062), (0.06, 0.06),
             (0.075, 0.075), (0.062, 0.062), (0.06, 0.06)]
    parts.append(chain_obj(name + '_shirt', joints, edges, radii, vest and M['vest'] or shirt))
    # forearms + hands (skin)
    for s in ('L', 'R'):
        sl = sl_L if s == 'L' else sl_R
        hand_tip = lerp(P['elbow_' + s], P['hand_' + s], 1.18)
        j = [sl, P['hand_' + s], hand_tip]
        parts.append(chain_obj(f'{name}_arm_{s}', j, [(0, 1), (1, 2)], [(0.048, 0.048), (0.04, 0.03), (0.045, 0.028)], skin))
    # neck + head
    head_c = P['head']
    neck_top = lerp(P['neck'], head_c, 0.55)
    parts.append(chain_obj(name + '_neck', [P['neck'], neck_top], [(0, 1)], [(0.055, 0.055), (0.05, 0.05)], skin))
    fwd = Vector(P.get('face', (0, 1, 0))).normalized()
    head = sphere(name + '_head', 0.1, head_c, skin, scale=(0.95, 1.08, 1.18))
    head.rotation_euler = (math.atan2(fwd.z, fwd.y) * -1 if fwd.z else 0, 0, 0)
    parts.append(head)
    nose = sphere(name + '_nose', 0.022, tuple(Vector(head_c) + fwd * 0.105 + Vector((0, 0, -0.01))), skin, scale=(0.8, 1.2, 1.3))
    parts.append(nose)
    for s in (-1, 1):
        ear = sphere(f'{name}_ear{s}', 0.025, tuple(Vector(head_c) + Vector((s * 0.093, 0, -0.005))), skin, scale=(0.5, 1, 1.4))
        parts.append(ear)
    if cap:
        c = sphere(name + '_cap', 0.108, tuple(Vector(head_c) + Vector((0, -0.005, 0.045))), M['cap'], scale=(1.0, 1.1, 0.75))
        parts.append(c)
        brim = box(name + '_brim', (0.17, 0.12, 0.012), tuple(Vector(head_c) + fwd * 0.12 + Vector((0, 0, 0.04))), M['cap'], bevel=0.02)
        parts.append(brim)
    else:
        h = sphere(name + '_hair', 0.104, tuple(Vector(head_c) + Vector((0, -0.012, 0.035))), M['hair'], scale=(0.98, 1.08, 1.05))
        parts.append(h)
    # legs (pants): pelvis -> hips -> knees -> ankles
    joints = [P['pelvis'], P['hip_L'], P['knee_L'], P['ankle_L'], P['hip_R'], P['knee_R'], P['ankle_R']]
    edges = [(0, 1), (1, 2), (2, 3), (0, 4), (4, 5), (5, 6)]
    radii = [(0.16, 0.115), (0.1, 0.1), (0.07, 0.07), (0.058, 0.058), (0.1, 0.1), (0.07, 0.07), (0.058, 0.058)]
    parts.append(chain_obj(name + '_pants', joints, edges, radii, pants))
    # shoes
    for s in ('L', 'R'):
        a = Vector(P['ankle_' + s])
        f = Vector(P.get('foot_' + s, (0, 1, 0))).normalized()
        sh = box(f'{name}_shoe_{s}', (0.11, 0.27, 0.09), tuple(a + f * 0.07 + Vector((0, 0, -0.04))), M['shoe'], bevel=0.035)
        sh.rotation_euler = (0, 0, math.atan2(-f.x, f.y))
        parts.append(sh)
    # vest reflective stripes
    if vest:
        for dz in (-0.02, 0.1):
            c = Vector(P['spine']).lerp(Vector(P['chest']), 0.5) + Vector((0, 0, dz))
            s = box(f'{name}_stripe{dz}', (0.36, 0.27, 0.035), tuple(c), M['reflective'])
            parts.append(s)
    # carried parcel
    if carry:
        size, cpos = carry
        parts.append(parcel(name + '_parcel', size, cpos, rotz=0.0))
    # parent everything to an empty placed in the world
    root = bpy.data.objects.new(name, None)
    link(root)
    for p in parts:
        p.parent = root
        # tape/label children of the carried parcel are separate objects – parent them too
    for o in list(col.objects):
        if o.name.startswith(name + '_parcel_') and o.parent is None:
            o.parent = root
    root.location = loc
    root.rotation_euler = (0, 0, rotz)
    return root

def base_pose():
    return dict(
        pelvis=(0, 0, 0.98), spine=(0, 0, 1.17), chest=(0, 0, 1.36), neck=(0, 0, 1.52), head=(0, 0.01, 1.64),
        sh_L=(-0.2, 0, 1.43), sh_R=(0.2, 0, 1.43),
        elbow_L=(-0.24, 0, 1.15), elbow_R=(0.24, 0, 1.15), hand_L=(-0.25, 0.02, 0.9), hand_R=(0.25, 0.02, 0.9),
        hip_L=(-0.1, 0, 0.93), hip_R=(0.1, 0, 0.93), knee_L=(-0.1, 0.02, 0.5), knee_R=(0.1, 0.02, 0.5),
        ankle_L=(-0.1, 0, 0.09), ankle_R=(0.1, 0, 0.09),
    )

# 1) walking while carrying a parcel at chest height
walk = base_pose()
walk.update(pelvis=(0, 0.02, 0.97), spine=(0, 0.0, 1.16), chest=(0, -0.02, 1.35), neck=(0, 0.0, 1.5), head=(0, 0.03, 1.62),
            elbow_L=(-0.23, 0.12, 1.16), elbow_R=(0.23, 0.12, 1.16), hand_L=(-0.21, 0.38, 1.12), hand_R=(0.21, 0.38, 1.12),
            knee_L=(-0.1, 0.2, 0.52), ankle_L=(-0.1, 0.28, 0.1), knee_R=(0.1, -0.08, 0.5), ankle_R=(0.1, -0.3, 0.14))
# 2) lifting a parcel up into the container
lift = base_pose()
lift.update(chest=(0, 0.03, 1.37), neck=(0, 0.05, 1.53), head=(0, 0.07, 1.66), face=(0, 1, 0.5),
            elbow_L=(-0.22, 0.2, 1.52), elbow_R=(0.22, 0.2, 1.52), hand_L=(-0.2, 0.42, 1.74), hand_R=(0.2, 0.42, 1.74),
            knee_L=(-0.11, 0.1, 0.5), ankle_L=(-0.11, 0.08, 0.09), knee_R=(0.11, -0.12, 0.5), ankle_R=(0.11, -0.3, 0.1))
# 3) bending forward inside the container to take the parcel
take = base_pose()
take.update(pelvis=(0, -0.05, 0.92), spine=(0, 0.06, 1.1), chest=(0, 0.2, 1.27), neck=(0, 0.3, 1.38), head=(0, 0.38, 1.46),
            face=(0, 1, -0.6), sh_L=(-0.2, 0.22, 1.33), sh_R=(0.2, 0.22, 1.33),
            elbow_L=(-0.22, 0.42, 1.12), elbow_R=(0.22, 0.42, 1.12), hand_L=(-0.2, 0.62, 0.98), hand_R=(0.2, 0.62, 0.98),
            hip_L=(-0.1, -0.05, 0.88), hip_R=(0.1, -0.05, 0.88), knee_L=(-0.11, 0.15, 0.48), knee_R=(0.11, 0.1, 0.47),
            ankle_L=(-0.11, 0.05, 0.09), ankle_R=(0.11, -0.05, 0.09))
# 4) bending to pick a parcel from the pallet
pick = base_pose()
pick.update(pelvis=(0, -0.1, 0.86), spine=(0, 0.02, 1.04), chest=(0, 0.18, 1.2), neck=(0, 0.3, 1.31), head=(0, 0.39, 1.38),
            face=(0, 1, -0.8), sh_L=(-0.2, 0.2, 1.26), sh_R=(0.2, 0.2, 1.26),
            elbow_L=(-0.24, 0.35, 1.02), elbow_R=(0.24, 0.35, 1.02), hand_L=(-0.25, 0.5, 0.86), hand_R=(0.25, 0.5, 0.86),
            hip_L=(-0.11, -0.1, 0.83), hip_R=(0.11, -0.1, 0.83), knee_L=(-0.12, 0.15, 0.47), knee_R=(0.12, 0.12, 0.46),
            ankle_L=(-0.12, 0.02, 0.09), ankle_R=(0.12, -0.02, 0.09))

def rot_to(dx, dy):
    """rotation (z) that turns the worker's +Y towards direction (dx, dy)"""
    return math.atan2(-dx, dy)

if STATIC_ONLY:
    pass
else:
  # worker standing on the ground at the open rear, lifting a parcel up to the container floor
  worker('w_lift', lift, (5.75, -0.35, 0), rot_to(-1, 0), M['shirt_navy'], M['pants'], M['skin'], cap=True, vest=True,
         carry=((0.52, 0.44, 0.42), (0, 0.48, 1.9)))
  # worker inside the container taking it
  worker('w_take', take, (4.55, -0.3, CZ0), rot_to(1, 0), M['shirt_white'], M['pants2'], M['skin2'])
  # worker walking from the pallet with a parcel
  worker('w_walk', walk, (6.9, -1.75, 0), rot_to(-0.85, 0.5), M['shirt_orange'], M['pants'], M['skin2'], cap=False,
         carry=((0.5, 0.42, 0.4), (0, 0.42, 1.14)))
  # worker picking from the pallet
  worker('w_pick', pick, (8.05, -1.35, 0), rot_to(0.1, 1), M['shirt_grey'], M['pants2'], M['skin'], cap=True, vest=True)
  # worker walking along the truck side towards the front (adds depth)
  worker('w_walk2', walk, (1.2, -2.6, 0), rot_to(-1, -0.15), M['shirt_navy'], M['pants2'], M['skin'], cap=True,
         carry=((0.46, 0.4, 0.38), (0, 0.42, 1.14)))

# ---------------------------------------------------------------- background: logistics sheds + poles
box('shed1', (34, 16, 9), (2, 19, 4.5), M['shed'])
box('shed1_roof', (34.6, 16.6, 0.4), (2, 19, 9.1), M['pole'])
for i in range(6):
    box(f'shutter_{i}', (3.6, 0.1, 4.6), (-12 + i * 5.4, 10.95, 2.3), M['shutter'])
    box(f'shutter_lamp_{i}', (0.5, 0.25, 0.12), (-12 + i * 5.4, 10.85, 5.1), M['headlight'])
box('shed2', (22, 14, 7), (-30, 26, 3.5), M['shed'])
box('shed3', (26, 14, 8), (32, 30, 4), M['shed'])
for x in (-18, 14, 26):
    cylinder(f'pole_{x}', 0.12, 11, (x, 6, 5.5), M['pole'], verts=16)
    box(f'pole_lamp_{x}', (0.9, 0.35, 0.18), (x - 0.4, 6, 11), M['headlight'])
box('kerb', (60, 0.4, 0.15), (0, 8, 0.075), M['rail'])

# ---------------------------------------------------------------- camera + render
cam_data = bpy.data.cameras.new('cam')
cam_data.lens = 24
cam_data.dof.use_dof = True
cam_data.dof.aperture_fstop = 5.6
cam = bpy.data.objects.new('cam', cam_data)
link(cam)
cam.location = (9.7, -10.7, 0.85)
target = Vector((1.4, 0.0, 4.6))
direction = target - cam.location
cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
focus = bpy.data.objects.new('focus', None)
link(focus)
focus.location = (5.5, -0.6, 1.5)
cam_data.dof.focus_object = focus
scene.camera = cam

r = scene.render
r.engine = 'CYCLES'
r.resolution_x, r.resolution_y = (1200, 675) if PREVIEW else (2560, 1440)
r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'
r.filepath = OUT
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Punchy'
scene.view_settings.exposure = -0.25
c = scene.cycles
c.samples = 24 if PREVIEW else 128
c.use_denoising = True
try:
    c.denoiser = 'OPENIMAGEDENOISE'
except Exception:
    pass
c.max_bounces = 6
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    c.device = 'GPU'
except Exception as e:
    print('GPU not available, using CPU:', e)

if SAVE:
    bpy.ops.wm.save_as_mainfile(filepath=SAVE)
if not STATIC_ONLY:
    bpy.ops.render.render(write_still=True)
    print('WROTE', OUT)
