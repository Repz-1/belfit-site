import { useState } from 'preact/hooks';
import { t } from '../i18n/index.js';
import { enregistrerConsentementGoogle, deconnexion } from '../services/firebase.js';

// Premiere connexion Google (RGPD) : meme case de consentement que
// l'inscription par e-mail, avant tout acces a l'app et toute synchro.
export function ConsentementGoogle() {
  const [accord, setAccord] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');

  const continuer = async () => {
    if (!accord || enCours) return;
    setEnCours(true);
    setErreur('');
    try {
      await enregistrerConsentementGoogle();
    } catch (e) {
      setErreur(t('hw_err'));
      setEnCours(false);
    }
  };

  const parts = t('register_consent').split('{link}');

  return (
    <div class="login-fond login-fond--accueil">
      <div class="login-ecran login-ecran--aurore">
        <img src="/belfit-logo-bf.png" alt="BelFit" class="login-logo" />
        <h1 class="login-titre">{t('gg_consent_titre')}</h1>
        <p style={{ fontSize: '14.5px', color: '#57514A', lineHeight: '1.55', textAlign: 'center', margin: '0 0 20px' }}>
          {t('gg_consent_sous')}
        </p>

        <div class="login-form">
          <label class="login-consent" style={{ marginBottom: '6px' }}>
            <input
              type="checkbox"
              checked={accord}
              onChange={(e) => setAccord(e.currentTarget.checked)}
            />
            <span>
              {parts[0]}
              <a href="https://www.belfit.be/confidentialite.html" target="_blank" rel="noopener">
                {t('privacy_policy')}
              </a>
              {parts[1] || ''}
            </span>
          </label>

          {erreur && <div class="login-erreur">{erreur}</div>}

          <button
            type="button"
            class="login-btn"
            disabled={!accord || enCours}
            onClick={continuer}
          >
            {enCours ? '…' : t('gg_consent_btn')}
          </button>

          <button
            type="button"
            class="login-btn-sec"
            onClick={() => deconnexion()}
          >
            {t('gg_consent_sortir')}
          </button>
        </div>
      </div>
    </div>
  );
}
