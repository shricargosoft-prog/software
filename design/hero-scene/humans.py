"""
Realistic workers for the hero scene, made with MPFB (MakeHuman for Blender, CC0 assets).

Needs the MPFB extension (extensions.blender.org, id "mpfb") and these CC0 asset packs
unzipped into MPFB's user data folder:
  makehuman_system_assets, skins02, shirts01, pants01, shoes01
  (https://static.makehumancommunity.org/assets/assetpacks.html)

make_worker(name, look) -> (armature, [mesh objects]) standing at the origin, facing -Y
(the MakeHuman default; callers rotate the armature), rig "game_engine".
"""
import importlib

import bpy

_mpfb = importlib.import_module('bl_ext.blender_org.mpfb.services')
HumanService = _mpfb.HumanService

# Colours are linear RGB multipliers on the texture (so cloth folds and skin detail stay).
INDIAN_ON_LIGHT = (0.50, 0.37, 0.28)      # turns the light 'asian' skin into a medium brown
INDIAN_ON_DARK = (1.65, 1.5, 1.35)        # lightens the dark skin a little
BLACK_HAIR = (0.09, 0.075, 0.065)
ORANGE = (1.0, 0.16, 0.035)               # company uniform, close to #ff3401 after the texture
NAVY = (0.09, 0.13, 0.26)
KHAKI = (0.62, 0.52, 0.36)
GREY = (0.45, 0.45, 0.47)

# The loading crew (MakeHuman has no South-Asian preset: the face is a mix, the skin tint does the rest).
LOOKS = {
    'a': dict(race=(0.55, 0.15, 0.30), age=0.45, muscle=0.62, weight=0.45, height=0.48,
              skin='middleage_asian_male', skin_tint=INDIAN_ON_LIGHT, hair='short02', brows='eyebrow001',
              clothes={'namuhekam_male_polo_shirt': ORANGE, 'cortu_cargo_pants': None, 'shoes02': None}),
    'b': dict(race=(0.45, 0.10, 0.45), age=0.38, muscle=0.6, weight=0.42, height=0.52,
              skin='young_african_male', skin_tint=INDIAN_ON_DARK, hair='short04', brows='eyebrow007',
              clothes={'elvs_crude_t-shirt_male': GREY, 'toigo_wool_pants': NAVY, 'shoes06': None}),
    'c': dict(race=(0.50, 0.20, 0.30), age=0.5, muscle=0.66, weight=0.55, height=0.45,
              skin='middleage_asian_male', skin_tint=(0.44, 0.32, 0.24), hair='short01', brows='eyebrow005',
              clothes={'namuhekam_male_polo_shirt': NAVY, 'cortu_cargo_pants': KHAKI, 'toigo_ankle_boots_male': None}),
    'd': dict(race=(0.40, 0.15, 0.45), age=0.33, muscle=0.58, weight=0.38, height=0.55,
              skin='young_african_male', skin_tint=(1.45, 1.32, 1.2), hair='short02', brows='eyebrow010',
              clothes={'namuhekam_male_polo_shirt': ORANGE, 'toigo_wool_pants': (0.2, 0.2, 0.22), 'shoes01': None}),
}


def _multiply_after(tree, tex_node, color):
    """Insert colour × texture between a texture's Color output and everything it feeds."""
    mix = tree.nodes.new('ShaderNodeMixRGB')
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Fac'].default_value = 1.0
    mix.inputs['Color2'].default_value = (*color, 1.0)
    for link in [l for l in tree.links if l.from_node == tex_node and l.from_socket.name == 'Color']:
        to = link.to_socket
        tree.links.remove(link)
        tree.links.new(mix.outputs['Color'], to)
    tree.links.new(tex_node.outputs['Color'], mix.inputs['Color1'])


def tint(obj, color):
    """Multiply every diffuse texture of the object's materials (also inside node groups) by color."""
    seen = set()
    def walk(tree):
        if tree is None or tree.name in seen:
            return
        seen.add(tree.name)
        for n in list(tree.nodes):
            if n.type == 'TEX_IMAGE' and 'diffuse' in n.name.lower():
                _multiply_after(tree, n, color)
            elif n.type == 'GROUP':
                walk(n.node_tree)
    for slot in obj.material_slots:
        if slot.material and slot.material.node_tree:
            walk(slot.material.node_tree)


def make_worker(name, look, rig='game_engine', subdiv=1):
    L = LOOKS[look] if isinstance(look, str) else look
    cauc, asian, afr = L['race']
    info = HumanService._create_default_human_info_dict()
    info['name'] = name
    info['phenotype'].update(gender=1.0, age=L['age'], muscle=L['muscle'], weight=L['weight'],
                             height=L['height'], proportions=0.6,
                             race={'caucasian': cauc, 'asian': asian, 'african': afr})
    info['rig'] = rig
    info['eyes'] = 'high-poly/high-poly.mhclo'
    info['eyebrows'] = f"{L['brows']}/{L['brows']}.mhclo"
    info['eyelashes'] = 'eyelashes01/eyelashes01.mhclo'
    info['teeth'] = 'teeth_base/teeth_base.mhclo'
    info['hair'] = f"{L['hair']}/{L['hair']}.mhclo"
    info['clothes'] = [f'{c}/{c}.mhclo' for c in L['clothes']]
    info['skin_mhmat'] = f"{L['skin']}/{L['skin']}.mhmat"
    info['skin_material_type'] = 'ENHANCED_SSS'
    info['eyes_material_type'] = 'MAKESKIN'
    settings = HumanService.get_default_deserialization_settings()
    settings['subdiv_levels'] = subdiv
    basemesh = HumanService.deserialize_from_dict(info, settings)
    arm = basemesh.parent if basemesh.parent and basemesh.parent.type == 'ARMATURE' else None
    if arm is None:
        arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and basemesh in o.children_recursive)
    meshes = [o for o in arm.children_recursive if o.type == 'MESH']
    for o in meshes:
        suffix = o.name.split('.', 1)[1] if '.' in o.name else o.name
        if suffix == 'body' and L.get('skin_tint'):
            tint(o, L['skin_tint'])
        elif suffix == L['hair'] or suffix.startswith('eyebrow'):
            tint(o, BLACK_HAIR)
        elif L['clothes'].get(suffix):
            tint(o, L['clothes'][suffix])
    return arm, meshes
