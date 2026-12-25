/* ==========================================================================
   Amas Assurances — Gestion : photographies d'illustration
   Les photos (assets/photos/*.webp) sont servies par le site lui-même : rien
   n'est chargé depuis l'extérieur. Chaque véhicule reçoit une photo du même
   type (citadine, berline, 4x4, pick-up, camion, scooter, moto…) : ce sont des
   photos d'illustration, jamais celles du véhicule du client.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, esc = G.esc;
  var DIR = "assets/photos/";
  function url(name, small) { return DIR + name + (small ? "-s" : "") + ".webp"; }

  var LABELS = {
    "vp-citadine": "citadine", "vp-compacte": "compacte", "vp-corolla": "berline", "vp-berline": "berline", "vp-coupe": "coupé",
    "vp-suv": "SUV", "vp-suv-bleu": "SUV", "vp-4x4": "4x4", "vp-premium": "grande berline",
    "pickup": "pick-up", "pickup-bleu": "pick-up", "camion": "camion", "camion-route": "camion", "camions-parc": "parc de camions",
    "scooter": "scooter", "moto": "moto", "moto-350": "moto", "moto-ktm": "moto", "moto-sport": "moto sportive", "moto-route": "moto", "moto-yamaha": "moto"
  };
  // Indices tirés de la marque et du modèle (les plus précis d'abord)
  var HINTS = {
    vp: [
      [/hilux|tacoma|navara|l200|d-?max|bt-?50|amarok|pick[- ]?up/, "pickup"],
      [/ranger|f-?150|silverado/, "pickup-bleu"],
      [/range|defender|discovery|land ?cruiser|prado|patrol|pajero|fortuner|classe g|cayenne|touareg|\bx[567]\b|\bgl[es]\b|\bq7\b/, "vp-4x4"],
      [/volvo|\bxc ?\d\d|\bcx-?\d|tiguan|kuga|3008|5008|koleos|santa ?fe|sorento/, "vp-suv-bleu"],
      [/rav ?4|cr-?v|tucson|sportage|duster|qashqai|x-?trail|juke|creta|vitara|captur|outlander|forester|highlander|kicks|terios|rush|\bsuv\b/, "vp-suv"],
      [/bmw|mercedes|audi|lexus|jaguar/, "vp-premium"],
      [/corolla|yaris|camry|avensis|toyota|mazda|civic|accord|almera|sunny|sentra|30[18]\b|508/, "vp-corolla"],
      [/accent|elantra|hyundai|\brio\b|cerato|sonata|logan|symbol|megane/, "vp-berline"],
      [/polo|golf|clio|sandero|20[678]\b|\bi20\b|fiesta|swift|micra|corsa/, "vp-compacte"],
      [/fiat|picanto|\bi10\b|alto|spark|twingo|\bc1\b|aygo|10[78]\b|kwid|celerio|matiz/, "vp-citadine"]
    ],
    truck: [
      [/hilux|tacoma|navara|l200|d-?max|bt-?50|amarok|pick[- ]?up|dyna|canter|kia k\d|h100|porter/, "pickup"],
      [/ranger|f-?150/, "pickup-bleu"],
      [/scania|actros|\bman\b|\bdaf\b|iveco|kerax|sinotruk|howo|benne|tracteur|semi/, "camion"],
      [/volvo|kenworth|mack|freightliner/, "camion-route"]
    ],
    cyclo: [
      [/scoot|vespa|piaggio|\bjog\b|\bbws\b|\bpcx\b|\bdio\b|zoomer|booster/, "scooter"],
      [/ktm|duke/, "moto-ktm"],
      [/kawasaki|ninja|gsx|\bcbr|\br[16]\b/, "moto-sport"],
      [/yamaha|\bmt-?0\d|xsr/, "moto-yamaha"],
      [/royal|enfield|bullet/, "moto-350"],
      [/harley|cruiser|shadow|vulcan/, "moto-route"]
    ]
  };
  function hash(s) { var h = 0; s = String(s || ""); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function byBand(v) {
    var P = global.PRICING, cat = (v && v.category) || "vp";
    if (cat === "cyclo") {
      var cc = +v.engineCc || 0;
      return cc && cc <= 50 ? ["scooter"] : cc <= 175 ? ["moto", "moto-ktm"] : cc <= 350 ? ["moto-350", "moto-ktm"] : ["moto-sport", "moto-yamaha", "moto-route"];
    }
    if (cat === "tpc" || cat === "tpm") {
      var kg = (P && P.payloadOf(v)) || 0;
      return kg && kg <= 1500 ? ["pickup", "pickup-bleu"] : kg <= 3500 ? ["pickup-bleu", "pickup"] : ["camion", "camion-route"];
    }
    var cv = +v.power || 0;
    return cv && cv <= 4 ? ["vp-citadine"] : cv <= 6 ? ["vp-compacte", "vp-citadine"] : cv <= 9 ? ["vp-corolla", "vp-berline"] : cv <= 11 ? ["vp-suv", "vp-berline", "vp-coupe"] : ["vp-4x4", "vp-premium"];
  }
  // Nom de la photo d'illustration la plus proche du véhicule
  function vehPhoto(v) {
    if (!v) return "vp-berline";
    var cat = v.category || "vp", key = cat === "tpc" || cat === "tpm" ? "truck" : cat === "cyclo" ? "cyclo" : "vp";
    var text = ((v.brand || "") + " " + (v.model || "")).toLowerCase(), hints = HINTS[key];
    for (var i = 0; i < hints.length; i++) if (hints[i][0].test(text)) return hints[i][1];
    var list = byBand(v);
    return list[hash(v.id || v.plate || text) % list.length];
  }
  var CATS = { vp: "vp-berline", tpc: "pickup", tpm: "camion", cyclo: "moto-350" };
  var BANDS = { "vp-1": "vp-citadine", "vp-2": "vp-compacte", "vp-3": "vp-corolla", "vp-4": "vp-suv", "vp-5": "vp-4x4",
    "tpc-1": "pickup", "tpc-2": "pickup-bleu", "tpm-1": "pickup-bleu", "tpm-2": "pickup",
    "cyclo-1": "scooter", "cyclo-2": "moto", "cyclo-3": "moto-350", "cyclo-4": "moto-sport" };
  function catPhoto(id) { return CATS[id] || "vp-berline"; }
  function bandPhoto(id) { id = String(id || ""); return BANDS[id] || (/^tp[cm]/.test(id) ? (/[-]3$|[-]4$/.test(id) ? "camion-route" : "camion") : catPhoto(id.split("-")[0])); }

  // Cadre photo : l'icône reste visible dessous si l'image ne se charge pas
  function frame(name, cls, small, alt, ic) {
    return '<span class="g-ph ' + (cls || "") + '">' + (ic || "") + '<img src="' + url(name, small) + '" alt="' + esc(alt || "") + '" loading="lazy" decoding="async" width="' + (small ? 320 : 960) + '" height="' + (small ? 240 : 640) + '" /></span>';
  }
  // Vignette d'un véhicule (taille : "s" liste, "t" fiche, "m" grande)
  function vehThumb(v, size) {
    var name = vehPhoto(v);
    return frame(name, size || "t", true, "", G.vehIcon(v, size === "s" ? 18 : 22));
  }
  function vehPicture(v, cls) {
    var name = vehPhoto(v);
    return frame(name, cls || "l", false, "Photo d'illustration : " + (LABELS[name] || "véhicule"), G.vehIcon(v, 30));
  }
  function picture(name, cls, alt, small) { return frame(name, cls || "l", !!small, alt || "", ""); }

  // Une image qui ne se charge pas (hors ligne au premier lancement) laisse place au fond ou à l'icône
  document.addEventListener("error", function (e) {
    var t = e.target;
    if (t && t.tagName === "IMG" && t.closest && t.closest(".g-ph, .g-cover, .g-login-aside, .g-lock, .g-catcard")) t.hidden = true;
  }, true);

  G.photo = url; G.vehPhoto = vehPhoto; G.vehThumb = vehThumb; G.vehPicture = vehPicture; G.picture = picture;
  G.catPhoto = catPhoto; G.bandPhoto = bandPhoto; G.photoLabel = function (n) { return LABELS[n] || ""; };
  G.PHOTO_CREDIT = "Photographies d'illustration : Unsplash (licence Unsplash). Elles ne représentent pas les véhicules de vos clients.";
})(window);
