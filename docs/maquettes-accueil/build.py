import re, sys, os
M = os.path.dirname(os.path.abspath(__file__))
logo = open(M + '/shared/img/logo.svg').read()
paths = re.findall(r'<path fill="([^"]+)"[^>]*d="([^"]+)"', logo)
symo = next(d for f, d in paths if f.upper() == '#107291'); prt = next(d for f, d in paths if f.upper() == '#EF963B')
sprite = open(M + '/shared/sprite.html').read()
for d in sys.argv[1:]:
    s = open(f'{M}/{d}/src.html').read()
    s = s.replace('{{SPRITE}}', sprite).replace('{{LOGO_SYMO}}', symo).replace('{{LOGO_PRINT}}', prt)
    left = re.findall(r'\{\{[A-Z_]+\}\}', s)
    open(f'{M}/{d}/index.html', 'w').write(s)
    print(d, 'ok', len(s), 'unreplaced:', left)
