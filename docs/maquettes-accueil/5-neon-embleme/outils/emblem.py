"""Motifs originaux inspirés de l'emblème de la Côte d'Ivoire (éléphant, soleil levant, palmiers, ruban),
dessinés pour Symo Print, dans ses couleurs. Génère les fichiers SVG et les morceaux de page du modèle 5."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from palm import frond, trunk
from seal import EL_SIL, EL_EAR, EL_FOLD, EL_WR, EL_EYE, EL_TUSK, rays

OUT = sys.argv[1]
PETROL, PETROL_D, ORANGE, ORANGE_D, ORANGE_L, BROWN = '#107291', '#0B5871', '#EF963B', '#D97F25', '#FFC98F', '#B5651A'

def elephant(cls):
    return (f'<g class="{cls}"><path class="el-body" d="{EL_SIL}"/>'
            f'<g class="el-cuts"><path stroke-width="4" d="{EL_EAR}"/><path stroke-width="3" d="{EL_FOLD}"/><path stroke-width="3.5" d="{EL_WR}"/></g>'
            f'<path class="el-eye" d="{EL_EYE}"/><path class="el-tusk" d="{EL_TUSK}"/></g>')

# 1. Soleil levant en trame d'imprimerie (moitié haute)
def sun_pts(R0=165, R1=345, s=11.5, rmax=4.6, nrays=26, fade=22):
    out = []
    f = lambda y: (lambda v: v*v*(3-2*v))(min(1, max(0, -y/fade)))
    i = 0
    while i*s <= R0:
        rho = i*s; n = max(1, round(2*math.pi*rho/s)) if rho else 1
        for k in range(n):
            a = math.pi + (k/n)*2*math.pi + (i % 2)*math.pi/n
            x, y = rho*math.cos(a), rho*math.sin(a)
            if y > 1: continue
            r = rmax*(1 - .42*(rho/R0)**1.6)*f(y)
            if r > .5: out.append((x, y, r))
        i += 1
    for k in range(nrays):
        a = math.pi + (k + .5)/nrays*2*math.pi
        if math.sin(a) > -.03: continue
        L = R1 if k % 2 == 0 else R0 + (R1-R0)*.56
        d = R0 + s*1.6
        while d <= L:
            x, y = d*math.cos(a), d*math.sin(a)
            r = rmax*.8*(1 - .78*(d-R0)/(R1-R0))*f(y)
            if r > .5: out.append((x, y, r))
            d += s*.92
    return out
pts = sun_pts(); R = 355
open(f'{OUT}/soleil.svg', 'w').write(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-R} {-R} {2*R} {R}" width="{2*R}" height="{R}" fill="{ORANGE}">'
    + ''.join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.2f}"/>' for x, y, r in pts) + '</svg>')

# 2. Palmiers (gauche et droite, en miroir)
def palm(cx=150, cy=96, H=330):
    body, chev = trunk((cx-30, cy+H), (cx, cy+8), 28, 15, 30)
    back = [(-168, 120, 74, 16, 20), (-12, 120, 74, 16, 20), (-128, 98, 34, 34, 18), (-52, 98, 34, 34, 18), (-90, 74, 12, 30, 15)]
    front = [(-182, 128, 96, 4, 22), (2, 128, 96, 4, 22), (-148, 120, 58, 24, 22), (-32, 120, 58, 24, 22),
             (-112, 96, 22, 34, 19), (-68, 96, 22, 34, 19), (150, 76, 62, 0, 16), (30, 76, 62, 0, 16)]
    o = [f'<path fill="{ORANGE_D}" d="{body}"/><path fill="none" stroke="{ORANGE_L}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="{chev}"/>']
    o += [f'<path fill="{ORANGE_D}" d="{frond((cx, cy), a, L, dr, lf, w, teeth=13, swept=.5)}"/>' for a, L, dr, lf, w in back]
    o += [f'<circle fill="{BROWN}" cx="{cx+dx}" cy="{cy+dy}" r="{r}"/>' for dx, dy, r in [(-9, 20, 6.5), (3, 23, 7), (13, 17, 6), (-3, 13, 6), (8, 30, 5.5), (-6, 30, 5)]]
    o += [f'<path fill="{ORANGE}" d="{frond((cx, cy), a, L, dr, lf, w, teeth=13, swept=.5)}"/>' for a, L, dr, lf, w in front]
    o.append(f'<circle fill="{ORANGE_D}" cx="{cx}" cy="{cy+3}" r="8"/>')
    return ''.join(o)
p = palm()
head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 440" width="300" height="440">'
open(f'{OUT}/palmier-g.svg', 'w').write(head + p + '</svg>')
open(f'{OUT}/palmier-d.svg', 'w').write(head + '<g transform="matrix(-1 0 0 1 300 0)">' + p + '</g></svg>')

# 3. Écusson : forme commune (découpe CSS en % et contour SVG 0..100)
def cubic(p0, p1, p2, p3, n):
    r = []
    for i in range(1, n+1):
        t = i/n; a=(1-t)**3; b=3*(1-t)**2*t; c=3*(1-t)*t*t; d=t**3
        r.append((a*p0[0]+b*p1[0]+c*p2[0]+d*p3[0], a*p0[1]+b*p1[1]+c*p2[1]+d*p3[1]))
    return r
poly = [(0, 3), (.8, .8), (3, 0), (97, 0), (99.2, .8), (100, 3), (100, 56)] + cubic((100, 56), (100, 77), (72, 86), (50, 100), 14) + cubic((50, 100), (28, 86), (0, 77), (0, 56), 14)
clip = 'polygon(' + ','.join(f'{x:.2f}% {y:.2f}%' for x, y in poly) + ')'
ecu_d = 'M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in poly) + 'Z'

# 4. Sceau (haut de page)
ring_r = 64.5; L = 2*math.pi*ring_r
sceau = (f'<svg class="sceau" viewBox="0 0 200 200" aria-hidden="true" focusable="false">'
         f'<path class="sc-rays" d="{rays()}"/><circle class="sc-ring" cx="100" cy="100" r="78"/>'
         f'<path id="sc-c" fill="none" d="M100 {100-ring_r} A{ring_r} {ring_r} 0 1 1 99.99 {100-ring_r} Z"/>'
         f'<text class="sc-txt"><textPath href="#sc-c" textLength="{L-6:.1f}" lengthAdjust="spacing">SYMO PRINT · ABIDJAN · CÔTE D’IVOIRE ·</textPath></text>'
         f'<circle class="sc-disc" cx="100" cy="100" r="53"/><circle class="sc-line" cx="100" cy="100" r="48.5"/>'
         f'<g transform="translate(57 54) scale(.36)">{elephant("el-art")}</g></svg>')

# 5. Ruban
ruban = (f'<svg class="ruban" viewBox="0 0 1000 170" aria-hidden="true" focusable="false">'
         f'<path fill="{ORANGE_D}" d="M190 50 L36 60 L74 90 L36 120 L190 112 Z M810 50 L964 60 L926 90 L964 120 L810 112 Z"/>'
         f'<path fill="{BROWN}" d="M150 92 L190 112 L190 80 Z M850 92 L810 112 L810 80 Z"/>'
         f'<path fill="{ORANGE}" d="M150 34 Q500 104 850 34 L850 92 Q500 162 150 92 Z"/>'
         f'<path id="rb-c" fill="none" d="M160 66 Q500 136 840 66"/>'
         f'<text class="rb-l"><textPath href="#rb-c" startOffset="50%" text-anchor="middle">ABOBO · ABIDJAN · CÔTE D’IVOIRE</textPath></text>'
         f'<text class="rb-s"><textPath href="#rb-c" startOffset="50%" text-anchor="middle">CÔTE D’IVOIRE</textPath></text></svg>')

crest = f'''<div class="crest">
      <img class="crest-sun" src="soleil.svg" alt="" width="{2*R}" height="{R}">
      <img class="crest-palm crest-palm-l" src="palmier-g.svg" alt="" width="300" height="440">
      <img class="crest-palm crest-palm-r" src="palmier-d.svg" alt="" width="300" height="440">
      <div class="ecu-wrap">
        <div class="ecu">
          <svg class="ecu-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="{ecu_d}"/></svg>
          <svg class="ecu-el" viewBox="0 0 240 240" aria-hidden="true" focusable="false">{elephant("el-art")}</svg>
          <h2 id="h-fin" class="statement">Parlons de votre prochain support.</h2>
        </div>
      </div>
      {ruban}
    </div>'''
open(f'{OUT}/_sceau.html', 'w').write(sceau)
open(f'{OUT}/_crest.html', 'w').write(crest)
open(f'{OUT}/_ecu-clip.txt', 'w').write(clip)
print('soleil', len(pts), 'points ; fichiers écrits dans', OUT)
