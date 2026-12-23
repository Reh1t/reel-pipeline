"""One product on a coloured stage, with a slow push in. Works for any brand through --props:

    {"label": "label.png", "stage": "#F0503C", "accent": "#23B0A0", "plinth": "#F6D2B4", "shape": "can", "seconds": 3}

`label` sits next to the JSON file: a can wraps it once round (about 2:1, the middle faces us), a box shows it on
its front (about 2:3). Every key has a default, so the scene also renders without props.
"""

import math

from kit3d import *  # noqa: F403

shot = begin(exposure=-0.3, background=(0.3, 0.3, 0.3))  # grey surroundings, so metal has something to reflect
p = {"stage": "#F0503C", "accent": "#23B0A0", "plinth": "#F6D2B4", "shape": "can", "seconds": 3, **shot.props}
if p["shape"] not in ("can", "box"):
    raise ValueError(f'"shape" must be "can" or "box", got {p["shape"]!r}')
label = {"image": shot.asset(p["label"])} if p.get("label") else {"color": p["stage"]}

stage, plinth = material("stage", p["stage"], rough=0.6), material("plinth", p["plinth"], rough=0.55)
box("floor", (60, 40, 0.2), stage, loc=(0, 0, -0.1))
box("wall", (60, 0.2, 40), stage, loc=(0, 3.2, 10))
lathe("sun", [(0, 0), (2.3, 0), (2.3, 0.12), (0, 0.12)], material("accent", p["accent"], rough=0.6),
      loc=(0, 3.05, 2.5), rot=(math.pi / 2, 0, 0))
lathe("step", [(0, 0), (2.4, 0), (2.4, 0.25), (0, 0.25)], plinth)
lathe("plinth", [(0, 0.25), (1.3, 0.25), (1.3, 0.55), (0, 0.55)], plinth)
for x, y, r in ((-2.9, 0.4, 0.55), (3.0, 0.9, 0.75), (2.2, -1.3, 0.32)):
    sphere("ball", r, material("ball", p["accent"] if r < 0.4 else p["stage"], rough=0.35), loc=(x, y, r))

printed = material("label", rough=0.3, Coat_Weight=0.6, **label)
if p["shape"] == "can":
    metal = material("metal", "#D8D8DA", metal=1, rough=0.22)
    hero = lathe("can", [(0.76, 0.12), (0.76, 2.55)], printed)
    for part in ([(0, 0.05), (0.52, 0), (0.6, 0), (0.76, 0.12)],
                 [(0.76, 2.55), (0.62, 2.8), (0.62, 2.84), (0.65, 2.87), (0.62, 2.9), (0.57, 2.82), (0, 2.82)]):
        lathe("metal", part, metal).parent = hero
    front = math.pi / 2  # the middle of the label starts at -X; turn it to face the camera
    hero.location.z = 0.55
else:
    hero = box("box", (1.8, 0.9, 2.7), material("carton", p["plinth"], rough=0.5), loc=(0, 0, 0.55 + 1.35))
    card("front", 1.7, 2.6, printed, loc=(0, -0.456, 0)).parent = hero
    front = 0

area_light((-4.5, -5, 6.5), (0, 0, 1.5), 900, 1.2, "#FFF1E0")  # sun
area_light((5, -4, 3), (0, 0, 1.8), 220, 3)  # fill, and the long highlight on the can
area_light((0, 1.8, 6), (0, 0, 1.5), 160, 2)  # rim

if not isinstance(p["seconds"], (int, float)) or p["seconds"] <= 0:
    raise ValueError(f'"seconds" must be a number above 0, got {p["seconds"]!r}')
length = p["seconds"] * shot.fps
animate(hero, lambda f: setattr(hero, "rotation_euler", (0, 0, front - 1.4 * (1 - ease_out(f / length)) + 0.05)), shot)
camera(shot, lambda f: (mix((0, -13.5, 2.2), (0.5, -10.6, 2.0), ease_out(f / length)), (0, 0, 1.85), (0, -0.75, 2)))
shot.render()
