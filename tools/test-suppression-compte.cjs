// Tests unitaires de suppression complete d'un compte (RGPD art. 17).
// Aucun appel reseau, aucun compte reel : base Firestore + Auth + Resend simules en memoire.
// Depuis la racine : node tools/test-suppression-compte.cjs
const assert = require("node:assert");
const admin = require("../functions/node_modules/firebase-admin");
const {
  supprimerCompteComplet,
  creerGestionnaire,
  construireMailConfirmation,
} = require("../functions/suppression-compte.js");

function creerFausseBase(initial) {
  const store = {};
  for (const [col, docs] of Object.entries(initial)) {
    store[col] = {};
    for (const [id, data] of Object.entries(docs)) {
      store[col][id] = JSON.parse(JSON.stringify(data));
    }
  }
  const makeDoc = (col, id) => ({
    id,
    ref: null,
    async get() {
      const exists = !!(store[col] && Object.prototype.hasOwnProperty.call(store[col], id));
      return {exists, id, ref: makeDoc(col, id), data: () => (exists ? store[col][id] : undefined)};
    },
    async delete() {
      if (store[col]) delete store[col][id];
    },
    async set(obj, opts) {
      if (!store[col]) store[col] = {};
      const cur = (opts && opts.merge && store[col][id]) ? {...store[col][id]} : {};
      for (const [k, v] of Object.entries(obj)) {
        if (v && v.constructor && v.constructor.name === "DeleteTransform") delete cur[k];
        else cur[k] = v;
      }
      store[col][id] = cur;
    },
  });
  const makeQuery = (col, filters) => ({
    where(field, op, val) {
      return makeQuery(col, [...filters, {field, op, val}]);
    },
    async get() {
      const docs = [];
      const entries = Object.entries(store[col] || {});
      const docIdField = admin.firestore.FieldPath.documentId();
      for (const [id, data] of entries) {
        let match = true;
        for (const f of filters) {
          const actual = (f.field === docIdField || (f.field && f.field._segments && f.field._segments[0] === "__name__"))
            ? id : data[f.field];
          if (f.op === "==" && actual !== f.val) match = false;
          if (f.op === ">=" && !(String(actual) >= String(f.val))) match = false;
          if (f.op === "<=" && !(String(actual) <= String(f.val))) match = false;
        }
        if (match) {
          const ref = makeDoc(col, id);
          docs.push({id, ref, data: () => data});
        }
      }
      return {docs, size: docs.length};
    },
  });
  return {
    _store: store,
    collection(col) {
      return {
        doc: (id) => makeDoc(col, id),
        where: (field, op, val) => makeQuery(col, [{field, op, val}]),
      };
    },
    async recursiveDelete(ref) {
      await ref.delete();
    },
  };
}

function creerFauxAuth(users) {
  const map = new Map(users.map((u) => [u.uid, {...u}]));
  return {
    _map: map,
    async deleteUser(uid) { map.delete(uid); },
    async getUser(uid) {
      if (!map.has(uid)) throw new Error("not_found");
      return map.get(uid);
    },
    async verifyIdToken(tok) {
      if (tok === "VALID_FRESH") return {uid: "u1", email: "alice.test@example.com", auth_time: Math.floor(Date.now() / 1000) - 60};
      if (tok === "VALID_OLD") return {uid: "u1", email: "alice.test@example.com", auth_time: Math.floor(Date.now() / 1000) - 7200};
      throw new Error("bad_token");
    },
  };
}

function creerFausseRes() {
  const r = {statusCode: 200, headers: {}, body: null};
  r.set = (k, v) => { r.headers[k] = v; };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  r.send = (b) => { r.body = b; return r; };
  return r;
}

(async () => {
  const etatInitial = {
    users: {
      u1: {prenom: "Alice", pseudo: "alice_bf", v2Data: {langue: "fr", repas: [{nom: "Midi"}]}, questionnaireCoach: {reponses: {poids: 65}}, pushJetons: {j1: {jeton: "abc"}}},
      u2: {prenom: "Bob", pseudo: "bob_bf", v2Data: {langue: "nl"}},
    },
    questionnairePhotos: {
      u1: {photos: {face: "data:image/jpeg;base64,AAA"}},
      u2: {photos: {face: "data:image/jpeg;base64,BBB"}},
    },
    quotasIA: {u1: {jour: "2026-12-31", n: 2}, u2: {jour: "2026-12-31", n: 1}},
    usernames: {alice_bf: {uid: "u1"}, bob_bf: {uid: "u2"}},
    essaisCodes: {u_u1: {n: 1}, u_u2: {n: 1}},
    accesOfferts: {ao1: {uid: "u1", duree: "30j"}, ao2: {uid: "u2", duree: "30j"}},
    invitations: {
      INV_UNPAID: {utilisePar: "u1", mode: "offert", note: "test"},
      INV_PAID: {utilisePar: "u1", mode: "virement", virementRecuLe: "2026-12-01T10:00:00Z", note: "note privee"},
      INV_OTHER: {utilisePar: "u2", mode: "offert"},
    },
    alertesCoach: {
      "questionnaire_u1_2026-12-01": {sujet: "Q"},
      "questEnt_u1_2026-12-02": {sujet: "QE"},
      "paiement_tr_123": {sujet: "Paiement"},
      "questionnaire_u2_2026-12-01": {sujet: "Q2"},
    },
    commandes: {
      tr_paid_u1: {uid: "u1", email: "alice.test@example.com", statut: "paid", montant: "80.00"},
      tr_open_u1: {uid: "u1", email: "alice.test@example.com", statut: "open", montant: "80.00"},
      tr_paid_u2: {uid: "u2", email: "bob.test@example.com", statut: "paid", montant: "80.00"},
    },
  };

  // Test 1 : dryRun ne supprime rien et n'envoie aucun e-mail
  const dbDry = creerFausseBase(etatInitial);
  const authDry = creerFauxAuth([{uid: "u1", email: "alice.test@example.com"}, {uid: "u2", email: "bob.test@example.com"}]);
  let mailsDry = [];
  const resDry = await supprimerCompteComplet({
    uid: "u1", email: "alice.test@example.com", db: dbDry, auth: authDry,
    envoyerMail: async (p) => { mailsDry.push(p); return {ok: true}; }, dryRun: true,
  });
  assert.strictEqual(resDry.dryRun, true);
  assert.strictEqual(resDry.commandesConservees, 1);
  assert.strictEqual(mailsDry.length, 0);
  assert.ok(dbDry._store.users.u1, "dryRun conserve users/u1");
  assert.ok(authDry._map.has("u1"), "dryRun conserve Auth u1");
  console.log("✓ Test 1 : simulation (dryRun) ne supprime rien et n'envoie aucun e-mail");

  // Test 2 : suppression complete via HTTP supprimerMonCompte
  const db = creerFausseBase(etatInitial);
  const auth = creerFauxAuth([{uid: "u1", email: "alice.test@example.com"}, {uid: "u2", email: "bob.test@example.com"}]);
  const mails = [];
  const handler = creerGestionnaire({
    db, auth,
    envoyerMail: async (p) => { mails.push(p); return {ok: true}; },
  });
  const res = creerFausseRes();
  await handler({
    method: "POST",
    headers: {origin: "https://www.belfit.be", authorization: "Bearer VALID_FRESH"},
    body: {langue: "fr"},
  }, res);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.ok, true);
  assert.strictEqual(res.body.mailEnvoye, true);
  assert.strictEqual(res.body.commandesConservees, 1);

  // Verifier que toutes les donnees personnelles de u1 sont supprimees
  assert.strictEqual(db._store.users.u1, undefined, "users/u1 supprime");
  assert.strictEqual(db._store.questionnairePhotos.u1, undefined, "questionnairePhotos/u1 supprime");
  assert.strictEqual(db._store.quotasIA.u1, undefined, "quotasIA/u1 supprime");
  assert.strictEqual(db._store.usernames.alice_bf, undefined, "usernames/alice_bf supprime");
  assert.strictEqual(db._store.essaisCodes.u_u1, undefined, "essaisCodes/u_u1 supprime");
  assert.strictEqual(db._store.accesOfferts.ao1, undefined, "accesOfferts/ao1 supprime");
  assert.strictEqual(db._store.invitations.INV_UNPAID, undefined, "invitation non payee supprimee");
  assert.ok(db._store.invitations.INV_PAID, "invitation payee conservee pour compta");
  assert.strictEqual(db._store.invitations.INV_PAID.note, undefined, "note privee retiree de l'invitation payee");
  assert.strictEqual(db._store.alertesCoach["questionnaire_u1_2026-12-01"], undefined, "alerte questionnaire u1 supprimee");
  assert.strictEqual(db._store.alertesCoach["questEnt_u1_2026-12-02"], undefined, "alerte questEnt u1 supprimee");
  assert.ok(db._store.alertesCoach["paiement_tr_123"], "alerte paiement conservee");
  assert.strictEqual(db._store.commandes.tr_open_u1, undefined, "commande non payee supprimee");
  assert.ok(db._store.commandes.tr_paid_u1, "commande payee conservee (obligation comptable)");
  assert.strictEqual(auth._map.has("u1"), false, "Auth u1 supprime");

  // Verifier que les donnees de u2 sont intactes
  assert.ok(db._store.users.u2 && db._store.questionnairePhotos.u2 && db._store.usernames.bob_bf && auth._map.has("u2"), "u2 totalement intact");

  // Verifier que l'e-mail est envoye UNIQUEMENT au client u1
  assert.strictEqual(mails.length, 1);
  assert.deepStrictEqual(mails[0].to, ["alice.test@example.com"]);
  assert.ok(/suppression/i.test(mails[0].subject));
  console.log("✓ Test 2 : suppression complete u1 + conservation compta + u2 intact + e-mail uniquement au client");

  // Test 3 : session trop ancienne -> 403 reauth
  const resOld = creerFausseRes();
  await handler({
    method: "POST",
    headers: {origin: "https://www.belfit.be", authorization: "Bearer VALID_OLD"},
    body: {langue: "fr"},
  }, resOld);
  assert.strictEqual(resOld.statusCode, 403);
  assert.strictEqual(resOld.body.error, "reauth");
  console.log("✓ Test 3 : session trop ancienne refusee (403 reauth)");

  // Test 4 : e-mails de confirmation en FR / EN / NL
  for (const lg of ["fr", "en", "nl"]) {
    const m = construireMailConfirmation(lg);
    assert.ok(m.subject.length > 10 && m.html.includes("contact@belfit.be") && m.text.length > 50);
  }
  console.log("✓ Test 4 : e-mails de confirmation FR / EN / NL valides");

  // Test 5 : compte protege refuse
  await assert.rejects(
    () => supprimerCompteComplet({uid: "owner", email: "contact@belfit.be", db, auth, proteger: true}),
    /compte_protege/
  );
  console.log("✓ Test 5 : compte proprietaire protege contre la suppression");
})();
