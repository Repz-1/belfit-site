/* Mesure d'audience — Google Analytics 4.
   Aucun chargement ni aucun envoi vers Google avant que la personne
   n'ait clique sur « Accepter », ni apres « Refuser ».
   Pas de publicite : ad_storage, ad_user_data et ad_personalization
   restent toujours refuses. Le choix est modifiable a tout moment via
   window.belfitGererCookies() ou un lien [data-gerer-cookies]. */
(function () {
  var ID = 'G-09CRELHCFP';
  var CLE = 'belfit_analytics';
  var gaCharge = false;
  var bandeauActif = null;

  function lireChoix() {
    try { return localStorage.getItem(CLE); } catch (e) { return null; }
  }
  function memoriser(valeur) {
    try { localStorage.setItem(CLE, valeur); } catch (e) {}
  }

  function effacerCookiesGA() {
    try {
      var cookies = document.cookie ? document.cookie.split(';') : [];
      var host = location.hostname || '';
      var domaines = ['', host];
      var parts = host.split('.');
      if (parts.length >= 2) domaines.push('.' + parts.slice(-2).join('.'));
      if (host) domaines.push('.' + host);
      for (var i = 0; i < cookies.length; i++) {
        var nom = cookies[i].split('=')[0].trim();
        if (nom === '_ga' || nom.indexOf('_ga_') === 0 || nom === '_gid') {
          for (var j = 0; j < domaines.length; j++) {
            var d = domaines[j] ? ';domain=' + domaines[j] : '';
            document.cookie = nom + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/' + d;
          }
        }
      }
    } catch (e) {}
  }

  function chargerGA() {
    window['ga-disable-' + ID] = false;
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== 'function') {
      window.gtag = function () { window.dataLayer.push(arguments); };
    }
    if (gaCharge) {
      window.gtag('consent', 'update', {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied'
      });
      return;
    }
    if (!document || typeof document.createElement !== 'function' || !document.head) return;
    gaCharge = true;
    window.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    var chargeur = document.createElement('script');
    chargeur.async = true;
    chargeur.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    document.head.appendChild(chargeur);
    window.gtag('js', new Date());
    window.gtag('config', ID);
  }

  function couperGA() {
    window['ga-disable-' + ID] = true;
    if (typeof window.gtag === 'function') {
      window.gtag('consent', 'update', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied'
      });
    }
    effacerCookiesGA();
  }

  var choixInitial = lireChoix();
  if (choixInitial === 'accepte') {
    chargerGA();
  }

  var TEXTES = {
    fr: {
      titre: 'Mesure d’audience',
      txt: "Cookies d'audience, sans pub.",
      lien: 'Confidentialité',
      non: 'Refuser',
      oui: 'Accepter'
    },
    en: {
      titre: 'Audience measurement',
      txt: 'Audience cookies, no ads.',
      lien: 'Privacy',
      non: 'Decline',
      oui: 'Accept'
    },
    nl: {
      titre: 'Bezoekersmeting',
      txt: 'Bezoekerscookies, geen reclame.',
      lien: 'Privacy',
      non: 'Weigeren',
      oui: 'Aanvaarden'
    }
  };

  // Les moteurs de recherche indexent toujours la version française.
  // Les vrais visiteurs gardent leur choix ou la langue de leur téléphone.
  function estRobot() {
    try { return /googlebot|google-inspectiontool|googleother|bingbot|duckduckbot|yandex|baiduspider|applebot|facebookexternalhit|linkedinbot|twitterbot|slurp|semrush|ahrefs|bot|crawler|spider|lighthouse/i.test(String(navigator.userAgent || '')); }
    catch (e) { return false; }
  }

  function langue() {
    if (estRobot()) return 'fr';
    var l = '';
    try { l = localStorage.getItem('belfit_v2_langue') || localStorage.getItem('repz_lang') || ''; } catch (e) {}
    if (!l) {
      // Le HTML commence toujours en français : sans choix mémorisé,
      // la langue du navigateur détermine celle du visiteur.
      if (window.BELFIT_I18N && typeof window.BELFIT_I18N.getLang === 'function') {
        l = window.BELFIT_I18N.getLang();
      } else if (window.location && /^\/coach(?:\.html)?$/.test(window.location.pathname)) {
        l = 'fr';
      } else {
        l = navigator.language || 'fr';
      }
    }
    l = String(l).slice(0, 2).toLowerCase();
    return TEXTES[l] ? l : 'fr';
  }

  function retirer() {
    if (bandeauActif && bandeauActif.parentNode) {
      bandeauActif.parentNode.removeChild(bandeauActif);
    }
    bandeauActif = null;
  }

  function afficher(forcer) {
    if (!document.body) return;
    var c = lireChoix();
    if (!forcer && (c === 'accepte' || c === 'refuse')) return;
    retirer();
    var bandeau = document.createElement('div');
    bandeau.className = 'bf-analytics';
    bandeau.setAttribute('role', 'dialog');
    var T = TEXTES[langue()];
    bandeau.setAttribute('aria-label', T.titre);
    bandeau.innerHTML =
      '<p>' + T.txt + ' <a href="/confidentialite.html">' + T.lien + '</a></p>' +
      '<div class="bf-analytics-actions">' +
      '<button type="button" data-choix="refuse">' + T.non + '</button>' +
      '<button type="button" data-choix="accepte">' + T.oui + '</button>' +
      '</div>';
    bandeau.addEventListener('click', function (e) {
      var bouton = e.target && e.target.getAttribute && e.target.getAttribute('data-choix');
      if (bouton === 'accepte') {
        memoriser('accepte');
        retirer();
        chargerGA();
      } else if (bouton === 'refuse') {
        memoriser('refuse');
        retirer();
        couperGA();
      }
    });
    bandeauActif = bandeau;
    document.body.appendChild(bandeau);
  }

  window.belfitGererCookies = function () {
    afficher(true);
  };

  if (document && typeof document.addEventListener === 'function') document.addEventListener('click', function (e) {
    var cible = e.target && e.target.closest ? e.target.closest('[data-gerer-cookies]') : null;
    if (cible) {
      e.preventDefault();
      afficher(true);
    }
  });

  try {
    window.addEventListener('langchange', function () {
      if (bandeauActif) afficher(true);
    });
  } catch (e) {}

  if (choixInitial !== 'accepte' && choixInitial !== 'refuse') {
    if (document.body) afficher(false);
    else document.addEventListener('DOMContentLoaded', function () { afficher(false); });
  }

  if (!document || typeof document.createElement !== 'function') return;
  var style = document.createElement('style');
  style.textContent =
    '.bf-analytics{position:fixed;z-index:9999;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));' +
    'max-width:520px;margin:0 auto;background:#fff;color:#16130F;border:1px solid rgba(22,19,15,.08);' +
    'border-radius:16px;box-shadow:0 8px 32px rgba(22,19,15,.16);padding:14px 14px 12px;' +
    'font-family:Satoshi,Manrope,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif}' +
    '.bf-analytics p{margin:0 0 12px;font-size:13.5px;line-height:1.45;font-weight:500}' +
    '.bf-analytics a{color:#8F6200;font-weight:700}' +
    '.bf-analytics-actions{display:flex;gap:8px;justify-content:flex-end}' +
    '.bf-analytics button{font:inherit;font-size:14px;font-weight:700;border-radius:12px;padding:10px 14px;cursor:pointer}' +
    '.bf-analytics button[data-choix="refuse"]{background:#fff;color:#16130F;border:1.5px solid rgba(22,19,15,.16)}' +
    '.bf-analytics button[data-choix="accepte"]{background:#F8CF01;color:#16130F;border:0}';
  if (document.head) document.head.appendChild(style);
  else document.addEventListener('DOMContentLoaded', function () { if (document.head) document.head.appendChild(style); });
})();
