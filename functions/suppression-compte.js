// ============================================================
// SUPPRESSION COMPLETE D'UN COMPTE (RGPD art. 17)
//
// Utilisee par :
//  1) la Cloud Function supprimerMonCompte (depuis Parametres -> Compte) ;
//  2) l'outil admin tools/diagnostic/supprimer-compte.mjs (demande par e-mail).
//
// Supprime toutes les donnees personnelles liees au compte :
//  - users/{uid} (+ sous-collections, journal, questionnaires, pushJetons...)
//  - questionnairePhotos/{uid}
//  - quotasIA/{uid}
//  - usernames/* pointant vers uid
//  - essaisCodes/u_{uid}
//  - accesOfferts (uid)
//  - invitations non payees (utilisePar == uid) ; si virement recu, la note est retiree
//  - alertesCoach liees aux questionnaires du compte
//  - commandes non payees (uid) ; les commandes payees sont conservees
//    uniquement pour l'obligation legale comptable
//  - compte Firebase Auth
//
// Envoie ensuite un e-mail automatique de confirmation au client (Resend),
// uniquement a l'adresse du compte supprime.
// ============================================================
const ORIGINES = require("./origines");
const {onRequest} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params");
const admin = require("firebase-admin");

const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
const EXPEDITEUR = "BELFIT <noreply@belfit.be>";
const REPONSE_A = "contact@belfit.be";

const PROTEGES = [
  "contact@belfit.be", "coach@belfit.be", "racicars@hotmail.com",
  "sh.raci@hotmail.com", "sh.ra.150714@hotmail.com", "rsh.fit.nutrition@hotmail.com",
];

const TEXTES_MAIL = {
  fr: {
    objet: "Confirmation de suppression de ton compte BelFit",
    titre: "Ton compte BelFit a bien été supprimé",
    corps: "Nous te confirmons que ton compte BelFit ainsi que tes données personnelles (profil, journal, entraînements, questionnaires, photos et notifications) ont été définitivement supprimés.",
    compta: "Si tu as effectué un paiement de coaching, seules les pièces liées à ce paiement (références de commande et de facturation) sont conservées le temps imposé par la loi comptable belge, uniquement pour cette obligation.",
    local: "Pour effacer aussi les données encore enregistrées sur ton téléphone ou ton navigateur, désinstalle l'application ou efface les données du site.",
    question: "Pour toute question : contact@belfit.be.",
  },
  en: {
    objet: "Confirmation of your BelFit account deletion",
    titre: "Your BelFit account has been deleted",
    corps: "We confirm that your BelFit account and your personal data (profile, food journal, workouts, questionnaires, photos and notifications) have been permanently deleted.",
    compta: "If you made a coaching payment, only records linked to that payment (order and invoicing references) are kept for the period required by Belgian accounting law, solely for that obligation.",
    local: "To also erase data still stored on your phone or browser, uninstall the app or clear the site data.",
    question: "For any question: contact@belfit.be.",
  },
  nl: {
    objet: "Bevestiging van verwijdering van je BelFit-account",
    titre: "Je BelFit-account is verwijderd",
    corps: "We bevestigen dat je BelFit-account en je persoonsgegevens (profiel, voedingsdagboek, trainingen, vragenlijsten, foto's en meldingen) definitief zijn verwijderd.",
    compta: "Als je een betaling voor coaching hebt gedaan, worden enkel de stukken die met die betaling verband houden (bestel- en factuurreferenties) bewaard gedurende de wettelijke boekhoudkundige termijn in België, uitsluitend voor die verplichting.",
    local: "Om ook de gegevens op je telefoon of browser te wissen, verwijder je de app of wis je de gegevens van de site.",
    question: "Voor vragen: contact@belfit.be.",
  },
};

function langueValide(l) {
  const c = String(l || "").slice(0, 2).toLowerCase();
  return TEXTES_MAIL[c] ? c : "fr";
}

function construireMailConfirmation(langue) {
  const T = TEXTES_MAIL[langueValide(langue)];
  const html = `<!doctype html><html><body style="margin:0;background:#F4F3F0"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px">
  <table width="100%" style="max-width:520px;background:#fff;border-radius:18px" cellpadding="0" cellspacing="0"><tr><td style="padding:26px;font-family:Helvetica,Arial,sans-serif;color:#16130F">
    <p style="font-size:20px;font-weight:700;margin:0 0 12px">${T.titre}</p>
    <p style="font-size:14px;line-height:1.6;color:#374151;margin:0 0 12px">${T.corps}</p>
    <p style="font-size:14px;line-height:1.6;color:#374151;margin:0 0 12px">${T.compta}</p>
    <p style="font-size:13px;line-height:1.5;color:#57514A;margin:0 0 16px">${T.local}</p>
    <p style="font-size:13px;color:#57514A;margin:0">${T.question}</p>
  </td></tr></table></td></tr></table></body></html>`;
  const text = [T.titre, "", T.corps, "", T.compta, "", T.local, "", T.question].join("\n");
  return {subject: T.objet, html, text};
}

async function envoyerResendDefaut(corps, cle) {
  if (!cle) return {ok: false, status: 0};
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {"Authorization": `Bearer ${cle}`, "Content-Type": "application/json"},
    body: JSON.stringify(corps),
  });
}

async function requetePrefixeId(db, collectionNom, prefixe) {
  try {
    const fp = admin.firestore.FieldPath.documentId();
    const snap = await db.collection(collectionNom)
      .where(fp, ">=", prefixe)
      .where(fp, "<=", prefixe + "\uf8ff")
      .get();
    return snap.docs || [];
  } catch (e) {
    return [];
  }
}

/**
 * Supprime toutes les donnees personnelles d'UN seul utilisateur.
 * Conserve uniquement les pieces comptables liees a un paiement effectue.
 */
async function supprimerCompteComplet({
  uid,
  email = "",
  langue = "",
  db,
  auth,
  envoyerMail,
  resendKey = "",
  dryRun = false,
  proteger = true,
}) {
  if (!uid || typeof uid !== "string") throw new Error("uid_invalide");
  const mailNorm = String(email || "").trim().toLowerCase();
  if (proteger && mailNorm && PROTEGES.includes(mailNorm)) {
    const err = new Error("compte_protege");
    err.code = "compte_protege";
    throw err;
  }

  const refU = db.collection("users").doc(uid);
  const snapU = await refU.get();
  const dataU = snapU.exists ? (snapU.data() || {}) : null;
  const lg = langueValide(langue || (dataU && dataU.v2Data && dataU.v2Data.langue) || (dataU && dataU.langue));

  const refPhotos = db.collection("questionnairePhotos").doc(uid);
  const snapPhotos = await refPhotos.get();

  const refQuota = db.collection("quotasIA").doc(uid);
  const snapQuota = await refQuota.get();

  const refEssais = db.collection("essaisCodes").doc("u_" + uid);
  const snapEssais = await refEssais.get();

  // Pseudonymes lies a ce compte
  const refsPseudo = new Map();
  if (dataU && dataU.pseudo) {
    const pRef = db.collection("usernames").doc(String(dataU.pseudo).toLowerCase());
    const pSnap = await pRef.get();
    if (pSnap.exists && pSnap.data() && pSnap.data().uid === uid) refsPseudo.set(pRef.id, pRef);
  }
  const snapPseudos = await db.collection("usernames").where("uid", "==", uid).get();
  (snapPseudos.docs || []).forEach((doc) => refsPseudo.set(doc.id, doc.ref));

  // Acces offerts
  const snapOfferts = await db.collection("accesOfferts").where("uid", "==", uid).get();
  const docsOfferts = snapOfferts.docs || [];

  // Invitations utilisees par ce compte
  const snapInv = await db.collection("invitations").where("utilisePar", "==", uid).get();
  const invASupprimer = [];
  const invCompta = [];
  (snapInv.docs || []).forEach((doc) => {
    const d = doc.data() || {};
    if (d.virementRecuLe) invCompta.push(doc);
    else invASupprimer.push(doc);
  });

  // Alertes coach liees aux questionnaires du client
  const alertesQ = await requetePrefixeId(db, "alertesCoach", "questionnaire_" + uid + "_");
  const alertesQE = await requetePrefixeId(db, "alertesCoach", "questEnt_" + uid + "_");
  const docsAlertes = [...alertesQ, ...alertesQE];

  // Commandes Mollie : on garde les commandes payees (obligation comptable), on supprime les non payees
  const snapCmd = await db.collection("commandes").where("uid", "==", uid).get();
  const cmdASupprimer = [];
  const cmdConservees = [];
  (snapCmd.docs || []).forEach((doc) => {
    const d = doc.data() || {};
    if (d.statut === "paid" || d.activeLe) cmdConservees.push(doc);
    else cmdASupprimer.push(doc);
  });

  const resume = {
    users: snapU.exists,
    questionnairePhotos: snapPhotos.exists,
    quotasIA: snapQuota.exists,
    essaisCodes: snapEssais.exists,
    usernames: refsPseudo.size,
    accesOfferts: docsOfferts.length,
    invitationsSupprimees: invASupprimer.length,
    invitationsComptaAnonymisees: invCompta.length,
    alertesCoach: docsAlertes.length,
    commandesNonPayeesSupprimees: cmdASupprimer.length,
    commandesConservees: cmdConservees.length,
  };

  if (dryRun) {
    return {ok: true, dryRun: true, supprime: resume, commandesConservees: cmdConservees.length, mailEnvoye: false};
  }

  // 1) Suppression des donnees Firestore
  if (snapU.exists) {
    if (typeof db.recursiveDelete === "function") await db.recursiveDelete(refU);
    else await refU.delete();
  }
  if (snapPhotos.exists) await refPhotos.delete();
  if (snapQuota.exists) await refQuota.delete();
  if (snapEssais.exists) await refEssais.delete();
  for (const ref of refsPseudo.values()) await ref.delete();
  for (const doc of docsOfferts) await doc.ref.delete();
  for (const doc of invASupprimer) await doc.ref.delete();
  for (const doc of invCompta) {
    await doc.ref.set({
      compteSupprime: true,
      note: admin.firestore.FieldValue.delete(),
    }, {merge: true});
  }
  for (const doc of docsAlertes) await doc.ref.delete();
  for (const doc of cmdASupprimer) await doc.ref.delete();

  // 2) Suppression du compte Firebase Auth
  await auth.deleteUser(uid);

  // 3) E-mail automatique de confirmation au client uniquement
  let mailEnvoye = false;
  if (mailNorm) {
    try {
      const contenu = construireMailConfirmation(lg);
      const payload = {
        from: EXPEDITEUR,
        reply_to: REPONSE_A,
        to: [mailNorm],
        subject: contenu.subject,
        html: contenu.html,
        text: contenu.text,
      };
      const fn = envoyerMail || ((p) => envoyerResendDefaut(p, resendKey));
      const r = await fn(payload);
      mailEnvoye = !!(r && r.ok);
      if (!mailEnvoye) console.warn("supprimerCompteComplet : e-mail de confirmation non envoye", r && r.status);
    } catch (e) {
      console.warn("supprimerCompteComplet : erreur e-mail de confirmation", e && e.message);
    }
  }

  return {
    ok: true,
    dryRun: false,
    supprime: resume,
    commandesConservees: cmdConservees.length,
    mailEnvoye,
  };
}

function creerGestionnaire(deps = {}) {
  return async (req, res) => {
    const origine = req.headers && req.headers.origin;
    res.set("Access-Control-Allow-Origin", ORIGINES.includes(origine) ? origine : ORIGINES[0]);
    res.set("Vary", "Origin");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") { res.status(204).send(""); return; }
    if (req.method !== "POST") { res.status(405).json({ok: false, error: "method"}); return; }

    const h = (req.get && req.get("Authorization")) || (req.headers && req.headers.authorization) || "";
    const jeton = h.startsWith("Bearer ") ? h.slice(7) : "";
    if (!jeton) { res.status(401).json({ok: false, error: "no_auth"}); return; }

    const auth = deps.auth || admin.auth();
    const db = deps.db || admin.firestore();

    let decoded;
    try {
      decoded = await auth.verifyIdToken(jeton);
    } catch (e) {
      res.status(401).json({ok: false, error: "bad_token"});
      return;
    }

    // Securite : connexion recente (< 1 heure) exigee avant suppression definitive
    const maintenant = deps.now ? deps.now() : Date.now();
    if (decoded.auth_time && (maintenant / 1000 - decoded.auth_time) > 3600) {
      res.status(403).json({ok: false, error: "reauth"});
      return;
    }

    try {
      let email = decoded.email || "";
      if (!email && typeof auth.getUser === "function") {
        try { email = (await auth.getUser(decoded.uid)).email || ""; } catch (e) { /* rien */ }
      }
      const cleResend = deps.envoyerMail ? "" : (deps.resendKey !== undefined ? deps.resendKey : RESEND_API_KEY.value());
      const resultat = await supprimerCompteComplet({
        uid: decoded.uid,
        email,
        langue: req.body && req.body.langue,
        db,
        auth,
        envoyerMail: deps.envoyerMail,
        resendKey: cleResend,
        proteger: true,
      });
      res.status(200).json({
        ok: true,
        mailEnvoye: resultat.mailEnvoye,
        commandesConservees: resultat.commandesConservees,
      });
    } catch (e) {
      if (e && e.code === "compte_protege") {
        res.status(403).json({ok: false, error: "protected"});
        return;
      }
      console.error("supprimerMonCompte :", e);
      res.status(500).json({ok: false, error: "server"});
    }
  };
}

exports.supprimerMonCompte = onRequest(
  {secrets: [RESEND_API_KEY], region: "europe-west1", cors: ORIGINES, maxInstances: 5},
  creerGestionnaire(),
);
exports.supprimerCompteComplet = supprimerCompteComplet;
exports.construireMailConfirmation = construireMailConfirmation;
exports.creerGestionnaire = creerGestionnaire;
exports.PROTEGES = PROTEGES;
