"""Tracés de l'éléphant et rayons de soleil du sceau du modèle 5. Utilisé par emblem.py."""
import math
EL_SIL = "M116 36 C92 30 70 44 64 70 C61 84 64 94 62 108 C59 128 54 146 53 164 C52 186 60 204 78 208 C94 212 110 204 113 188 C115 178 106 173 100 179 C96 184 94 192 86 192 C76 192 72 182 73 170 C74 156 80 146 90 138 C96 141 103 142 110 141 C119 140 127 143 135 151 C139 167 143 184 149 199 C168 188 200 162 212 128 C222 100 220 60 196 40 C186 32 178 30 171 29 C151 26 131 27 116 36 Z"
EL_EAR = "M122 40 C131 62 133 92 131 116 C130 132 131 143 135 151"
EL_FOLD = "M142 42 C176 38 200 60 202 90 C203 116 190 140 172 158"
EL_WR = "M62 112 Q71 116 80 113 M59 125 Q69 129 80 126 M57 138 Q66 141 76 139"
EL_EYE = "M86 80 Q93 73 100 80 Q93 85 86 80 Z"
EL_TUSK = "M112 141 C106 166 86 186 50 188 C44 188 42 184 46 182 C72 176 88 160 96 139 Z"
def elephant(cut='var(--el-cut)', fold=True, wr=True, cls='el-art'):
    s = f'<g class="{cls}"><path class="el-body" d="{EL_SIL}"/>'
    s += f'<g class="el-cuts" fill="none" stroke-linecap="round"><path stroke-width="4" d="{EL_EAR}"/>'
    if fold: s += f'<path stroke-width="3" d="{EL_FOLD}"/>'
    if wr: s += f'<path stroke-width="3.5" d="{EL_WR}"/>'
    s += f'</g><path class="el-eye" d="{EL_EYE}"/><path class="el-tusk" d="{EL_TUSK}"/></g>'
    return s
def rays(cx=100, cy=100, n=28, r0=79, r1=98, r1s=90, half=4.2):
    out = []
    for k in range(n):
        a = 2*math.pi*k/n - math.pi/2; R = r1 if k % 2 == 0 else r1s
        h = math.radians(half) * (1 if k % 2 == 0 else .8)
        p = [(cx + r0*math.cos(a-h*2.2), cy + r0*math.sin(a-h*2.2)), (cx + R*math.cos(a), cy + R*math.sin(a)), (cx + r0*math.cos(a+h*2.2), cy + r0*math.sin(a+h*2.2))]
        out.append('M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in p) + 'Z')
    return ' '.join(out)
def seal():
    ring_r = 64.5
    # cercle pour le texte : départ en haut, sens horaire
    circ = f'M100 {100-ring_r} A{ring_r} {ring_r} 0 1 1 {100-0.01:.2f} {100-ring_r} Z'
    L = 2*math.pi*ring_r
    el = elephant(cls='el-art')
    return f'''<svg class="sceau" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
<path class="sc-rays" d="{rays()}"/>
<circle class="sc-ring" cx="100" cy="100" r="78"/>
<path id="sc-c" fill="none" d="{circ}"/>
<text class="sc-txt"><textPath href="#sc-c" textLength="{L-6:.1f}" lengthAdjust="spacing">SYMO PRINT · ABIDJAN · CÔTE D’IVOIRE ·</textPath></text>
<circle class="sc-disc" cx="100" cy="100" r="53"/>
<circle class="sc-line" cx="100" cy="100" r="48.5"/>
<g transform="translate(57 54) scale(.36)">{el}</g>
</svg>'''
if __name__ == '__main__':
    css = '''@font-face{font-family:Unbounded;src:url(../modeles/shared/fonts/unbounded.woff2) format("woff2");font-weight:200 900}
    body{margin:0;display:flex;gap:30px;align-items:center;padding:30px;background:#0B5871}
    .sceau{width:220px;height:220px;--el-cut:#107291}
    .sc-rays{fill:#EF963B}.sc-ring{fill:#fff}.sc-disc{fill:#107291}.sc-line{fill:none;stroke:#FFC98F;stroke-width:1.2}
    .sc-txt{font:600 11.6px Unbounded;fill:#107291;letter-spacing:.5px}
    .el-body{fill:#fff}.el-cuts{stroke:var(--el-cut)}.el-eye{fill:var(--el-cut)}.el-tusk{fill:#FFC98F;stroke:var(--el-cut);stroke-width:3.5;stroke-linejoin:round}
    .s2{width:120px;height:120px}'''
    s = seal()
    open('seal.html', 'w').write(f'<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body>{s}{s.replace("class=\"sceau\"", "class=\"sceau s2\"").replace("sc-c", "sc-c2")}</body></html>')
