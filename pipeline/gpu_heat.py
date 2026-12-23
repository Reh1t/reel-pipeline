"""Keeps a long local render from overheating the GPU: rest when hot, stop when too hot.

Reads the temperature with nvidia-smi. On other GPUs there is no reading, so there is no guard.
Self-check: python pipeline/gpu_heat.py --check
"""

import subprocess
import sys
import time

PAUSE_AT, RESUME_AT, STOP_AT = 84, 74, 88  # °C


class TooHot(Exception):
    """The GPU reached STOP_AT."""


def gpu_temp():
    """Hottest NVIDIA GPU in °C, or None when it can't be read."""
    try:
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=temperature.gpu", "--format=csv,noheader"],
            capture_output=True, text=True, timeout=20, check=True,
        ).stdout
        return max(float(line) for line in out.split("\n") if line.strip())
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


def rest_if_hot(read=gpu_temp, sleep=time.sleep, log=print):
    """Call between frames. Returns once the GPU is cool enough; raises TooHot at STOP_AT."""
    temp = read()
    if temp is None or temp < PAUSE_AT:
        return
    log(f"  resting: GPU at {temp:.0f} °C, going on at {RESUME_AT} °C", flush=True)
    while temp is not None and temp > RESUME_AT:
        if temp >= STOP_AT:
            raise TooHot(f"{temp:.0f} °C")
        sleep(4)
        temp = read()


def check():
    def run(*temps):
        left, naps = list(temps), []
        rest_if_hot(lambda: left.pop(0), naps.append, lambda *a, **k: None)
        return len(naps), left

    assert run(60) == (0, [])
    assert run(None) == (0, [])
    assert run(85, 80, 74, 50) == (2, [50])  # rests until 74, then stops reading
    try:
        run(85, STOP_AT, 74)
    except TooHot:
        pass
    else:
        raise AssertionError("no stop when it heats up while resting")
    assert run(85, None) == (1, [])  # a lost reading must not hang the render
    try:
        run(STOP_AT)
    except TooHot:
        pass
    else:
        raise AssertionError("no stop at STOP_AT")
    print("gpu_heat: ok")


if __name__ == "__main__" and "--check" in sys.argv:
    check()
