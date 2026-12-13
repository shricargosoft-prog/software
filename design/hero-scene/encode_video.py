"""
Turns the rendered PNG frames into web videos (no ffmpeg install needed: Blender's own encoder).

  blender -b -P encode_video.py -- --frames <dir> --out <dir/name-without-extension> [--percent 60] [--webm]

Writes <name>.mp4 (H.264; plays in every browser) and, with --webm, <name>.webm (VP9). 24 fps, silent.
"""
import os
import sys

import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

FRAMES = os.path.abspath(arg('--frames'))
OUT = os.path.abspath(arg('--out'))
files = sorted(f for f in os.listdir(FRAMES) if f.lower().endswith('.png'))
if not files:
    sys.exit('no frames found')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
img = bpy.data.images.load(os.path.join(FRAMES, files[0]))
scene.render.resolution_x, scene.render.resolution_y = img.size
scene.render.resolution_percentage = int(arg('--percent', 100))
# frames are already display-ready: don't apply a view transform again
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'

se = scene.sequence_editor_create()
strips = se.strips if hasattr(se, 'strips') else se.sequences
strip = strips.new_image(name='frames', filepath=os.path.join(FRAMES, files[0]), channel=1, frame_start=1)
for f in files[1:]:
    strip.elements.append(f)
scene.frame_start = 1
scene.frame_end = len(files)

def encode(container, codec, ext):
    r = scene.render
    r.image_settings.media_type = 'VIDEO'
    r.ffmpeg.format = container
    r.ffmpeg.codec = codec
    r.ffmpeg.constant_rate_factor = 'HIGH'
    r.ffmpeg.ffmpeg_preset = 'BEST'
    r.ffmpeg.gopsize = 24
    r.ffmpeg.audio_codec = 'NONE'
    r.use_file_extension = False
    r.filepath = f'{OUT}.{ext}'
    bpy.ops.render.render(animation=True)
    print('WROTE', r.filepath, os.path.getsize(r.filepath))

encode('MPEG4', 'H264', 'mp4')
if '--webm' in argv:
    encode('WEBM', 'WEBM', 'webm')
