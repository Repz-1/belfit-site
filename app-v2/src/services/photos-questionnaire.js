// Photos du questionnaire entrainement (23/11, publie 29/11) : face / profil / dos et photo
// du programme actuel. L'app n'a pas de Firebase Storage : chaque photo est
// reduite (900 px max, JPEG) puis rangee dans un document A PART,
// questionnairePhotos/{uid} (jamais dans users/{uid}, que la page coach
// charge pour tous les clients). Lecture : le client lui-meme ; le coach
// passe par le serveur (espaceCoach, action photosEntrainement).
import { signal } from '@preact/signals';
import { getApps } from 'firebase/app';
import { utilisateur } from './firebase.js';

const COTE_MAX = 900;
const TAILLE_MAX = 240000;   // caracteres du dataURL (~180 Ko) : 4 photos < 1 Mo
const cleLocale = () => 'belfit_qe_photos_' + ((utilisateur.peek() || {}).uid || 'anonyme');

/** { face: dataURL, profil: ..., dos: ..., programme: ... } */
export const photosQuestionnaire = signal(lireLocal());

function lireLocal() {
  try { return JSON.parse(localStorage.getItem(cleLocale()) || '{}') || {}; } catch (e) { return {}; }
}
function ecrireLocal(p) { try { localStorage.setItem(cleLocale(), JSON.stringify(p)); return true; } catch (e) { return false; } }

// Photos pas encore envoyees : uniquement sur l'appareil jusqu'a l'envoi final.
const uidActuel = () => (utilisateur.peek() || {}).uid || 'anonyme';
const cleAttente = uid => 'belfit_qe_attente_' + uid;
const attenteMemoire = new Map();

function basePhotos() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('belfit_qe_photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('attente');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function idb(mode, fn) {
  const db = await basePhotos();
  try {
    return await new Promise((ok, ko) => {
      const tx = db.transaction('attente', mode);
      const r = fn(tx.objectStore('attente'));
      tx.oncomplete = () => ok(r && r.result);
      tx.onerror = () => ko(tx.error);
      tx.onabort = () => ko(tx.error);
    });
  } finally { db.close(); }
}
let fileIDB = Promise.resolve();
function stockerIDB(mode, fn) {
  const p = fileIDB.then(() => idb(mode, fn));
  fileIDB = p.catch(() => {});
  return p;
}

function lireAttente(uid) {
  if (attenteMemoire.has(uid)) return attenteMemoire.get(uid);
  try {
    const d = JSON.parse(localStorage.getItem(cleAttente(uid)) || '{}') || {};
    const local = JSON.parse(localStorage.getItem('belfit_qe_photos_' + uid) || '{}') || {};
    const out = {};
    (d.cles || []).forEach(k => { out[k] = local[k] || null; });
    return out;
  } catch (e) { return {}; }
}

function appliquer(base, changements) {
  const p = { ...base };
  Object.entries(changements).forEach(([k, v]) => { if (v) p[k] = v; else delete p[k]; });
  return p;
}

function garderAttente(uid, changements) {
  attenteMemoire.set(uid, changements);
  let ok = false;
  if (uidActuel() === uid) {
    const localOK = ecrireLocal(photosQuestionnaire.peek());
    try {
      if (localOK) {
        if (Object.keys(changements).length) localStorage.setItem(cleAttente(uid), JSON.stringify({ cles: Object.keys(changements) }));
        else localStorage.removeItem(cleAttente(uid));
        ok = true;
      }
    } catch (e) { ok = false; }
  }
  if (ok) {
    if (Object.keys(changements).length) {
      return stockerIDB('readwrite', st => st.delete(uid)).catch(() => {}).then(() => true);
    }
    return stockerIDB('readwrite', st => st.delete(uid)).catch(() => {}).then(() => true);
  }
  try { localStorage.removeItem(cleAttente(uid)); } catch (e) {}
  return stockerIDB('readwrite', st => Object.keys(changements).length ? st.put({ changements }, uid) : st.delete(uid))
    .then(() => true).catch(() => false);
}

/** Fichier image -> dataURL JPEG reduit. */
export function reduirePhoto(fichier) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const f = Math.min(1, COTE_MAX / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      let q = 0.75; let d = c.toDataURL('image/jpeg', q);
      while (d.length > TAILLE_MAX && q > 0.35) { q -= 0.1; d = c.toDataURL('image/jpeg', q); }
      if (d.length > TAILLE_MAX) { ko(new Error('trop grande')); return; }
      ok(d);
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('illisible')); };
    img.src = url;
  });
}

const docRef = (fs, uid) => fs.doc(fs.getFirestore(getApps()[0]), 'questionnairePhotos', uid);

/** Relit les photos deja envoyees ; les changements locaux non envoyes restent prioritaires. */
export function chargerPhotos() {
  const u = utilisateur.peek();
  const uid = uidActuel();
  photosQuestionnaire.value = appliquer(lireLocal(), lireAttente(uid));
  const local = (async () => {
    if (!attenteMemoire.has(uid)) {
      try {
        const fallback = await stockerIDB('readonly', st => st.get(uid));
        if (fallback && fallback.changements && !attenteMemoire.has(uid)) attenteMemoire.set(uid, fallback.changements);
      } catch (e) { /* IndexedDB indisponible : localStorage et memoire restent utilisables */ }
    }
    if (uidActuel() === uid) photosQuestionnaire.value = appliquer(photosQuestionnaire.peek(), lireAttente(uid));
  })();
  if (!u || !getApps().length) return local.then(() => false);
  return Promise.all([local, import('firebase/firestore').then((fs) => fs.getDoc(docRef(fs, u.uid)))]).then(([, doc]) => {
    if (uidActuel() !== uid) return false;
    const p = doc.exists() ? (doc.data().photos || {}) : {};
    photosQuestionnaire.value = appliquer({ ...lireLocal(), ...p }, lireAttente(uid));
    // Apres rechargement, les photos de secours restent dans IndexedDB.
    ecrireLocal(photosQuestionnaire.peek());
    return true;
  }).catch(() => false);
}

/** Pose (dataURL) ou retire (null) une photo, sur cet appareil uniquement. */
export function poserPhoto(cle, dataUrl) {
  const uid = uidActuel();
  const p = { ...photosQuestionnaire.peek() };
  if (dataUrl) p[cle] = dataUrl; else delete p[cle];
  photosQuestionnaire.value = p;
  return garderAttente(uid, { ...lireAttente(uid), [cle]: dataUrl || null });
}

/** Prepare les photos pour l'envoi final, apres accord du client. */
export function photosAEnvoyer(uid, reponses) {
  const changements = { ...lireAttente(uid) };
  const champs = { face: 'photos', profil: 'photos', dos: 'photos', programme: 'photoProgramme' };
  const out = {};
  Object.entries(changements).forEach(([k, v]) => {
    const r = reponses && reponses[champs[k]];
    if (!v || (r && (r.valeurs || []).includes(k))) out[k] = v;
    else out[k] = null;
  });
  return out;
}

/** Retire uniquement les changements qui viennent d'etre envoyes. */
export async function photosEnvoyees(uid, envoyees) {
  const restantes = { ...lireAttente(uid) };
  Object.entries(envoyees).forEach(([k, v]) => { if (restantes[k] === v) delete restantes[k]; });
  await garderAttente(uid, restantes);
}

/** Efface les photos locales au retrait de l'accord ou a la suppression du compte. */
export async function effacerPhotosLocales(uid) {
  attenteMemoire.delete(uid);
  try {
    localStorage.removeItem('belfit_qe_photos_' + uid);
    localStorage.removeItem(cleAttente(uid));
  } catch (e) {}
  if (uidActuel() === uid) photosQuestionnaire.value = {};
  try { await stockerIDB('readwrite', st => st.delete(uid)); } catch (e) {}
}
