// Supprimer UN compte BelFit (demande par e-mail / workflow manuel supprimer-compte.yml).
// Cible : une seule adresse EXACTE, saisie deux fois (email + email_confirmation).
// Reutilise functions/suppression-compte.js : supprime Firebase Auth, users/{uid}
// (+ sous-collections), questionnairePhotos/{uid}, quotasIA/{uid}, pseudo reserve,
// essaisCodes, accesOfferts, invitations non payees, alertes questionnaires,
// commandes non payees. Conserve les commandes payees (obligation comptable).
// Envoie automatiquement un e-mail de confirmation au client (si RESEND_API_KEY est present).
// Sans confirme=OUI : SIMULATION (lecture seule). Journal public : ni adresse ni uid.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const PROJET = 'repz-baf60';

const ev = process.env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')) : {};
const i = ev.inputs || {};
const email = String(i.email || '').trim().toLowerCase();
const conf = String(i.email_confirmation || '').trim().toLowerCase();
const ecrire = String(i.confirme || 'NON').trim() === 'OUI';
const stop = (m) => { console.log(m); process.exit(1); };

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const admin = require('firebase-admin');
const { supprimerCompteComplet, PROTEGES } = require('../../functions/suppression-compte.js');

if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)) stop('Une seule adresse e-mail valide attendue : arret.');
if (email !== conf) stop('email et email_confirmation differents : arret.');
if (PROTEGES.includes(email)) stop('Compte protege (proprietaire/coach) : arret.');
console.log(ecrire ? 'MODE SUPPRESSION (confirme=OUI)' : 'SIMULATION : rien ne sera supprime');

admin.initializeApp({ projectId: PROJET });
const db = admin.firestore();
const auth = admin.auth();

let u;
try { u = await auth.getUserByEmail(email); } catch (e) { stop('Compte introuvable dans Firebase Auth : rien a faire.'); }
if (String(u.email || '').toLowerCase() !== email) stop('Adresse du compte trouve differente de l\'adresse demandee : arret.');
console.log('Compte Auth trouve : 1 (adresse identique a la demande)');
console.log('Cree le :', u.metadata.creationTime, '; fournisseurs :', u.providerData.map((p) => p.providerId).join(', ') || 'aucun');

const res = await supprimerCompteComplet({
  uid: u.uid,
  email,
  db,
  auth,
  resendKey: process.env.RESEND_API_KEY || '',
  dryRun: !ecrire,
  proteger: true,
});

console.log('Bilan :', JSON.stringify(res.supprime));
if (!ecrire) {
  console.log('Simulation terminee : 1 compte serait supprime.');
  process.exit(0);
}

let resteAuth = true;
try { await auth.getUser(u.uid); } catch (e) { resteAuth = false; }
const resteUser = (await db.collection('users').doc(u.uid).get()).exists;
const restePhotos = (await db.collection('questionnairePhotos').doc(u.uid).get()).exists;
console.log(`E-mail de confirmation envoye : ${res.mailEnvoye ? 'oui' : 'non'}`);
console.log(`Controle : Auth encore present : ${resteAuth ? 'OUI (ECHEC)' : 'non'} ; users : ${resteUser ? 'OUI (ECHEC)' : 'non'} ; photos : ${restePhotos ? 'OUI (ECHEC)' : 'non'}`);
if (resteAuth || resteUser || restePhotos) process.exit(1);
