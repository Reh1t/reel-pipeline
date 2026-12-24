"""The plan behind parts_assemble.py: where every part lies, how they line up, when they move. No Blender needed."""

import math

# Shares of the whole shot. Parts land, glide into a line, close from back to front, and the words land last.
LAND, GLIDE, CLOSE, WORDS = (0.02, 0.19), (0.25, 0.46), (0.53, 0.80), (0.68, 0.86)
MOVE = 0.11  # how long one part takes to close


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * t * (t * (6 * t - 15) + 10)


def progress(frame, length, span):
    """0 before the span, 1 after it."""
    return smooth((frame / length - span[0]) / (span[1] - span[0]))


def rows(sizes, aspect, gap):
    """Lay (width, height) parts out in centred rows, tallest first, as close to the frame's shape as possible.
    Returns their centres and the size of the whole page."""
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1])
    best = None
    for count in range(1, len(sizes) + 1):
        width = sum(w + gap for w, _ in sizes) / count
        shelves, used = [[]], 0
        for i in order:
            if shelves[-1] and used + sizes[i][0] / 2 > width:
                shelves.append([])
                used = 0
            shelves[-1].append(i)
            used += sizes[i][0] + gap
        page_w = max(sum(sizes[i][0] + gap for i in s) for s in shelves) - gap
        page_h = sum(sizes[s[0]][1] + gap for s in shelves) - gap
        needed = max(page_w, page_h * aspect)
        if best is None or needed < best[0]:
            best = needed, shelves, page_w, page_h
    _, shelves, page_w, page_h = best
    centres, top = [None] * len(sizes), page_h / 2
    for s in shelves:
        height = sizes[s[0]][1]
        x = -(sum(sizes[i][0] + gap for i in s) - gap) / 2
        for i in s:
            centres[i] = (x + sizes[i][0] / 2, top - height / 2)
            x += sizes[i][0] + gap
        top -= height + gap
    return centres, (page_w, page_h)


def layers(middles, depths):
    """Parts at the same depth (screws on one plate) travel together. Returns each part's layer, back to front."""
    same = 0.02 * (max(m + d / 2 for m, d in zip(middles, depths)) - min(m - d / 2 for m, d in zip(middles, depths)))
    found, last = [0] * len(middles), None
    layer = -1
    for i in sorted(range(len(middles)), key=lambda i: middles[i]):
        if last is None or middles[i] - last > same:
            layer += 1
            last = middles[i]
        found[i] = layer
    return found


def line(layer_of, depths, length):
    """The middle of every layer on a line of this length: thick layers get more room, the gaps are equal."""
    thick = [max(d for d, k in zip(depths, layer_of) if k == n) for n in range(max(layer_of) + 1)]
    gap = max(0.15 * length / len(thick), (length - sum(thick)) / max(1, len(thick) - 1))
    at, spots = 0.0, []
    for t in thick:
        spots.append(at + t / 2)
        at += t + gap
    total = at - gap
    return [s - total / 2 for s in spots], total


def closing_order(places, sideways):
    """Each layer's turn to close: back to front, or for a sideways product from the middle out, both sides at once."""
    if not sideways:
        return list(range(len(places)))
    steps = sorted({round(abs(s), 2) for s in places})
    return [steps.index(round(abs(s), 2)) for s in places]


def close_span(turn, count):
    start = CLOSE[0] + (CLOSE[1] - CLOSE[0] - MOVE) * turn / max(1, count - 1)
    return start, start + MOVE


def cues(length, landings, count, words=True):
    """The frames sound should hit; "words" only when the shot has words."""
    closed = sorted({round(length * close_span(n, count)[1]) for n in range(count)})
    found = {"landed": sorted({round(length * t) for t in landings}), "closed": closed, "whole": closed[-1]}
    return {**found, "words": round(length * WORDS[1])} if words else found


def check():
    for sizes in ([(1, 1)] * 2, [(4, 3), (1, 1), (0.2, 0.2), (2, 5)], [(0.3, 0.3)] * 40 + [(6, 6)] * 3, [(9, 1)] * 5):
        for aspect in (16 / 9, 9 / 16):
            at, (w, h) = rows(sizes, aspect, 0.4)
            for i, ((x, y), (a, b)) in enumerate(zip(at, sizes)):
                assert abs(x) + a / 2 <= w / 2 + 1e-6 and abs(y) + b / 2 <= h / 2 + 1e-6, "a part is off the page"
                for (x2, y2), (a2, b2) in list(zip(at, sizes))[:i]:
                    assert abs(x - x2) >= (a + a2) / 2 or abs(y - y2) >= (b + b2) / 2, "two parts overlap"
    assert layers([0, 5, 0.01, 2], [1, 1, 1, 1]) == [0, 2, 0, 1]
    spots, total = line([0, 1, 2], [1, 3, 1], 12)
    assert math.isclose(total, 12) and spots == sorted(spots) and math.isclose(spots[1], 0)
    assert closing_order([-4, -1, 1, 4], True) == [1, 0, 0, 1] and closing_order([-1, 0, 1], False) == [0, 1, 2]
    assert cues(240, [0.1, 0.1001], 2)["landed"] == [24]  # one sound a frame, however many parts
    many = cues(240, [0.1], 45)["closed"]
    assert many == sorted(set(many)) and many[-1] == 192
    assert "words" not in cues(240, [0.1], 2, words=False)
    for count in (1, 2, 9):
        c = cues(240, [0.1, 0.05], count)
        assert c["landed"] == [12, 24] and c["closed"] == sorted(c["closed"]) and c["whole"] <= 192 < c["words"]
    assert progress(0, 240, LAND) == 0 and progress(240, 240, CLOSE) == 1
    print("assemble plan ok")


if __name__ == "__main__":
    check()
