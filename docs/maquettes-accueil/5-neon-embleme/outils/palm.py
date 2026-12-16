"""Palmiers du modèle 5 : palmes en dents de scie et tronc à chevrons. Utilisé par emblem.py."""
import math
def bez(p0, p1, p2, t):
    a = (1-t)**2; b = 2*(1-t)*t; c = t*t
    return (a*p0[0]+b*p1[0]+c*p2[0], a*p0[1]+b*p1[1]+c*p2[1])
def dbez(p0, p1, p2, t):
    return (2*(1-t)*(p1[0]-p0[0]) + 2*t*(p2[0]-p1[0]), 2*(1-t)*(p1[1]-p0[1]) + 2*t*(p2[1]-p1[1]))
def frond(c, ang, L, droop, lift, wmax, teeth=11, swept=.55):
    th = math.radians(ang); d = (math.cos(th), math.sin(th))
    p0 = c; p2 = (c[0]+L*d[0], c[1]+L*d[1]+droop); p1 = (c[0]+.55*L*d[0], c[1]+.55*L*d[1]-lift)
    up, lo = [], []
    N = teeth*2
    for i in range(N+1):
        t = i/N
        x, y = bez(p0, p1, p2, t); tx, ty = dbez(p0, p1, p2, t); n = math.hypot(tx, ty) or 1; tx, ty = tx/n, ty/n
        nx, ny = -ty, tx
        if ny < 0: nx, ny = -nx, -ny          # normale côté « bas »
        env = math.sin(math.pi*min(1, t**.85))**.9
        w = wmax*env
        up.append((x-nx*w*.16, y-ny*w*.16))
        if i % 2 == 1:   # pointe de foliole, balayée vers la pointe de la palme
            lo.append((x+nx*w + tx*w*swept, y+ny*w + ty*w*swept))
        else:
            lo.append((x+nx*w*.22, y+ny*w*.22))
    pts = up + lo[::-1]
    return 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z'
def trunk(base, top, w0, w1, bend):
    # tronc légèrement courbé, rempli, avec écailles en chevrons
    p0, p2 = base, top; p1 = ((base[0]+top[0])/2 + bend, (base[1]+top[1])/2)
    L, R = [], []
    for i in range(21):
        t = i/20; x, y = bez(p0, p1, p2, t); tx, ty = dbez(p0, p1, p2, t); n = math.hypot(tx, ty); tx, ty = tx/n, ty/n
        w = w0 + (w1-w0)*t; nx, ny = -ty, tx
        L.append((x-nx*w/2, y-ny*w/2)); R.append((x+nx*w/2, y+ny*w/2))
    body = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in L + R[::-1]) + 'Z'
    chev = []
    k = 0; t = .06
    while t < .93:
        x, y = bez(p0, p1, p2, t); tx, ty = dbez(p0, p1, p2, t); n = math.hypot(tx, ty); tx, ty = tx/n, ty/n
        w = (w0 + (w1-w0)*t)*.42; nx, ny = -ty, tx
        chev.append(f'M{x-nx*w-tx*w*.7:.1f} {y-ny*w-ty*w*.7:.1f} L{x:.1f} {y:.1f} L{x+nx*w-tx*w*.7:.1f} {y+ny*w-ty*w*.7:.1f}')
        t += .075
    return body, ' '.join(chev)
def palm(cx=150, cy=118, H=300, scale=1.0):
    base = (cx-22, cy+H*.82); top = (cx, cy+6)
    body, chev = trunk(base, top, 26, 15, 26)
    back = [(-160, 92, 64, 12, 24), (-22, 92, 64, 12, 24), (-118, 70, 30, 30, 20), (-62, 70, 30, 30, 20)]
    front = [(-178, 118, 70, 6, 28), (-4, 118, 70, 6, 28), (-140, 104, 58, 26, 26), (-40, 104, 58, 26, 26), (-90, 62, 8, 34, 20), (160, 70, 40, 0, 20), (20, 70, 40, 0, 20)]
    out = []
    out.append(f'<path class="pt" d="{body}"/><path class="pc" d="{chev}"/>')
    for a, L, dr, lf, w in back: out.append(f'<path class="pb" d="{frond((cx, cy), a, L, dr, lf, w)}"/>')
    for a, L, dr, lf, w in front: out.append(f'<path class="pf" d="{frond((cx, cy), a, L, dr, lf, w)}"/>')
    out.append(f'<circle class="pn" cx="{cx}" cy="{cy+4}" r="9"/>')
    return '\n'.join(out)
if __name__ == '__main__':
    svg = palm()
    css = '.pt{fill:#D97F25}.pc{fill:none;stroke:#FFC98F;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}.pb{fill:#D97F25}.pf{fill:#EF963B}.pn{fill:#D97F25}'
    html = f'<!doctype html><html><body style="margin:0;display:flex;gap:10px;background:#fff"><style>{css}</style><svg viewBox="0 0 300 380" width="300" height="380">{svg}</svg><svg viewBox="0 0 300 380" width="300" height="380" style="background:#107291">{svg}</svg></body></html>'
    open('palm.html', 'w').write(html)
