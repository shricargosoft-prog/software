"""
Shree Express Cargo – scroll story frames: our truck on the highway
Jamnagar → Rajkot → Ahmedabad → Vadodara → Surat, then "ALL OVER INDIA DELIVERY" rises from the road.

The website scrubs these frames with the scroll (pre-rendered; no live 3D in the browser).

  blender -b -P road_scene.py -- --assets <road dir> --hero-assets <hero dir> --frames <outdir>
          [--start 0 --end 299] [--only 0,60] [--test] [--save road.blend] [--no-render]

<road dir>: Poly Haven CC0 asphalt_02_{diff,rough,nor_gl}_2k.jpg, brown_mud_dry_{diff,rough,nor_gl}_2k.jpg,
            tree/island_tree_02_1k.gltf (+ .bin + textures/), zalando800.ttf (Zalando Sans 800, OFL)
<hero dir>: what build_scene.py needs (the truck is built by build_scene.py with its doors shut).
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

ROAD = os.path.abspath(arg('--assets', '.'))
HERO = os.path.abspath(arg('--hero-assets', ROAD))
FRAMES_DIR = arg('--frames', os.path.join(HERE, 'road_frames'))
TEST = '--test' in argv
N = 300                                   # frames in the story (~1.5 m of travel per frame: reads as motion)
START, END = int(arg('--start', 0)), int(arg('--end', N - 1))
ONLY = [int(x) for x in arg('--only', '').split(',') if x != '']

# ---------------------------------------------------------------- the truck (from build_scene.py, doors shut)
src = open(os.path.join(HERE, 'build_scene.py')).read()
parts = src.split('# ---------------------------------------------------------------- ')
keep = [p for p in parts if p.split('\n', 1)[0].strip() in ('reset', 'materials', 'geometry helpers', 'truck')]
g = {'__name__': 'build_scene', '__file__': os.path.join(HERE, 'build_scene.py'),
     'BUILD_STATIC_ONLY': True, 'BUILD_DOORS_CLOSED': True}
saved_argv = sys.argv
sys.argv = ['blender', '--', '--assets', HERO]
exec(compile(parts[0] + ''.join('# -- ' + p for p in keep), 'build_scene.py', 'exec'), g)
sys.argv = saved_argv
M, box, cylinder, sphere, link, hexcol, principled, add_bump, add_dirt = (
    g[k] for k in ('M', 'box', 'cylinder', 'sphere', 'link', 'hexcol', 'principled', 'add_bump', 'add_dirt'))
scene = bpy.context.scene

truck_parts = [o for o in bpy.data.objects]
# exhaust stack behind the cab (camera side), smoke comes out of its top
STACK_TOP = Vector((-3.92, -1.02, 4.15))
cylinder('exhaust', 0.075, 3.0, (-3.92, -1.02, 2.65), M['chrome'], verts=24)
cylinder('exhaust_shield', 0.1, 0.9, (-3.92, -1.02, 2.6), M['chassis'], verts=24)
truck_parts += [bpy.data.objects['exhaust'], bpy.data.objects['exhaust_shield']]
# rear doors get the brand too (the camera chases the truck)
rear = bpy.data.curves.new('rear_brand', 'FONT')
rear.body = 'SHREE EXPRESS\nCARGO'
rear.font = bpy.data.fonts.load(os.path.join(ROAD, 'zalando800.ttf'))
rear.size, rear.align_x, rear.extrude, rear.space_line = 0.34, 'CENTER', 0.004, 0.95
ro = bpy.data.objects.new('rear_brand', rear)
ro.location, ro.rotation_euler = (g['CX1'] + 0.045, 0, 3.15), (math.radians(90), 0, math.radians(90))
link(ro)
rear.materials.append(M['text'])
truck_parts.append(ro)

truck = bpy.data.objects.new('truck', None)
link(truck)
for o in truck_parts:
    if o.parent is None and o.name != 'truck':
        o.parent = truck
# wheels spin: parent each wheel's tyre/rim/hub/nuts to an empty at the wheel centre
wheels = {}
for o in truck_parts:
    bits = o.name.split('_')
    if bits[0] in ('tyre', 'rim', 'hub', 'nut') and len(bits) >= 3:
        key = (round(float(bits[1]), 2), float(bits[2]) < 0)
        if key not in wheels:
            e = bpy.data.objects.new(f'wheel_{key[0]}_{int(key[1])}', None)
            link(e)
            e.location = (key[0], -1.0 if key[1] else 1.0, 0.53)
            e.parent = truck
            e.rotation_mode = 'XYZ'
            wheels[key] = e
        w = wheels[key]
        o.parent = w                                    # truck is still at the origin: undo only the empty's offset
        o.matrix_parent_inverse = Matrix.Translation(w.location).inverted()

# ---------------------------------------------------------------- materials for the land
def img_material(name, stem, scale, tint=None, bump=1.0, rough_mul=1.0, rot=0.0, rough_min=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    coord = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale, scale, scale)
    mp.inputs['Rotation'].default_value = (0, 0, rot)
    nt.links.new(coord.outputs['Object'], mp.inputs['Vector'])
    def tex(suffix, noncolor=False):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(os.path.join(ROAD, f'{stem}_{suffix}_2k.jpg'), check_existing=True)
        if noncolor:
            t.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        return t
    d, r, n = tex('diff'), tex('rough', True), tex('nor_gl', True)
    col = d.outputs['Color']
    if tint:
        mix = nt.nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Fac'].default_value = 1.0
        mix.inputs['Color2'].default_value = (*tint, 1)
        nt.links.new(col, mix.inputs['Color1'])
        col = mix.outputs['Color']
    nt.links.new(col, b.inputs['Base Color'])
    if rough_min is not None:
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['To Min'].default_value = rough_min
        mr.inputs['To Max'].default_value = 1.0
        nt.links.new(r.outputs['Color'], mr.inputs['Value'])
        nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    elif rough_mul != 1.0:
        mm = nt.nodes.new('ShaderNodeMath')
        mm.operation = 'MULTIPLY'
        mm.inputs[1].default_value = rough_mul
        nt.links.new(r.outputs['Color'], mm.inputs[0])
        nt.links.new(mm.outputs['Value'], b.inputs['Roughness'])
    else:
        nt.links.new(r.outputs['Color'], b.inputs['Roughness'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = bump
    nt.links.new(n.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m

M['asphalt'] = img_material('asphalt', 'asphalt_02', 0.12, tint=(0.5, 0.5, 0.52), rough_min=0.55)
M['land'] = img_material('land', 'brown_mud_dry', 0.045, tint=(0.62, 0.5, 0.36), bump=0.6, rough_min=0.85)
M['shoulder'] = img_material('shoulder', 'brown_mud_dry', 0.2, tint=(0.55, 0.47, 0.37), rough_min=0.85)
M['paint_white'] = principled('paint_white', '#e9e7e2', rough=0.6)
M['sign_green'] = add_dirt(principled('sign_green', '#0b6b3a', rough=0.45), '#0a4a2a', scale=3, amount=0.25)
M['sign_white'] = principled('sign_white', '#f4f4f0', rough=0.35)
M['steel'] = add_dirt(principled('steel', '#9a9ea3', rough=0.4, metal=0.85), '#6b6156', scale=4, amount=0.3)
M['shrub'] = add_bump(principled('shrub', '#2f5a22', rough=0.8), kind='noise', scale=6, strength=0.6, distance=0.2)
M['tank'] = principled('tank', '#141414', rough=0.55)
M['stone'] = principled('stone', '#eeeeea', rough=0.7)
M['stone_top'] = principled('stone_top', '#f2b705', rough=0.6)
M['letters'] = principled('letters', '#ff3401', rough=0.35, coat=0.3)

# black / yellow painted median kerb (classic Indian highway)
def striped(name, a, b, period):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes['Principled BSDF']
    bs.inputs['Roughness'].default_value = 0.7
    co = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(co.outputs['Object'], sep.inputs['Vector'])
    mth = nt.nodes.new('ShaderNodeMath')
    mth.operation = 'PINGPONG'
    mth.inputs[1].default_value = period
    nt.links.new(sep.outputs['X'], mth.inputs[0])
    gt = nt.nodes.new('ShaderNodeMath')
    gt.operation = 'GREATER_THAN'
    gt.inputs[1].default_value = period / 2
    nt.links.new(mth.outputs['Value'], gt.inputs[0])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = hexcol(a)
    mix.inputs['B'].default_value = hexcol(b)
    nt.links.new(gt.outputs['Value'], mix.inputs['Factor'])
    nt.links.new(mix.outputs['Result'], bs.inputs['Base Color'])
    return m
M['kerb'] = striped('kerb', '#151515', '#f0c419', 1.0)

# ---------------------------------------------------------------- the highway (runs along X; the truck drives towards -X)
X_A, X_B = 140.0, -900.0                         # road extent
XL, XM = (X_A + X_B) / 2, X_A - X_B
def plane(name, x0, x1, y0, y1, z, mat):
    bpy.ops.mesh.primitive_plane_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, z))
    o = bpy.context.active_object
    o.name = name
    o.scale = (abs(x1 - x0), abs(y1 - y0), 1)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(mat)
    return o

plane('land', 1500, -2500, -2000, 2000, -0.02, M['land'])
# our carriageway (left-hand traffic: -Y side) and the other one, 2 lanes each, shoulders
plane('road_L', X_A, X_B, -9.2, -1.6, 0.0, M['asphalt'])
plane('road_R', X_A, X_B, 1.6, 9.2, 0.0, M['asphalt'])
plane('shoulder_L', X_A, X_B, -11.5, -9.2, -0.01, M['shoulder'])
plane('shoulder_R', X_A, X_B, 9.2, 11.5, -0.01, M['shoulder'])
# lane paint: edge lines + dashed lane divider
for y in (-9.0, -1.8, 1.8, 9.0):
    plane(f'edge_{y}', X_A, X_B, y - 0.08, y + 0.08, 0.004, M['paint_white'])
for side in (-5.4, 5.4):
    x = X_A
    while x > X_B:
        plane(f'dash_{side}_{x}', x, x - 3.0, side - 0.07, side + 0.07, 0.004, M['paint_white'])
        x -= 9.0
# raised median with black/yellow kerbs, shrubs and street lights
box('median', (XM, 2.9, 0.22), (XL, 0, 0.11), M['shoulder'])
for y in (-1.5, 1.5):
    box(f'kerb_{y}', (XM, 0.16, 0.3), (XL, y, 0.15), M['kerb'])
random.seed(11)
shrub_src = sphere('shrub_src', 0.8, (0, 0, -50), M['shrub'], scale=(1.4, 1.0, 0.9))
disp = shrub_src.modifiers.new('d', 'DISPLACE')
tx = bpy.data.textures.new('shrubnoise', 'CLOUDS')
tx.noise_scale = 0.35
disp.texture, disp.strength = tx, 0.45
x = X_A
while x > X_B:
    o = shrub_src.copy()
    link(o)
    s = random.uniform(0.7, 1.15)
    o.location = (x + random.uniform(-1, 1), random.uniform(-0.4, 0.4), 0.55 * s)
    o.scale = (1.4 * s, 1.0 * s, 0.9 * s)
    o.rotation_euler = (0, 0, random.uniform(0, 6.28))
    x -= random.uniform(2.2, 3.6)
def street_light(x):
    cylinder(f'lp_{x}', 0.11, 10.5, (x, 0, 5.25), M['steel'], verts=16)
    for k in (-1, 1):
        box(f'la_{x}_{k}', (0.12, 2.0, 0.1), (x, k * 1.0, 10.3), M['steel'])
        box(f'lh_{x}_{k}', (0.55, 0.32, 0.14), (x, k * 2.0, 10.22), M['steel'], bevel=0.04)
x = X_A - 10
while x > X_B:
    street_light(x)
    x -= 38.0
# white/yellow kilometre stones on our shoulder
x = X_A - 25
while x > X_B:
    box(f'ms_{x}', (0.25, 0.55, 0.6), (x, -10.4, 0.3), M['stone'], bevel=0.05)
    cylinder(f'mst_{x}', 0.275, 0.25, (x, -10.4, 0.62), M['stone_top'], rot=(0, math.radians(90), 0), verts=24)
    x -= 100.0

# ---------------------------------------------------------------- trees (Poly Haven island_tree_02, instanced)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROAD, 'tree', 'island_tree_02_1k.gltf'))
tree_objs = [o for o in bpy.data.objects if o not in before]
tree_col = bpy.data.collections.new('tree_src')
for o in tree_objs:
    for c in o.users_collection:
        c.objects.unlink(o)
    tree_col.objects.link(o)
tree_h = max((o.matrix_world @ Vector(v)).z for o in tree_objs if o.type == 'MESH' for v in o.bound_box) or 10
scene.collection.children.link(tree_col)
bpy.context.view_layer.layer_collection.children['tree_src'].exclude = True
def tree(x, y, h):
    e = bpy.data.objects.new(f'tree_{x:.0f}_{y:.0f}', None)
    e.instance_type = 'COLLECTION'
    e.instance_collection = tree_col
    s = h / tree_h
    e.location, e.scale, e.rotation_euler = (x, y, 0), (s, s, s), (0, 0, random.uniform(0, 6.28))
    link(e)
random.seed(5)
# the chase camera rides at y ≈ -20: trees on our side stand well behind it (seen only in the end shot);
# a tree right beside the lens would jump across the frame from one frame to the next
for side, y0, y1 in ((-1, 32, 60), (1, 15, 30)):
    x = X_A
    while x > X_B:
        if random.random() < 0.75:
            tree(x + random.uniform(-6, 6), side * random.uniform(y0, y1), random.uniform(7, 11))
        x -= random.uniform(14, 26)

# ---------------------------------------------------------------- cities along the way
def facade_material(name, wall, glass='#1d2733'):
    """walls with rows of windows (procedural brick pattern = window grid)"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    co = nt.nodes.new('ShaderNodeTexCoord')
    br = nt.nodes.new('ShaderNodeTexBrick')
    br.offset, br.squash = 0.0, 1.0
    br.inputs['Scale'].default_value = 0.33
    br.inputs['Mortar Size'].default_value = 0.35
    br.inputs['Brick Width'].default_value = 1.0
    br.inputs['Row Height'].default_value = 1.0
    br.inputs['Color1'].default_value = hexcol(glass)
    br.inputs['Color2'].default_value = hexcol(glass)
    br.inputs['Mortar'].default_value = hexcol(wall)
    # windows run along whichever horizontal axis the wall faces: use (x + y, z)
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(co.outputs['Object'], sep.inputs['Vector'])
    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'ADD'
    nt.links.new(sep.outputs['X'], add.inputs[0])
    nt.links.new(sep.outputs['Y'], add.inputs[1])
    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(add.outputs['Value'], comb.inputs['X'])
    nt.links.new(sep.outputs['Z'], comb.inputs['Y'])
    nt.links.new(comb.outputs['Vector'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    rough = nt.nodes.new('ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = 0.15
    rough.inputs['To Max'].default_value = 0.85
    nt.links.new(br.outputs['Fac'], rough.inputs['Value'])
    nt.links.new(rough.outputs['Result'], b.inputs['Roughness'])
    return m
WALLS = ['#e8dcc6', '#d6c4a4', '#c9cdd0', '#efe4cf', '#c7a98a', '#e2cdb0', '#b9bec4', '#d9c3a0', '#e6d2c0', '#cbb39a']
FACADES = [facade_material(f'facade_{i}', w) for i, w in enumerate(WALLS)]
TOWERS = [facade_material(f'tower_{i}', w, glass=gl) for i, (w, gl) in
          enumerate((('#d9dde0', '#3d5566'), ('#c4cbd1', '#2c4250'), ('#e5e1da', '#47606e')))]
for m in TOWERS:
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Metallic'].default_value = 0.35

def building(x, y, w, d, h):
    o = box(f'bld_{x:.0f}_{y:.0f}', (w, d, h), (x, y, h / 2), random.choice(TOWERS if h > 40 else FACADES))
    box(f'roof_{x:.0f}_{y:.0f}', (w + 0.4, d + 0.4, 0.5), (x, y, h + 0.25), M['shoulder'])
    for k in range(random.randint(1, 3)):          # black water tanks on the roof
        cylinder(f'tank_{x:.0f}_{y:.0f}_{k}', 0.8, 1.4,
                 (x + random.uniform(-w / 3, w / 3), y + random.uniform(-d / 3, d / 3), h + 1.2), M['tank'], verts=20)
    return o

# (name, distance from the start along the road, tallest building). Close together on purpose: the whole
# drive is ~240 m, so one frame moves the truck only ~1.8 m and the scrubbed frames read as smooth motion.
CITIES = [('JAMNAGAR', 22, 32), ('RAJKOT', 77, 45), ('AHMEDABAD', 132, 75), ('VADODARA', 187, 50), ('SURAT', 242, 70)]
random.seed(21)
for name, dist, hmax in CITIES:
    cx = -dist - 45                                # the skyline sits a little beyond the sign
    for i in range(24):
        x = cx + random.uniform(-40, 40)
        y = random.uniform(75, 330) if random.random() < 0.85 else -random.uniform(90, 260)
        far = (abs(y) - 70) / 260
        h = random.uniform(9, 18) + random.random() ** 2 * (hmax - 12) * (0.5 + 0.5 * far)
        building(x, y, random.uniform(12, 28), random.uniform(12, 26), h)

def font_text(name, body, size, loc, rot, mat, extrude=0.02, align='CENTER', bevel=0.0):
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body, cu.font, cu.size, cu.align_x, cu.extrude = body, rear.font, size, align, extrude
    cu.align_y = 'CENTER'
    cu.bevel_depth = bevel
    o = bpy.data.objects.new(name, cu)
    o.location, o.rotation_euler = loc, rot
    link(o)
    cu.materials.append(mat)
    return o

FACE_PX = (math.radians(90), 0, math.radians(90))   # text facing +X (towards the oncoming truck and the camera)
def gantry(name, dist):
    """overhead green sign across our carriageway with the city name"""
    x = -dist
    # big board, big letters: it has to stay readable in a moving, scrubbed frame
    for y in (-1.95, -10.3):
        cylinder(f'g_post_{name}_{y}', 0.24, 9.6, (x, y, 4.8), M['steel'], verts=20)
    box(f'g_beam_{name}', (0.38, 8.9, 0.38), (x, -6.1, 9.3), M['steel'])
    box(f'g_board_{name}', (0.12, 9.6, 3.6), (x + 0.2, -6.1, 7.5), M['sign_green'], bevel=0.04)
    box(f'g_border_{name}', (0.1, 9.3, 3.3), (x + 0.24, -6.1, 7.5), M['sign_white'])
    box(f'g_inner_{name}', (0.1, 9.1, 3.1), (x + 0.27, -6.1, 7.5), M['sign_green'])
    font_text(f'g_text_{name}', name, min(1.9, 8.4 / (len(name) * 0.68)), (x + 0.34, -6.1, 7.75), FACE_PX, M['sign_white'])
    box(f'g_arrow_{name}', (0.05, 0.14, 0.6), (x + 0.33, -6.1, 6.45), M['sign_white'])
for name, dist, _ in CITIES:
    gantry(name, dist)

# ---------------------------------------------------------------- the ending: letters rise out of the road
LETTER_DIST = 640.0                                  # distance from start where the camera stops + ahead
letters = []
for i, (line, size, z) in enumerate((('ALL OVER INDIA', 3.2, 4.6), ('DELIVERY', 4.3, 0.0))):
    o = font_text(f'letters_{i}', line, size, (0, 0, 0), FACE_PX, M['letters'], extrude=0.45, bevel=0.03)
    o.data.align_y = 'BOTTOM'
    letters.append((o, z, z + 0.72 * size + 0.6))   # (object, resting height, how deep it starts below the road)

# ---------------------------------------------------------------- smoke from the exhaust (volume puffs)
def smoke_material(name, color=(0.42, 0.41, 0.4)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (*color, 1)
    co = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 1.6
    nz.inputs['Detail'].default_value = 6
    nt.links.new(co.outputs['Object'], nz.inputs['Vector'])
    grad = nt.nodes.new('ShaderNodeTexGradient')
    grad.gradient_type = 'SPHERICAL'
    nt.links.new(co.outputs['Object'], grad.inputs['Vector'])
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(nz.outputs['Fac'], mul.inputs[0])
    nt.links.new(grad.outputs['Fac'], mul.inputs[1])
    ramp = nt.nodes.new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value = 0.12
    ramp.inputs['From Max'].default_value = 0.5
    ramp.inputs['To Max'].default_value = 1.0
    nt.links.new(mul.outputs['Value'], ramp.inputs['Value'])
    dens = nt.nodes.new('ShaderNodeValue')
    dens.name = 'density'
    dens.outputs[0].default_value = 1.0
    d2 = nt.nodes.new('ShaderNodeMath')
    d2.operation = 'MULTIPLY'
    nt.links.new(ramp.outputs['Result'], d2.inputs[0])
    nt.links.new(dens.outputs[0], d2.inputs[1])
    nt.links.new(d2.outputs['Value'], vol.inputs['Density'])
    nt.links.new(vol.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
    return m
def puffs(prefix, count, color=(0.42, 0.41, 0.4)):
    out = []
    for i in range(count):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.0, location=(0, 0, -100))
        o = bpy.context.active_object
        o.name = f'{prefix}_{i}'
        o.data.materials.append(smoke_material(f'{prefix}_mat_{i}', color))
        out.append(o)
    return out
PUFFS = puffs('puff', 10)
# dust kicked up where the letters break through the road
DUST = puffs('dust', 12, color=(0.74, 0.64, 0.52))

# ---------------------------------------------------------------- sky, sun
world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
wn = world.node_tree
sky = wn.nodes.new('ShaderNodeTexSky')
sky.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in sky.bl_rna.properties['sky_type'].enum_items.keys() else sky.sky_type
SUN_EL, SUN_AZ = math.radians(13), math.radians(267)   # sun light (lights the brand side)
SKY_SUN_AZ = math.radians(292)                          # where the sun disc shows: upper left of the frame   # low golden sun ahead-left of the camera
for prop, val in (('sun_disc', True), ('sun_elevation', SUN_EL), ('sun_rotation', SKY_SUN_AZ), ('altitude', 200.0),
                  ('air_density', 1.0), ('dust_density', 1.0), ('aerosol_density', 1.0), ('ozone_density', 1.0), ('sun_size', math.radians(1.6))):
    if hasattr(sky, prop):
        setattr(sky, prop, val)
bg = wn.nodes['Background']
bg.inputs['Strength'].default_value = 0.22
wn.links.new(sky.outputs['Color'], bg.inputs['Color'])
# sun lamp in the same direction (crisp shadows); sky texture azimuth: 0 = +Y, increases clockwise towards +X
sun_dir = Vector((math.sin(SUN_AZ) * math.cos(SUN_EL), math.cos(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_EL)))
bpy.ops.object.light_add(type='SUN')
sun = bpy.context.active_object
sun.rotation_euler = (-sun_dir).to_track_quat('-Z', 'Y').to_euler()
sun.data.energy = 3.6
sun.data.angle = math.radians(1.2)
sun.data.color = (1.0, 0.8, 0.6)


# ---------------------------------------------------------------- motion over the story
def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)

# frame plan (N = 300): the engine starts (smoke), the truck pulls away and passes the five signs ~30 frames
# apart, the camera slows to a stop and turns down the road, the truck drives off, the letters rise behind it.
ACC0, ACC1 = 18, 62            # the truck pulls away
SURAT_F = 200                  # the truck's nose reaches the last sign here
CAM_STOP0, CAM_STOP1 = 208, 248
NOSE = 6.3                     # truck origin → front bumper
RISE0, RISE_STEP, RISE_LEN = 250, 9, 32            # letters: first line starts, the next one later, duration
SMOKE_BORN0, SMOKE_EVERY = 5, 4.0
def smoke_plan(i):                 # (life, strength): dark short puffs at the start, then a light trail
    return (30, 2.4) if i < 4 else (45, 0.8)
TRUCK_Y = -7.2
def speed_shape(f):
    return smooth((f - ACC0) / (ACC1 - ACC0))
V = (CITIES[-1][1] - NOSE) / sum(speed_shape(f) for f in range(SURAT_F))
def truck_dist(f):
    if f <= 0:
        return 0.0
    return V * sum(speed_shape(k) for k in range(int(f))) + V * speed_shape(f) * (f - int(f))
def cam_dist(f):
    if f <= CAM_STOP0:
        return truck_dist(f)
    base = truck_dist(CAM_STOP0)
    span = CAM_STOP1 - CAM_STOP0
    u = min(f, CAM_STOP1) - CAM_STOP0
    return base + V * (u - u * u / (2 * span))         # speed eases V → 0
CAM_END = cam_dist(CAM_STOP1)
LETTER_X = -(CAM_END + 30)
def nose_passes(dist):
    return next((f for f in range(N) if truck_dist(f) + NOSE >= dist), None)
print(f'TIMING V = {V:.2f} m/frame')
for name, dist, _ in CITIES:
    print('TIMING city', name, 'sign passed at frame', nose_passes(dist))
print('TIMING letters at x', round(LETTER_X, 1), '- truck nose passes them at frame', nose_passes(-LETTER_X),
      ', its tail at', nose_passes(-LETTER_X + NOSE + g['CX1']))

# a far skyline down the road, behind the letters (the end shot looks that way)
random.seed(33)
for i in range(36):
    x = LETTER_X - random.uniform(160, 460)
    y = random.choice((-1, 1)) * random.uniform(45, 240)
    h = random.uniform(12, 26) + random.random() ** 2 * 50
    building(x, y, random.uniform(14, 30), random.uniform(14, 28), h)

# dust where each line of letters breaks through the road: (born, life, strength, x, y)
random.seed(44)
DUST_PLAN = [(255 + j * 1.75, 30, 3.2, LETTER_X + random.uniform(-0.6, 1.8), TRUCK_Y + 1.5 + (j - 2.5) * 4.6 + random.uniform(-1, 1))
             for j in range(6)] + \
            [(269 + j * 2.5, 25, 2.6, LETTER_X + random.uniform(-0.6, 1.8), TRUCK_Y + 1.5 + (j - 2.5) * 3.8 + random.uniform(-1, 1))
             for j in range(6)]

cam_data = bpy.data.cameras.new('cam')
cam_data.lens = 22
cam_data.clip_end = 3000
cam = bpy.data.objects.new('cam', cam_data)
link(cam)
scene.camera = cam
CAM_OFF = Vector((7.5, -12.5, 2.9))
LOOK_OFF = Vector((-7.5, 2.8, 2.7))

def set_density(o, value):
    o.data.materials[0].node_tree.nodes['density'].outputs[0].default_value = value

cam_euler = None
def pose(f):
    global cam_euler
    d = truck_dist(f)
    truck.location = (-d, TRUCK_Y, 0)
    # wheels roll at their true speed: the motion blur smears them the way a real camera does
    for w in wheels.values():
        w.rotation_euler = (0, -d / 0.53, 0)
    cd = cam_dist(f)
    base = Vector((-cd, TRUCK_Y, 0))
    chase_pos, chase_look = base + CAM_OFF, base + LOOK_OFF
    # at the end the camera swings round to face the road ahead, where the letters rise
    end_pos = Vector((LETTER_X + 22, TRUCK_Y - 1.6, 3.5))
    end_look = Vector((LETTER_X, TRUCK_Y + 1.5, 3.7))
    k = smooth((f - CAM_STOP0) / (CAM_STOP1 - CAM_STOP0 + 8))
    cam.location = chase_pos.lerp(end_pos, k)
    look = chase_look.lerp(end_look, k)
    q = (look - cam.location).to_track_quat('-Z', 'Y')
    cam.rotation_euler = q.to_euler('XYZ', cam_euler) if cam_euler is not None else q.to_euler('XYZ')
    cam_euler = cam.rotation_euler.copy()
    # letters rise from under the road in front of the stopped camera, after the truck has gone through
    for i, (o, z, depth) in enumerate(letters):
        rise = smooth((f - RISE0 - RISE_STEP * i) / RISE_LEN)
        o.location = (LETTER_X, TRUCK_Y + 1.5, z - (1 - rise) * depth)
        o.hide_render = rise <= 0.001
    # smoke: a dark puff when the engine starts, then a thin trail while accelerating. Each puff stays where
    # it was puffed out; before and after its life it waits there hidden (no jump for the motion blur to smear)
    for i, pf in enumerate(PUFFS):
        born = SMOKE_BORN0 + i * SMOKE_EVERY
        life, strength = smoke_plan(i)
        age = f - born
        a = min(max(age, 0.0), life)
        r = 0.35 + 0.096 * a
        spot = Vector((-truck_dist(born), TRUCK_Y, 0)) + STACK_TOP
        pf.location = spot + Vector((0.064 * a, -0.024 * a, 0.048 * a + r * 0.6))
        pf.scale = (r, r, r * 0.9)
        pf.hide_render = not (0 <= age <= life)
        set_density(pf, strength * (1 - a / life) ** 2.0)
    for dp, (born, life, strength, x0, y0) in zip(DUST, DUST_PLAN):
        age = f - born
        a = min(max(age, 0.0), life)
        r = 0.9 + 0.128 * a
        dp.location = (x0 + 0.048 * a, y0, 0.15 + 0.024 * a + r * 0.32)
        dp.scale = (r, r * 1.4, r * 0.6)
        dp.hide_render = not (0 <= age <= life)
        set_density(dp, strength * (1 - a / life) ** 1.6)

# bake the motion into keys for every frame: Cycles reads them between frames for real motion blur
edit_prefs = bpy.context.preferences.edit
old_interp = edit_prefs.keyframe_new_interpolation_type
edit_prefs.keyframe_new_interpolation_type = 'LINEAR'
for f in range(-1, N + 1):
    pose(f)
    truck.keyframe_insert('location', frame=f)
    cam.keyframe_insert('location', frame=f)
    cam.keyframe_insert('rotation_euler', frame=f)
    for w in wheels.values():
        w.keyframe_insert('rotation_euler', frame=f)
    for o, _, _ in letters:
        o.keyframe_insert('location', frame=f)
        o.keyframe_insert('hide_render', frame=f)
    for pf in PUFFS + DUST:
        pf.keyframe_insert('location', frame=f)
        pf.keyframe_insert('scale', frame=f)
        pf.keyframe_insert('hide_render', frame=f)
        pf.data.materials[0].node_tree.nodes['density'].outputs[0].keyframe_insert('default_value', frame=f)
edit_prefs.keyframe_new_interpolation_type = old_interp
scene.frame_start, scene.frame_end = 0, N - 1

# ---------------------------------------------------------------- render
r = scene.render
r.engine = 'CYCLES'
r.resolution_x, r.resolution_y = (640, 360) if TEST else (1280, 720)
r.resolution_percentage = 100
r.use_persistent_data = True
r.use_motion_blur = True
r.motion_blur_shutter = 0.2        # a little blur for speed; signs and buildings stay sharp and readable
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Punchy'
scene.view_settings.exposure = -0.15
c = scene.cycles
c.samples = 12 if TEST else 32
c.use_denoising = True
c.max_bounces = 6
c.volume_bounces = 1
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for dv in prefs.devices:
        dv.use = True
    c.device = 'GPU'
except Exception as e:
    print('GPU not available:', e)
r.image_settings.file_format = 'PNG'

if arg('--save'):
    scene.frame_set(0)
    bpy.ops.wm.save_as_mainfile(filepath=arg('--save'))
if '--no-render' not in argv:
    os.makedirs(FRAMES_DIR, exist_ok=True)
    for f in (ONLY or range(START, END + 1)):
        scene.frame_set(f)
        r.filepath = os.path.join(FRAMES_DIR, f'road_{f:03d}.png')
        bpy.ops.render.render(write_still=True)
        print('FRAME', f, flush=True)
print('DONE')
