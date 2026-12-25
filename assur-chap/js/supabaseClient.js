/* ==========================================================================
   Amas Assurances — Initialisation du client Supabase (chargé via CDN ESM).
   Expose window.SB = { configured, enabled, ready (Promise), client, fnUrl, appUrl }.
   configured : des clés sont renseignées (production). enabled : le client est utilisable.
   data-scope="gestion" sur la balise : la session de l'équipe est rangée à part de celle
   de l'espace client (un client et un agent peuvent se suivre sur le même poste).
   ========================================================================== */
(function (global) {
  "use strict";
  var cfg = global.AC_CONFIG || {};
  var enabled = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
  var tag = document.currentScript, scope = tag ? String(tag.getAttribute("data-scope") || "") : "";
  var auth = { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true };
  if (/^[a-z]{2,20}$/.test(scope)) auth.storageKey = "amas-" + scope + "-auth";

  var SB = {
    configured: enabled,
    enabled: enabled,
    client: null,
    fnUrl: cfg.FUNCTIONS_URL || (cfg.SUPABASE_URL ? cfg.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1" : ""),
    appUrl: cfg.APP_URL || (location.origin + location.pathname.replace(/[^/]*$/, "")).replace(/\/$/, ""),
    ready: Promise.resolve(false)
  };

  if (enabled) {
    SB.ready = import("https://esm.sh/@supabase/supabase-js@2.45.4")
      .then(function (mod) {
        SB.client = mod.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: auth });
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
