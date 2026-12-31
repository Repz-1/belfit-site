// Questionnaire du plan coach — v2 (26/09, maquettes validees par Raci).
// Suit sa banque de questions, section par section : accueil avec la
// liste des sections, une section par ecran, recapitulatif avec les
// consentements, puis envoi. Brouillon garde sur l'appareil ET dans
// Firestore : le client reprend la ou il s'est arrete, sur n'importe
// quel appareil.
import { useState, useEffect, useRef } from 'preact/hooks';
import { getApps } from 'firebase/app';
import { utilisateur } from '../services/firebase.js';
import { dossierCoach } from './BelfitPlus.jsx';
import { Entete } from './Entete.jsx';
import { Icone } from './IconesCoach.jsx';
import { useRetour } from '../services/retour.js';
import { profilBesoins, poidsCalcul } from '../store/journal.js';
import { tq } from '../i18n/questionnaire.js';
import { t } from '../i18n/index.js';
import { PREMIER_PLAN, MISE_A_JOUR, CONSENTEMENTS, LIENS_LEGAUX, repondue, lisible, dateLisible, alerteSante, allergieGrave, optionsDe , optionsAliments } from '../data/questionnaire-coach.js';
import { NOMS_ALIMENTS } from '../data/aliments.js';
import { QUESTIONNAIRE_ENTRAINEMENT, CONSENTEMENTS_ENTRAINEMENT, alerteSanteEntrainement } from '../data/questionnaire-entrainement.js';
import { photosQuestionnaire, reduirePhoto, poserPhoto, chargerPhotos } from '../services/photos-questionnaire.js';

// 23/11 : meme moteur pour le coaching ENTRAINEMENT (type 'entrainement') :
// ses questions, ses accords, son alerte sante et ses textes. Brouillon distant
// dans un champ a part (brouillonEnt) pour ne pas ecraser celui de l'alimentation.
const ENT = (type) => type === 'entrainement';
const sectionsDe = (type) => ENT(type) ? QUESTIONNAIRE_ENTRAINEMENT : type === 'maj' ? MISE_A_JOUR : PREMIER_PLAN;
const accordsDe = (type) => ENT(type) ? CONSENTEMENTS_ENTRAINEMENT : CONSENTEMENTS;
const alerteDe = (type, r) => ENT(type) ? alerteSanteEntrainement(r) : alerteSante(r);
const champBrouillon = (type) => ENT(type) ? 'brouillonEnt' : 'brouillonCoach';

// Par compte (27/09) : un autre compte sur le meme appareil ne reprend
// pas le brouillon du precedent.
const cleBrouillon = type => 'belfit_qc_brouillon_' + type + '_' + ((utilisateur.peek() || {}).uid || 'anonyme');

function prerempli(type) {
  const p = profilBesoins.value || {};
  const u = utilisateur.value || {};
  const r = {};
  const poids = p.poids || poidsCalcul.value;
  if (poids) r.poids = { valeur: String(poids) };
  if (type === 'plan') {
    if (u.displayName) r.prenom = { valeur: String(u.displayName).split(' ')[0] };
    if (u.email) r.email = { valeur: u.email };
    if (p.taille) r.taille = { valeur: String(p.taille) };
    if (p.age) r.age = { valeur: String(p.age) };
    if (p.sexe) r.sexe = { valeur: p.sexe === 'f' ? 'Femme' : 'Homme' };
  }
  if (ENT(type)) {
    // Repris du profil, puis des reponses du questionnaire alimentation s'il existe.
    const qa = (dossierCoach.peek().questionnaire || {}).reponses || {};
    const de = (id) => qa[id] && qa[id].valeur !== undefined ? { valeur: String(qa[id].valeur) } : null;
    const age = p.age ? { valeur: String(p.age) } : de('age');
    const taille = p.taille ? { valeur: String(p.taille) } : de('taille');
    const sexe = p.sexe ? { valeur: p.sexe === 'f' ? 'Femme' : 'Homme' } : de('sexe');
    if (age) r.age = age; if (taille) r.taille = taille; if (sexe) r.sexe = sexe;
  }
  return r;
}

// 01/11 Raci : un client qui revient ne repart JAMAIS d'un questionnaire vide.
// On reprend ses reponses precedentes (fiche Firestore, sinon copie de
// l'appareil) ; il verifie, modifie si besoin, puis envoie.
export function reponsesPrecedentes(uid) {
  let q = dossierCoach.value.questionnaire;
  if (!q || !q.reponses) { try { const l = JSON.parse(localStorage.getItem('belfit_qc_dernier')); if (l && l.reponses && (!l.uid || l.uid === uid)) q = l; } catch (e) { /* rien */ } }
  if (!q || !q.reponses) return null;
  const r = {};
  Object.entries(q.reponses).forEach(([id, v]) => {
    if (!v || typeof v !== 'object') return;
    const { texte, section, question, ...brut } = v;
    if (Object.keys(brut).length) r[id] = brut;
  });
  return Object.keys(r).length ? r : null;
}

function lireBrouillon(type) {
  // Deux copies : l'appareil et Firestore. On garde la plus recente.
  let local = null;
  try { const b = JSON.parse(localStorage.getItem(cleBrouillon(type))); if (b && b.rep) local = b; }
  catch (e) { /* brouillon illisible : on repart de zero */ }
  const d = ENT(type) ? null : dossierCoach.value.brouillon;   // entrainement : copie de l'appareil + Firestore (brouillonEnt)
  const distant = d && d.type === type && d.rep ? d : null;
  if (local && distant) return (distant.majLe || '') > (local.majLe || '') ? distant : local;
  return local || distant;
}

function sauverDistant(type, b) {
  const u = utilisateur.value;
  if (!u || !getApps().length) return Promise.resolve(false);
  return import('firebase/firestore').then(({ getFirestore, doc, setDoc }) =>
    setDoc(doc(getFirestore(getApps()[0]), 'users', u.uid), { [champBrouillon(type)]: { type, ...b } }, { merge: true }))
    .then(() => true);
}
// Hors reseau, la promesse Firestore attend le serveur : au bout de
// 5 s, on dit la verite, « garde sur ce telephone ».
function sauverAvecDelai(type, b) {
  return Promise.race([sauverDistant(type, b), new Promise(r => setTimeout(() => r(false), 5000))]);
}

export function effacerBrouillon(type) {
  try { localStorage.removeItem(cleBrouillon(type)); } catch (e) { /* rien */ }
}

// Affichage traduit d'une reponse (la valeur enregistree reste en francais).
const choisis = (n) => n + ' ' + tq(n > 1 ? 'choisis' : 'choisi');
function lisibleAff(q, r0) {
  const r = r0 || {};
  if (q.type === 'photos') { const n = (r.valeurs || []).length; return n ? n + ' ' + tq(n > 1 ? 'photos' : 'photo') : '—'; }
  if (q.type === 'plusieurs') return (r.valeurs || []).map(x => x === 'Autre' ? (r.autre || tq('Autre')) : tq(x)).join(', ') || '—';
  if (q.type === 'aliments') {
    const vs = r.valeurs || [];
    const connus = new Set((q.categories || []).flatMap((c) => c.options));
    const parties = (q.categories || []).map((c) => {
      const pris = c.options.filter((o) => vs.includes(o));
      return pris.length ? tq(c.nom) + ' : ' + pris.map(tq).join(', ') : '';
    }).filter(Boolean);
    const autres = vs.filter((x) => !connus.has(x));
    if (autres.length) parties.push(tq('Autres') + ' : ' + autres.join(', '));
    return parties.join(' · ') || '—';
  }
  if (r.valeur === 'Autre') return r.autre || tq('Autre');
  const v = String(r.valeur ?? '').trim();
  if (!v) return '—';
  if (q.type === 'nombre' && q.unite) return v + ' ' + tq(q.unite);
  if (q.type === 'echelle') return v + ' / 10';
  if (q.type === 'date') return dateLisible(v);
  return tq(v);
}

// ---------- Champs ----------

// Saisie directe d'un nombre (poids, taille…) : clavier numerique.
function Saisie({ q, r, maj }) {
  return (
    <div class="qc-saisie">
      <input inputMode="decimal" value={r.valeur ?? ''} placeholder="—"
        onInput={e => maj({ ...r, valeur: e.currentTarget.value.replace(/[^0-9.,]/g, '') })} />
      {q.unite && <small>{tq(q.unite)}</small>}
    </div>
  );
}

// Roulette horizontale (Raci, 26/09) : on fait defiler, le chiffre au
// centre est choisi. Un appui sur un chiffre le choisit aussi.
function Roulette({ q, r, maj }) {
  const ref = useRef(null);
  const minuteur = useRef(null);
  const nombres = [];
  for (let n = q.min; n <= q.max; n++) nombres.push(n);
  const choisi = r.valeur === undefined || r.valeur === '' ? null : +r.valeur;
  const centrer = (n, doux) => {
    const el = ref.current && ref.current.querySelector('[data-n="' + n + '"]');
    if (el) ref.current.scrollTo({ left: el.offsetLeft - ref.current.clientWidth / 2 + el.clientWidth / 2, behavior: doux ? 'smooth' : 'auto' });
  };
  useEffect(() => { if (choisi !== null) centrer(choisi, false); }, []);
  const auDefilement = () => {
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => {
      const box = ref.current; if (!box) return;
      const milieu = box.scrollLeft + box.clientWidth / 2;
      let meilleur = null, ecart = Infinity;
      box.querySelectorAll('[data-n]').forEach(el => {
        const d = Math.abs(el.offsetLeft + el.clientWidth / 2 - milieu);
        if (d < ecart) { ecart = d; meilleur = +el.dataset.n; }
      });
      if (meilleur !== null && meilleur !== choisi) maj({ ...r, valeur: String(meilleur) });
    }, 120);
  };
  return (
    <div class="qc-roulette">
      <div class="qc-roulette-piste" ref={ref} onScroll={auDefilement}>
        {nombres.map(n => (
          <button type="button" data-n={n} class={n === choisi ? 'on' : ''} aria-pressed={n === choisi}
            onClick={() => { maj({ ...r, valeur: String(n) }); centrer(n, true); }}>{n}</button>
        ))}
      </div>
      <span class="qc-roulette-repere" aria-hidden="true" />
    </div>
  );
}

function Compteur({ q, r, maj }) {
  const pas = q.pas || 1;
  const n = parseFloat(String(r.valeur ?? '').replace(',', '.'));
  const vide = isNaN(n);
  const borne = x => Math.min(q.max ?? 999, Math.max(q.min ?? 0, x));
  const bouge = d => maj({ ...r, valeur: String(+(borne((vide ? (q.defaut ?? 0) : n) + d)).toFixed(pas < 1 ? 1 : 0)).replace(/\.0$/, '') });
  return (
    <div class="qc-num">
      <button type="button" aria-label={tq('Moins')} onClick={() => bouge(-pas)}>−</button>
      <span class="qc-num-val">
        <input inputMode="decimal" value={r.valeur ?? ''} placeholder={String(q.defaut ?? '')}
          onInput={e => maj({ ...r, valeur: e.currentTarget.value })} />
        {q.unite && <small>{tq(q.unite)}</small>}
      </span>
      <button type="button" aria-label={tq('Plus')} onClick={() => bouge(pas)}>+</button>
    </div>
  );
}

// « Tes aliments » (28/09) : puces par categorie avec compteur, et une
// recherche dans la base BELFIT pour ajouter ce qui manque.
const sansAccent = (x) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function ChoixAliments({ q, r, toutes, maj }) {
  const vs = r.valeurs || [];
  const [cherche, setCherche] = useState('');
  const basculer = (o) => maj({ ...r, valeurs: vs.includes(o) ? vs.filter((x) => x !== o) : [...vs, o] });
  const connus = new Set((q.categories || []).flatMap((c) => c.options));
  const autres = vs.filter((x) => !connus.has(x));
  const n = sansAccent(cherche.trim());
  const props = n.length < 2 ? [] : NOMS_ALIMENTS.filter((nom) => sansAccent(nom).includes(n) && !vs.includes(nom)).slice(0, 6);
  return (
    <div class="qc-alim">
      {(q.categories || []).map((c) => {
        const opts = optionsAliments(c, toutes || {});
        if (!opts.length) return null;
        const pris = opts.filter((o) => vs.includes(o)).length;
        const min = Math.min(c.min || 0, opts.length);
        return (
          <div class="qc-alim-cat" data-min={min}>
            <p class="qc-alim-tete"><b>{tq(c.nom)}</b>
              <em class={pris >= min ? 'ok' : ''}>{min ? (pris >= min ? choisis(pris) : pris + ' / ' + min + ' min.') : (pris ? choisis(pris) : tq('facultatif'))}</em>
            </p>
            <div class="qc-puces">
              {opts.map((o) => (
                <button type="button" class={'qc-puce' + (vs.includes(o) ? ' on' : '')} aria-pressed={vs.includes(o)} onClick={() => basculer(o)}>{tq(o)}</button>
              ))}
            </div>
          </div>
        );
      })}
      {autres.length > 0 && (
        <div class="qc-puces qc-alim-autres">
          {autres.map((o) => <button type="button" class="qc-puce on" onClick={() => basculer(o)}>{o} ×</button>)}
        </div>
      )}
      <div class="qc-alim-cherche">
        <Icone nom="search" taille={16} />
        <input class="qc-champ" placeholder={tq('Ajouter un autre aliment…')} value={cherche} onInput={(e) => setCherche(e.currentTarget.value)} />
      </div>
      {props.length > 0 && (
        <div class="qc-alim-props">
          {props.map((nom) => <button type="button" onClick={() => { basculer(nom); setCherche(''); }}>{nom}</button>)}
        </div>
      )}
    </div>
  );
}

// Photos (questionnaire entrainement, 29/11) : un emplacement par vue.
// La reponse ne garde que la liste des emplacements remplis ; l'image vit
// dans questionnairePhotos/{uid} (services/photos-questionnaire.js).
function ChampPhotos({ q, r, maj }) {
  const [etat, setEtat] = useState('');
  const photos = photosQuestionnaire.value;
  const majListe = (k, on) => {
    const vs = new Set((r.valeurs || []).filter(x => (q.emplacements || []).some(([e]) => e === x)));
    if (on) vs.add(k); else vs.delete(k);
    maj({ ...r, valeurs: [...vs] });
  };
  const choisir = (k, f) => {
    if (!f) return;
    setEtat(tq('Envoi de la photo…'));
    reduirePhoto(f).then(d => poserPhoto(k, d)).then(ok => { majListe(k, true); setEtat(ok ? '' : tq('Photo gardée sur ce téléphone')); })
      .catch(() => setEtat(tq('Photo illisible ou trop grande. Essaie une autre.')));
  };
  return (
    <div class="qc-photos">
      {(q.emplacements || []).map(([k, lib]) => (
        <div class={'qc-photo' + (photos[k] ? ' on' : '')}>
          {photos[k]
            ? <>
                <img src={photos[k]} alt={tq(lib)} />
                <button type="button" class="qc-photo-retirer" onClick={() => { poserPhoto(k, null); majListe(k, false); }}>{tq('Retirer')}</button>
              </>
            : <label class="qc-photo-vide">
                <Icone nom="camera" taille={22} />
                <span>{tq(lib)}</span>
                <input type="file" accept="image/*" onChange={e => choisir(k, e.currentTarget.files && e.currentTarget.files[0])} />
              </label>}
        </div>
      ))}
      {etat && <p class="qc-aide">{etat}</p>}
    </div>
  );
}

function Question({ q, rep, toutes, maj, erreur }) {
  const r = rep || {};
  const opts = optionsDe(q, toutes);
  const icones = Object.fromEntries((q.options || []).filter(Array.isArray));
  const [info, setInfo] = useState(false);
  const exclusifs = q.exclusifs || (q.aucun ? [q.aucun] : []);
  const actif = o => q.type === 'plusieurs' ? (r.valeurs || []).includes(o) : r.valeur === o;
  const choisir = o => {
    if (q.type !== 'plusieurs') return maj({ ...r, valeur: o });
    let vs = r.valeurs || [];
    if (vs.includes(o)) vs = vs.filter(x => x !== o);
    else if (exclusifs.includes(o)) vs = [o];
    else vs = [...vs.filter(x => !exclusifs.includes(x)), o];
    maj({ ...r, valeurs: vs });
  };
  // Champ a preciser seulement si la question le demande (`autre`).
  const autreOuvert = !!q.autre && (q.type === 'plusieurs' ? (r.valeurs || []).includes('Autre') : r.valeur === 'Autre');
  return (
    <div class={'qc-carte' + (erreur ? ' qc-carte--err' : '')} data-facultatif={q.facultatif ? '' : undefined}>
      <p class="qc-label">{tq(q.label)}
        {q.info && (
          <button type="button" class={'qc-info' + (info ? ' on' : '')} aria-label={tq('Explication')} aria-expanded={info} onClick={() => setInfo(!info)}>
            <Icone nom="info" taille={16} />
          </button>
        )}
      </p>
      {q.info && info && <p class="qc-info-txt">{tq(q.info)}</p>}
      {q.type === 'tuiles' && (
        <div class="qc-tuiles">
          {opts.map(o => (
            <button type="button" class={'qc-tuile' + (actif(o) ? ' on' : '')} aria-pressed={actif(o)} onClick={() => choisir(o)}>
              {icones[o] && <Icone nom={icones[o]} />}<span>{tq(o)}</span>
            </button>
          ))}
        </div>
      )}
      {(q.type === 'un' || q.type === 'plusieurs') && (
        <div class="qc-puces">
          {opts.map(o => (
            <button type="button" class={'qc-puce' + (actif(o) ? ' on' : '')} aria-pressed={actif(o)} onClick={() => choisir(o)}>{tq(o)}</button>
          ))}
        </div>
      )}
      {q.type === 'plusieurs' && <p class="qc-aide">{tq('Plusieurs choix possibles')}</p>}
      {autreOuvert && (
        <input class="qc-champ" placeholder={tq('Précise…')} value={r.autre || ''} onInput={e => maj({ ...r, autre: e.currentTarget.value })} />
      )}
      {q.type === 'aliments' && <ChoixAliments q={q} r={r} toutes={toutes} maj={maj} />}
      {q.type === 'photos' && <ChampPhotos q={q} r={r} maj={maj} />}
      {q.type === 'nombre' && (q.saisie ? <Saisie q={q} r={r} maj={maj} /> : <Compteur q={q} r={r} maj={maj} />)}
      {q.type === 'roulette' && <Roulette q={q} r={r} maj={maj} />}
      {q.type === 'echelle' && (
        <>
          <div class="qc-echelle">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
              <button type="button" class={+r.valeur === n ? 'on' : ''} aria-pressed={+r.valeur === n} onClick={() => maj({ ...r, valeur: n })}>{n}</button>
            ))}
          </div>
          <div class="qc-echelle-leg"><span>{tq(q.bas)}</span><span>{tq(q.haut)}</span></div>
        </>
      )}
      {q.type === 'date' && <input class="qc-champ" type="date" value={r.valeur || ''} onInput={e => maj({ ...r, valeur: e.currentTarget.value })} />}
      {q.type === 'texte' && (
        <input class="qc-champ" type={q.clavier === 'email' ? 'email' : q.clavier === 'tel' ? 'tel' : 'text'}
          placeholder={tq(q.exemple || '')} value={r.valeur || ''} onInput={e => maj({ ...r, valeur: e.currentTarget.value })} />
      )}
      {q.type === 'long' && (
        <textarea class="qc-champ" rows={3} placeholder={tq(q.exemple || '')} value={r.valeur || ''} onInput={e => maj({ ...r, valeur: e.currentTarget.value })} />
      )}
      {q.id === 'reaction' && allergieGrave(toutes) && (
        <div class="qc-alerte-rouge"><Icone nom="shield-check" taille={16} /><span>{tq('Gonflement ou malaise\u00A0: cet aliment sera exclu à 100 % de ton plan, sans substitut risqué.')}</span></div>
      )}
      {erreur && <p class="qc-err">{tq('Réponds à cette question pour continuer.')}</p>}
    </div>
  );
}

// ---------- Questionnaire ----------

export function QuestionnaireCoach({ type, onFermer, onTermine, precedentes = null }) {
  const sections = sectionsDe(type);
  const CONSENTS = accordsDe(type);
  const b = lireBrouillon(type);
  useEffect(() => { if (ENT(type)) chargerPhotos(); }, []);
  // Pas de brouillon en cours + reponses precedentes : on part du recapitulatif pre-rempli.
  const [anciennes] = useState(() => (b ? null : ENT(type) ? precedentes : reponsesPrecedentes((utilisateur.peek() || {}).uid)));
  const [rep, setRep] = useState(() => {
    if (b && b.rep) return b.rep;
    const p = prerempli(type);
    return anciennes ? { ...p, ...anciennes, ...(p.poids ? { poids: p.poids } : {}) } : p;
  });
  const [i, setI] = useState(() => anciennes ? sections.length : (b && Math.min(b.i || 0, sections.length)) || 0);
  const [vue, setVue] = useState(() => anciennes ? 'recap' : 'accueil');            // accueil | recap
  // Liste des sections avec la section en cours deja ouverte dedans
  // (maquette validee 27/09) : plus d'ecran separe par section.
  const [ouverte, setOuverte] = useState(() => { if (anciennes) return -1; const d = (b && Math.min(b.i || 0, sections.length)) || 0; return d >= sections.length ? -1 : d; });
  const [consent, setConsent] = useState(() => (b && b.consent) || {});
  const [accordSante, setAccordSante] = useState(() => (b && b.accordSante && b.accordSante.accepte ? b.accordSante : null));
  const [caseSante, setCaseSante] = useState(false);
  const [erreurs, setErreurs] = useState({});
  const [etatSauve, setEtatSauve] = useState('ok');     // ok | envoi | local
  const minuteur = useRef(null);
  const premier = useRef(true);
  const touche = useRef(false);
  useRetour(true, () => { if (vue === 'accueil') onFermer(); else setVue('accueil'); });

  // Sauvegarde : rien n'est enregistre (ni localement ni dans Firestore)
  // tant que le consentement explicite sante n'a pas ete donne.
  useEffect(() => {
    if (premier.current) { premier.current = false; return; }
    if (!accordSante || !accordSante.accepte) return;
    const bb = { rep, i, consent, accordSante, majLe: new Date().toISOString() };
    try { localStorage.setItem(cleBrouillon(type), JSON.stringify(bb)); } catch (e) { /* Firestore prend le relais */ }
    setEtatSauve('envoi');
    clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => {
      sauverAvecDelai(type, bb).then(ok => setEtatSauve(ok ? 'ok' : 'local')).catch(() => setEtatSauve('local'));
    }, 1000);
    return () => clearTimeout(minuteur.current);
  }, [rep, i, consent, accordSante]);

  // Brouillon Firestore arrive apres l'ouverture (2e appareil).
  const distant = ENT(type) ? null : dossierCoach.value.brouillon;
  const ouvertLe = useRef((b && b.majLe) || '');
  useEffect(() => {
    if (touche.current || !distant || distant.type !== type || !distant.rep) return;
    if ((distant.majLe || '') <= ouvertLe.current) return;
    ouvertLe.current = distant.majLe;
    const d = Math.min(distant.i || 0, sections.length);
    setRep(distant.rep); setI(d); setOuverte(d >= sections.length ? -1 : d); setConsent(distant.consent || {});
  }, [distant]);

  // Section ouverte plus bas que la premiere : on l'amene en haut.
  useEffect(() => {
    try {
      const el = vue === 'accueil' && ouverte > 0 ? document.querySelector('.pg-qc .qc-bloc') : document.querySelector('.pg-qc');
      if (el) el.scrollIntoView({ block: 'start' });
    } catch (e) { /* rien */ }
  }, [vue, ouverte]);

  const maj = id => v => { touche.current = true; setRep(r => ({ ...r, [id]: v })); setErreurs(x => ({ ...x, [id]: false })); };
  const visibles = s => s.questions.filter(q => !q.si || q.si(rep));
  const complete = s => visibles(s).every(q => repondue(q, rep[q.id], rep));
  const ouvrir = k => { setErreurs({}); setOuverte(k); if (vue !== 'accueil') setVue('accueil'); };
  const valider = k => {
    const manque = {};
    visibles(sections[k]).forEach(q => { if (!repondue(q, rep[q.id], rep)) manque[q.id] = true; });
    if (Object.keys(manque).length) { setErreurs(manque); return; }
    setErreurs({});
    const n = k + 1;
    setI(x => Math.max(x, n));
    if (n >= sections.length) { setOuverte(-1); setVue('recap'); } else setOuverte(n);
  };
  const nettoyer = () => {
    const out = {};
    sections.forEach(s => visibles(s).forEach(q => { if (rep[q.id]) out[q.id] = { ...rep[q.id], texte: lisible(q, rep[q.id]), section: s.nom, question: q.label }; }));
    return out;
  };
  const Sauve = () => (
    <span class={'qc-sauve qc-sauve--' + etatSauve}>
      {etatSauve === 'ok' && <Icone nom="cloud-check" taille={15} />}
      {tq(etatSauve === 'envoi' ? 'Enregistrement…' : etatSauve === 'local' ? 'Gardé sur ce téléphone' : 'Enregistré')}
    </span>
  );
  const Segments = ({ jusque }) => (
    <div class="qc-seg">{sections.map((s, k) => <i class={k < jusque ? 'f' : k === jusque ? 'c' : ''} />)}</div>
  );

  // ----- Consentement explicite sante AVANT la premiere question (RGPD art. 9) -----
  if (!accordSante || !accordSante.accepte) {
    const partsSante = t('qc_sante_case').split('{link}');
    return (
      <div class="pg-coach pg-qc">
        <Entete sansBandeau retour={onFermer} />
        <div class="qc-haut"><span class="qc-sur">{tq(ENT(type) ? 'COACHING ENTRAÎNEMENT' : type === 'maj' ? 'MOIS SUIVANT' : 'PAIEMENT REÇU')}</span></div>
        <h1 class="qc-titre qc-titre--accueil">{t('qc_sante_titre')}</h1>
        <div class="qc-carte" style={{ padding: '18px' }}>
          <p style={{ fontSize: '14px', lineHeight: '1.6', color: '#374151', margin: '0 0 16px' }}>
            {t('qc_sante_intro')}
          </p>
          <label class="qc-consent" style={{ marginBottom: '16px' }}>
            <input type="checkbox" checked={caseSante} onChange={e => setCaseSante(e.currentTarget.checked)} />
            <span>
              {partsSante[0]}
              <a href={LIENS_LEGAUX.confidentialite} target="_blank" rel="noopener" style={{ color: '#9A6B00', fontWeight: 600 }}>{t('privacy_policy')}</a>
              {partsSante[1] || ''}
            </span>
          </label>
          <button
            type="button"
            class={'qc-cta' + (!caseSante ? ' qc-cta--gris' : '')}
            disabled={!caseSante}
            onClick={() => {
              const preuve = { accepte: true, date: new Date().toISOString(), version: '2.5' };
              setAccordSante(preuve);
            }}
          >
            {t('qc_sante_btn')}
          </button>
        </div>
      </div>
    );
  }

  // ----- Accueil : les sections, celle en cours ouverte -----
  if (vue === 'accueil') {
    const courante = Math.min(i, sections.length - 1);
    const fini = i >= sections.length;
    return (
      <div class="pg-coach pg-qc">
        <Entete sansBandeau retour={onFermer} />
        <div class="qc-haut"><span class="qc-sur">{tq(ENT(type) ? 'COACHING ENTRAÎNEMENT' : type === 'maj' ? 'MOIS SUIVANT' : 'PAIEMENT REÇU')}</span><Sauve /></div>
        <h1 class="qc-titre qc-titre--accueil">{tq(ENT(type) ? 'Ton programme d\u2019entraînement commence ici' : type === 'maj' ? 'Ton bilan du mois' : 'Ton programme commence ici')}</h1>
        <div class="qc-carte qc-liste">
          {sections.map((s, k) => {
            const ok = k < i && complete(s);
            const Etat = () => ok ? <span class="qc-ok"><Icone nom="circle-check" taille={18} /></span>
              : k === courante && !fini && (i > 0 || touche.current || b) ? <span class="qc-encours">{tq('En cours')}</span> : null;
            if (k === ouverte) return (
              <div class="qc-bloc">
                <button type="button" class="qc-ligne qc-ligne--ouverte" onClick={() => setOuverte(-1)}>
                  <span class="qc-ic"><Icone nom={s.icone} taille={17} /></span>
                  <span class="qc-ligne-nom">{tq(s.nom)}{s.facultative && <em> · {tq('facultatif')}</em>}</span>
                  <span class="qc-chev"><Icone nom="chevron-up" taille={18} /></span>
                </button>
                <div class="qc-ouvert">
                  {visibles(s).map(q => <Question key={q.id} q={q} rep={rep[q.id]} toutes={rep} maj={maj(q.id)} erreur={erreurs[q.id]} />)}
                  {Object.values(erreurs).some(Boolean) && <p class="qc-err qc-err--bas">{tq('Il manque une réponse plus haut.')}</p>}
                  <button class="qc-cta qc-cta--noir" onClick={() => valider(k)}>{tq(k === sections.length - 1 ? 'Voir le récapitulatif' : 'Continuer')}</button>
                  {s.facultative && <button class="qc-passer" onClick={() => { setErreurs({}); setI(sections.length); setOuverte(-1); setVue('recap'); }}>{tq('Passer cette section')}</button>}
                </div>
              </div>
            );
            return (
              <button type="button" class="qc-ligne" disabled={k > i} onClick={() => ouvrir(k)}>
                <span class="qc-ic"><Icone nom={s.icone} taille={17} /></span>
                <span class="qc-ligne-nom">{tq(s.nom)}{s.facultative && <em> · {tq('facultatif')}</em>}</span>
                <Etat />
              </button>
            );
          })}
        </div>
        {fini ? <button class="qc-cta" onClick={() => setVue('recap')}>{tq('Voir le récapitulatif')}</button>
          : ouverte < 0 && <button class="qc-cta" onClick={() => ouvrir(courante)}>{tq('Reprendre')} · {tq(sections[courante].nom)}</button>}
      </div>
    );
  }

  // ----- Recapitulatif + consentements K -----
  if (vue === 'recap') {
    const manqueK = CONSENTS.filter(c => c.requis && !consent[c.id]);
    return (
      <div class="pg-coach pg-qc">
        <Entete sansBandeau retour={() => ouvrir(sections.length - 1)} />
        <div class="qc-haut"><span>{tq('Récapitulatif')}</span><Sauve /></div>
        <Segments jusque={sections.length} />
        <p class="qc-sur">{tq('DERNIÈRE ÉTAPE')}</p>
        <h1 class="qc-titre">{tq(anciennes ? 'Tes réponses du mois dernier' : 'Tout est bon\u00A0?')}</h1>
        <p class="qc-sous">{tq(anciennes ? 'On a repris tes réponses précédentes. Vérifie, touche « Modifier » pour ce qui a changé (poids, objectif, horaires…), puis envoie à ton coach.' : 'Vérifie, puis envoie à ton coach.')}</p>
        {sections.map((s, k) => {
          const lignes = visibles(s).filter(q => rep[q.id] && lisible(q, rep[q.id]) !== '—');
          if (!lignes.length) return null;
          return (
            <div class="qc-carte qc-recap">
              <div class="qc-recap-tete">
                <span class="qc-ic"><Icone nom={s.icone} taille={17} /></span>
                <span class="qc-ligne-nom">{tq(s.nom)}</span>
                <button class="qc-modif" onClick={() => ouvrir(k)}>{tq('Modifier')}</button>
              </div>
              {lignes.map(q => <p class="qc-rl"><span>{tq(q.label)}</span><b>{lisibleAff(q, rep[q.id])}</b></p>)}
            </div>
          );
        })}
        {alerteDe(type, rep) && <p class="qc-alerte">{tq(ENT(type) ? 'Tu as signalé un point de santé. Demande l\u2019accord de ton médecin avant de commencer ton programme.' : 'Tu as signalé un point de santé. Montre ton plan à ton médecin avant de le commencer.')}</p>}
        <div class="qc-carte">
          {CONSENTS.map(c => {
            const liens = (c.liens || []).filter(([, cle]) => LIENS_LEGAUX[cle]);
            return (
              <label class="qc-consent">
                <input type="checkbox" checked={!!consent[c.id]} onChange={e => { touche.current = true; setConsent(x => ({ ...x, [c.id]: e.currentTarget.checked })); }} />
                <span>{tq(c.texte)}
                  {liens.length > 0 && <span class="qc-liens">{liens.map(([nom, cle], n) => <>{n > 0 && ' · '}<a href={LIENS_LEGAUX[cle]} target="_blank" rel="noopener">{tq(nom)}</a></>)}</span>}
                </span>
              </label>
            );
          })}
        </div>
        <button class={'qc-cta' + (manqueK.length ? ' qc-cta--gris' : '')} disabled={manqueK.length > 0}
          onClick={() => { if (!manqueK.length) onTermine(nettoyer(), alerteDe(type, rep), { allergieGrave: ENT(type) ? false : allergieGrave(rep), consentements: { ...consent, santePrealable: accordSante } }); }}>{tq('Envoyer à mon coach')}</button>
        <p class="qc-note">{tq(ENT(type) ? "Ton coach te renverra ton programme d'entraînement dans l'app." : "Tu recevras ton plan dans l'app et par e-mail.")}</p>
      </div>
    );
  }
  return null;
}
