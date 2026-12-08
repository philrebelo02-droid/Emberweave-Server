"""Re-grid the live realm data to a new column count WITHOUT rebuilding the map art.

v1510 (Phil 8 Dec 2026: "the tiles need more space" / "Right now our tiles are way too close together"): the grid goes from 800 to
600 columns (each square 4/3 wider). A full build_realm.py run re-measures everything from the source art and once lost cities
(v1269 -> v1293 restore), so this tool only converts the data that is already live:
  world-realm.js            META (cols, rows, gridTop, realmTop/Height, oldSquareCells, cellPx of every level, labels, tree, oases,
                            islets, cities' cells) + the land/zone RLE
  server/world-terrain-blocked.json   = the new module's blockedKeys()
  server/world-oasis-layout.json      = META.oases
Every world-percent position stays where it is (positions are never migrated). The art tiles, cover, tree frames and domeBox
(world %) are untouched.

Rules, per new square (its area mapped onto the old squares):
  land       when >= 50 % of its area is old land; its zone = the land zone holding most of that area
  city/oasis when >= 20 % of its area is that site (the build blocked the city edges generously too)
  tree-art   when >= 20 % of its area is old tree-art cells
Usage: python -I tools/realm/regrid_realm.py --cols 600 [--repo .]
"""
import argparse, json, math, os, re, subprocess, sys

ap = argparse.ArgumentParser()
ap.add_argument('--cols', type=int, required=True)
ap.add_argument('--repo', default='.')
a = ap.parse_args()
R = a.repo
wr = os.path.join(R, 'world-realm.js')
js = open(wr, encoding='utf-8').read()
mm = re.search(r'const META=(\{.*?\});\n', js, re.S)
rm = re.search(r'const RLE=(\[.*?\]);\n', js, re.S)
M = json.loads(mm.group(1)); RLE = json.loads(rm.group(1))
OC, OR = M['cols'], M['rows']
NC = a.cols
if NC % 2 or NC < 220: sys.exit('--cols must be even and >= 220')
k = OC / NC                          # old squares per new square side (4/3 at 800 -> 600)
s = NC / OC                          # new squares per old square
# ---- rows: the realm art's own height in new squares, rows centred on it (as build_realm.py does)
h_new = M['realmHeight'] * s
realm_top_new = M['realmTop'] * s
NR = int(math.ceil(h_new - 1e-6))
grid_top_new = realm_top_new - (NR - h_new) / 2
OY0, NY0 = M['gridTop'], grid_top_new          # in their own squares from the world top
def old_to_new_y(oy): return (OY0 + oy) * s - NY0   # an old cell-unit row coordinate -> new cell units
def old_to_new_x(ox): return ox * s
# ---- decode the old zone grid
old = [[None] * OC for _ in range(OR)]
for y, row in enumerate(RLE):
    x = 0
    for ch, n in re.findall(r'([.A-Za-z])(\d*)', row):
        n = int(n) if n else 1
        for i in range(n): old[y][x + i] = ch
        x += n
    assert x == OC, (y, x)
def overlaps(nx, ny):
    """(old cell x, old cell y, area fraction of the new square) for the old squares under new square (nx, ny)"""
    x0, x1 = nx * k, (nx + 1) * k
    y0, y1 = (ny + NY0) * k - OY0, (ny + 1 + NY0) * k - OY0
    out = []
    for oy in range(max(0, int(math.floor(y0))), min(OR, int(math.ceil(y1)))):
        fy = min(y1, oy + 1) - max(y0, oy)
        if fy <= 0: continue
        for ox in range(max(0, int(math.floor(x0))), min(OC, int(math.ceil(x1)))):
            fx = min(x1, ox + 1) - max(x0, ox)
            if fx > 0: out.append((ox, oy, fx * fy / (k * k)))
    return out
OV = [[overlaps(x, y) for x in range(NC)] for y in range(NR)]
# ---- land / zones
new = [['.'] * NC for _ in range(NR)]
for y in range(NR):
    for x in range(NC):
        acc = {}
        for ox, oy, f in OV[y][x]:
            c = old[oy][ox]
            if c != '.': acc[c] = acc.get(c, 0) + f
        if sum(acc.values()) >= 0.5 - 1e-9:
            new[y][x] = max(acc, key=acc.get)
def rle(row):
    out, i = [], 0
    while i < len(row):
        j = i
        while j < len(row) and row[j] == row[i]: j += 1
        out.append(row[i] + (str(j - i) if j - i > 1 else '')); i = j
    return ''.join(out)
def regrid_cells(cells, thr=0.2):
    S = {(c[0], c[1]) for c in cells}
    if not S: return []
    xs = [c[0] for c in S]; ys = [c[1] for c in S]
    nx0, nx1 = int(old_to_new_x(min(xs))) - 1, int(old_to_new_x(max(xs) + 1)) + 1
    ny0, ny1 = int(old_to_new_y(min(ys))) - 1, int(old_to_new_y(max(ys) + 1)) + 1
    out = []
    for y in range(max(0, ny0), min(NR, ny1 + 1)):
        for x in range(max(0, nx0), min(NC, nx1 + 1)):
            if sum(f for ox, oy, f in OV[y][x] if (ox, oy) in S) >= thr - 1e-9: out.append([x, y])
    return out
N = dict(M)
N['cols'], N['rows'] = NC, NR
N['gridTop'] = round(grid_top_new, 6)
N['realmTop'] = round(realm_top_new, 4); N['realmHeight'] = round(h_new, 4)
N['oldSquareCells'] = round(NC / 220, 6)
N['levels'] = [dict(L, cellPx=L['cellPx'] * k) for L in M['levels']]
if M.get('detail'): N['detail'] = dict(M['detail'], cellPx=M['detail']['cellPx'] * k)
N['labels'] = {kk: [int(round(old_to_new_x(v[0] + .5) - .5)), int(round(old_to_new_y(v[1] + .5) - .5))] for kk, v in M['labels'].items()}
# the tree: its trunk stays where it is in the world (cx, cy are a grid CORNER), rounded to the nearest new corner; the core keeps
# its world size (4 x 4 squares of the 220 grid: even, centred on the corner)
T = dict(M['tree'])
# (as the build: the nearest corner to the middle of the four ponds, measured on the re-gridded ponds below)
_po = [(old_to_new_x(o['cx']), old_to_new_y(o['cy'])) for o in M['oases']]
tcx, tcy = int(round(sum(p[0] for p in _po) / len(_po))), int(round(sum(p[1] for p in _po) / len(_po)))
core = int(round(T['coreCells'] * s / 2)) * 2
T.update(cx=tcx, cy=tcy, artCx=round(old_to_new_x(T['artCx']), 4), artCy=round(old_to_new_y(T['artCy']), 4), coreCells=core,
         core=[tcx - core // 2, tcy - core // 2, tcx + core // 2 - 1, tcy + core // 2 - 1], sideCells=round(T['sideCells'] * s, 4),
         cells=regrid_cells(T['cells']))
N['tree'] = T
def regrid_site(o):
    o = dict(o); cells = regrid_cells(o['cells']); o['cells'] = cells
    if 'cx' in o: o['cx'] = round(old_to_new_x(o['cx']), 3); o['cy'] = round(old_to_new_y(o['cy']), 3)
    if 'x' in o and cells:
        xs = [c[0] for c in cells]; ys = [c[1] for c in cells]
        o.update(x=min(xs), y=min(ys), w=max(xs) - min(xs) + 1, h=max(ys) - min(ys) + 1)
    return o
N['cities'] = [regrid_site(c) for c in M['cities']]
N['oases'] = [regrid_site(o) for o in M['oases']]
# islets: same ids / zones / rewards. Every wild land component of the new grid joins the old islet of its zone whose (mapped)
# centre is nearest; an islet's cells / centre / box come from its components. A speck too small for the bigger squares is sea now
# and its islet is dropped.
WILD = {'n': 'wildN', 's': 'wildS', 'e': 'wildE', 'w': 'wildW'}
seen = [[False] * NC for _ in range(NR)]
comps = []
for y in range(NR):
    for x in range(NC):
        c = new[y][x]
        if c in WILD and not seen[y][x]:
            st, cells = [(x, y)], []; seen[y][x] = True
            while st:
                a_, b_ = st.pop(); cells.append((a_, b_))
                for u, v in ((a_ + 1, b_), (a_ - 1, b_), (a_, b_ + 1), (a_, b_ - 1)):
                    if 0 <= u < NC and 0 <= v < NR and not seen[v][u] and new[v][u] == c: seen[v][u] = True; st.append((u, v))
            comps.append((WILD[c], cells))
olds = [dict(o, _cx=old_to_new_x(o['cx']), _cy=old_to_new_y(o['cy']), _c=[]) for o in M['islets']]
for zone, cells in comps:
    mx = sum(c[0] + .5 for c in cells) / len(cells); my = sum(c[1] + .5 for c in cells) / len(cells)
    cand = [o for o in olds if o['zone'] == zone] or olds
    best = min(cand, key=lambda o: (o['_cx'] - mx) ** 2 + (o['_cy'] - my) ** 2); best['_c'].extend(cells)
isl = []
for o in olds:
    cs = o.pop('_c'); o.pop('_cx'); o.pop('_cy')
    if not cs: continue
    xs = [c[0] for c in cs]; ys = [c[1] for c in cs]
    o.update(cells=len(cs), cx=round(sum(c[0] + .5 for c in cs) / len(cs), 2), cy=round(sum(c[1] + .5 for c in cs) / len(cs), 2),
             box=[min(xs), min(ys), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1])
    isl.append(o)
print('islets %d -> %d' % (len(M['islets']), len(isl)))
N['islets'] = isl
N['regrid'] = {'from': [OC, OR], 'to': [NC, NR], 'tool': 'tools/realm/regrid_realm.py', 'why': 'Phil 8 Dec 2026: tiles need more space'}
meta_js = json.dumps(N, separators=(',', ':'))
rle_js = json.dumps([rle(r) for r in new], separators=(',', ':'))
js2 = js[:mm.start(1)] + meta_js + js[mm.end(1):]
rm2 = re.search(r'const RLE=(\[.*?\]);\n', js2, re.S)
js2 = js2[:rm2.start(1)] + rle_js + js2[rm2.end(1):]
open(wr, 'w', encoding='utf-8', newline='\n').write(js2)
json.dump(N['oases'], open(os.path.join(R, 'server', 'world-oasis-layout.json'), 'w'), separators=(',', ':'))
tb = os.path.join(R, 'server', 'world-terrain-blocked.json')
T0 = json.load(open(tb))
keys = json.loads(subprocess.check_output(['node', '-e', "process.stdout.write(JSON.stringify(require(process.argv[1]).blockedKeys()))", os.path.abspath(wr)]))
T0['about'] = re.sub(r'on the \d+x\d+ \(cols x rows\) grid', 'on the %dx%d (cols x rows) grid' % (NC, NR), T0['about'])
T0['cells'] = keys; T0['count'] = len(keys)
json.dump(T0, open(tb, 'w'), indent=0)
cnt = {}
for r in new:
    for c in r: cnt[c] = cnt.get(c, 0) + 1
print('grid %dx%d -> %dx%d, gridTop %.3f, tree %d,%d core %d, cities %s, oases %s, blocked %d, zones %s' % (
    OC, OR, NC, NR, grid_top_new, tcx, tcy, core, [len(c['cells']) for c in N['cities']], [len(o['cells']) for o in N['oases']], len(keys), cnt))
