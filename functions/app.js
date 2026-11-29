// Point d'entree Firebase : reexporte toutes les functions existantes
// plus le coach, sans toucher a index.js (fichier trop gros a reecrire).
Object.assign(exports, require("./index"));
exports.coachAgent = require("./coach").coachAgent;
// Mollie (brouillon 17/10) : paiement unique 80 EUR avec Bancontact.
Object.assign(exports, require("./mollie"));
// Codes de reduction (28/10) : creation / desactivation par l'outil local (secret COACH_CODE).
Object.assign(exports, require("./reduction-admin"));
// Formulaire de contact de la vitrine (31/10, OK Raci).
exports.envoyerContact = require("./contact").envoyerContact;
// Alertes coach (01/11, OK Raci) : e-mail a contact@belfit.be au questionnaire envoye.
exports.signalerQuestionnaire = require("./alertes-coach").signalerQuestionnaire;
// Rappel quotidien optionnel (29/11, notifications Android) : choisi par le client dans Reglages.
exports.rappelQuotidien = require("./rappel-quotidien").rappelQuotidien;
