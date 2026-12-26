"""Kit for ray-traced shots: `from kit3d import *` in a scene script, run by scripts/motion/blender.mjs.

    shot = begin()                    # clean scene, Cycles on the GPU, settings from the command line
    ...build objects, lights, camera...
    animate(thing, pose, shot)        # pose(frame) places it; every frame is keyed, so motion blur is true
    shot.render()                     # finished frames are skipped; the GPU rests when hot

Units are free (the example scene uses about 1 unit = 5 cm). Z is up and the camera looks along +Y.
"""

import hashlib
import json
import math
import os
import re
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gpu_heat import TooHot, rest_if_hot  # noqa: E402

TOO_HOT, OTHER_VERSION = 99, 98  # exit codes, shared with blender.mjs


class Shot:
    def __init__(self, cfg):
        self.cfg, self.first, self.last, self.fps = cfg, cfg["first"], cfg["last"], cfg["fps"]
        self.props = json.loads(Path(cfg["props"]).read_text("utf-8-sig")) if cfg["props"] else {}
        self.assets = []

    def asset(self, name):
        """A file named in the props, relative to the props file."""
        path = Path(self.cfg["props"]).parent / name
        if not path.is_file():
            raise FileNotFoundError(f"{name} (named in {self.cfg['props']})")
        self.assets.append(str(path))
        return str(path)

    def version(self):
        """Changes when the scene, kit, props, a file asked for with asset(), or a render setting changes.
        shortcut: other modules a scene imports are not covered; hash them too when scenes start sharing code."""
        h = hashlib.sha256()
        files = [self.cfg["scene"], __file__, self.cfg["props"], *sorted(self.assets)]
        for f in filter(None, files):
            h.update(Path(f).read_bytes())
        h.update(json.dumps({k: self.cfg[k] for k in ("samples", "size", "scale", "fps", "alpha")}).encode())
        return h.hexdigest()

    def render(self):
        out, scene = Path(self.cfg["out"]), bpy.context.scene
        out.mkdir(parents=True, exist_ok=True)
        stamp, version = out / "shot.json", self.version()
        old = json.loads(stamp.read_text("utf-8"))["version"] if stamp.exists() else None
        if old != version and any(out.glob("[0-9]*.png")):  # finished frames only; a stopped run leaves rendering.png
            _quit(OTHER_VERSION)
        fresh = out / "shot.json.tmp"
        fresh.write_text(json.dumps({"version": version, "scene": Path(self.cfg["scene"]).name}), "utf-8")
        os.replace(fresh, stamp)
        for f in range(self.first, self.last + 1):
            done, part = out / f"{f:04d}.png", out / "rendering.png"
            if done.exists():
                continue
            try:
                rest_if_hot()
            except TooHot:
                _quit(TOO_HOT)
            scene.frame_set(f)
            scene.render.filepath = str(part)
            bpy.ops.render.render(write_still=True)
            os.replace(part, done)  # a stop mid-write never leaves a broken frame that looks finished
            print(f"  frame {f} of {self.last}", flush=True)


def _quit(code):
    sys.stdout.flush()
    os._exit(code)  # Blender turns sys.exit in a script into its own exit code


def begin(view="Khronos PBR Neutral", look="None", exposure=0.0, background=(0, 0, 0)):
    """Clean scene. "Khronos PBR Neutral" keeps product colours true; "AgX" suits dark, filmic scenes."""
    shot = Shot(json.loads(sys.argv[sys.argv.index("--") + 1]))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s, r = bpy.context.scene, bpy.context.scene.render
    r.engine = "CYCLES"
    s.cycles.device = "GPU" if _use_gpu() else "CPU"
    s.cycles.samples, s.cycles.use_denoising, s.cycles.denoiser = shot.cfg["samples"], True, "OPENIMAGEDENOISE"
    s.cycles.sample_clamp_indirect = 8  # no fireflies
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    r.use_persistent_data, r.use_motion_blur, r.motion_blur_shutter = True, True, 0.5
    r.resolution_x, r.resolution_y = map(int, shot.cfg["size"].split("x"))
    r.resolution_percentage, r.fps = shot.cfg["scale"], math.ceil(shot.fps)
    r.fps_base = r.fps / shot.fps  # Blender writes 29.97 as 30 / 1.001
    r.film_transparent = shot.cfg["alpha"]
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA" if shot.cfg["alpha"] else "RGB"
    s.view_settings.view_transform, s.view_settings.look, s.view_settings.exposure = view, look, exposure
    s.world = bpy.data.worlds.new("world")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (*rgb(background), 1)
    return shot


def _use_gpu():
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
        except TypeError:  # not in this build of Blender
            continue
        prefs.get_devices()
        found = [d for d in prefs.devices if d.type == kind]
        for d in prefs.devices:
            d.use = d in found
        if found:
            return True
    print("  no supported GPU: rendering on the CPU, which is much slower")
    return False


def rgb(color):
    """ "#RRGGBB" or "#RGB" → linear light; a tuple is taken as linear already."""
    if isinstance(color, (tuple, list)) and len(color) == 3:
        return color
    if not isinstance(color, str) or not re.fullmatch(r"#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})", color):
        raise ValueError(f'colours look like "#F0503C" or "#FFF", got {color!r}')
    digits = color.lstrip("#")
    if len(digits) == 3:
        digits = "".join(d * 2 for d in digits)
    parts = [int(digits[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in parts)


def material(name, color="#CCCCCC", metal=0.0, rough=0.4, image=None, **inputs):
    """`image` maps onto the UVs. `inputs` are Principled BSDF inputs, e.g. Coat_Weight=1, Transmission_Weight=1."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, bsdf = m.node_tree.nodes, m.node_tree.nodes["Principled BSDF"]
    inputs = {"Base Color": (*rgb(color), 1), "Metallic": metal, "Roughness": rough, **inputs}
    for key, value in inputs.items():
        bsdf.inputs[key.replace("_", " ")].default_value = value
    if image:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(image)
        m.node_tree.links.new(tex.outputs[0], bsdf.inputs["Base Color"])
    return m


def _object(name, bm, mat, loc, rot):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(40))
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    o.location, o.rotation_euler = loc, rot
    return o


def box(name, size, mat, bevel=0.03, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    o = _object(name, bm, mat, loc, rot)
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.harden_normals = bevel, 4, True
    return o


def card(name, width, height, mat, loc=(0, 0, 0), rot=(0, 0, 0)):
    """A flat picture facing the camera (-Y): labels, screens, posters."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("uv")
    corners = ((0, 0), (1, 0), (1, 1), (0, 1))
    face = bm.faces.new([bm.verts.new(((u - 0.5) * width, 0, (v - 0.5) * height)) for u, v in corners])
    for loop, corner in zip(face.loops, corners):
        loop[uv].uv = corner
    return _object(name, bm, mat, loc, rot)


def sphere(name, radius, mat, loc=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=radius)
    return _object(name, bm, mat, loc, (0, 0, 0))


def lathe(name, profile, mat, loc=(0, 0, 0), rot=(0, 0, 0), segments=128):
    """Spins [(radius, z), ...] (bottom to top) round Z: cans, bottles, plinths, coins. The UVs wrap once round."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("uv")
    z0, height = profile[0][1], (profile[-1][1] - profile[0][1]) or 1
    turn = [2 * math.pi * i / segments for i in range(segments)]
    rings = [[bm.verts.new((max(r, 1e-4) * math.cos(a), max(r, 1e-4) * math.sin(a), z)) for a in turn] for r, z in profile]
    for (low, high), (za, zb) in zip(zip(rings, rings[1:]), zip([p[1] for p in profile], [p[1] for p in profile[1:]])):
        for i in range(segments):
            j = (i + 1) % segments
            face = bm.faces.new((low[i], low[j], high[j], high[i]))
            for loop, (u, z) in zip(face.loops, ((i, za), (i + 1, za), (i + 1, zb), (i, zb))):
                loop[uv].uv = (u / segments, (z - z0) / height)
    return _object(name, bm, mat, loc, rot)


def aim(o, target):
    o.rotation_euler = (Vector(target) - Vector(o.location)).to_track_quat("-Z", "Y").to_euler()


def area_light(loc, target, power, size=2.0, color="#FFFFFF"):
    """A soft box. Bright metal needs one to reflect; the camera itself never sees it."""
    data = bpy.data.lights.new("light", "AREA")
    data.energy, data.size, data.color = power, size, rgb(color)
    o = bpy.data.objects.new("light", data)
    bpy.context.collection.objects.link(o)
    o.location, o.visible_camera = loc, False
    aim(o, target)
    return o


def camera(shot, move, lens=60, fstop=2.0):
    """move(frame) → (position, look-at point, focus point)."""
    data = bpy.data.cameras.new("camera")
    o = bpy.data.objects.new("camera", data)
    bpy.context.collection.objects.link(o)
    bpy.context.scene.camera = o
    data.lens, data.dof.use_dof, data.dof.aperture_fstop = lens, True, fstop

    def pose(f):
        o.location, target, focus = move(f)
        aim(o, target)
        data.dof.focus_distance = (Vector(focus) - Vector(o.location)).length
        data.dof.keyframe_insert("focus_distance", frame=f)

    animate(o, pose, shot)
    return o


def animate(o, pose, shot):
    for f in range(shot.first - 1, shot.last + 2):  # one extra at each end, for motion blur
        pose(f)
        for path in ("location", "rotation_euler", "scale"):
            o.keyframe_insert(path, frame=f)


def ease_out(t, power=3):
    return 1 - (1 - min(1, max(0, t))) ** power


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))
