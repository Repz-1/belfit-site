// Seance du coach : fin d'exercice et fin de seance (28/11). Depuis la racine :
//   node tools/test-seance-coach-fin.mjs
// Prerequis : apercu construit (npx vite build --config apercu.config.js dans app-v2).
import { spawn } from 'child_process';
import { createRequire } from 'module';
import { existsSync } from 'fs';
const { chromium } = createRequire(new URL('../app-v2/package.json', import.meta.url))('playwright');
const PORT = 8132;
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', 'app-v2/apercu/construit'], { stdio: 'ignore', detached: true });
srv.unref(); await new Promise(r => setTimeout(r, 1500));
let code = 0; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) code = 1; };
const exe = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/usr/bin/google-chrome'].find(existsSync);
const nav = await chromium.launch({ executablePath: exe });
const prog = { livreLe: new Date().toISOString(), seances: [
  { id: 'sA', nom: 'Épaules + Triceps', jour: new Date().getDay(), exos: [{ id: 'e1', nom: 'Développé épaules', type: 'machine', series: 3, reps: '10-12/10-12/6-8' }] },
] };
try {
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-BE', deviceScaleFactor: 2 });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', e => ok(false, 'erreur JS ' + e.message));
  await p.goto(`http://localhost:${PORT}/stats.html`);
    await p.reload(); await p.waitForTimeout(1500);
  await p.evaluate((pr) => { window.__banc.entrainementCoach.value = pr; window.__banc.carnetCoach.value = {}; }, prog);
  await p.waitForTimeout(500);
  const plusTard = p.getByText('Plus tard'); if (await plusTard.count()) { await plusTard.first().tap(); await p.waitForTimeout(300); }
  // 29/11 : l'entrainement coach a son propre onglet (plus de bascule sur Aujourd'hui).
  ok((await p.locator('.bn-item').allInnerTexts()).join('|') === 'Alimentation|Entraînement|Stats|Coach', 'barre : Alimentation, Entraînement, Stats, Coach');
  ok(await p.locator('.ce-bascule').count() === 0, 'plus de bascule Alimentation / Entraînement');
  await p.locator('.bn-item--entrainer').tap(); await p.waitForTimeout(800);
  ok(await p.locator('.ce-a').count() === 1, 'séance du coach affichée');
  for (let i = 0; i < 3; i++) { await p.locator('.ce-coche').nth(i).tap(); await p.waitForTimeout(200); }
  // 29/11 Raci : toutes les series cochees -> l'exercice entier se replie sur une ligne.
  ok(await p.locator('.ce-a--plie').count() === 1 && await p.locator('.ce-a-tab').count() === 0, 'exercice fini : replié sur une ligne');
  const carte = await p.locator('.ce-a--plie').innerText();
  ok(/3 séries faites/.test(carte) && /10 · 10 · 6/.test(carte), 'coché par le rond : reps visées retenues (10, 10, 6)');
  await p.screenshot({ path: '/tmp/m/exo-plie.png' });
  await p.locator('.ce-a--plie').tap(); await p.waitForTimeout(300);
  ok(await p.locator('.ce-a-tab').count() === 1 && await p.locator('.ce-a-replier').count() === 1, 'toucher la ligne : l\'exercice se rouvre');
  await p.locator('.ce-a-replier').tap(); await p.waitForTimeout(300);
  ok(await p.locator('.ce-a--plie').count() === 1, '« Replier » : il se replie de nouveau');
  const c1 = await p.evaluate(() => Object.values(window.__banc.carnetCoach.value)[0]);
  ok(c1 && c1.exos.e1.series.every((y) => y.fait), 'sauvegarde automatique des 3 séries');
  await p.locator('.ce-enregistrer').tap(); await p.waitForTimeout(300);
  const c2 = await p.evaluate(() => Object.values(window.__banc.carnetCoach.value)[0]);
  ok(c2 && c2.termine === true, 'Terminer : séance marquée terminée');
  ok(/Séance enregistrée/.test(await p.locator('.ce-enregistrer').innerText()), 'bouton : séance enregistrée');
  await p.screenshot({ path: '/tmp/m/seance-finie.png' });
  // 28/11 Raci : apres « Terminer », la page repart a zero (la seance est dans Stats).
  const carte2 = await p.locator('.ce-a').innerText();
  ok(await p.locator('.ce-a-ok').count() === 1 && await p.locator('.ce-a-ok.fait').count() === 0 && await p.locator('.ce-a--plie').count() === 0, 'page remise à zéro après Terminer');
  // 29/11 Raci : rond ✓ bleu au bout de la ligne, vert une fois confirme, puis serie suivante.
  ok(!/Série 1 en cours/.test(carte2), 'plus de « Série 1 en cours »');
  await p.locator('.ce-enregistrer').tap(); await p.waitForTimeout(300);
  ok(Object.keys(await p.evaluate(() => window.__banc.carnetCoach.value)).length === 1, 'Terminer sur une page vide : rien n\'est ajouté');
  await p.locator('.ce-coche').first().tap(); await p.waitForTimeout(300);
  const c3 = await p.evaluate(() => window.__banc.carnetCoach.value);
  const cles = Object.keys(c3).sort();
  ok(cles.length === 2 && c3[cles[0]].termine && c3[cles[0]].exos.e1.series.every((y) => y.fait) && /\|sA\|2$/.test(cles[1]) && !c3[cles[1]].termine,
    'même séance refaite le même jour : nouvelle entrée, la séance terminée reste intacte');
  ok(!/Séance enregistrée/.test(await p.locator('.ce-enregistrer').innerText()), 'premier geste : le bouton redevient « Terminer ma séance »');
  // 29/11 Raci : rond ✓ bleu au bout de la ligne, vert une fois confirme, puis serie suivante.
  const avantOk = await p.locator('.ce-a-tab .ce-coche.on, .ce-a-tab .on').count();
  await p.locator('.ce-a-ok').first().tap(); await p.waitForTimeout(120);
  ok(await p.locator('.ce-a-ok.fait').count() === 1, 'rond ✓ touché : il passe au vert');
  await p.waitForTimeout(500);
  const c4 = await p.evaluate(() => window.__banc.carnetCoach.value);
  const k4 = Object.keys(c4).sort().pop();
  ok(await p.locator('.ce-a-ok.fait').count() === 0 && c4[k4].exos.e1.series.filter((y) => y.fait).length === 2, 'puis la série est cochée et la suivante prend la place');
  await p.screenshot({ path: '/tmp/m/rond-ok.png' });
} catch (e) { ok(false, e.message.split('\n')[0]); }
await nav.close(); try { process.kill(-srv.pid); } catch {}
process.exit(code);
