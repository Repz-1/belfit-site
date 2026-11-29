import { signal, effect } from '@preact/signals';
import { identite } from '../services/firebase.js';
import { chargerDonnees, sauvegarder } from '../services/sync.js';

// ============================================================
// CARNET DU COACHING ENTRAINEMENT (21/11, Raci).
// Ce que le client note sur le programme envoye par le coach :
//   { 'AAAA-MM-JJ|idSeance': { date, seance, le,
//       exos: { idExo: { nom, kg, detail, disques?, faites: [bool] } } } }
// Vit dans v2Data.carnetCoach (ecrivable par le client), lu par
// l'espace coach (fonction espaceCoach, champ « carnet »).
// On garde 35 jours (29/11, Raci), 120 seances au plus.
// ============================================================

export const carnetCoach = signal({});
/** Le carnet du compte a ete lu (la saisie repart alors des vrais poids). */
export const carnetCharge = signal(false);
let uidC = null, pretC = false;

effect(() => {
  const u = identite.value;
  if (!u) { pretC = false; return; }
  if (u === uidC && pretC) return;
  if (u !== uidC) { carnetCoach.value = {}; carnetCharge.value = false; }
  uidC = u; pretC = false;
  chargerDonnees(u).then((d) => {
    if (uidC !== u) return;
    const distant = (d && d.carnetCoach) || {};
    carnetCoach.value = { ...distant, ...carnetCoach.value };
    pretC = true;
    carnetCharge.value = true;
  });
});

/** 29/11 Raci : on ne garde que les 35 derniers jours (fiche du client
 *  legere : une fiche Firestore ne depasse pas 1 Mo). Pur, testable. */
export const JOURS_GARDES = 35;
export function elaguer(tout, maintenant = new Date()) {
  const lim = new Date(maintenant); lim.setDate(lim.getDate() - JOURS_GARDES);
  const l0 = lim.getFullYear() + '-' + String(lim.getMonth() + 1).padStart(2, '0') + '-' + String(lim.getDate()).padStart(2, '0');
  const garde = {};
  Object.keys(tout).sort().forEach((k) => { if (k.slice(0, 10) >= l0) garde[k] = tout[k]; });
  const cles = Object.keys(garde);
  while (cles.length > 120) delete garde[cles.shift()];
  return garde;
}

/** Enregistre une seance (remplace la meme seance du meme jour). */
export function noterSeance(cle, entree) {
  const tout = elaguer({ ...carnetCoach.value, [cle]: entree });
  carnetCoach.value = tout;
  const u = identite.value;
  if (u) sauvegarder(u, { carnetCoach: tout });
}

/** 23/11 : derniere note du client sur cet exercice (hors cle exclue). */
export function derniereNote(idExo, exclure) {
  const c = carnetCoach.value;
  for (const k of Object.keys(c).sort().reverse()) {
    if (k === exclure) continue;
    const x = c[k] && c[k].exos && c[k].exos[idExo];
    if (x && x.note) return x.note;
  }
  return '';
}

/** Derniere valeur notee pour cet exercice (hors cle exclue). */
export function dernierPour(idExo, exclure) {
  const c = carnetCoach.value;
  const cles = Object.keys(c).sort().reverse();
  for (const k of cles) {
    if (k === exclure) continue;
    const x = c[k] && c[k].exos && c[k].exos[idExo];
    if (x && (x.kg !== null && x.kg !== undefined || (x.disques && x.disques.length))) return x;
  }
  return null;
}
