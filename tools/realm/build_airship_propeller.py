"""Build the 16-frame World Map strips. Requires Pillow and resvg-py.

The compact hull/balloon is vector art. The detailed hull/balloon uses the
original raster, composited under a vector propeller at its existing stern.
Only the propeller's angle differs between the exported frames.
"""
from argparse import ArgumentParser
from base64 import b64encode
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageChops
import resvg_py

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "assets" / "img" / "world-map"
COMPACT = (Path(__file__).with_name("airship-compact.svg")).read_text(encoding="utf-8")
with Image.open(ART / "airship.webp") as original:
    png = BytesIO()
    original.save(png, format="PNG")
    SOURCE_URI = "data:image/png;base64," + b64encode(png.getvalue()).decode()
SPECS = (("compact", 48), ("compact", 64), ("detail", 96), ("detail", 144))
FRAMES = 16

def rotor(i, scale):
    # Three copper-red blades, viewed in perspective from the side.
    return f"""<g transform="{scale}" stroke-linejoin="round" stroke-linecap="round">
      <g transform="matrix(.63 -.13 .12 1 0 0)">
        <g transform="rotate({i * 360 / FRAMES})">
          {''.join(f'''
          <g transform="rotate({a})">
            <path d="M4 1C14 -10 21 -25 28 -55Q31 -72 19 -77C6 -74 -2 -48 -6 -23L-7 -7Z"
              fill="#9e231e" stroke="#321116" stroke-width="5"/>
            <path d="M3 -9C5 -37 12 -61 22 -71Q29 -74 26 -60C16 -38 18 -28 3 -9Z"
              fill="#dc4c29"/>
            <path d="M2 -10C7 -33 9 -56 20 -70" fill="none" stroke="#f4ad55" stroke-width="3.5"/>
          </g>''' for a in (0, 120, 240))}
        </g>
      </g>
      <circle r="14" fill="#451720" stroke="#251219" stroke-width="5"/>
      <circle r="9" fill="#bd682a" stroke="#f3bf70" stroke-width="2.5"/>
      <path d="M-3-3 2-5" fill="none" stroke="#ffe29b" stroke-width="2.8"/>
    </g>"""

def markup(i, style):
    if style == "compact":
        return COMPACT.replace("<!-- PROPELLER -->", rotor(i, "translate(169 102) scale(.235 .235)"))
    # Cut the old fan away behind its hub without touching the deck, mast or stern shaft.
    return f"""<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="938" height="700" viewBox="0 0 938 700">
      <defs>
        <clipPath id="ship"><path d="M0 0H938V385L903 386L808 418L780 451L773 468L804 470L813 480L797 496L779 497L769 530L786 561L938 563V700H0Z"/></clipPath>
        <clipPath id="stern"><path d="M758 389H929V563H758V522L773 499V461L758 444Z"/></clipPath>
      </defs>
      <image width="938" height="700" xlink:href="{SOURCE_URI}" clip-path="url(#ship)"/>
      <g clip-path="url(#stern)">
        <path d="M767 477C780 469 789 469 811 478L810 494L774 491Z" fill="#82421d" stroke="#321816" stroke-width="5"/>
        <path d="M772 479 808 482" stroke="#db8d3c" stroke-width="3"/>
        {rotor(i, "translate(816 484) scale(1.17 .98)")}
      </g>
    </svg>"""

def draw(style, width, frame):
    raw = resvg_py.svg_to_bytes(svg_string=markup(frame, style))
    with Image.open(BytesIO(raw)) as png:
        im = png.convert("RGBA")
    ratio = im.height / im.width
    for step in (width * 2, width) if style == "detail" else (width,):
        im = im.resize((step, round(step * ratio)), Image.Resampling.LANCZOS)
    return im

def gif(frames, path):
    def matte(frame):
        bg = Image.new("RGBA", frame.size, "#282732")
        bg.alpha_composite(frame)
        return bg.convert("RGB")
    opaque = [matte(f) for f in frames]
    atlas = Image.new("RGB", (opaque[0].width * len(opaque), opaque[0].height))
    for i, frame in enumerate(opaque):
        atlas.paste(frame, (i * frame.width, 0))
    palette = atlas.quantize(colors=255)
    fs = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in opaque]
    fs[0].save(path, save_all=True, append_images=fs[1:], duration=70, loop=0, optimize=False, disposal=2)

parser = ArgumentParser()
parser.add_argument("--previews", type=Path)
args = parser.parse_args()
if args.previews:
    args.previews.mkdir(parents=True, exist_ok=True)
for style, width in SPECS:
    frames = [draw(style, width, i) for i in range(FRAMES)]
    atlas = Image.new("RGBA", (FRAMES * width, frames[0].height))
    for i, frame in enumerate(frames):
        atlas.paste(frame, (i * width, 0))
        diff = ImageChops.difference(frame, frames[0]).getbbox(alpha_only=False)
        if i:
            assert diff and diff[0] >= .73 * width and diff[1] >= .47 * frame.height, (width, i, diff)
    name = f"airship-{style}-{width}"
    path = ART / f"{name}-spin.webp"
    atlas.save(path, lossless=True, method=6)
    if args.previews:
        frames[0].save(args.previews / f"{name}-1x.png")
        frames[0].resize((width * 4, frames[0].height * 4), Image.Resampling.NEAREST).save(args.previews / f"{name}-4x.png")
        gif(frames, args.previews / f"{name}-propeller.gif")
    print(name, atlas.size, path.stat().st_size)
