'use strict';
// Suite des interrupteurs — 4e partie : Réglages → « Envoi des e-mails du site ». Le mot de passe de la boîte d'envoi est ESSAYÉ auprès du serveur
// (identification seule) et n'est enregistré, chiffré, que s'il est accepté ; jamais réaffiché, jamais journalisé. Instance dédiée BASE_SMTP
// (tests/features/smtpok.config.php) reliée à un faux serveur SMTP démarré ici ; le mot de passe de son fichier de configuration est périmé.
const net = require('net'), fs = require('fs'), path = require('path'), cp = require('child_process');
module.exports = async function (X) {
  const { t, sect, fh, sh, Client, S, ROOT } = X;
  const BASE_SMTP = process.env.BASE_SMTP, PORT = +process.env.SYMO_TEST_SMTP;
  if (!BASE_SMTP || !PORT) { console.log('\n## 7. Envoi des e-mails : instance SMTP absente, partie ignorée'); return; }
  const GOOD = 'Nouveau-Mdp-Boite-2026!', BAD = 'Faux-Mdp-Tape-XYZ-91', OLD = 'ancien-mdp-perime', BOX = 'no-reply@t.local';
  const srv = { auths: [], msgs: [], checks: 0 };
  const server = net.createServer(sock => {
    let st = 'cmd', u = '', ok = false, mailed = false, to = '', data = '', buf = ''; const w = s => sock.write(s + '\r\n'); w('220 faux.smtp ESMTP');
    sock.on('data', ch => { buf += ch.toString('binary'); let i; while ((i = buf.indexOf('\r\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (st === 'data') { if (line === '.') { srv.msgs.push({ u, to, data }); data = ''; st = 'cmd'; w('250 OK'); } else data += line + '\r\n'; continue; }
      if (st === 'u') { u = Buffer.from(line, 'base64').toString(); st = 'p'; w('334 UGFzc3dvcmQ6'); continue; }
      if (st === 'p') { const p = Buffer.from(line, 'base64').toString(); st = 'cmd'; ok = u === BOX && p === GOOD; srv.auths.push({ u, p, ok }); w(ok ? '235 Authentication successful' : '535 5.7.8 Authentication failed'); continue; }
      const c = line.toUpperCase();
      if (c.startsWith('EHLO')) sock.write('250-faux.smtp\r\n250 AUTH LOGIN\r\n');
      else if (c === 'AUTH LOGIN') { st = 'u'; w('334 VXNlcm5hbWU6'); }
      else if (c.startsWith('MAIL FROM:')) { if (!ok) w('530 Authentication required'); else { mailed = true; w('250 OK'); } }
      else if (c.startsWith('RCPT TO:')) { to = line.slice(8).replace(/[<>]/g, ''); w('250 OK'); }
      else if (c === 'DATA') { st = 'data'; w('354 Go'); }
      else if (c === 'QUIT') { if (ok && !mailed) srv.checks++; w('221 Bye'); sock.end(); }
      else w('250 OK'); } });
    sock.on('error', () => {});
  });
  await new Promise((res, rej) => { server.once('error', rej); server.listen(PORT, '127.0.0.1', res); });
  // appel ASYNCHRONE de l'outil de test : un appel bloquant figerait le faux serveur SMTP, qui tourne dans ce même processus
  const DBCFG = process.env.FEATURES_DB_CONFIG || '', fhcA = (cfg, ...a) => new Promise((res, rej) => cp.execFile('php', [path.join(ROOT, 'tests/features/helper.php'), ...a], { env: { ...process.env, APP_ROOT: ROOT, SYMO_CONFIG: (DBCFG ? DBCFG + ':' : '') + cfg } }, (e, out) => e ? rej(e) : res(String(out).trim())));
  const appLog = () => { try { return fs.readFileSync(path.join(ROOT, '_app/storage/logs/php.log'), 'utf8'); } catch (e) { return ''; } };
  const leaks = (s, pw) => s.includes(pw) || s.includes(Buffer.from(pw).toString('base64'));
  const field = b => (b.match(/<input[^>]*name="smtp_pass"[^>]*>/) || [''])[0];
  const badge = b => ((b.match(/<p class="mail-st"><span class="badge ([^"]+)">([^<]*)</) || []).slice(1).join(' '));
  try {
    sect('7. Réglages → Envoi des e-mails : mot de passe de la boîte essayé avant d\'être enregistré, jamais réaffiché');
    fh('allon'); fh('clearjournal'); for (const [k, v] of [['mail_daily_cap', '100'], ['mail_reserve_pct', '0'], ['mail_dedupe_minutes', '0'], ['mail_per_recipient_hour', '50']]) fh('setsetting', k, v);
    sh('resetlimits'); sh('setsetting', 'smtp_pass_enc', ''); sh('setsetting', 'smtp_status', '');
    const ad = new Client(BASE_SMTP); await ad.staff('admin');
    await t('EM-01', 'la carte « Envoi des e-mails du site » est en tête des Réglages : boîte utilisée, état, aucun champ avant confirmation d\'identité, aucun mot de passe dans la page', async () => {
      const r = await ad.r('GET', '/admin/reglages'), b = r.body, top = b.indexOf('id="email"'), main = b.indexOf('action="/admin/reglages"');
      return { pass: r.status === 200 && top > 0 && top < main && b.includes(BOX) && /Pas encore vérifié/.test(badge(b)) && !field(b) && /href="\/admin\/confirmer\?next=%2Fadmin%2Freglages"/.test(b) && !leaks(b, OLD), note: r.status + ' ' + badge(b) + ' champ=' + !!field(b) };
    });
    await t('EM-02', '« Vérifier maintenant » avec le mot de passe périmé du fichier : refus affiché clairement (rouge), rien n\'est modifié, aucun message envoyé', async () => {
      const n = srv.msgs.length, r = await ad.post('/admin/reglages/email', { action: 'verifier' }, { from: '/admin/reglages' }), pg = await ad.r('GET', '/admin/reglages');
      return { pass: r.status === 302 && /\/admin\/reglages$/.test(r.loc) && /b-bad Mot de passe refusé par la boîte/.test(badge(pg.body)) && /Mot de passe refusé par la boîte e-mail/.test(pg.body) && srv.auths.some(a => a.p === OLD && !a.ok) && srv.msgs.length === n && sh('setting', 'smtp_pass_enc') === '', note: r.status + ' ' + badge(pg.body) };
    });
    await t('EM-03', 'sans confirmation d\'identité récente : la saisie est renvoyée vers « Confirmer votre identité », aucun essai auprès du serveur', async () => {
      const n = srv.auths.length, r = await ad.post('/admin/reglages/email', { action: 'enregistrer', smtp_pass: GOOD }, { from: '/admin/reglages' });
      return { pass: r.status === 302 && /\/admin\/confirmer/.test(r.loc) && srv.auths.length === n && sh('setting', 'smtp_pass_enc') === '', note: r.status + ' ' + r.loc };
    });
    await ad.reauth();
    await t('EM-04', 'après confirmation : champ « Nouveau mot de passe » masqué (type password), vide, sans saisie automatique, case « Afficher ce que je tape »', async () => {
      const b = (await ad.r('GET', '/admin/reglages')).body, f = field(b);
      return { pass: /type="password"/.test(f) && !/value=/.test(f) && /autocomplete="off"/.test(f) && /data-show-pw="f_smtp_pass"/.test(b) && /value="enregistrer"/.test(b) && /value="verifier" formnovalidate/.test(b), note: f };
    });
    await t('EM-05', 'mauvais mot de passe : refusé par la boîte, RIEN n\'est enregistré ; le mot de passe tapé n\'apparaît ni dans la page, ni dans le journal d\'audit, ni dans les journaux', async () => {
      const n = srv.msgs.length, r = await ad.post('/admin/reglages/email', { action: 'enregistrer', smtp_pass: BAD }, { from: '/admin/reglages' }), pg = await ad.r('GET', '/admin/reglages');
      const audit = sh('auditdump');
      return { pass: r.status === 302 && /Rien n(?:'|&#0?39;)a été enregistré/.test(pg.body) && srv.auths.some(a => a.p === BAD && !a.ok) && srv.msgs.length === n && sh('setting', 'smtp_pass_enc') === '' && /smtp_pass_refused/.test(audit) && !leaks(pg.body + r.body + r.loc + audit + appLog(), BAD), note: r.status + ' enc=' + sh('setting', 'smtp_pass_enc').length };
    });
    await t('EM-06', 'bon mot de passe : essayé sans envoyer de message, enregistré CHIFFRÉ, état vert « Les e-mails partent normalement », alerte de sécurité partie avec ce mot de passe', async () => {
      const c0 = srv.checks, r = await ad.post('/admin/reglages/email', { action: 'enregistrer', smtp_pass: GOOD }, { from: '/admin/reglages' }), pg = await ad.r('GET', '/admin/reglages');
      const enc = sh('setting', 'smtp_pass_enc'), audit = sh('auditdump'), alert = srv.msgs.find(m => /Subject: =\?UTF-8\?B\?/.test(m.data) && Buffer.from((m.data.match(/^Subject: =\?UTF-8\?B\?([^?]+)\?=/m) || [, ''])[1], 'base64').toString().includes('Mot de passe d\'envoi des e-mails modifié'));
      return { pass: r.status === 302 && /Mot de passe accepté par la boîte/.test(pg.body) && /b-ok Les e-mails partent normalement/.test(badge(pg.body)) && /Mot de passe en service : celui enregistré ici le/.test(pg.body) && srv.checks > c0 && enc.length > 40 && !leaks(enc, GOOD) && /smtp_pass_set/.test(audit) && !!alert && !leaks(pg.body + audit + appLog(), GOOD), note: `${r.status} ${badge(pg.body)} checks=${srv.checks - c0} enc=${enc.length} alerte=${!!alert}` };
    });
    await t('EM-07', 'les e-mails suivants du site partent avec le mot de passe enregistré (le mot de passe périmé du fichier n\'est plus essayé)', async () => {
      const a0 = srv.auths.length, n = JSON.parse(await fhcA(path.join(ROOT, 'tests/features/smtpok.config.php'), 'notify', 'quote_received', 'em7@t.local', 'Votre devis', '<p>em7</p>'));
      const used = srv.auths.slice(a0);
      return { pass: n.status === 'sent' && srv.msgs.some(m => m.to === 'em7@t.local') && used.length >= 1 && used.every(a => a.p === GOOD && a.ok), note: JSON.stringify(n) + ' ' + JSON.stringify(used.map(a => a.ok)) };
    });
    await t('EM-08', '« Vérifier maintenant » avec le mot de passe enregistré : accepté, aucun message envoyé', async () => {
      const n = srv.msgs.length, c0 = srv.checks, r = await ad.post('/admin/reglages/email', { action: 'verifier' }, { from: '/admin/reglages' }), pg = await ad.r('GET', '/admin/reglages');
      return { pass: r.status === 302 && /accepte le mot de passe enregistré/.test(pg.body) && /b-ok/.test(badge(pg.body)) && srv.checks === c0 + 1 && srv.msgs.length === n, note: badge(pg.body) };
    });
    await t('EM-09', 'rôle sans accès aux Réglages (support) : refusé (403), aucun essai auprès du serveur ; sans jeton CSRF : refusé (419)', async () => {
      const sup = new Client(BASE_SMTP); await sup.staff('support'); const a0 = srv.auths.length;
      const r1 = await sup.post('/admin/reglages/email', { action: 'enregistrer', smtp_pass: GOOD }, { from: '/admin' }), r2 = await sup.post('/admin/reglages/email', { action: 'verifier' }, { from: '/admin' });
      const r3 = await ad.r('POST', '/admin/reglages/email', { form: { action: 'verifier' } });
      return { pass: r1.status === 403 && r2.status === 403 && r3.status === 419 && srv.auths.length === a0, note: [r1.status, r2.status, r3.status, srv.auths.length - a0].join(' ') };
    });
    await t('EM-10', 'trop d\'essais : au-delà de 6 en 15 minutes, la page répond 429 et n\'essaie plus auprès du serveur', async () => {
      sh('resetlimits'); const st = []; for (let i = 0; i < 7; i++) st.push((await ad.post('/admin/reglages/email', { action: 'verifier' }, { from: '/admin/reglages' })).status); const a0 = srv.auths.length;
      const last = (await ad.post('/admin/reglages/email', { action: 'enregistrer', smtp_pass: GOOD }, { from: '/admin/reglages' })).status;
      return { pass: st.slice(0, 6).every(s => s === 302) && st[6] === 429 && last === 429 && srv.auths.length === a0, note: st.join(',') + ' puis ' + last };
    });
    await t('EM-11', 'site sans boîte d\'envoi configurée (pilote « log ») : la carte l\'explique, aucun champ ; un envoi forcé du formulaire est refusé proprement', async () => {
      const m = await S('admin'), pg = await m.r('GET', '/admin/reglages'), r = await m.post('/admin/reglages/email', { action: 'enregistrer', smtp_pass: GOOD }, { from: '/admin/reglages' }), after = await m.r('GET', '/admin/reglages');
      return { pass: pg.status === 200 && /n'est pas configuré sur ce site/.test(pg.body) && !field(pg.body) && r.status === 302 && /n'est pas configuré sur ce site/.test(after.body), note: pg.status + ' ' + r.status };
    });
  } finally { server.close(); sh('setsetting', 'smtp_pass_enc', ''); sh('setsetting', 'smtp_status', ''); sh('resetlimits'); fh('setfeatures', '{}'); }
};
