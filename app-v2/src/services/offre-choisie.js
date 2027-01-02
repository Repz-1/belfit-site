// Lien du site vers une offre précise : /v2/?onglet=coach&offre=plan|entrainement|pack.
// Le choix reste en session pendant la connexion. Jamais dans l'app Android.
import { APP_ANDROID } from './app-android.js';

const CLE = 'belfit_offre_choisie';
const VALIDES = ['plan', 'entrainement', 'pack'];
let choix = null;

if (!APP_ANDROID && typeof location !== 'undefined') {
  try {
    const params = new URLSearchParams(location.search);
    const o = params.get('offre');
    if (VALIDES.includes(o)) {
      choix = o;
      try { sessionStorage.setItem(CLE, o); } catch (e) { /* garde en mémoire */ }
      params.delete('offre');
      const q = params.toString();
      history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
    } else {
      let garde = null;
      try { garde = sessionStorage.getItem(CLE); } catch (e) { /* rien */ }
      if (VALIDES.includes(garde)) choix = garde;
    }
  } catch (e) { /* adresse intouchable */ }
}

export const offreChoisie = () => choix;
export function oublierOffre() {
  choix = null;
  try { sessionStorage.removeItem(CLE); } catch (e) { /* rien */ }
}
