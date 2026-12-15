/* ==========================================================================
   Amas Assurances — Internationalisation (FR par défaut, EN disponible)
   ========================================================================== */
(function (global) {
  "use strict";

  var DICT = {
    fr: {
      "nav.features": "Fonctionnalités",
      "nav.how": "Comment ça marche",
      "nav.pricing": "Tarifs",
      "nav.partners": "Partenaires",
      "nav.login": "Se connecter",
      "nav.cta": "Demander un devis",
      "hero.badge": "Assurance auto 100% en ligne · Afrique francophone",
      "hero.title1": "Assurez votre véhicule",
      "hero.title2": "en moins de 3 minutes",
      "hero.sub": "Souscrivez, payez par Mobile Money et recevez votre contrat instantanément. Sans agence, sans paperasse.",
      "hero.cta": "Demander un devis",
      "hero.secondary": "Voir une démo",
      "hero.point1": "Contrat reçu immédiatement",
      "hero.point2": "Paiement Mobile Money & carte",
      "hero.point3": "Comparez plusieurs assureurs",
      "stats.contracts": "Contrats émis",
      "stats.minutes": "Minutes pour souscrire",
      "stats.insurers": "Assureurs partenaires",
      "stats.support": "Assistance IA",
      "feat.title": "Tout ce qu'il faut, au même endroit",
      "feat.sub": "Une plateforme pensée pour la rapidité, la transparence et la tranquillité d'esprit.",
      "how.title": "Souscrire n'a jamais été aussi simple",
      "step1.t": "Ajoutez votre véhicule", "step1.d": "Photographiez le recto et le verso de votre carte grise : l'IA pré-remplit tout pour vous.",
      "step2.t": "Comparez les offres", "step2.d": "Plusieurs assureurs, un prix transparent. Choisissez en confiance.",
      "step3.t": "Payez en un clic", "step3.d": "Orange Money, Wave, MTN, carte… Paiement sécurisé et instantané.",
      "step4.t": "Recevez votre contrat", "step4.d": "Contrat PDF signé avec QR code, envoyé sur WhatsApp et email.",
      "cta.title": "Prêt à assurer votre véhicule ?",
      "cta.sub": "Rejoignez des milliers de conducteurs déjà couverts par Amas Assurances.",
      "footer.tag": "L'assurance auto digitale de l'Afrique francophone.",
      "partners.label": "Nos assureurs partenaires",
      "feat.eyebrow": "Plateforme", "how.eyebrow": "Simple & rapide", "pricing.eyebrow": "Tarifs flexibles",
      "f1.t": "Carte grise lue par l'IA", "f1.d": "Photographiez les 2 faces de votre carte grise : l'IA lit le recto et le verso et pré-remplit les informations du véhicule.",
      "f2.t": "Comparateur", "f2.d": "Comparez instantanément plusieurs assureurs : prix, garanties, franchise.",
      "f3.t": "Mobile Money", "f3.d": "Orange Money, MTN, Moov, Wave, Visa, Mastercard. Paiement instantané.",
      "f4.t": "Attestation instantanée", "f4.d": "Attestation PDF avec QR code de vérification, générée dès le paiement.",
      "f5.t": "Envoi sur WhatsApp", "f5.d": "Partagez votre attestation sur WhatsApp ou par e-mail en un geste.",
      "f6.t": "Assistant IA 24/7", "f6.d": "Posez vos questions, déclarez un sinistre, comprenez vos garanties — en FR & EN.",
      "f7.t": "Renouvellement en un clic", "f7.d": "Rappels avant l'échéance et renouvellement sans perdre un jour de couverture.",
      "f8.t": "Parrainage & récompenses", "f8.d": "Un code, un lien et un QR code personnels. Gagnez du cashback.",
      "f9.t": "Sécurité", "f9.d": "Double authentification, vérification publique des attestations, données chiffrées.",
      "pricing.title": "Payez seulement la durée qu'il vous faut",
      "pricing.sub": "1, 3, 6 ou 12 mois. Calcul automatique selon votre véhicule et votre usage.",
      "pricing.note": "Estimations indicatives · le tarif exact dépend de votre véhicule et de l'assureur choisi.",
      "pricing.best": "Le plus avantageux", "pricing.from": "à partir de", "pricing.unit": "FCFA · Tiers Étendu", "pricing.choose": "Choisir",
      "dur.1": "1 mois", "dur.3": "3 mois", "dur.6": "6 mois", "dur.12": "12 mois",
      "footer.product": "Produit", "footer.space": "Espace", "footer.contact": "Contact",
      "footer.verify": "Vérifier un contrat", "footer.clientLogin": "Connexion client", "footer.signup": "Créer un compte",
      "footer.admin": "Espace administrateur", "footer.agent": "Espace agent",
      "footer.rights": "Tous droits réservés.", "footer.demo": "Démo / MVP — données simulées",
      "mock.pay": "Essayer la démo", "mock.issued": "Contrat émis",
      "ui.theme": "Thème clair / sombre", "ui.lang": "English version", "ui.menu": "Menu",
      "ext.mail": "Écrire au support", "ext.wa": "Écrire sur WhatsApp", "ext.tel": "Appeler le support",
      "ext.reason": "Scannez ce QR code avec votre téléphone pour ouvrir le contact, ou copiez-le.",
      "lang": "FR"
    },
    en: {
      "nav.features": "Features",
      "nav.how": "How it works",
      "nav.pricing": "Pricing",
      "nav.partners": "Partners",
      "nav.login": "Log in",
      "nav.cta": "Get a quote",
      "hero.badge": "100% online car insurance · French-speaking Africa",
      "hero.title1": "Insure your vehicle",
      "hero.title2": "in under 3 minutes",
      "hero.sub": "Subscribe, pay with Mobile Money and get your contract instantly. No branch, no paperwork.",
      "hero.cta": "Get a quote",
      "hero.secondary": "Watch a demo",
      "hero.point1": "Contract delivered instantly",
      "hero.point2": "Mobile Money & card payments",
      "hero.point3": "Compare several insurers",
      "stats.contracts": "Contracts issued",
      "stats.minutes": "Minutes to subscribe",
      "stats.insurers": "Partner insurers",
      "stats.support": "AI assistance",
      "feat.title": "Everything you need, in one place",
      "feat.sub": "A platform built for speed, transparency and peace of mind.",
      "how.title": "Getting covered has never been easier",
      "step1.t": "Add your vehicle", "step1.d": "Snap both sides of your registration card: AI fills everything in for you.",
      "step2.t": "Compare offers", "step2.d": "Several insurers, one transparent price. Choose with confidence.",
      "step3.t": "Pay in one click", "step3.d": "Orange Money, Wave, MTN, card… Secure, instant payment.",
      "step4.t": "Get your contract", "step4.d": "Signed PDF contract with QR code, sent on WhatsApp and email.",
      "cta.title": "Ready to insure your vehicle?",
      "cta.sub": "Join thousands of drivers already covered by Amas Assurances.",
      "footer.tag": "Digital car insurance for French-speaking Africa.",
      "partners.label": "Our partner insurers",
      "feat.eyebrow": "Platform", "how.eyebrow": "Simple & fast", "pricing.eyebrow": "Flexible pricing",
      "f1.t": "Registration card read by AI", "f1.d": "Snap the front and back of your registration card: AI reads both sides and fills in your vehicle details.",
      "f2.t": "Comparison", "f2.d": "Compare several insurers instantly: price, guarantees, deductible.",
      "f3.t": "Mobile Money", "f3.d": "Orange Money, MTN, Moov, Wave, Visa, Mastercard. Instant payment.",
      "f4.t": "Instant certificate", "f4.d": "PDF certificate with a verification QR code, generated as soon as you pay.",
      "f5.t": "Sent on WhatsApp", "f5.d": "Share your certificate on WhatsApp or by email in one tap.",
      "f6.t": "24/7 AI assistant", "f6.d": "Ask questions, report a claim, understand your cover — in FR & EN.",
      "f7.t": "One-click renewal", "f7.d": "Reminders before expiry and renewal without losing a day of cover.",
      "f8.t": "Referrals & rewards", "f8.d": "Your own code, link and QR code. Earn cashback.",
      "f9.t": "Security", "f9.d": "Two-factor authentication, public certificate checks, encrypted data.",
      "pricing.title": "Only pay for the period you need",
      "pricing.sub": "1, 3, 6 or 12 months. Priced automatically from your vehicle and usage.",
      "pricing.note": "Indicative estimates · the exact price depends on your vehicle and the insurer you choose.",
      "pricing.best": "Best value", "pricing.from": "from", "pricing.unit": "FCFA · Extended third party", "pricing.choose": "Choose",
      "dur.1": "1 month", "dur.3": "3 months", "dur.6": "6 months", "dur.12": "12 months",
      "footer.product": "Product", "footer.space": "Accounts", "footer.contact": "Contact",
      "footer.verify": "Verify a contract", "footer.clientLogin": "Customer login", "footer.signup": "Create an account",
      "footer.admin": "Admin area", "footer.agent": "Agent area",
      "footer.rights": "All rights reserved.", "footer.demo": "Demo / MVP — simulated data",
      "mock.pay": "Try the demo", "mock.issued": "Contract issued",
      "ui.theme": "Light / dark theme", "ui.lang": "Version française", "ui.menu": "Menu",
      "ext.mail": "Email support", "ext.wa": "Message us on WhatsApp", "ext.tel": "Call support",
      "ext.reason": "Scan this QR code with your phone to open the contact, or copy it.",
      "lang": "EN"
    }
  };

  // Stockage sûr : certains navigateurs bloquent localStorage dans un cadre ou en navigation privée
  function readLang() { try { return global.localStorage.getItem('amas_lang'); } catch (e) { return null; } }
  function writeLang(v) { try { global.localStorage.setItem('amas_lang', v); } catch (e) { /* ignoré */ } }

  var I18N = {
    lang: readLang() === 'en' ? 'en' : 'fr',
    locale: function () { return this.lang === 'en' ? 'en-GB' : 'fr-FR'; },
    t: function (key) {
      var d = DICT[this.lang] || DICT.fr;
      return d[key] != null ? d[key] : (DICT.fr[key] != null ? DICT.fr[key] : key);
    },
    set: function (lang) {
      this.lang = (lang === 'en') ? 'en' : 'fr';
      writeLang(this.lang);
      document.documentElement.setAttribute('lang', this.lang);
      this.apply();
    },
    toggle: function () { this.set(this.lang === 'fr' ? 'en' : 'fr'); return this.lang; },
    apply: function () {
      document.querySelectorAll('[data-i18n]').forEach(function (el) {
        el.textContent = I18N.t(el.getAttribute('data-i18n'));
      });
      document.querySelectorAll('[data-i18n-title]').forEach(function (el) {
        var t = I18N.t(el.getAttribute('data-i18n-title'));
        el.setAttribute('title', t); el.setAttribute('aria-label', t);
      });
    }
  };

  global.I18N = I18N;
})(window);
