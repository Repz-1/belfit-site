// ============================================================
// NOTIFICATIONS (28/11, Raci) — sur le telephone du client, en plus de
// l'e-mail et de la bulle a l'ouverture de l'app.
//
// Quatre moments, choisis par Raci : plan alimentaire recu, programme
// d'entrainement recu, questionnaire a remplir, petit mot du coach.
// Style valide 28/11 : notification blanche, grande image en degrade
// creme -> jaune -> peche avec le logo BF (v2/notif/*.png), ton positif.
//
// Les jetons (un par telephone) sont ecrits par l'app dans
// users/{uid}.pushJetons quand le client active les notifications
// (Reglages). Messages « data » seulement : c'est le service worker de
// l'app (v2/push-sw.js) qui affiche la notification, avec l'image.
// Un jeton mort (appli desinstallee, notifications coupees) est retire.
// Ne jette jamais : une notification ratee n'annule pas un envoi de plan.
// ============================================================
const admin = require("firebase-admin");

const IMG = "https://www.belfit.be/v2/notif/";
// 30/11 (audit) : textes dans la langue du client (v2Data.langue, recopiee
// par l'app ; repli francais).
const MODELES = {
  plan: {image: "plan", url: "/v2/?onglet=premium"},
  entrainement: {image: "entrainement", url: "/v2/?onglet=entrainer"},
  questionnaire: {image: "questionnaire", url: "/v2/?onglet=entrainer"},
  message: {image: "message", url: "/v2/"},
};
const TEXTES = {
  fr: {
    plan: ["Ton nouveau plan est là", "Préparé rien que pour toi. On s'y met ?"],
    entrainement: ["Ton programme d'entraînement est là", "Tes séances t'attendent. On s'y met ?"],
    questionnaire: ["Ton questionnaire t'attend", "Quelques minutes, et ton programme te ressemble."],
    message: ["Un petit mot de Raci", ""],
  },
  en: {
    plan: ["Your new plan is here", "Made just for you. Shall we get started?"],
    entrainement: ["Your training programme is here", "Your sessions are waiting. Shall we get started?"],
    questionnaire: ["Your questionnaire is waiting", "A few minutes, and your programme fits you."],
    message: ["A quick note from Raci", ""],
  },
  nl: {
    plan: ["Je nieuwe plan is er", "Speciaal voor jou gemaakt. Zullen we beginnen?"],
    entrainement: ["Je trainingsschema is er", "Je trainingen wachten op je. Zullen we beginnen?"],
    questionnaire: ["Je vragenlijst wacht op je", "Een paar minuten, en je schema past bij jou."],
    message: ["Een berichtje van Raci", ""],
  },
};
/** Langue du compte (liste blanche), francais par defaut. */
function langueDe(d) {
  const l = String((d && d.v2Data && d.v2Data.langue) || (d && d.langue) || "").slice(0, 2);
  return TEXTES[l] ? l : "fr";
}

const MORTS = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);

/** Contenu d'une notification (pur, testable). */
function contenu(type, extra = {}, langue = "fr") {
  const m = MODELES[type];
  if (!m) return null;
  const [titre, texteDefaut] = (TEXTES[langue] || TEXTES.fr)[type];
  const texte = String(extra.texte || texteDefaut).slice(0, 180);
  return {titre: extra.titre || titre, texte, image: IMG + m.image + ".png", icone: IMG + "icone.png",
    badge: IMG + "badge.png", url: m.url, tag: "belfit-" + type, type};
}

/** Envoie a tous les telephones du compte. Rend {envoyes, appareils}. */
async function envoyer(uid, type, extra = {}) {
  if (!uid || !MODELES[type]) return {envoyes: 0, appareils: 0};
  try {
    const db = admin.firestore();
    const ref = db.collection("users").doc(uid);
    const s = await ref.get();
    const c = contenu(type, extra, langueDe(s.exists ? s.data() : null));
    const jetons = s.exists && s.data().pushJetons && typeof s.data().pushJetons === "object" ? s.data().pushJetons : {};
    const cles = Object.keys(jetons).filter((k) => jetons[k] && typeof jetons[k].jeton === "string");
    if (!cles.length) return {envoyes: 0, appareils: 0};
    const rep = await admin.messaging().sendEachForMulticast({
      tokens: cles.map((k) => jetons[k].jeton),
      data: c,
      webpush: {headers: {Urgency: "high", TTL: String(3 * 24 * 3600)}},
    });
    const morts = {};
    rep.responses.forEach((r, i) => {
      if (!r.success && r.error && MORTS.has(r.error.code)) morts["pushJetons." + cles[i]] = admin.firestore.FieldValue.delete();
    });
    if (Object.keys(morts).length) await ref.update(morts).catch(() => {});
    return {envoyes: rep.successCount, appareils: cles.length};
  } catch (e) {
    console.error("Notification", type, uid, e);
    return {envoyes: 0, appareils: 0, erreur: true};
  }
}

module.exports = {envoyer, contenu, langueDe, MODELES, TEXTES};
