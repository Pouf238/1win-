"""Refait 5-neon-embleme/src.html à partir de 4-neon-couleurs/src.html et des morceaux faits par emblem.py.
Usage, depuis docs/maquettes-accueil : python3 5-neon-embleme/outils/mk_src.py ."""
import sys
M = sys.argv[1]
s = open(f'{M}/4-neon-couleurs/src.html').read()
sceau = open(f'{M}/5-neon-embleme/_sceau.html').read()
crest = open(f'{M}/5-neon-embleme/_crest.html').read()
def rep(old, new, count=1):
    global s
    assert s.count(old) == count, (old, s.count(old))
    s = s.replace(old, new)
rep('<title>Symo Print : modèle 4, Néon Couleurs</title>', '<title>Symo Print : modèle 5, Néon Couleurs et Emblème</title>')
rep('<link rel="stylesheet" href="nc.css">', '<link rel="stylesheet" href="ne.css">')
rep('<script src="nc.js" defer></script>', '<script src="ne.js" defer></script>')
rep('<p class="model-tag">Modèle 4 : Néon Couleurs <span>', '<p class="model-tag">Modèle 5 : Néon Couleurs + Emblème <span>')
# sceau dans le haut de page
rep('''  </div>
</section>
<svg class="weave"''', f'''  </div>
  <div class="sceau-pos">{sceau}</div>
</section>
<svg class="weave"''')
# dernier appel : les armoiries de l'atelier
old_final = '''  <div class="final-glow" aria-hidden="true"></div>
  <div class="wrap final-in">
    <h2 id="h-fin" class="statement">Parlons de votre prochain support.</h2>
    <p class="lead">'''
rep(old_final, f'''  <div class="wrap final-in">
    {crest}
    <p class="lead">''')
open(f'{M}/5-neon-embleme/src.html', 'w').write(s)
print('src ok', len(s))
