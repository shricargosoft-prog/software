"""
Turns the road story PNG frames into small WebP files for the website (Blender's own encoder, no extra tools).

  blender -b -P frames_to_webp.py -- --frames <png dir> --out <frontend/public/road> [--quality 62]

Writes <out>/lg/r_000.webp … (1280 wide) and <out>/sm/r_000.webp … (720 wide, for phones).
"""
import os
import sys

import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

SRC = os.path.abspath(arg('--frames'))
OUT = os.path.abspath(arg('--out'))
Q = int(arg('--quality', 62))
SIZES = {'lg': 1280, 'sm': 720}

scene = bpy.context.scene
scene.view_settings.view_transform = 'Standard'   # frames are already display-ready: no second tone mapping
scene.view_settings.look = 'None'
s = scene.render.image_settings
s.file_format = 'WEBP'
s.quality = Q
s.color_mode = 'RGB'

files = sorted(f for f in os.listdir(SRC) if f.endswith('.png'))
for name, width in SIZES.items():
    os.makedirs(os.path.join(OUT, name), exist_ok=True)
for f in files:
    i = int(''.join(ch for ch in f if ch.isdigit()))
    for name, width in SIZES.items():
        img = bpy.data.images.load(os.path.join(SRC, f))
        w, h = img.size
        if w != width:
            img.scale(width, round(h * width / w))
        img.save_render(os.path.join(OUT, name, f'r_{i:03d}.webp'), scene=scene)
        bpy.data.images.remove(img)
    print('WEBP', i, flush=True)
print('DONE', len(files))
