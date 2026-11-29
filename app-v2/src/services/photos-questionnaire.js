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
function ecrireLocal(p) { try { localStorage.setItem(cleLocale(), JSON.stringify(p)); } catch (e) { /* plein : Firestore garde */ } }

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

/** Relit les photos deja envoyees (autre appareil). */
export function chargerPhotos() {
  photosQuestionnaire.value = lireLocal();
  const u = utilisateur.peek();
  if (!u || !getApps().length) return Promise.resolve(false);
  return import('firebase/firestore').then((fs) => fs.getDoc(docRef(fs, u.uid))).then((s) => {
    const p = s.exists() ? (s.data().photos || {}) : null;
    if (p) { photosQuestionnaire.value = { ...photosQuestionnaire.peek(), ...p }; ecrireLocal(photosQuestionnaire.peek()); }
    return true;
  }).catch(() => false);
}

/** Pose (dataURL) ou retire (null) une photo. Rend true si Firestore l'a. */
export function poserPhoto(cle, dataUrl) {
  const p = { ...photosQuestionnaire.peek() };
  if (dataUrl) p[cle] = dataUrl; else delete p[cle];
  photosQuestionnaire.value = p;
  ecrireLocal(p);
  const u = utilisateur.peek();
  if (!u || !getApps().length) return Promise.resolve(false);
  return import('firebase/firestore').then((fs) => fs.setDoc(docRef(fs, u.uid),
    { photos: { [cle]: dataUrl || fs.deleteField() }, majLe: new Date().toISOString() }, { merge: true }))
    .then(() => true).catch(() => false);
}
