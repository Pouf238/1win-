<div class="wrap section center" style="max-width:680px" data-feature-off="<?= e($key) ?>"><?= mock('folder', '', '', true) ?>
  <p class="muted" style="font-weight:700;letter-spacing:.1em">INDISPONIBLE POUR LE MOMENT</p>
  <h1 style="font-size:34px"><?= e(preg_replace(['/\s*\(\/[^)]*\)/u', '/^[\s\x{00A0}\x{202F}«]+|[\s\x{00A0}\x{202F}»]+$/u'], '', $label)) ?></h1>
  <p class="muted"><?= e($msg) ?></p>
  <p>Vos données et vos documents existants sont conservés. Pour toute demande, contactez-nous&nbsp;:</p>
  <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin:18px 0">
    <?php if (feature('quotes') && $key !== 'quotes'): ?><a class="btn btn-a" href="/devis">Demander un devis</a><?php endif; ?>
    <a class="btn btn-p" href="<?= e(wa_go('Bonjour Symo Print')) ?>" rel="noopener">WhatsApp</a>
    <a class="btn btn-o" href="/contact">Nous écrire</a>
  </div>
  <p><a href="/">Retour à l'accueil</a> · <a href="/catalogue">Catalogue</a></p>
</div>
