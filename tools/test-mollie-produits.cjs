// 29/11 : produits « entrainement » (80 EUR) et « pack » (130 EUR) — montants serveur, activation.
process.env.GCLOUD_PROJECT = "repz-baf60";
const path = require("path");
const RACINE = path.resolve(__dirname, "..");
const adminPath = require.resolve("firebase-admin", {paths: [path.join(RACINE, "functions")]});
const store = {}; // "col/doc" -> data
const fsStub = {collection: (c) => ({where: (champ, op, val) => ({get: async () => ({docs: Object.keys(store).filter(k => k.startsWith(c + "/") && store[k][champ] === val).map(k => ({id: k.slice(c.length + 1), data: () => store[k]}))})}), doc: (d) => { const k = c + "/" + d; return {
  get: async () => ({exists: k in store, data: () => store[k]}),
  set: async (v, o) => { store[k] = o && o.merge ? {...(store[k] || {}), ...v} : v; }, _k: k}; }})};
fsStub.runTransaction = async (fn) => fn({get: (ref) => ref.get(), set: (ref, v, o) => ref.set(v, o)});
const TOKENS = {tok: {uid: "u1", email: "Testeur@Example.TEST", email_verified: true}, autre: {uid: "u3", email: "autre@example.test", email_verified: true}, sansmail: {uid: "u4"}, nonverif: {uid: "u5", email: "testeur@example.test", email_verified: false}};
const adminStub = {auth: () => ({verifyIdToken: async (t) => { if (!(t in TOKENS)) throw new Error("x"); return TOKENS[t]; }}), firestore: () => fsStub, apps: [1], initializeApp() {}};
require.cache[adminPath] = {id: adminPath, filename: adminPath, loaded: true, exports: adminStub};
let appels = [];
let paiementRetour = null;
global.fetch = async (url, opt = {}) => { appels.push({url, body: opt.body && JSON.parse(opt.body)}); 
  if (opt.method === "POST") return {ok: true, json: async () => ({id: "tr_abc123", status: "open", mode: "test", _links: {checkout: {href: "https://mollie.test/pay"}}})};
  if (paiementRetour && paiementRetour.erreur) return {ok: false, status: paiementRetour.erreur, json: async () => ({detail: "x"})};
  return {ok: true, json: async () => paiementRetour}; };
const mol = require(path.join(RACINE, "functions", "mollie.js"));
const EE = require("events");
const rep = () => { const r = new EE(); Object.assign(r, {code: 200, body: null, headers: {}, set(k, v) { this.headers[k] = v; }, setHeader(k, v) { this.headers[k] = v; }, getHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; this.emit("finish"); return this; }, send(b) { this.body = b; this.emit("finish"); return this; }, end() { this.emit("finish"); }}); return r; };
const run = async (fn, req) => { const r = rep(); req.headers = req.headers || {}; req.header = req.get; await fn(req, r); return r; };
const ok = (c, m) => console.log((c ? "✓ " : "✗ ") + m);
const post = (type, tok = "tok") => ({method: "POST", body: {type}, get: (h) => h === "Authorization" ? "Bearer " + tok : ""});
(async () => {
  process.env.MOLLIE_API_KEY = "test_fake"; process.env.MOLLIE_TEST_EMAILS = "testeur@example.test";
  process.env.REDUCTION_DELAI_MS = "0";
  let r;
  appels = []; r = await run(mol.creerPaiementMollie, post("entrainement"));
  ok(r.code === 200 && appels[0].body.amount.value === "80.00" && appels[0].body.metadata.type === "entrainement" && appels[0].body.redirectUrl.endsWith("type=entrainement"), "entrainement : 80.00 EUR, metadata et retour « entrainement »");
  ok(store["commandes/tr_abc123"].type === "entrainement" && store["commandes/tr_abc123"].montant === "80.00", "commande entrainement notée à 80.00");
  appels = []; r = await run(mol.creerPaiementMollie, post("pack"));
  ok(r.code === 200 && appels[0].body.amount.value === "130.00" && appels[0].body.metadata.type === "pack", "pack : 130.00 EUR fixé serveur");
  appels = []; r = await run(mol.creerPaiementMollie, {...post("pack"), body: {type: "pack", code: "PROMO50"}});
  ok(r.code === 200 && appels.at(-1).body.amount.value === "130.00" && !store["commandes/tr_abc123"].code, "pack + code : code ignoré, toujours 130.00");
  appels = []; r = await run(mol.creerPaiementMollie, post("plan"));
  ok(r.code === 200 && appels[0].body.amount.value === "80.00" && appels[0].body.metadata.type === "plan", "plan : inchangé, 80.00");
  const paye = (id, uid, type, montant) => ({id, status: "paid", mode: "test", paidAt: new Date().toISOString(), amount: {value: montant}, metadata: {uid, type}});
  const vider = () => { for (const k of Object.keys(store)) delete store[k]; };
  // webhook : entrainement seul
  vider(); store["commandes/tr_e1"] = {uid: "u1", email: "testeur@example.test", source: "mollie", type: "entrainement", montant: "80.00"};
  paiementRetour = paye("tr_e1", "u1", "entrainement", "80.00"); r = await run(mol.mollieWebhook, {body: {id: "tr_e1"}});
  const u = store["users/u1"] || {};
  ok(r.code === 200 && u.questEntOuvert && u.questEntOuvert.par === "mollie" && u.questEntOuvert.commande === "tr_e1", "entrainement payé : questionnaire entrainement ouvert (questEntOuvert)");
  ok(!u.commandeCoach && !u.accesNutritionJusqu && !store["quotasIA/u1"], "entrainement payé : ni plan alimentaire, ni accès nutrition, ni IA illimitée");
  ok(!!store["commandes/tr_e1"].activeLe, "entrainement payé : commande activée une fois");
  const le1 = u.questEntOuvert.le; await run(mol.mollieWebhook, {body: {id: "tr_e1"}});
  ok(store["users/u1"].questEntOuvert.le === le1, "webhook rejoué : idempotent");
  // montant inattendu
  vider(); store["commandes/tr_e2"] = {uid: "u1", email: "testeur@example.test", source: "mollie", type: "entrainement", montant: "80.00"};
  paiementRetour = paye("tr_e2", "u1", "entrainement", "1.00"); await run(mol.mollieWebhook, {body: {id: "tr_e2"}});
  ok(!store["users/u1"], "entrainement payé avec un autre montant : rien ouvert");
  // webhook : pack
  vider(); store["commandes/tr_p1"] = {uid: "u1", email: "testeur@example.test", source: "mollie", type: "pack", montant: "130.00"};
  paiementRetour = paye("tr_p1", "u1", "pack", "130.00"); r = await run(mol.mollieWebhook, {body: {id: "tr_p1"}});
  const v = store["users/u1"] || {};
  ok(v.commandeCoach && v.commandeCoach.type === "plan" && v.commandeCoach.pack === true && v.commandeCoach.montant === "130.00 EUR", "pack payé : plan alimentaire payé (type plan, pack:true, 130.00 EUR)");
  ok(v.questEntOuvert && v.questEntOuvert.pack === true, "pack payé : questionnaire entrainement ouvert aussi");
  ok(v.accesNutritionJusqu && store["quotasIA/u1"] && store["quotasIA/u1"].illimiteJusqu, "pack payé : accès nutrition 44 j + IA illimitée");
  // retour : mollieEtat renvoie le type
  const etat = {method: "POST", body: {retour: true}, get: (h) => h === "Authorization" ? "Bearer tok" : ""};
  store["commandes/tr_p1"].creeLe = new Date().toISOString();
  r = await run(mol.mollieEtat, etat); ok(r.body.paiement && r.body.paiement.type === "pack" && r.body.paiement.activee === true, "mollieEtat (retour) : type pack, activée");
})().catch((e) => { console.log("✗ exception", e); process.exitCode = 1; }).finally(() => { setTimeout(() => process.exit(process.exitCode || 0), 50); });
