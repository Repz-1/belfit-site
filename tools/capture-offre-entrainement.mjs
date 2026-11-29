// 29/11 : captures du parcours « programme d'entrainement 80 € / pack 130 € » et
// des photos du questionnaire entrainement. Session et donnees SIMULEES (banc apercu),
// aucun appel reel : les fonctions serveur sont interceptees.
// Prerequis : apercu construit (npx vite build --config apercu.config.js dans app-v2).
import { spawn } from 'child_process';
import { createRequire } from 'module';
const { chromium } = createRequire(new URL('../app-v2/package.json', import.meta.url))('playwright');
const OUT = process.env.OUT || '/workspace/shots/questionnaire-entrainement/v771/';
const PHOTO = process.env.PHOTO || '/tmp/photo-exemple.jpg';
const srv = spawn('python3', ['-m', 'http.server', '8197', '--directory', 'app-v2/apercu/construit'], { stdio: 'ignore', detached: true });
const site = spawn('python3', ['-m', 'http.server', '8198', '--directory', '.'], { stdio: 'ignore', detached: true });
await new Promise(r => setTimeout(r, 1200));
const nav = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
let ok = true; const verif = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) ok = false; };
const appels = [];
async function contexte() {
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'fr-BE' });
  await ctx.route(/cloudfunctions\.net/, r => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    const nom = r.request().url().split('/').pop(); let corps = {}; try { corps = JSON.parse(r.request().postData() || '{}'); } catch (e) {}
    appels.push({ nom, corps });
    const rep = nom === 'creerPaiementMollie' ? { ok: true, url: 'http://localhost:8197/app.html#paiement-simule' } : { ok: true, autorise: true, mode: 'live' };
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(rep) });
  });
  await ctx.route(/firestore\.googleapis|identitytoolkit|securetoken/, r => r.abort());
  return ctx;
}
const coach = async (p) => { await p.locator('.bn-item--premium').tap(); await p.waitForTimeout(900); };
if (!process.env.SEUL5) {
// 1) Onglet Coach, client sans plan : offres 80 / 80 / 130
{
  const ctx = await contexte(); const p = await ctx.newPage();
  await p.goto('http://localhost:8197/app.html'); await p.waitForTimeout(1800);
  await coach(p);
  const ent = p.locator('.cp-offre-ent').first();
  await ent.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  const txt = await ent.innerText();
  verif(/80\s*€/.test(txt) && /130\s*€/.test(txt), 'onglet Coach : programme 80 € et pack 130 € affichés');
  await p.screenshot({ path: OUT + '01-coach-offres-80-130.png' });
  await ent.locator('button', { hasText: 'Choisir' }).nth(1).tap(); await p.waitForTimeout(600);
  const modale = await p.locator('.cp-modale').innerText();
  verif(modale.includes('Pack alimentation + entraînement · 130 €'), 'fenêtre d\'achat : « Pack alimentation + entraînement · 130 € »');
  await p.locator('.cp-elim .qc-chip', { hasText: 'Oui' }).first().tap();
  await p.locator('.cp-elim .qc-chip', { hasText: 'Non' }).nth(1).tap();
  for (const c of await p.locator('.cp-consent input').all()) await c.check();
  await p.screenshot({ path: OUT + '02-fenetre-achat-pack-130.png' });
  await p.locator('.cp-modale .cp-bt--or').tap(); await p.waitForTimeout(800);
  const pay = appels.filter(a => a.nom === 'creerPaiementMollie').pop();
  verif(pay && pay.corps.type === 'pack' && !('montant' in pay.corps) && !pay.corps.code, 'paiement demandé : type « pack », aucun montant ni code envoyé (montant fixé par le serveur)');
  await ctx.close();
}
// 2) Programme d'entrainement seul : fenetre a 80 €
{
  const ctx = await contexte(); const p = await ctx.newPage();
  await p.goto('http://localhost:8197/app.html'); await p.waitForTimeout(1800);
  await coach(p);
  await p.locator('.cp-offre-ent button', { hasText: 'Choisir' }).first().tap(); await p.waitForTimeout(600);
  const modale = await p.locator('.cp-modale').innerText();
  verif(modale.includes('Programme d\'entraînement · 80 €') && !modale.includes('IA'), 'fenêtre d\'achat : « Programme d\'entraînement · 80 € »');
  await p.screenshot({ path: OUT + '03-fenetre-achat-entrainement-80.png' });
  await ctx.close();
}
// 3) Onglet Entrainement verrouille (web) : prix + « Voir l'offre »
{
  const ctx = await contexte(); const p = await ctx.newPage();
  await p.goto('http://localhost:8197/app.html'); await p.waitForTimeout(1800);
  await p.locator('.bn-item--entrainer').tap(); await p.waitForTimeout(900);
  const t = await p.locator('.ce-voile').first().innerText().catch(() => '');
  verif(/80\s*€/.test(t) && /130\s*€/.test(t), 'Entraînement verrouillé (site) : prix 80 € / 130 €');
  await p.screenshot({ path: OUT + '04-entrainement-verrouille-web.png' });
  await ctx.close();
}
// 4) App Android (?source=twa) : aucun prix, aucun bouton d'achat
{
  const ctx = await contexte(); const p = await ctx.newPage();
  await p.goto('http://localhost:8197/app.html?source=twa'); await p.waitForTimeout(1800);
  await coach(p);
  const t1 = await p.locator('.pg-coach').first().innerText();
  await p.screenshot({ path: OUT + '05-android-coach-sans-prix.png' });
  await p.locator('.bn-item--entrainer').tap(); await p.waitForTimeout(900);
  const t2 = await p.locator('#app, body').first().innerText();
  await p.screenshot({ path: OUT + '06-android-entrainement-sans-prix.png' });
  verif(!/€/.test(t1) && !/€/.test(t2) && !/Choisir|Voir l'offre/.test(t1 + t2), 'app Android : aucun prix (€), aucun « Choisir » / « Voir l\'offre »');
  await ctx.close();
}
}
// 5) Questionnaire entrainement ouvert : carte, puis photos (face/profil/dos)
{
  const ctx = await contexte(); const p = await ctx.newPage();
  await p.goto('http://localhost:8197/app.html'); await p.waitForTimeout(1800);
  await p.evaluate(() => { const d = window.__banc.dossierCoach; d.value = { ...d.value, questEntOuvert: { le: new Date().toISOString(), par: 'mollie' }, questEnt: null }; });
  await p.locator('.bn-item--entrainer').tap(); await p.waitForTimeout(900);
  await p.screenshot({ path: OUT + '07-carte-questionnaire-ouvert.png' });
  await p.locator('.ce-quest-bt').first().tap(); await p.waitForTimeout(900);
  await p.screenshot({ path: OUT + '08-questionnaire-accueil.png' });
  // Brouillon d'exemple : partie « Toi » remplie, on reprend a « Ton objectif ».
  await p.locator('.qc-retour, button[aria-label]').first().tap().catch(() => {});
  await p.evaluate(() => localStorage.setItem('belfit_qc_brouillon_entrainement_test', JSON.stringify({ i: 1, majLe: new Date().toISOString(),
    rep: { age: { valeur: '30' }, sexe: { valeur: 'Homme' }, taille: { valeur: '180' }, poids: { valeur: '78' }, travail: { valeur: 'Debout' }, horaires: { valeur: 'Journée classique' }, stress: { valeur: 4 } } })));
  await p.reload(); await p.waitForTimeout(1800);
  await p.evaluate(() => { const d = window.__banc.dossierCoach; d.value = { ...d.value, questEntOuvert: { le: new Date().toISOString(), par: 'mollie' }, questEnt: null }; });
  await p.locator('.bn-item--entrainer').tap(); await p.waitForTimeout(900);
  await p.locator('.ce-quest-bt').first().tap(); await p.waitForTimeout(1200);
  const champ = p.locator('.qc-photos').first();
  verif(await champ.count() > 0, 'questionnaire : champ photos face / profil / dos présent');
  if (await champ.count()) {
    await champ.scrollIntoViewIfNeeded();
    await champ.locator('input[type=file]').first().setInputFiles(PHOTO); await p.waitForTimeout(1500);
    verif(await champ.locator('img').count() === 1, 'photo d\'exemple ajoutée (réduite, gardée sur l\'appareil — Firestore non joignable dans le banc)');
    await p.screenshot({ path: OUT + '09-questionnaire-photos.png' });
  }
  await ctx.close();
}
if (!process.env.SEUL5)
// 6) Site : section Offre en FR / EN / NL
for (const lg of ['fr', 'en', 'nl']) {
  const ctx = await nav.newContext({ viewport: { width: 1280, height: 900 }, locale: lg });
  const p = await ctx.newPage();
  await p.addInitScript((l) => { try { localStorage.setItem('repz_lang', l); } catch (e) {} }, lg);
  await p.goto('http://localhost:8198/index.html#offre'); await p.waitForTimeout(1200);
  const o = p.locator('#offre'); await o.scrollIntoViewIfNeeded();
  const t = await o.innerText();
  verif(/80/.test(t) && /130/.test(t) && (await o.locator('.offer-card').count()) === 3, 'site ' + lg.toUpperCase() + ' : 3 offres, 80 € et 130 € affichés');
  await o.screenshot({ path: OUT + '10-site-offre-' + lg + '.png' });
  await ctx.close();
}
await nav.close(); try { process.kill(-srv.pid); process.kill(-site.pid); } catch (e) {}
process.exit(ok ? 0 : 1);
