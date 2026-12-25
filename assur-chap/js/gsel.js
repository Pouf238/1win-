/* ==========================================================================
   Amas Assurances — Gestion : lectures calculées (window.GSel)
   Fonctions pures sur les données chargées (GDB.data) : couverture d'un
   véhicule, état d'un client, échéances à relancer, caisse, production,
   statistiques. Identiques en mode démonstration et en production.
   ========================================================================== */
(function (global) {
  "use strict";
  var CI = global.CI;

  function D() { return global.GDB ? global.GDB.data : { clients: [], vehicles: [], contracts: [], payments: [], interactions: [], claims: [], remittances: [], users: [], audit: [], settings: {} }; }
  function byId(list, id) { for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i]; return null; }
  function client(id) { return byId(D().clients, id); }
  function vehicle(id) { return byId(D().vehicles, id); }
  function contract(id) { return byId(D().contracts, id); }
  function staff(id) { return byId(D().users, id); }
  function staffName(id) { var u = staff(id); return u ? u.name : id ? "Compte supprimé" : "En ligne"; }
  function isStaff(u) { return !!u && (u.role === "admin" || u.role === "agent"); }
  function team() { return (D().users || []).filter(isStaff); }
  function settings() { return D().settings || {}; }

  /* ---------------------------------------------------------- Portée (rôle)
     Le gérant voit tout. Un agent voit tout le portefeuille, ou seulement ses
     clients si l'agence a choisi « chaque agent voit ses clients ». */
  function scopeOwn(me) { return !!me && me.role !== "admin" && settings().agentScope === "own"; }
  function canSeeClient(me, c) { return !!c && (!scopeOwn(me) || c.agentId === me.id); }
  function clients(me) { return D().clients.filter(function (c) { return canSeeClient(me, c); }); }
  function visibleIds(me) {
    if (!scopeOwn(me)) return null;
    var ids = {}; clients(me).forEach(function (c) { ids[c.id] = 1; }); return ids;
  }
  function inScope(me, list) {
    var ids = visibleIds(me);
    return ids ? list.filter(function (x) { return ids[x.clientId]; }) : list;
  }

  /* ----------------------------------------------------------- Rattachements */
  function vehiclesOf(clientId) { return D().vehicles.filter(function (v) { return v.clientId === clientId; }); }
  function contractsOf(clientId) {
    return D().contracts.filter(function (c) { return c.clientId === clientId; })
      .sort(function (a, b) { return new Date(b.startDate) - new Date(a.startDate); });
  }
  function contractsOfVehicle(vehicleId) {
    return D().contracts.filter(function (c) { return c.vehicleId === vehicleId; })
      .sort(function (a, b) { return new Date(b.startDate) - new Date(a.startDate); });
  }
  function paymentsOf(clientId) {
    return D().payments.filter(function (p) { return p.clientId === clientId; })
      .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  }
  function paymentOfContract(contractId) { return D().payments.filter(function (p) { return p.contractId === contractId; })[0] || null; }
  function interactionsOf(clientId) {
    return D().interactions.filter(function (i) { return i.clientId === clientId; })
      .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  }
  function claimsOf(clientId) { return D().claims.filter(function (c) { return c.clientId === clientId; }); }
  function vehicleLabel(v) { return v ? ((v.brand || "") + " " + (v.model || "")).trim() || "Véhicule" : "Véhicule"; }

  /* ------------------------------------------------- Couverture d'un véhicule
     Dernier contrat non annulé du véhicule (celui qui porte la prochaine échéance).
     état : none | upcoming | ok | soon (≤ 30 j) | expired | lost */
  function lastContract(vehicleId) {
    var best = null;
    D().contracts.forEach(function (c) {
      if (c.vehicleId !== vehicleId || c.status === "cancelled") return;
      if (!best || new Date(c.endDate) > new Date(best.endDate)) best = c;
    });
    return best;
  }
  function cover(vehicleId, now) {
    now = now || new Date();
    var c = lastContract(vehicleId);
    if (!c) return { state: "none", contract: null, days: null };
    var days = CI.daysLeft(c.endDate, now);
    var state = days < 0 ? (c.lost ? "lost" : "expired")
      : CI.startOfDay(c.startDate) > CI.startOfDay(now) && !inForce(vehicleId, now) ? "upcoming"
      : days <= 30 ? "soon" : "ok";
    return { state: state, contract: c, days: days };
  }
  // Un contrat couvre-t-il le véhicule aujourd'hui ?
  function inForce(vehicleId, now) {
    now = now || new Date();
    return D().contracts.some(function (c) {
      return c.vehicleId === vehicleId && c.status !== "cancelled" &&
        CI.startOfDay(c.startDate) <= CI.startOfDay(now) && CI.daysLeft(c.endDate, now) >= 0;
    });
  }
  // État d'un contrat précis : cancelled | upcoming | active | expired
  function contractState(c, now) {
    now = now || new Date();
    if (!c) return "expired";
    if (c.status === "cancelled") return "cancelled";
    if (CI.daysLeft(c.endDate, now) < 0) return "expired";
    if (CI.startOfDay(c.startDate) > CI.startOfDay(now)) return "upcoming";
    return "active";
  }
  // A-t-il été renouvelé ? (un contrat plus récent existe pour le même véhicule)
  function successor(c) {
    var next = null;
    D().contracts.forEach(function (x) {
      if (x.id === c.id || x.vehicleId !== c.vehicleId || x.status === "cancelled") return;
      if (new Date(x.startDate) > new Date(c.startDate) && (!next || new Date(x.startDate) < new Date(next.startDate))) next = x;
    });
    return next;
  }

  /* --------------------------------------------------------- État d'un client
     Le plus urgent de ses véhicules : expired > soon > upcoming/ok > lost > none */
  var RANK = { expired: 5, soon: 4, ok: 3, upcoming: 3, lost: 1, none: 0 };
  function clientState(clientId, now) {
    var best = { state: "none", days: null, contract: null, vehicle: null };
    vehiclesOf(clientId).forEach(function (v) {
      var cv = cover(v.id, now);
      var better = RANK[cv.state] > RANK[best.state] ||
        (RANK[cv.state] === RANK[best.state] && cv.days != null && (best.days == null || cv.days < best.days));
      if (better) best = { state: cv.state, days: cv.days, contract: cv.contract, vehicle: v };
    });
    return best;
  }

  /* ------------------------------------------------------ Relances d'un client */
  function relancesOf(contractId) {
    return D().interactions.filter(function (i) { return i.contractId === contractId && i.kind === "relance"; })
      .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  }
  function pendingFollowUp(clientId) {
    var list = D().interactions.filter(function (i) { return i.clientId === clientId && i.followUpAt && !i.doneAt; })
      .sort(function (a, b) { return new Date(a.followUpAt) - new Date(b.followUpAt); });
    return list[0] || null;
  }

  /* ----------------------------------------------------------------- Échéances
     Une ligne par véhicule dont le dernier contrat expire bientôt ou a expiré
     récemment. opts : { from: -90, to: 30, lost: false } en jours. */
  function renewals(me, opts, now) {
    opts = opts || {}; now = now || new Date();
    var from = opts.from == null ? -90 : opts.from, to = opts.to == null ? 30 : opts.to;
    var ids = visibleIds(me), P = global.PRICING, out = [];
    D().vehicles.forEach(function (v) {
      if (ids && !ids[v.clientId]) return;
      var c = lastContract(v.id);
      if (!c) return;
      var days = CI.daysLeft(c.endDate, now);
      if (days > to || days < from) return;
      if (!!c.lost !== !!opts.lost) return;
      var cl = client(v.clientId);
      if (!cl) return;
      var q = P ? P.quote(v, c.months) : null;
      var rel = relancesOf(c.id);
      out.push({ contract: c, vehicle: v, client: cl, days: days, price: q && q.ok ? q.price : c.price, months: c.months,
        last: rel[0] || null, count: rel.length, followUp: pendingFollowUp(cl.id) });
    });
    return out.sort(function (a, b) { return a.days - b.days; });
  }
  /* Faut-il relancer maintenant ? Les seuils de l'agence (J-30, J-15, J-7…) puis,
     après l'expiration, J+1, J+7, J+15, J+30 et J+60. Une relance faite depuis le
     dernier seuil franchi suffit ; un rappel programmé fait foi tant qu'il existe. */
  var LATE_STEPS = [1, 7, 15, 30, 60];
  // Seuils utiles pour un contrat : on ne relance pas à J-30 un contrat d'un mois
  function stepsFor(contract, list) {
    list = (list || []).slice();
    if (!contract || !list.length) return list;
    var total = Math.max(1, Math.round((new Date(contract.endDate) - new Date(contract.startDate)) / CI.DAY) + 1);
    var ok = list.filter(function (t) { return t * 3 <= total; });
    return ok.length ? ok : [Math.min.apply(null, list)];
  }
  function relanceStep(days, contract) {
    var th = stepsFor(contract, settings().reminderDays || [30, 15, 7, 3, 1]).sort(function (a, b) { return a - b; });
    if (days >= 0) { for (var i = 0; i < th.length; i++) if (days <= th[i]) return th[i]; return null; }
    var s = null; LATE_STEPS.forEach(function (t) { if (-days >= t) s = -t; }); return s;
  }
  function relanceDue(r, now) {
    if (!r || r.client.noReminder || r.contract.lost) return false;
    if (r.followUp) return CI.daysLeft(r.followUp.followUpAt, now) <= 0;
    var step = relanceStep(r.days, r.contract);
    if (step == null) return false;
    var crossed = CI.addDays(CI.startOfDay(r.contract.endDate), -step);
    return !r.last || new Date(r.last.createdAt) < crossed;
  }
  function dueRelances(me, now) {
    return renewals(me, { from: -90, to: 30 }, now).filter(function (r) { return relanceDue(r, now); });
  }
  // Compteurs des onglets de la page Échéances
  function renewalCounts(me, now) {
    var all = renewals(me, { from: -90, to: 30 }, now);
    return {
      due: all.filter(function (r) { return relanceDue(r, now); }).length,
      late: all.filter(function (r) { return r.days < 0; }).length,
      today: all.filter(function (r) { return r.days === 0; }).length,
      week: all.filter(function (r) { return r.days >= 1 && r.days <= 7; }).length,
      month: all.filter(function (r) { return r.days >= 8 && r.days <= 30; }).length,
      total: all.length,
      lost: renewals(me, { from: -90, to: 30, lost: true }, now).length
    };
  }
  // Rappels programmés arrivés à échéance (« rappeler le… », promesses de paiement)
  function todo(me, now) {
    now = now || new Date();
    var end = CI.endOfDay(now), ids = visibleIds(me);
    return D().interactions.filter(function (i) {
      return i.followUpAt && !i.doneAt && new Date(i.followUpAt) <= end && (!ids || ids[i.clientId]) && client(i.clientId);
    }).sort(function (a, b) { return new Date(a.followUpAt) - new Date(b.followUpAt); });
  }

  /* -------------------------------------------------------------------- Caisse */
  function paid(p) { return !/échou|fail|annul|refus|rembours|pending|attente/i.test(p.status || ""); }
  // range : { from: Date, to: Date } ; filters : { method, by }
  function cash(me, range, filters) {
    filters = filters || {};
    var from = range && range.from ? CI.startOfDay(range.from) : null, to = range && range.to ? CI.endOfDay(range.to) : null;
    var own = !!me && me.role !== "admin";
    var list = D().payments.filter(function (p) {
      if (!paid(p)) return false;
      var d = new Date(p.createdAt);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (own && p.receivedBy !== me.id) return false;
      if (filters.method && p.method !== filters.method) return false;
      if (filters.by && (p.receivedBy || "online") !== filters.by) return false;
      return true;
    }).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    var byMethod = {}, total = 0;
    list.forEach(function (p) {
      total += p.amount;
      var k = p.method || "autre";
      byMethod[k] = byMethod[k] || { method: k, count: 0, amount: 0 };
      byMethod[k].count++; byMethod[k].amount += p.amount;
    });
    return { list: list, total: total, count: list.length,
      byMethod: Object.keys(byMethod).map(function (k) { return byMethod[k]; }).sort(function (a, b) { return b.amount - a.amount; }) };
  }

  /* ---------------------------------------------------------------- Production
     Contrats émis par l'agence (hors reprises et annulations) sur une période,
     avec la ventilation de la prime et la commission de l'agence. */
  function rowsOf(c) {
    var r = (c.tariff && c.tariff.rows) || null;
    return r ? r : { rc: 0, dr: 0, ipt: 0, nette: c.price, acc: 0, taxe: 0, cedeao: 0, fga: 0, ttc: c.price };
  }
  function commissionOf(c) { return Math.round(rowsOf(c).nette * (+settings().commissionRate || 0)); }
  function production(range, opts) {
    opts = opts || {};
    var from = range && range.from ? CI.startOfDay(range.from) : null, to = range && range.to ? CI.endOfDay(range.to) : null;
    var list = D().contracts.filter(function (c) {
      if (c.status === "cancelled" || c.channel === "reprise") return false;
      if (opts.unremitted && c.remittanceId) return false;
      if (opts.remittanceId && c.remittanceId !== opts.remittanceId) return false;
      if (opts.by && (c.soldBy || "online") !== opts.by) return false;
      var d = new Date(c.createdAt);
      return (!from || d >= from) && (!to || d <= to);
    }).sort(function (a, b) { return new Date(a.createdAt) - new Date(b.createdAt); });
    var t = { count: list.length, nette: 0, acc: 0, taxe: 0, cedeao: 0, fga: 0, ttc: 0, commission: 0, due: 0 };
    list.forEach(function (c) {
      var r = rowsOf(c), com = commissionOf(c);
      t.nette += r.nette; t.acc += r.acc; t.taxe += r.taxe; t.cedeao += r.cedeao; t.fga += r.fga; t.ttc += c.price;
      t.commission += com; t.due += c.price - com;
    });
    return { list: list, totals: t };
  }
  // Production par agent sur une période
  function productionByAgent(range) {
    var p = production(range), map = {};
    p.list.forEach(function (c) {
      var k = c.soldBy || "online";
      map[k] = map[k] || { id: k, name: k === "online" ? "Souscriptions en ligne" : staffName(k), count: 0, ttc: 0, nette: 0 };
      map[k].count++; map[k].ttc += c.price; map[k].nette += rowsOf(c).nette;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.ttc - a.ttc; });
  }

  /* --------------------------------------------------------------- Statistiques */
  function monthRange(now) { now = now || new Date(); return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: now }; }
  function stats(me, now) {
    now = now || new Date();
    var cls = clients(me), ids = visibleIds(me);
    var states = { expired: 0, soon: 0, ok: 0, upcoming: 0, lost: 0, none: 0 };
    cls.forEach(function (c) { states[clientState(c.id, now).state]++; });
    var covered = 0;
    D().vehicles.forEach(function (v) { if ((!ids || ids[v.clientId]) && inForce(v.id, now)) covered++; });
    var rc = renewalCounts(me, now);
    var day = cash(me, { from: now, to: now }), month = cash(me, monthRange(now));
    var prodMonth = production(monthRange(now)), unremitted = production(null, { unremitted: true });
    // Taux de renouvellement : contrats arrivés à échéance depuis 90 jours et renouvelés
    var ended = 0, renewed = 0;
    D().contracts.forEach(function (c) {
      if (c.status === "cancelled" || (ids && !ids[c.clientId])) return;
      var d = CI.daysLeft(c.endDate, now);
      if (d >= 0 || d < -90) return;
      ended++; if (successor(c)) renewed++;
    });
    return {
      clients: cls.length, insured: states.ok + states.soon + states.upcoming, prospects: states.none,
      expiredClients: states.expired, covered: covered,
      late: rc.late, today: rc.today, week: rc.week, month: rc.month, lost: rc.lost,
      todo: todo(me, now).length,
      cashDay: day.total, cashDayCount: day.count, cashMonth: month.total, cashMonthCount: month.count,
      commissionMonth: prodMonth.totals.commission, productionMonth: prodMonth.totals.ttc, contractsMonth: prodMonth.totals.count,
      toRemit: unremitted.totals.due, toRemitCount: unremitted.totals.count,
      renewalRate: ended ? Math.round(renewed / ended * 100) : null, ended: ended, renewed: renewed,
      claimsOpen: inScope(me, D().claims).filter(function (c) { return !/Indemnisé|Clôturé|Rejeté/i.test(c.status || ""); }).length
    };
  }
  // Échéances par semaine sur les 8 prochaines semaines (graphique du tableau de bord)
  function expiryWeeks(me, now, weeks) {
    now = now || new Date(); weeks = weeks || 8;
    var list = renewals(me, { from: 0, to: weeks * 7 - 1 }, now), out = [];
    for (var w = 0; w < weeks; w++) {
      var a = CI.addDays(CI.startOfDay(now), w * 7), b = CI.addDays(a, 6);
      out.push({ from: a, to: b, count: 0, amount: 0 });
    }
    list.forEach(function (r) { var w = Math.floor(r.days / 7); if (out[w]) { out[w].count++; out[w].amount += r.price; } });
    return out;
  }
  // Encaissements par jour sur les N derniers jours
  function cashDays(me, now, n) {
    now = now || new Date(); n = n || 14;
    var out = [], map = {};
    for (var i = n - 1; i >= 0; i--) { var d = CI.addDays(CI.startOfDay(now), -i); var o = { day: d, key: CI.dayKey(d), amount: 0, count: 0 }; out.push(o); map[o.key] = o; }
    cash(me, { from: CI.addDays(now, -(n - 1)), to: now }).list.forEach(function (p) {
      var o = map[CI.dayKey(p.createdAt)]; if (o) { o.amount += p.amount; o.count++; }
    });
    return out;
  }

  /* ------------------------------------------------------------------ Recherche */
  function search(me, q, limit) {
    q = CI.fold(q).trim(); limit = limit || 8;
    if (q.length < 2) return [];
    var qd = q.replace(/\D/g, ""), qp = CI.plateKey(q), out = [], seen = {};
    function push(c, hint) { if (c && !seen[c.id] && canSeeClient(me, c)) { seen[c.id] = 1; out.push({ client: c, hint: hint }); } }
    D().clients.forEach(function (c) {
      var name = CI.fold(c.name + " " + (c.firstName || "") + " " + (c.lastName || "") + " " + (c.company || ""));
      if (name.indexOf(q) >= 0) push(c, CI.phone.format(c.phone));
      else if (qd.length >= 4 && (String(c.phone || "").indexOf(qd) >= 0 || String(c.phone2 || "").indexOf(qd) >= 0)) push(c, CI.phone.format(c.phone));
    });
    if (qp.length >= 3) D().vehicles.forEach(function (v) {
      if (CI.plateKey(v.plate).indexOf(qp) >= 0) push(client(v.clientId), vehicleLabel(v) + " · " + v.plate);
    });
    if (q.length >= 4) D().contracts.forEach(function (c) {
      if (CI.fold(c.number).indexOf(q) >= 0) push(client(c.clientId), "Contrat " + c.number);
    });
    return out.slice(0, limit);
  }
  // Doublons possibles avant d'enregistrer un client (même téléphone)
  function duplicates(phone, exceptId) {
    var n = CI.phone.normalize(phone);
    if (!n) return [];
    return D().clients.filter(function (c) { return c.id !== exceptId && (c.phone === n || c.phone2 === n); });
  }
  function plateOwner(plate, exceptVehicleId) {
    var k = CI.plateKey(plate);
    if (!k) return null;
    var v = D().vehicles.filter(function (x) { return x.id !== exceptVehicleId && CI.plateKey(x.plate) === k; })[0];
    return v ? { vehicle: v, client: client(v.clientId) } : null;
  }
  // Autres véhicules portant la même immatriculation (doublon de saisie, véhicule vendu d'un client à un autre)
  function plateTwins(plate, exceptVehicleId) {
    var k = CI.plateKey(plate);
    if (!k) return [];
    return D().vehicles.filter(function (x) { return x.id !== exceptVehicleId && CI.plateKey(x.plate) === k; })
      .map(function (x) { return { vehicle: x, client: client(x.clientId) }; });
  }
  // La même immatriculation est-elle déjà assurée sur une autre fiche pendant la période [from, to] ?
  // Sans période : contrat en cours ou à venir. Même règle que la base (jamais deux contrats sur les mêmes jours).
  function plateCover(plate, exceptVehicleId, from, to) {
    var a = from ? CI.startOfDay(from) : CI.startOfDay(new Date()), b = to ? CI.startOfDay(to) : null, hit = null;
    plateTwins(plate, exceptVehicleId).forEach(function (t) {
      D().contracts.forEach(function (c) {
        if (c.vehicleId !== t.vehicle.id || c.status === "cancelled") return;
        if (CI.startOfDay(c.endDate) < a || (b && CI.startOfDay(c.startDate) > b)) return;
        if (!hit || new Date(c.endDate) > new Date(hit.contract.endDate)) hit = { vehicle: t.vehicle, client: t.client, contract: c };
      });
    });
    return hit;
  }

  /* ------------------------------------------------------- Historique client */
  function timeline(clientId) {
    var ev = [];
    contractsOf(clientId).forEach(function (c) {
      ev.push({ at: c.createdAt, type: "contract", contract: c });
      if (c.cancelledAt) ev.push({ at: c.cancelledAt, type: "cancel", contract: c });
      if (c.lost) ev.push({ at: c.lost.at, type: "lost", contract: c });
    });
    paymentsOf(clientId).forEach(function (p) { ev.push({ at: p.createdAt, type: "payment", payment: p }); });
    interactionsOf(clientId).forEach(function (i) { ev.push({ at: i.createdAt, type: "interaction", interaction: i }); });
    claimsOf(clientId).forEach(function (c) { ev.push({ at: c.createdAt, type: "claim", claim: c }); });
    var c = client(clientId);
    if (c) ev.push({ at: c.createdAt, type: "created", client: c });
    return ev.sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
  }

  global.GSel = {
    client: client, vehicle: vehicle, contract: contract, staff: staff, staffName: staffName, team: team, settings: settings, isStaff: isStaff,
    scopeOwn: scopeOwn, canSeeClient: canSeeClient, clients: clients, inScope: inScope, visibleIds: visibleIds,
    vehiclesOf: vehiclesOf, contractsOf: contractsOf, contractsOfVehicle: contractsOfVehicle, paymentsOf: paymentsOf,
    paymentOfContract: paymentOfContract, interactionsOf: interactionsOf, claimsOf: claimsOf, vehicleLabel: vehicleLabel,
    lastContract: lastContract, cover: cover, inForce: inForce, contractState: contractState, successor: successor,
    clientState: clientState, relancesOf: relancesOf, pendingFollowUp: pendingFollowUp,
    renewals: renewals, renewalCounts: renewalCounts, todo: todo, stepsFor: stepsFor, relanceStep: relanceStep, relanceDue: relanceDue, dueRelances: dueRelances,
    paid: paid, cash: cash, rowsOf: rowsOf, commissionOf: commissionOf, production: production, productionByAgent: productionByAgent,
    monthRange: monthRange, stats: stats, expiryWeeks: expiryWeeks, cashDays: cashDays,
    search: search, duplicates: duplicates, plateOwner: plateOwner, plateTwins: plateTwins, plateCover: plateCover, timeline: timeline
  };
})(typeof window !== "undefined" ? window : globalThis);
