// Rappel quotidien (29/11) : logique pure + une passe avec stubs. Aucun envoi reel.
process.env.GCLOUD_PROJECT = "repz-baf60";
const path = require("path");
const RACINE = path.resolve(__dirname, "..");
const R = require(path.join(RACINE, "functions", "rappel-quotidien.js"))._interne;
const N = require(path.join(RACINE, "functions", "notifications.js"));
let code = 0; const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) code = 1; };

// Heure de Bruxelles (hiver UTC+1, ete UTC+2)
let b = R.maintenantBxl(new Date("2026-11-29T18:00:00Z"));
ok(b.jour === "2026-11-29" && b.heure === 19, "hiver : 18:00 UTC = 19 h Bruxelles");
b = R.maintenantBxl(new Date("2026-07-01T17:00:00Z"));
ok(b.heure === 19, "ete : 17:00 UTC = 19 h Bruxelles");
b = R.maintenantBxl(new Date("2026-11-29T23:30:00Z"));
ok(b.jour === "2026-11-30" && b.heure === 0, "minuit passe : jour de Bruxelles");

const J = {j1: {jeton: "x"}};
const base = {rappelQuotidien: {actif: true, heure: 19}, pushJetons: J};
ok(R.aEnvoyer(base, "2026-11-29", 19), "actif, bonne heure, jeton : envoi");
ok(!R.aEnvoyer(base, "2026-11-29", 12), "autre heure : rien");
ok(!R.aEnvoyer({...base, rappelQuotidien: {actif: false, heure: 19}}, "2026-11-29", 19), "inactif : rien");
ok(!R.aEnvoyer({...base, pushJetons: {}}, "2026-11-29", 19), "sans telephone : rien");
ok(!R.aEnvoyer({...base, rappelQuotidien: {actif: true, heure: 19, dernier: "2026-11-29"}}, "2026-11-29", 19), "deja envoye aujourd'hui : rien");
const note = {dateJour: "2026-11-29", repas: [{cle: "dej", ings: [{n: "riz"}]}]};
ok(!R.aEnvoyer({...base, v2Data: note}, "2026-11-29", 19), "repas deja note : rien");
ok(R.aEnvoyer({...base, v2Data: {...note, dateJour: "2026-11-28"}}, "2026-11-29", 19), "repas note hier seulement : envoi");
ok(R.aEnvoyer({...base, v2Data: {dateJour: "2026-11-29", repas: [{prevu: true, ings: [{n: "riz"}]}]}}, "2026-11-29", 19), "repas seulement « prevu » (plan) : envoi");

const c = N.contenu("rappel");
ok(c && c.titre && c.url === "/v2/" && /plan\.png$/.test(c.image), "modele « rappel » present");
ok(N.contenu("plan").titre === "Ton nouveau plan est là", "modele « plan » inchange");

(async () => {
  const docs = {
    a: {...base},
    b: {...base, rappelQuotidien: {actif: false, heure: 19}},
    c: {...base, v2Data: note},
  };
  const ecrits = {};
  const db = {collection: () => ({where: (champ, op, val) => ({get: async () => ({docs: Object.entries(docs)
    .filter(([, d]) => d.rappelQuotidien.heure === val)
    .map(([id, d]) => ({id, data: () => d, ref: {set: async (v) => { ecrits[id] = v; }}}))})})})};
  const envois = [];
  const envoyer = async (uid, type) => { envois.push(uid + ":" + type); return {envoyes: 1, appareils: 1}; };
  let r = await R.passe(new Date("2026-11-29T18:00:00Z"), {db, envoyer});
  ok(r.vus === 3 && r.envoyes === 1 && envois.join() === "a:rappel", "passe 19 h : seul le compte actif sans repas recoit");
  ok(ecrits.a && ecrits.a.rappelQuotidien.dernier === "2026-11-29", "verrou du jour pose avant l'envoi");
  envois.length = 0;
  r = await R.passe(new Date("2026-11-29T09:00:00Z"), {db, envoyer});
  ok(r.vus === 0 && envois.length === 0, "10 h (hors choix) : aucune lecture, aucun envoi");
  process.exit(code);
})();
