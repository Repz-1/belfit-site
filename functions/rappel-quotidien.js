// ============================================================
// RAPPEL QUOTIDIEN (29/11, notifications Android) — optionnel.
//
// Le client l'active dans Reglages, sous « Recevoir les notifications »,
// et choisit une heure (8 h, 12 h, 19 h ou 21 h, heure de Bruxelles).
// L'app ecrit users/{uid}.rappelQuotidien = {actif: true, heure: 19}.
//
// Toutes les heures pile (Europe/Brussels), cette fonction cherche les
// comptes dont l'heure correspond et leur envoie UNE notification
// « rappel » via notifications.envoyer (memes jetons que le reste).
// On saute le compte si :
//   - le rappel n'est pas actif, ou aucun telephone enregistre ;
//   - un rappel a deja ete envoye aujourd'hui (rappelQuotidien.dernier) ;
//   - le client a deja note un repas aujourd'hui (v2Data du jour).
// Jamais d'envoi groupe hors de ce choix explicite du client.
// ============================================================
const admin = require("firebase-admin");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const notifications = require("./notifications");

const HEURES = [8, 12, 19, 21];
const FUSEAU = "Europe/Brussels";

/** Date (AAAA-MM-JJ) et heure (0-23) a Bruxelles pour un instant donne. */
function maintenantBxl(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {timeZone: FUSEAU, year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", hourCycle: "h23"}).formatToParts(d).map((x) => [x.type, x.value]));
  return {jour: `${p.year}-${p.month}-${p.day}`, heure: Number(p.hour)};
}

/** Le client a-t-il deja note un repas aujourd'hui ? (repas prevus/sautes exclus) */
function aDejaNote(data, jour) {
  const v = data && data.v2Data;
  if (!v || v.dateJour !== jour || !Array.isArray(v.repas)) return false;
  return v.repas.some((r) => r && !r.prevu && !r.saute && Array.isArray(r.ings) && r.ings.length > 0);
}

/** Faut-il envoyer le rappel a ce compte maintenant ? (pur, testable) */
function aEnvoyer(data, jour, heure) {
  const r = data && data.rappelQuotidien;
  if (!r || r.actif !== true || Number(r.heure) !== heure) return false;
  if (r.dernier === jour) return false;
  const j = data.pushJetons;
  if (!j || typeof j !== "object" || !Object.keys(j).length) return false;
  return !aDejaNote(data, jour);
}

/** Une passe : rend {vus, envoyes}. deps injectables pour les tests. */
async function passe(instant = new Date(), deps = {}) {
  const db = deps.db || admin.firestore();
  const envoyer = deps.envoyer || notifications.envoyer;
  const {jour, heure} = maintenantBxl(instant);
  if (!HEURES.includes(heure)) return {vus: 0, envoyes: 0};
  const snap = await db.collection("users").where("rappelQuotidien.heure", "==", heure).get();
  let vus = 0; let envoyes = 0;
  for (const doc of snap.docs) {
    vus++;
    const data = doc.data();
    if (!aEnvoyer(data, jour, heure)) continue;
    // Verrou du jour AVANT l'envoi : une relance de la fonction n'envoie pas deux fois.
    await doc.ref.set({rappelQuotidien: {dernier: jour}}, {merge: true});
    const r = await envoyer(doc.id, "rappel");
    if (r && r.envoyes) envoyes++;
  }
  console.log(`Rappel quotidien ${jour} ${heure}h : ${vus} vus, ${envoyes} envoyes`);
  return {vus, envoyes};
}

const rappelQuotidien = onSchedule({schedule: "0 * * * *", timeZone: FUSEAU, region: "europe-west1", maxInstances: 1},
  async () => { await passe(); });

module.exports = {rappelQuotidien, _interne: {maintenantBxl, aDejaNote, aEnvoyer, passe, HEURES}};
