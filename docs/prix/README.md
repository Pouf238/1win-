# Prix du site à vérifier

- `Symo-Print-prix-a-verifier.pdf` : les prix affichés sur symoprint.com le 16 décembre 2026,
  produit par produit (tableau par quantité, options, délais), envoyé au propriétaire pour qu'il
  dise lesquels changer. Mêmes numéros que `docs/photos/Symo-Print-photos-a-faire.pdf`.
- `prix-en-ligne-2026-12-16.json` : les mêmes prix, relevés sur les fiches produit en ligne, pour
  comparer quand les vrais prix arriveront.

D'où viennent ces prix : 65 produits suivent la demande du propriétaire du 6 décembre 2026, « prix du
concurrent + 5 % » (`_app/cli/prix-concurrence-plus5-2026-12.php`). Les 26 autres sont les prix de départ du
site, augmentés de 15 % à sa demande le 29 novembre 2026 (`_app/cli/prix-hausse-2026-11.php`). Tous sont encore
en `pricing_status = 'demo'`, affichés « Tarif indicatif ». Aucun prix ne change sans l'accord du propriétaire.
Quand un prix est validé, il peut passer en `confirmed` (bouton « Confirmer » de l'administration), ce qui retire
la mention « Tarif indicatif ».
