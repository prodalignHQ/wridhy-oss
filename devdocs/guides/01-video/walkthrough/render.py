"""Composes the walkthrough: camera zoom and pan, pointer, click ripples,
captions, chapter cards and a progress bar over the recorded footage.

    python render.py out.mp4 <chapter-id>...
    python render.py --still 12.5 frame.png <chapter-id>...   # one frame, to check
"""

import bisect
import json
import math
import os
import shutil
import subprocess
import sys
from functools import lru_cache
from multiprocessing import Pool

from PIL import Image, ImageChops, ImageColor, ImageDraw, ImageFilter

FPS = 30
W, H = 1920, 1080
# Where the app sits on the canvas at 1x zoom
WX, WY, WW, WH = 112, 38, 1696, 954
RADIUS = 16
CAPTION_Y = 1036
XFADE = 0.45
INTRO, CARD, OUTRO = 4.2, 2.4, 5.0
# The video's own colours. The app's colours come from the recording itself.
with open("theme.json") as _f:
    THEME = json.load(_f)


def rgb(name):
    return ImageColor.getrgb(THEME[name])
# Footage plays this much faster than it was recorded
PACE = 1.2


def ease(t):
    t = min(1.0, max(0.0, t))
    return 4 * t * t * t if t < 0.5 else 1 - (-2 * t + 2) ** 3 / 2


def lerp(a, b, t):
    return a + (b - a) * t


# ── Static art ──────────────────────────────────────────────────────────────


def gradient(inner, outer, cx, cy):
    small = Image.new("RGB", (192, 108))
    px = small.load()
    for y in range(108):
        for x in range(192):
            d = min(1.0, math.hypot(x / 192 - cx, (y / 108 - cy) * 0.75) / 0.72)
            px[x, y] = tuple(int(lerp(a, b, d)) for a, b in zip(inner, outer))
    return small.resize((W, H), Image.BICUBIC)


@lru_cache(None)
def card_background():
    return gradient(*map(ImageColor.getrgb, THEME["card"]), 0.5, 0.36)


@lru_cache(None)
def stage():
    """The backdrop behind the app window, with the window's shadow."""
    back = gradient(*map(ImageColor.getrgb, THEME["stage"]), 0.5, 0.2)
    shadow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle((WX, WY + 18, WX + WW, WY + WH + 18), RADIUS, fill=150)
    shadow = shadow.filter(ImageFilter.GaussianBlur(28))
    back.paste((0, 0, 0), (0, 0), shadow)
    return back


@lru_cache(maxsize=64)
def image(path):
    return Image.open(path).convert("RGBA")


@lru_cache(maxsize=3)
def footage_frame(path):
    return Image.open(path).convert("RGB")


@lru_cache(maxsize=64)
def corner(r):
    big = Image.new("L", (r * 4, r * 4), 0)
    ImageDraw.Draw(big).pieslice((0, 0, r * 8, r * 8), 180, 270, fill=255)
    return big.resize((r, r), Image.LANCZOS)


def with_alpha(img, alpha):
    if alpha >= 0.999:
        return img
    out = img.copy()
    out.putalpha(img.getchannel("A").point(lambda v: int(v * alpha)))
    return out


def place(canvas, img, x, y, alpha=1.0):
    if alpha <= 0.004:
        return
    img = with_alpha(img, alpha)
    canvas.paste(img, (int(round(x)), int(round(y))), img)


# ── One chapter of footage ──────────────────────────────────────────────────


class Footage:
    def __init__(self, chapter_id, overlays):
        with open(f"timeline-{chapter_id}.json") as f:
            data = json.load(f)
        self.id = chapter_id
        self.overlays = overlays
        self.page_w, self.page_h = data["size"]
        events = data["events"]
        start = next(e["t"] for e in events if e["type"] == "start")
        end = next(e["t"] for e in events if e["type"] == "end")

        # Source time to video time: pieces at normal speed, faster, or left out
        marks = sorted((e for e in events if e["type"] in ("cut", "speed")), key=lambda e: e["t"])
        self.pieces = []  # (source_from, source_to, video_from, rate)
        src, out = start, 0.0
        for m in marks:
            a, b = max(m["t"], src), min(m["t1"], end)
            if b <= a:
                continue
            if a > src:
                self.pieces.append((src, a, out, 1.0))
                out += a - src
            if m["type"] == "speed":
                self.pieces.append((a, b, out, m["rate"]))
                out += (b - a) / m["rate"]
            src = b
        if end > src:
            self.pieces.append((src, end, out, 1.0))
            out += end - src
        self.pieces = [(a, b, o / PACE, rate * PACE) for a, b, o, rate in self.pieces]
        self.duration = out / PACE

        self.frames = data["frames"]
        self.times = [f["t"] for f in self.frames]

        def video(t):
            last = 0.0
            for a, b, o, rate in self.pieces:
                if t < a:
                    return last
                if t <= b:
                    return o + (t - a) / rate
                last = o + (b - a) / rate
            return last

        # Camera: each cue starts from wherever the camera is at that moment.
        # Interpolating the view's size (1/zoom), not the zoom, keeps moves steady.
        home = (self.page_w / 2, self.page_h / 2, 1.0)
        self.cam = []  # (start, duration, from, to)
        for e in events:
            if e["type"] != "cam":
                continue
            t = video(e["t"])
            self.cam.append((t, max(e["dur"], 1e-3), self.camera(t), (e["cx"], e["cy"], 1 / e["z"])))
        self.home = home

        self.moves = [(video(e["t"]), video(e["t1"]), e["from"], e["to"]) for e in events if e["type"] == "move"]
        self.move_starts = [m[0] for m in self.moves]
        self.clicks = [(video(e["t"]), e["x"], e["y"]) for e in events if e["type"] == "click"]
        self.captions = [(video(e["t"]), e["text"]) for e in events if e["type"] == "caption"]

    def camera(self, t):
        state = (self.page_w / 2, self.page_h / 2, 1.0)
        for start, dur, a, b in self.cam:
            if start > t:
                break
            k = ease((t - start) / dur)
            state = tuple(lerp(x, y, k) for x, y in zip(a, b))
        return state

    def source(self, t):
        for a, b, o, rate in self.pieces:
            if t < o + (b - a) / rate:
                return a + (t - o) * rate
        return self.pieces[-1][1]

    def pointer(self, t):
        i = bisect.bisect_right(self.move_starts, t) - 1
        if i < 0:
            return self.moves[0][2]
        t0, t1, a, b = self.moves[i]
        k = 1.0 if t >= t1 or t1 <= t0 else ease((t - t0) / (t1 - t0))
        return (lerp(a[0], b[0], k), lerp(a[1], b[1], k))

    def caption_layers(self, t):
        """(text, opacity, rise) for the caption coming in and the one going out."""
        i = bisect.bisect_right([c[0] for c in self.captions], t) - 1
        if i < 0:
            return []
        since = t - self.captions[i][0]
        text = self.captions[i][1]
        layers = []
        previous = self.captions[i - 1][1] if i > 0 else None
        if previous and previous != text and since < 0.18:
            layers.append((previous, 1 - since / 0.18, 0))
        if text:
            k = 1.0 if previous == text else ease((since - 0.1) / 0.32)
            layers.append((text, k, (1 - k) * 18))
        return layers

    def render(self, t, progress):
        t = min(t, self.duration - 1e-3)
        src = self.source(t)
        i = max(0, bisect.bisect_right(self.times, src) - 1)
        shot = footage_frame(self.frames[i]["file"])

        cx, cy, inv = self.camera(t)
        z = 1 / inv
        scale = WW / self.page_w
        vw, vh = W / z, H / z
        vx = min(max(WX + cx * scale - vw / 2, 0), W - vw)
        vy = min(max(WY + cy * scale - vh / 2, 0), H - vh)

        if z < 1.001:
            canvas = stage().copy()
        else:
            canvas = stage().resize((W, H), Image.BILINEAR, box=(vx, vy, vx + vw, vy + vh))

        # The app window: only the part the camera sees is resampled, at full detail
        left, top = (WX - vx) * z, (WY - vy) * z
        right, bottom = left + WW * z, top + WH * z
        ax0, ay0 = max(0, round(left)), max(0, round(top))
        ax1, ay1 = min(W, round(right)), min(H, round(bottom))
        per_px = shot.width / (WW * z)
        box = (
            max(0, (ax0 - left) * per_px),
            max(0, (ay0 - top) * per_px),
            min(shot.width, (ax1 - left) * per_px),
            min(shot.height, (ay1 - top) * per_px),
        )
        piece = shot.resize((ax1 - ax0, ay1 - ay0), Image.BICUBIC, box=box)
        mask = Image.new("L", piece.size, 255)
        r = round(RADIUS * z)
        for flip_x in (False, True):
            for flip_y in (False, True):
                x = round(right) - r - ax0 if flip_x else round(left) - ax0
                y = round(bottom) - r - ay0 if flip_y else round(top) - ay0
                if x + r <= 0 or y + r <= 0 or x >= piece.width or y >= piece.height:
                    continue
                c = corner(r)
                if flip_x:
                    c = c.transpose(Image.FLIP_LEFT_RIGHT)
                if flip_y:
                    c = c.transpose(Image.FLIP_TOP_BOTTOM)
                mask.paste(c, (x, y))
        canvas.paste(piece, (ax0, ay0), mask)

        def screen(px, py):
            return ((WX + px * scale - vx) * z, (WY + py * scale - vy) * z)

        grow = 1 + (z - 1) * 0.6
        for when, px, py in self.clicks:
            age = t - when
            if 0 <= age < 0.55:
                x, y = screen(px, py)
                radius = (8 + 30 * ease(age / 0.55)) * grow
                size = int(radius * 2 + 12)
                ring = Image.new("RGBA", (size * 3, size * 3), (0, 0, 0, 0))
                c = size * 1.5
                ImageDraw.Draw(ring).ellipse(
                    (c - radius * 3, c - radius * 3, c + radius * 3, c + radius * 3),
                    outline=(*rgb("ripple"), int(235 * (1 - age / 0.55))),
                    width=int(10 * grow),
                )
                ring = ring.resize((size, size), Image.LANCZOS)
                place(canvas, ring, x - size / 2, y - size / 2)

        x, y = screen(*self.pointer(t))
        side = round(30 * grow)
        pointer = image("overlays/cursor.png").resize((side, side), Image.LANCZOS)
        place(canvas, pointer, x - side * 4 / 24, y - side * 2 / 24)

        label = image(f"overlays/{self.overlays['labels'][self.id]}")
        place(canvas, label, 24, CAPTION_Y - label.height / 2, ease(t / 0.5))
        for text, alpha, rise in self.caption_layers(t):
            pill = image(f"overlays/{self.overlays['captions'][text]}")
            place(canvas, pill, (W - pill.width) / 2, CAPTION_Y - pill.height / 2 + rise, alpha)

        progress_bar(canvas, progress)
        return canvas


def progress_bar(canvas, progress):
    """One segment per chapter along the bottom edge."""
    done, sizes = progress
    draw = ImageDraw.Draw(canvas)
    total = sum(sizes)
    x = 0.0
    filled = done * W
    for n, size in enumerate(sizes):
        w = W * size / total
        a, b = x + (2 if n else 0), x + w - 2
        draw.rectangle((a, H - 5, b, H), fill=rgb("track"))
        if filled > a:
            draw.rectangle((a, H - 5, min(b, filled), H), fill=rgb("accent"))
        x += w


# ── The whole video ─────────────────────────────────────────────────────────


class Video:
    def __init__(self, ids):
        with open("overlays.json") as f:
            self.overlays = json.load(f)
        chapters = [Footage(i, self.overlays) for i in ids]
        self.sizes = [c.duration for c in chapters]
        self.segments = [("card", "intro", INTRO, None)]
        before = 0.0
        for c in chapters:
            self.segments.append(("card", c.id, CARD, None))
            self.segments.append(("footage", c, c.duration, before))
            before += c.duration
        self.segments.append(("card", "outro", OUTRO, None))
        self.starts = []
        t = 0.0
        for seg in self.segments:
            self.starts.append(t)
            t += seg[2]
        self.duration = t

    def segment(self, i, t):
        kind, what, duration, before = self.segments[i]
        if kind == "footage":
            done = (before + t) / sum(self.sizes)
            return what.render(t, (done, self.sizes))
        canvas = card_background().copy()
        for n, name in enumerate(self.overlays["cards"][what]):
            k = ease((t - 0.25 - n * 0.14) / 0.6)
            place(canvas, image(f"overlays/{name}"), 0, (1 - k) * 34, k)
        return canvas

    def frame(self, t):
        i = max(0, bisect.bisect_right(self.starts, t) - 1)
        local = t - self.starts[i]
        now = self.segment(i, local)
        if i > 0 and local < XFADE:
            before = self.segment(i - 1, self.segments[i - 1][2] - 1e-3)
            now = Image.blend(before, now, ease(local / XFADE))
        # Fade up from black at the very start, and down at the very end
        edge = min(t / 0.6, (self.duration - t) / 0.8, 1.0)
        if edge < 1:
            now = Image.blend(Image.new("RGB", (W, H)), now, max(0.0, edge))
        return now


video = None


def start_worker(ids):
    global video
    video = Video(ids)


def encode(job):
    index, first, last = job
    path = f"chunks/{index:04d}.mp4"
    ff = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
         "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p", "-threads", "2", path],
        stdin=subprocess.PIPE,
    )
    previous = data = None
    for n in range(first, last):
        frame = video.frame(n / FPS)
        # Most of the video is a still screen: reuse the bytes when nothing moved
        if previous is None or ImageChops.difference(frame, previous).getbbox():
            data = frame.tobytes()
            previous = frame
        ff.stdin.write(data)
    ff.stdin.close()
    if ff.wait():
        raise RuntimeError(f"ffmpeg failed on {path}")
    return path


def main():
    args = sys.argv[1:]
    if args[0] == "--still":
        at, out, ids = float(args[1]), args[2], args[3:]
        Video(ids).frame(at).save(out)
        return
    out, ids = args[0], args[1:]
    whole = Video(ids)
    frames = int(whole.duration * FPS)
    for i, seg in enumerate(whole.segments):
        name = seg[1] if seg[0] == "card" else seg[1].id
        print(f"{whole.starts[i]:7.1f}s  {seg[0]:7s} {name}")
    shutil.rmtree("chunks", ignore_errors=True)
    os.mkdir("chunks")
    step = 240
    jobs = [(i, a, min(a + step, frames)) for i, a in enumerate(range(0, frames, step))]
    with Pool(max(1, (os.cpu_count() or 4) - 1), initializer=start_worker, initargs=(ids,)) as pool:
        paths = pool.map(encode, jobs, chunksize=1)
    with open("chunks.txt", "w") as f:
        f.writelines(f"file '{p}'\n" for p in paths)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "chunks.txt", "-c", "copy", "-movflags", "+faststart", out],
        check=True,
    )
    print(f"{out}: {whole.duration:.0f}s, {os.path.getsize(out) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
