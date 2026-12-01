"""Measure the visible city paint against the game's asymmetrical dome outline."""
import numpy as np


def city_dome_box(alpha, x, y, world_left, world_top, world_width):
    """Return [center x, center y, width, height] in world percent.

    Measure every occupied scanline of the final city overlay, not its empty
    canvas or its gameplay cells. Keep meaningful feathering (alpha >= 32).
    The extra margin gives the rim breathing room around walls and docks.
    Keep these ellipse radii in step with .wmPeaceDome in the game.
    """
    visible = alpha >= 32
    rows = np.flatnonzero(visible.any(axis=1))
    if not rows.size:
        raise ValueError('City overlay has no visible paint')
    row_mask = visible[rows]
    left = row_mask.argmax(axis=1)
    right = alpha.shape[1] - row_mask[:, ::-1].argmax(axis=1)
    margin = max(18, (right.max() - left.min()) * .016)
    min_y, max_y = rows[0] - margin, rows[-1] + 1 + margin
    min_x, max_x = left.min() - margin, right.max() + margin
    base_w, base_h = max_x - min_x, max_y - min_y
    # Bracket every pixel of the padded scanlines. The outline is convex, so
    # the left/right endpoints and the top/bottom corners cover the interiors.
    yy = np.r_[rows - margin, rows + 1 + margin]
    lo = np.tile(left - margin, 2)
    hi = np.tile(right + margin, 2)
    best = None
    for h in base_h * np.arange(1.03, 1.61, .02):
        slack = h - base_h
        for top in min_y - slack * np.linspace(.01, .99, 21):
            v = (yy - top) / h
            above = v < .68
            radius = np.where(above, .50, .46)
            dy = np.where(above, (.68 - v) / .68, (v - .68) / .32)
            inward = radius * (1 - np.sqrt(np.maximum(0, 1 - dy * dy)))
            # With fixed height, find the narrowest width whose admissible
            # horizontal center intervals intersect at every sampled row.
            w0, w1 = base_w, base_w * 2.5
            for _ in range(16):
                mid = (w0 + w1) / 2
                room = (.5 - inward) * mid
                if (hi - room).max() <= (lo + room).min():
                    w1 = mid
                else:
                    w0 = mid
            room = (.5 - inward) * w1
            lower, upper = (hi - room).max(), (lo + room).min()
            if lower <= upper and (best is None or w1 * h < best[0]):
                best = (w1 * h, (lower + upper) / 2, top + h / 2, w1, h)
    if best is None:
        raise ValueError('Could not fit city dome')
    _, cx, cy, w, h = best
    # Guard world-coordinate rounding at the final edge with a one-pixel pad.
    k = 100 / world_width
    return [round(v * k, 7) for v in (cx + x - world_left, cy + y + world_top, w + 2, h + 2)]
