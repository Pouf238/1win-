/* ==========================================================================
   Amas Assurances — Initialisation du client Supabase (chargé via CDN ESM).
   Expose window.SB = { configured, enabled, ready (Promise), client, fnUrl, appUrl, recovery }.
   configured : des clés sont renseignées (production). enabled : le client est utilisable.
   data-scope="gestion" sur la balise : la session de l'équipe est rangée à part de celle
   de l'espace client (un client et un agent peuvent se suivre sur le même poste).
   recovery : retour d'un lien « Mot de passe oublié ? » reçu par e-mail. L'intention est
   notée ici, avant que la bibliothèque n'efface les jetons de la barre d'adresse : tant que
   le nouveau mot de passe n'est pas choisi, l'application n'ouvre rien d'autre.
   ========================================================================== */
(function (global) {
  "use strict";
  var cfg = global.AC_CONFIG || {};
  var enabled = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
  var tag = document.currentScript, scope = tag ? String(tag.getAttribute("data-scope") || "") : "";
  var auth = { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true };
  if (/^[a-z]{2,20}$/.test(scope)) auth.storageKey = "amas-" + scope + "-auth"; else scope = "";

  var RKEY = "amas-" + (scope || "client") + "-recovery", hash = String(location.hash || "");
  function has(name) { return new RegExp("(^#|&)" + name + "=").test(hash); }
  function mark(on) {
    try { if (on) global.localStorage.setItem(RKEY, String(Date.now())); else global.localStorage.removeItem(RKEY); } catch (e) { /* stockage indisponible */ }
  }
  function marked() { try { var t = +global.localStorage.getItem(RKEY); return t > 0 ? t : 0; } catch (e) { return 0; } }
  var fromLink = enabled && has("access_token") && /(^#|&)type=recovery(&|$)/.test(hash);
  var badLink = enabled && has("error_description") && (has("error") || has("error_code"));
  if (fromLink) mark(true);
  // Lien refusé (déjà utilisé ou expiré) : l'adresse est nettoyée, l'écran de connexion l'expliquera
  if (badLink) { try { global.history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* adresse laissée telle quelle */ } }

  var SB = {
    configured: enabled,
    enabled: enabled,
    client: null,
    fnUrl: cfg.FUNCTIONS_URL || (cfg.SUPABASE_URL ? cfg.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1" : ""),
    appUrl: cfg.APP_URL || (location.origin + location.pathname.replace(/[^/]*$/, "")).replace(/\/$/, ""),
    ready: Promise.resolve(false),
    recovery: {
      MAX_MS: 60 * 60000,                                   // au-delà, le lien est considéré comme expiré
      pending: function () { return marked() > 0; },
      startedAt: marked,
      clear: function () { mark(false); },
      badLink: badLink
    }
  };

  if (enabled) {
    SB.ready = import("https://esm.sh/@supabase/supabase-js@2.45.4")
      .then(function (mod) {
        SB.client = mod.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: auth });
        try { SB.client.auth.onAuthStateChange(function (event) { if (event === "PASSWORD_RECOVERY" && !marked()) mark(true); }); } catch (e) { /* écoute facultative */ }
        return true;
      })
      .catch(function (e) {
        console.warn("[Amas Assurances] Connexion au serveur impossible.", e);
        SB.enabled = false;
        return false;
      });
  }

  global.SB = SB;
})(window);
