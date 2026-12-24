"""Joins the film's frames into an H.264 file.

blender -b --factory-startup -P models/encode.py -- <frames folder> <file.mp4> <kilobits per second>
"""
import os
import sys

import bpy

folder, out, rate = sys.argv[sys.argv.index("--") + 1 :][:3]
folder, out = os.path.abspath(folder), os.path.abspath(out)
names = sorted(f for f in os.listdir(folder) if f.endswith(".png"))
image = bpy.data.images.load(os.path.join(folder, names[0]))
scene = bpy.context.scene
r = scene.render
r.resolution_x, r.resolution_y = image.size
r.resolution_percentage = 100
r.fps = 30
scene.frame_start, scene.frame_end = 1, len(names)
# The frames are finished pictures, so nothing may be graded twice.
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.sequence_editor_create()
strips = scene.sequence_editor.strips
strip = strips.new_image("film", os.path.join(folder, names[0]), 1, 1)
for name in names[1:]:
    strip.elements.append(name)
strip.frame_final_duration = len(names)
if hasattr(r.image_settings, "media_type"):
    r.image_settings.media_type = "VIDEO"
r.image_settings.file_format = "FFMPEG"
f = r.ffmpeg
f.format = "MPEG4"
f.codec = "H264"
f.constant_rate_factor = "NONE"
f.video_bitrate = int(rate)
f.maxrate, f.minrate, f.buffersize = int(rate) * 2, 0, int(rate) * 2
f.gopsize = 30
f.ffmpeg_preset = "BEST"
f.audio_codec = "NONE"
r.filepath = out
r.use_file_extension = False
bpy.ops.render.render(animation=True)
print("ENCODED", len(names), os.path.getsize(out), flush=True)
