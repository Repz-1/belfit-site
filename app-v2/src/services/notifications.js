// ============================================================
// NOTIFICATIONS (28/11, Raci) — cote app.
//
// Le client les active dans Reglages. On demande la permission du
// telephone, on enregistre le service worker dedie (/v2/push-sw.js,
// portee /v2/push/ : il ne controle aucune page), puis Firebase
// Messaging donne un jeton qu'on range dans users/{uid}.pushJetons.
// Le serveur (functions/notifications.js) envoie a ces jetons.
//
// Le choix est memorise sur le telephone, PAR COMPTE (29/11, bug Raci :
// en changeant de compte, l'invitation ne revenait pas et le nouveau
// compte n'avait aucun jeton). A chaque ouverture, si les notifications
// sont actives pour ce compte, le jeton est rafraichi en silence — jamais
// de demande de permission sans geste du client.
// ============================================================
import { signal, computed, effect } from '@preact/signals';
import { app, utilisateur } from './firebase.js';

const PORTEE = '/v2/push/';
/** Choix du compte connecte : '1' active, '0' coupees expres, absent sinon. */
const cle = () => { const u = utilisateur.peek(); return 'belfit_notifs_' + (u && u.uid ? u.uid : 'anonyme'); };
const lire = () => { try { return localStorage.getItem(cle()); } catch (e) { return null; } };
const ecrire = (v) => { try { localStorage.setItem(cle(), v); } catch (e) {} };
/** 'indispo' | 'off' | 'on' | 'bloque' | 'attente' */
export const etatNotifs = signal('off');
/** Le client a lui-meme coupe les notifications : on ne l'invite plus. */
const coupeesExpres = signal(false);
/** Vrai si la derniere activation a echoue (message sous le bouton). */
export const echecNotifs = signal(false);
/** 29/11 Raci : point qui clignote sur la roue des Parametres, puis grande
 *  carte en tete des Parametres, tant que les notifications ne sont pas
 *  activees (et que le client ne les a pas coupees lui-meme). */
export const inviterNotifs = computed(() => (etatNotifs.value === 'off' || etatNotifs.value === 'attente') && !coupeesExpres.value);

function possible() {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
}
function etatInitial() {
  if (!possible()) return 'indispo';
  if (Notification.permission === 'denied') return 'bloque';
  return lire() === '1' && Notification.permission === 'granted' ? 'on' : 'off';
}
// A chaque changement de compte : etat et invitation de CE compte.
effect(() => {
  utilisateur.value;
  etatNotifs.value = etatInitial();
  coupeesExpres.value = lire() === '0';
  echecNotifs.value = false;
});

/** Cle courte et stable d'un jeton (champ Firestore). */
function cleJeton(j) {
  let h = 0;
  for (let i = 0; i < j.length; i++) h = (h * 31 + j.charCodeAt(i)) | 0;
  return 'j' + (h >>> 0).toString(36) + j.length.toString(36);
}

/** 29/11 (bug Raci : « Activer » ne suffisait pas, il fallait toucher la
 *  bascule) : juste apres register(), le service worker est encore en
 *  installation et Firebase refuse le jeton. On attend qu'il soit actif. */
function swActif(reg) {
  if (reg.active) return Promise.resolve();
  const sw = reg.installing || reg.waiting;
  if (!sw) return Promise.resolve();
  return new Promise((ok) => {
    const fin = setTimeout(ok, 10000);
    sw.addEventListener('statechange', () => { if (sw.state === 'activated') { clearTimeout(fin); ok(); } });
  });
}

async function jeton() {
  const reg = await navigator.serviceWorker.register('/v2/push-sw.js', { scope: PORTEE });
  await swActif(reg);
  const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
  if (!(await isSupported())) throw new Error('indispo');
  return getToken(getMessaging(app), { serviceWorkerRegistration: reg });
}

async function enregistrer(j) {
  const u = utilisateur.peek();
  if (!u || !u.uid || !j) return;
  const { getFirestore, doc, setDoc } = await import('firebase/firestore');
  await setDoc(doc(getFirestore(app), 'users', u.uid), {
    pushJetons: { [cleJeton(j)]: { jeton: j, le: new Date().toISOString(), ua: navigator.userAgent.slice(0, 120) } },
  }, { merge: true });
}

/** Geste du client : demande la permission et active. Rend l'etat final. */
export async function activerNotifs() {
  if (!possible()) { etatNotifs.value = 'indispo'; return 'indispo'; }
  etatNotifs.value = 'attente';
  echecNotifs.value = false;
  try {
    const p = await Notification.requestPermission();
    if (p !== 'granted') { etatNotifs.value = p === 'denied' ? 'bloque' : 'off'; return etatNotifs.value; }
    const j = await jeton();
    await enregistrer(j);
    ecrire('1');
    coupeesExpres.value = false;
    etatNotifs.value = 'on';
  } catch (e) {
    console.warn('Notifications :', e);
    etatNotifs.value = e && e.message === 'indispo' ? 'indispo' : 'off';
    echecNotifs.value = etatNotifs.value === 'off';
  }
  return etatNotifs.value;
}

export async function desactiverNotifs() {
  ecrire('0');
  if (rappelQuotidien.peek().actif) reglerRappel({ actif: false }).catch(() => {});
  coupeesExpres.value = true;
  etatNotifs.value = 'off';
  try {
    const reg = await navigator.serviceWorker.getRegistration(PORTEE);
    const { getMessaging, getToken, deleteToken } = await import('firebase/messaging');
    const m = getMessaging(app);
    const j = reg ? await getToken(m, { serviceWorkerRegistration: reg }).catch(() => null) : null;
    if (j) {
      const u = utilisateur.peek();
      if (u && u.uid) {
        const { getFirestore, doc, updateDoc, deleteField } = await import('firebase/firestore');
        await updateDoc(doc(getFirestore(app), 'users', u.uid), { ['pushJetons.' + cleJeton(j)]: deleteField() }).catch(() => {});
      }
      await deleteToken(m).catch(() => {});
    }
  } catch (e) { /* rien : le serveur retire seul un jeton mort */ }
}

/** A l'ouverture : jeton rafraichi en silence si le client les a activees. */
export function rafraichirNotifs() {
  const essai = () => { if (utilisateur.peek() && etatInitial() === 'on') jeton().then(enregistrer).catch(() => {}); };
  setTimeout(essai, 6000);
}

// ============================================================
// RAPPEL QUOTIDIEN (29/11) — optionnel, sous la bascule des notifications.
// Ecrit users/{uid}.rappelQuotidien = { actif, heure } (heure de Bruxelles).
// Le serveur (functions/rappel-quotidien.js) envoie a l'heure choisie,
// sauf si un repas est deja note ce jour-la.
// ============================================================
export const HEURES_RAPPEL = [8, 12, 19, 21];
/** { actif: bool, heure: number } du compte connecte. */
export const rappelQuotidien = signal({ actif: false, heure: 19 });
const cleRappel = () => { const u = utilisateur.peek(); return 'belfit_rappel_' + (u && u.uid ? u.uid : 'anonyme'); };
effect(() => {
  utilisateur.value;
  let v = null;
  try { v = JSON.parse(localStorage.getItem(cleRappel()) || 'null'); } catch (e) { v = null; }
  rappelQuotidien.value = v && typeof v === 'object' ? { actif: v.actif === true, heure: HEURES_RAPPEL.includes(v.heure) ? v.heure : 19 } : { actif: false, heure: 19 };
});

/** Lit le choix enregistre sur le compte (autre telephone, reinstallation). */
export async function chargerRappel() {
  const u = utilisateur.peek();
  if (!u || !u.uid) return;
  try {
    const { getFirestore, doc, getDoc } = await import('firebase/firestore');
    const s = await getDoc(doc(getFirestore(app), 'users', u.uid));
    const r = s.exists() ? s.data().rappelQuotidien : null;
    if (r && typeof r === 'object') {
      const v = { actif: r.actif === true, heure: HEURES_RAPPEL.includes(r.heure) ? r.heure : 19 };
      rappelQuotidien.value = v;
      try { localStorage.setItem(cleRappel(), JSON.stringify(v)); } catch (e) {}
    }
  } catch (e) { /* hors-ligne : on garde le choix local */ }
}

/** Geste du client : active/coupe le rappel ou change l'heure. */
export async function reglerRappel(modif) {
  const u = utilisateur.peek();
  const v = { ...rappelQuotidien.peek(), ...modif };
  rappelQuotidien.value = v;
  try { localStorage.setItem(cleRappel(), JSON.stringify(v)); } catch (e) {}
  if (!u || !u.uid) return;
  try {
    const { getFirestore, doc, setDoc } = await import('firebase/firestore');
    await setDoc(doc(getFirestore(app), 'users', u.uid), { rappelQuotidien: { actif: v.actif === true, heure: v.heure } }, { merge: true });
  } catch (e) { console.warn('Rappel quotidien :', e); }
}
