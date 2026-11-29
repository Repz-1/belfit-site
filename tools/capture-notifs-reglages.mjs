// Captures de l'ecran d'activation des notifications (29/11). Banc apercu :
// session SIMULEE (uid « test », prenom « Raci »), aucune ecriture reelle
// (toute requete vers Google/Firebase est coupee).
import { spawn } from 'child_process';
import { createRequire } from 'module';
const exiger = createRequire(new URL('../app-v2/package.json', import.meta.url));
const { chromium } = exiger('playwright');
const OUT = process.argv[2] || '/workspace/shots/notifications';
const srv = spawn('python3', ['-m', 'http.server', '8081', '--directory', 'app-v2/apercu/construit'], { stdio: 'ignore', detached: true });
await new Promise((r) => setTimeout(r, 1500));
let code = 0; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) code = 1; };
const nav = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });

async function ouvrir(etat) {
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-BE', deviceScaleFactor: 2 });
  await ctx.route(/googleapis\.com|firebase|gstatic\.com\/firebasejs/, (r) => r.abort());
  await ctx.addInitScript((etat) => {
    const perm = etat === 'off' ? 'default' : 'granted';
    window.Notification = function () {}; window.Notification.permission = perm;
    window.Notification.requestPermission = async () => 'granted';
    window.PushManager = window.PushManager || function () {};
    if (etat !== 'off') localStorage.setItem('belfit_notifs_test', '1');
    if (etat === 'rappel') localStorage.setItem('belfit_rappel_test', JSON.stringify({ actif: true, heure: 19 }));
  }, etat);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { console.log('ERREUR JS', e.message); code = 1; });
  await page.goto('http://localhost:8081/app.html'); await page.waitForTimeout(1800);
  await page.locator('[aria-label="Réglages"]').first().tap(); await page.waitForTimeout(800);
  return { ctx, page };
}

let { ctx, page } = await ouvrir('off');
ok(await page.locator('.rg-notif-appel').count() === 1, 'pas encore activees : carte « Active les notifications » en tete');
ok(await page.locator('.rg-rangee').filter({ hasText: 'Rappel quotidien' }).count() === 0, 'pas de rappel tant que les notifications sont coupees');
await page.screenshot({ path: OUT + '/1-invitation-activer.png' });
await ctx.close();

({ ctx, page } = await ouvrir('on'));
const sec = page.locator('.rg-section').filter({ hasText: 'Notifications' });
await sec.scrollIntoViewIfNeeded();
ok(await page.locator('.rg-bascule[aria-label="Recevoir les notifications"][aria-checked="true"]').count() === 1, 'activees : bascule allumee');
const rappel = page.locator('.rg-bascule[aria-label="Rappel quotidien"]');
ok(await rappel.count() === 1 && (await rappel.getAttribute('aria-checked')) === 'false', 'rappel quotidien propose, coupe par defaut');
await page.evaluate(() => document.querySelector('.rg-section:nth-of-type(n)') && null);
await sec.evaluate((el) => el.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + '/2-notifications-activees.png' });
await rappel.tap(); await page.waitForTimeout(400);
ok((await rappel.getAttribute('aria-checked')) === 'true', 'toucher : rappel active');
ok(await page.locator('.rg-seg button').filter({ hasText: '19 h' }).count() === 1, 'choix de l\'heure affiche (19 h par defaut)');
await page.locator('.rg-seg button').filter({ hasText: '21 h' }).tap(); await page.waitForTimeout(300);
const memo = await page.evaluate(() => localStorage.getItem('belfit_rappel_test'));
ok(/"heure":21/.test(memo) && /"actif":true/.test(memo), 'heure 21 h memorisee sur le telephone');
await sec.evaluate((el) => el.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + '/3-rappel-quotidien-21h.png' });
await ctx.close();

await nav.close(); try { process.kill(-srv.pid); } catch {} srv.kill(); process.exit(code);
