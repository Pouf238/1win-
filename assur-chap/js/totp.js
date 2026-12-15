/* ==========================================================================
   Amas Assurances — Double authentification TOTP (RFC 6238)
   Compatible Google Authenticator, Microsoft Authenticator, Authy…
   Calcul HMAC-SHA1 via WebCrypto (aucune dépendance).
   ========================================================================== */
(function (global) {
  "use strict";

  var B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  function base32Encode(bytes) {
    var bits = 0, value = 0, out = "";
    for (var i = 0; i < bytes.length; i++) {
      value = (value << 8) | bytes[i]; bits += 8;
      while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
  }
  function base32Decode(str) {
    var clean = String(str || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    var bits = 0, value = 0, out = [];
    for (var i = 0; i < clean.length; i++) {
      value = (value << 5) | B32.indexOf(clean[i]); bits += 5;
      if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
    }
    return new Uint8Array(out);
  }

  function randomSecret() {
    var b = new Uint8Array(20);
    global.crypto.getRandomValues(b);
    return base32Encode(b);
  }

  function available() { return !!(global.crypto && global.crypto.subtle && global.isSecureContext !== false); }

  // Code HOTP pour un compteur donné (6 chiffres)
  function hotp(keyBytes, counter) {
    var msg = new Uint8Array(8), c = counter;
    for (var i = 7; i >= 0; i--) { msg[i] = c & 255; c = Math.floor(c / 256); }
    return global.crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"])
      .then(function (key) { return global.crypto.subtle.sign("HMAC", key, msg); })
      .then(function (sig) {
        var h = new Uint8Array(sig), off = h[h.length - 1] & 15;
        var bin = ((h[off] & 127) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
        return ("000000" + (bin % 1000000)).slice(-6);
      });
  }

  function now(secret, at) {
    return hotp(base32Decode(secret), Math.floor((at || Date.now()) / 30000));
  }

  // Vérifie un code en tolérant ±1 intervalle de 30 s (décalage d'horloge)
  function verify(secret, code, at) {
    var c = String(code || "").replace(/\D/g, "");
    if (c.length !== 6) return Promise.resolve(false);
    var key = base32Decode(secret), t = Math.floor((at || Date.now()) / 30000);
    return Promise.all([hotp(key, t - 1), hotp(key, t), hotp(key, t + 1)])
      .then(function (codes) { return codes.indexOf(c) !== -1; });
  }

  function uri(secret, account, issuer) {
    issuer = issuer || "Amas Assurances";
    return "otpauth://totp/" + encodeURIComponent(issuer + ":" + account) +
      "?secret=" + secret + "&issuer=" + encodeURIComponent(issuer) + "&algorithm=SHA1&digits=6&period=30";
  }

  function pretty(secret) { return String(secret).replace(/(.{4})/g, "$1 ").trim(); }

  global.TOTP = { randomSecret: randomSecret, verify: verify, now: now, uri: uri, pretty: pretty, available: available,
    _hotp: hotp, _b32: { encode: base32Encode, decode: base32Decode } };
})(typeof window !== "undefined" ? window : globalThis);
