"""Parts land on a page, glide into a line and close into the product. Works for any model made of separate parts:

    {"model": "headphones.glb", "words": ["Hear everything.", "40 HOURS. NO WIRES."], "background": "#F4F4F5",
     "ink": "#0B0D12", "font": "Brand.ttf", "axis": "x", "seconds": 8}

`model` (.glb) and `font` (.ttf or .otf) sit next to the JSON file. Every separate object in the model is one part.
`axis` is the way the parts come apart: "y" is towards the viewer, "x" sideways, "z" up. Every key has a default, so
the scene also renders without props; a model without "words" gets none. `seconds` and --frames go together:
8 seconds at 30 fps is --frames 0-239.
When it is done, cues.json in the output folder lists the frames where parts land and close, for <SfxTrack>.
"""

import itertools
import random

import assemble_plan as plan
from kit3d import *  # noqa: F403
from kit3d import _object as kit_object
from mathutils import Euler, Matrix, Quaternion

shot = begin(exposure=0.0, background=(0.16, 0.165, 0.18))
shot.assets.append(plan.__file__)  # a change to the plan is another version of the shot
demo_words = [] if shot.props.get("model") else ["Every part matters.", "MADE UP FOR THIS DEMO"]  # never on a real product
p = {"model": None, "words": demo_words, "background": "#F4F4F5", "ink": "#0B0D12",
     "font": None, "axis": "y", "seconds": 8, **shot.props}
if p["axis"] not in ("x", "y", "z"):
    raise ValueError(f'"axis" must be "x", "y" or "z", got {p["axis"]!r}')
if not isinstance(p["seconds"], (int, float)) or p["seconds"] < 4:
    raise ValueError(f'"seconds" must be a number, 4 or more, got {p["seconds"]!r}')
if not isinstance(p["words"], list) or len(p["words"]) > 2 or not all(isinstance(w, str) for w in p["words"]):
    raise ValueError(f'"words" is a list of up to two lines, got {p["words"]!r}')
if p["font"] and not str(p["font"]).lower().endswith((".ttf", ".otf")):
    raise ValueError(f'"font" must be a .ttf or .otf file, got {p["font"]!r}')
length = p["seconds"] * shot.fps
rnd = random.Random(8)  # noqa: S311  (the same scatter every time)
frame_w, frame_h = map(int, shot.cfg["size"].split("x"))
aspect = frame_w / frame_h


def demo_product():
    """A small round speaker, back to front along Y."""
    gold = material("gold", "#C98A4B", metal=1, rough=0.22)
    navy = material("navy", "#16264D", rough=0.35, Coat_Weight=0.5)
    dark = material("dark", "#22252C", metal=1, rough=0.4)
    glass = material("glass", "#FFFFFF", rough=0.02, Transmission_Weight=1)
    face = (math.pi / 2, 0, 0)

    def ring(name, inner, outer, deep, mat, y):
        r = min(0.04, deep / 4)
        lathe(name, [(inner, 0), (outer - r, 0), (outer, r), (outer, deep - r), (outer - r, deep), (inner, deep), (inner, 0)],
              mat, loc=(0, y, 0), rot=face)

    ring("back", 0, 1.9, 0.15, dark, 1.0)
    ring("shell", 1.75, 2.0, 1.2, gold, 0.85)
    ring("magnet", 0.3, 0.8, 0.4, dark, 0.8)
    ring("coil", 0.45, 0.6, 0.3, gold, 0.35)
    ring("basket", 1.1, 1.7, 0.12, navy, 0.1)
    lathe("cone", [(0.35, 0), (1.45, 0.35), (1.5, 0.4), (1.45, 0.42), (0.35, 0.07), (0.35, 0)], navy, loc=(0, 0.0, 0), rot=face)
    sphere("cap", 0.42, gold, loc=(0, -0.05, 0))
    ring("trim", 1.5, 1.98, 0.12, gold, -0.38)
    ring("window", 0, 1.85, 0.05, glass, -0.55)
    for i in range(8):
        a = math.tau * (i + 0.5) / 8
        sphere("stud", 0.07, dark, loc=(1.74 * math.cos(a), -0.5, 1.74 * math.sin(a)))


def load_parts():
    """Every mesh as (object, its middle), with its size baked in and turned to stand on its own."""
    if p["model"]:
        if not str(p["model"]).lower().endswith(".glb"):
            raise ValueError(f'"model" must be a .glb file, got {p["model"]!r}')
        bpy.ops.import_scene.gltf(filepath=shot.asset(p["model"]))
    else:
        demo_product()
    bpy.context.view_layer.update()
    everything = list(bpy.context.scene.objects)
    meshes = [(o, o.matrix_world.copy()) for o in everything if o.type == "MESH" and o.data.polygons]
    if not 2 <= len(meshes) <= 150:
        raise ValueError(f"the model has {len(meshes)} separate parts; this scene needs 2 to 150 (split or join them first)")
    found = []
    for o, world in meshes:
        o.animation_data_clear()
        o.data = o.data.copy()
        o.data.transform(world)
        if world.determinant() < 0:
            o.data.flip_normals()  # a mirrored part (a left earcup) would end up inside out
        o.parent, o.matrix_world = None, Matrix()
        found.append((o, *box_of(o)))
    for o in everything:
        if o.type != "MESH" or not o.data.polygons:
            bpy.data.objects.remove(o)  # the model's own cameras, lights, empties and stray points
    low = Vector(map(min, *(a for _, a, _ in found)))
    high = Vector(map(max, *(b for _, _, b in found)))
    size = SIZE / max(high.x - low.x, high.z - low.z, (high.y - low.y) / 2)
    out = []
    for o, a, b in found:
        middle = (a + b) / 2
        o.data.transform(Matrix.Scale(size, 4) @ Matrix.Translation(-middle))
        out.append((o, (middle - (low + high) / 2) * size, (b - a) * size))
    return out


def is_glass(o):
    shaders = [m.node_tree.nodes.get("Principled BSDF") for m in o.data.materials if m and m.node_tree]
    return bool(shaders) and all(b and b.inputs["Transmission Weight"].default_value > 0.5 for b in shaders)


def box_of(o):
    points = [v.co for v in o.data.vertices]
    return Vector(map(min, *points)), Vector(map(max, *points))


SIZE = 8.0  # the product's longest side; the rest of the scene is built around it
PAGE, END_Y, CAMERA_Y = 0.5, -5.5, -64.0
parts = load_parts()
toward = {"x": Vector((1, 0, 0)), "y": Vector((0, -1, 0)), "z": Vector((0, 0, 1))}[p["axis"]]

# --- where every part lies on the page; small ones are shown larger so they can be read
sizes = [s for *_, s in parts]
grow = [min(2.2, max(1.0, 0.13 * SIZE / max(s.x, s.z, 1e-3))) for s in sizes]
spots, page = plan.rows([(s.x * k, s.z * k) for s, k in zip(sizes, grow)], aspect * 0.95, 0.09 * SIZE)
page_view = max(page[0], page[1] * aspect) * 1.16  # how much of the page's width the camera shows

# --- the line, slanted towards the camera so every part is seen
depth = [abs(s.dot(toward)) for s in sizes]
layer = plan.layers([m.dot(toward) for _, m, _ in parts], depth)
count = max(layer) + 1
places, line_length = plan.line(layer, depth, min(2.6, 0.55 + 0.3 * count) * SIZE)
turns = plan.closing_order(places, p["axis"] == "x")
slant = Vector((0.80, -0.62, 0.20) if aspect > 1 else (0.35, -0.70, 0.62)).normalized()
in_line = toward.rotation_difference(slant)
line_y = PAGE - 0.3 - line_length / 2 * abs(slant.y) - 0.6 * SIZE  # the far end stays clear of the page
line_view = max((line_length * slant.x + 0.9 * SIZE) * 1.2, (line_length * slant.z + 1.1 * SIZE) * aspect * 1.2)

# --- the finished product, with room above and below for the words
tall = max(m.z + s.z / 2 for _, m, s in parts) - min(m.z - s.z / 2 for _, m, s in parts)
wide = max(m.x + s.x / 2 for _, m, s in parts) - min(m.x - s.x / 2 for _, m, s in parts)
deep = max(m.y + s.y / 2 for _, m, s in parts) - min(m.y - s.y / 2 for _, m, s in parts)
has_words = any(w.strip() for w in p["words"])
room = 0.60 if has_words else 0.78
end_view = max(tall / room * aspect, wide / 0.8)


def root(f):
    """The line as one body: slanted while apart, turning to face us while it closes."""
    t = plan.progress(f, length, (plan.CLOSE[0] - 0.02, plan.CLOSE[1]))
    settle = plan.progress(f, length, (plan.CLOSE[0], 1.15))
    front = Quaternion((0, 0, 1), math.radians(12 - 20 * settle))
    drift = Quaternion((0, 0, 1), 0.10 * (f / length - 0.45))
    return Matrix.LocRotScale(Vector((0, line_y + (END_Y - line_y) * t, 0)), (drift @ in_line).slerp(front, t), None)


def drop(f, land, home, spin, k):
    """From the viewer's side down onto the page."""
    e = 1 - ease_out((f / length - land + MOVE_IN) / MOVE_IN, 4)
    at = home + Vector((home.x * 0.35 * e, -26 * e, home.z * 0.35 * e))
    return Matrix.LocRotScale(at, Euler([a * e for a in spin]).to_quaternion(), Vector((k, k, k)))


MOVE_IN = plan.LAND[1] - plan.LAND[0]
farthest = max(math.hypot(*s) for s in spots) or 1


def travel(o, middle, size, spot, k, n):
    home = Vector((spot[0], PAGE - size.y * k / 2 - 0.02, spot[1]))
    land = plan.LAND[1] * (0.7 + 0.3 * math.hypot(*spot) / farthest) + rnd.uniform(0, 0.02)
    spin = [rnd.uniform(-1.1, 1.1) for _ in "xyz"]
    apart = middle + toward * (places[n] - middle.dot(toward))
    glide = (plan.GLIDE[0] + 0.05 * n / count, plan.GLIDE[1] + 0.05 * n / count)
    last = [None]

    def pose(f):
        u, v = plan.progress(f, length, glide), plan.progress(f, length, plan.close_span(turns[n], max(turns) + 1))
        a, qa, ka = drop(f, land, home, spin, k).decompose()
        b, qb, _ = (root(f) @ Matrix.Translation(apart.lerp(middle, v))).decompose()
        q = qa.slerp(qb if qa.dot(qb) >= 0 else -qb, u)
        last[0] = q.to_euler("XYZ", last[0]) if last[0] else q.to_euler("XYZ")  # never spins the long way round
        o.location = a.lerp(b, u) + Vector((0, -2.5 * math.sin(math.pi * u), 0))
        o.rotation_euler, o.scale = last[0].copy(), ka.lerp(Vector((1, 1, 1)), u)

    o.visible_shadow = not is_glass(o)  # without caustics, glass lying on the page would turn black
    o.rotation_mode = "XYZ"
    animate(o, pose, shot)
    return land - 0.47 * MOVE_IN  # the drop slows down: here 95% of it is done and the part looks landed


landings = [travel(o, m, s, spot, k, n) for (o, m, s), spot, k, n in zip(parts, spots, grow, layer)]


def write(text, share, z, order):
    """One line of words whose letters fall onto the page. `share` is its height as a share of the finished frame."""
    if not text.strip():
        return
    curve = bpy.data.curves.new("words", "FONT")
    curve.body, curve.align_x, curve.align_y = text, "CENTER", "CENTER"
    if p["font"]:
        curve.font = bpy.data.fonts.load(shot.asset(p["font"]))
    curve.extrude = 0.004
    flat = bpy.data.objects.new("words", curve)
    bpy.context.collection.objects.link(flat)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(flat.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(flat)
    if not mesh.vertices:
        raise ValueError(f'the font has no letters for {text!r}; set "font" to a .ttf or .otf that does')
    view = end_view * (PAGE - CAMERA_Y) / (END_Y - CAMERA_Y)  # the page is a little farther away than the product
    size = min(share * view / aspect, 0.78 * view / (max(v.co.x for v in mesh.vertices) * 2))
    whole = bmesh.new()
    whole.from_mesh(mesh)
    bmesh.ops.remove_doubles(whole, verts=whole.verts, dist=1e-5)
    left = dict.fromkeys(whole.verts)  # dicts keep their order, sets do not: a resumed render needs the same scatter
    while left:  # one connected shape is one letter (the dot of an i is its own)
        letter, todo = {}, [left.popitem()[0]]
        while todo:
            v = todo.pop()
            letter[v] = None
            for near in (e.other_vert(v) for e in v.link_edges):
                if near in left:
                    del left[near]
                    todo.append(near)
        middle = sum((v.co for v in letter), Vector()) / len(letter)
        bm = bmesh.new()
        copy = {v: bm.verts.new((v.co - middle) * size) for v in letter}
        for face in dict.fromkeys(face for v in letter for face in v.link_faces):
            bm.faces.new([copy[v] for v in face.verts])
        fall(kit_object("letter", bm, ink, (0, 0, 0), (0, 0, 0)), Vector((middle.x * size, PAGE - 0.03, z * view / aspect + middle.y * size)), order)
    whole.free()


def fall(o, home, order):
    start = plan.WORDS[0] + 0.03 * order + rnd.uniform(0, 0.03)
    span, spin = (start, min(plan.WORDS[1], start + 0.14)), [rnd.uniform(-2.2, 2.2) for _ in "xyz"]
    aside = Vector((rnd.uniform(-4, 4), -20, rnd.uniform(-2, 2)))

    def pose(f):
        t = plan.progress(f, length, span)
        o.location = home + aside * (1 - t)
        o.rotation_euler = (math.pi / 2 + spin[0] * (1 - t), spin[1] * (1 - t), spin[2] * (1 - t))
        o.scale = (min(1, t * 6),) * 3

    animate(o, pose, shot)


ink = material("ink", p["ink"], rough=0.8)
for number, line in enumerate(p["words"]):
    near = (tall / 2 / end_view + (0.12, 0.16)[number]) * aspect  # on a tall frame the words stay near the product
    write(line, (0.115, 0.045)[number], (min(0.375, near), -min(0.41, near))[number], number)

# --- the page, and big soft lights so metal has something to reflect
box("page", (400, 0.2, 400), material("page", p["background"], rough=1), bevel=0, loc=(0, PAGE + 0.1, 0))
area_light((-9, -20, 20), (0, 0, 0), 9000, 7)
area_light((20, -16, 7), (0, 0, 0), 3000, 5, "#FFF8F0")
area_light((-22, -14, 3), (0, 0, 0), 2600, 5, "#E8F0FF")
area_light((3, -50, 48), (0, 0, 0), 30000, 36)


def view(f):
    to_line = plan.progress(f, length, (0.20, plan.GLIDE[1] + 0.05))
    to_end = plan.progress(f, length, (plan.CLOSE[0], plan.CLOSE[1] + 0.05))
    shown = page_view + (line_view - page_view) * to_line
    apart = max(abs(at) * (1 - plan.progress(f, length, plan.close_span(t, max(turns) + 1))) for at, t in zip(places, turns))
    needed = 0  # every corner of the product and its line stays in the frame, also when a deep product turns
    for x, y, z in itertools.product((-0.5, 0.5), repeat=3):
        for side in (-apart, apart):
            at = root(f) @ (Vector((x * wide, y * deep, z * tall)) + toward * side)
            needed = max(needed, 2 * max(abs(at.x), abs(at.z) * aspect) * (-3 - CAMERA_Y) / (at.y - CAMERA_Y))
    return max(shown + (end_view - shown) * to_end, needed * 1.12 * to_line) * (1 - 0.03 * f / length)


cam = camera(shot, lambda f: ((0, CAMERA_Y, 5), (0, 0, 0), (0, -3, 0)), fstop=11)
cam.data.sensor_fit = "HORIZONTAL"
for f in range(shot.first - 1, shot.last + 2):
    shown = sum(view(f + n) for n in range(-8, 9)) / 17  # evened out, so the zoom has no corners
    cam.data.lens = cam.data.sensor_width * (-3 - CAMERA_Y) / shown
    cam.data.keyframe_insert("lens", frame=f)

shot.render()
moments = plan.cues(length, landings, max(turns) + 1, has_words)
(Path(shot.cfg["out"]) / "cues.json").write_text(json.dumps(moments, indent=2), "utf-8")
