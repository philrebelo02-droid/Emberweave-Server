import sys, json
from PIL import Image, ImageOps, ImageDraw
ART=sys.argv[1]; A=json.load(open('analysis.json'))
B=128; k=B/100
def tint(im,rgb):
    g=ImageOps.grayscale(im.convert('RGB')); c=ImageOps.colorize(g,(0,0,0),rgb); c.putalpha(im.convert('RGBA').split()[-1]); return c
cloth=Image.open(f'{ART}/field/cloth.webp').convert('RGBA')
def comp(sh,em,which):
    c=Image.new('RGBA',(B,B),(0,0,0,0))
    f=tint(cloth,(150,40,40)); m=Image.open(f'{ART}/field/mask-{sh:02}.webp').convert('RGBA').split()[-1]
    f.putalpha(m); c.alpha_composite(f)
    x,y,w,h=A['res'][f'{sh}-{em}'][which]
    ch=tint(Image.open(f'{ART}/charges/{em:02}.webp'),(255,240,200)).resize((max(1,round(w*k)),max(1,round(h*k))),Image.LANCZOS)
    c.alpha_composite(ch,(round(x*k),round(y*k)))
    c.alpha_composite(tint(Image.open(f'{ART}/frames/{sh:02}.webp'),(240,207,120)))
    return c
ems=[int(e) for e in sys.argv[2].split(',')]; which=sys.argv[3]
S=Image.new('RGBA',(20*B,len(ems)*B),(30,28,26,255))
for r,em in enumerate(ems):
    for sh in range(20): S.alpha_composite(comp(sh,em,which),(sh*B,r*B))
S.convert('RGB').save(sys.argv[4])
