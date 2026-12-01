"""Build the World Map display sprites from the unmodified airship master."""
from pathlib import Path

from PIL import Image, ImageFilter

ART = Path(__file__).resolve().parents[2] / "assets" / "img" / "world-map"
WIDTHS = (48, 96, 144)

with Image.open(ART / "airship.webp") as master:
    source = master.convert("RGBA")
    for width in WIDTHS:
        resized = source
        for step in (width * 4, width * 2, width):
            resized = resized.resize(
                (step, round(source.height * step / source.width)),
                Image.Resampling.LANCZOS,
            )
        alpha = resized.getchannel("A")
        rgb = resized.convert("RGB")
        sharper = rgb.filter(ImageFilter.UnsharpMask(radius=0.65, percent=48, threshold=2))
        # Sharpen the opaque art only. Keep the antialiased silhouette and edge colors intact.
        weight = alpha.point(lambda a: max(0, min(255, (a - 180) * 255 // 75)))
        result = Image.composite(sharper, rgb, weight)
        result.putalpha(alpha)
        result.save(ART / f"airship-{width}.webp", lossless=True, method=6)
