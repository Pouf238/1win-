#!/usr/bin/env python3
"""Liste les avis encore ouverts du portail des marchés publics ivoiriens.

Usage : python3 .claude/scripts/marches_publics.py [--tous]
Sans option : avis pertinents, puis avis « à vérifier ». --tous : tous les avis ouverts.
Depuis 2026, le portail ne publie souvent qu'une catégorie vague (« Fourniture de bureaux ») :
le contenu réel de ces avis se lit sur SIGOMAP, avec un compte.
"""
import datetime
import html
import re
import subprocess
import sys

URL = "https://www.marchespublics.ci/appel_offre"
MOTS = re.compile(
    r"imprim[ée]|impression|s[ée]rigraph|broderie|banderole|kak[ée]mono|b[âa]che|enseigne|"
    r"signal[ée]tique|panneau|gadget|publicit|visibilit|t-?shirt|tee-?shirt|\bpolos?\b|"
    r"casquette|textile|habillement|\btenues?\b|uniforme|reprograph|offset|"
    r"support.{0,20}communication|affich|calendrier|agenda|flyer|d[ée]pliant|brochure|papeterie",
    re.I,
)
VAGUE = re.compile(r"fournitures? de bureau|^prestation de services courants$", re.I)


def texte(fragment):
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", fragment))).strip()


def avis_ouverts(page, jour):
    total, ouverts = 0, []
    for ligne in re.findall(r"<tr.*?</tr>", page, re.S):
        c = [texte(x) for x in re.findall(r"<td.*?</td>", ligne, re.S)]
        if len(c) < 6:
            continue
        try:
            limite = datetime.datetime.strptime(c[5], "%d-%m-%Y").date()
        except ValueError:
            continue
        total += 1
        if limite >= jour:
            ouverts.append((limite, c))
    return total, sorted(ouverts, key=lambda a: a[0])


def main():
    r = subprocess.run(["curl", "-sSfL", "-m", "90", URL], capture_output=True)
    if r.returncode:
        sys.exit("Portail inaccessible : " + r.stderr.decode(errors="replace"))
    jour = datetime.date.today()
    total, ouverts = avis_ouverts(r.stdout.decode("utf-8", "replace"), jour)
    if not total:
        sys.exit("Aucun avis lu : la page a sans doute changé, corriger ce script.")
    print(f"{jour} : {total} avis lus, {len(ouverts)} ouverts")
    if "--tous" in sys.argv:
        afficher("Tous les avis ouverts", ouverts, jour)
        return
    pertinents = [a for a in ouverts if MOTS.search(a[1][2])]
    vagues = [a for a in ouverts if a not in pertinents and VAGUE.search(a[1][2])]
    afficher("Pertinents", pertinents, jour)
    afficher("À vérifier sur SIGOMAP (intitulé trop vague)", vagues, jour)


def afficher(titre, avis, jour):
    print(f"\n{titre} : {len(avis)}")
    for limite, c in avis:
        print(f"- limite {limite} ({(limite - jour).days} j) | {c[0]} | {c[1]} | {c[2]} | {c[3]}")


if __name__ == "__main__":
    main()
