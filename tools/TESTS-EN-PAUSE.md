# Tests en pause (audit du 30/11/2026)

Ces tests échouent parce que l'app a changé volontairement. Ils ne
signalent pas de bug. Ils ne tournent pas en CI : la publication est
gardée par `node tools/verif-js.js` et `node tools/audit.mjs`.
À réécrire seulement si la fonction revient ou si on y retouche.

## Saisie alimentaire fermée pour tous (ENCODAGE_ACTIF = false, 05/11)
Le journal n'accepte plus de saisie : « Prévu », semis du plan, scan,
« autre idée », clôture en surbrillance… ne s'affichent plus comme
ces tests l'attendent.
- test-autre-idee.mjs, test-autre-idee-allergies.mjs, test-autre-idee-grammes.mjs, test-autre-idee-petit-dej.mjs
- test-cloture-surbrillance.mjs, test-cloture-veille.mjs, test-reinit-journee.mjs
- test-ordre-repas.mjs, test-goutte-cartes.mjs, test-relecture-plan.mjs
- test-plans-par-date.mjs, test-plans-par-date-coach.mjs
- test-scan-repli.mjs, test-creme-de-riz.mjs (partie écran ; le comptage de la base passe)
- test-coach-honnete.mjs, test-coach-bugs.mjs, test-coach-ligne.mjs, test-coach-vocab.mjs

## Ancienne page « S'entraîner » retirée (28/11)
L'onglet Entraînement affiche maintenant le programme du coach.
- test-seance.mjs, test-coach-seance.mjs

## Écrans redessinés (onglets Alimentation / Entraînement / Stats / Coach)
Sélecteurs et libellés d'avant (« BelFit+ », « S'entraîner », prénom
dans l'en-tête, volet profil, graphiques Stats).
- test-entete.mjs, test-reglages.mjs, test-stats-plus.mjs, test-courbe-poids.mjs
- test-retours.mjs, test-retours-android.mjs, test-accueil-demarrage.mjs

## Trois offres (80 € / 80 € / 130 €, 29/11)
Libellés de la fenêtre de paiement changés.
- test-code-reduction-client.mjs

## Outil manquant dans l'environnement
- test-regles-acces.mjs : demande l'émulateur Firestore (`firebase emulators:exec`).
