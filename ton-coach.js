/* ===== BELFIT — contenu de la section « Ton coach » (accueil) =====
 *
 * La section « Ton coach » de la page d'accueil reste MASQUEE tant que
 * ce fichier n'est pas rempli. Pour l'afficher, quand Raci a fourni le
 * contenu :
 *   1. la photo est deja indiquee dans "photo" (/img/ton-coach-raci.jpg) ;
 *   2. ecrire la bio dans "bio" (fr obligatoire ; en et nl si possible,
 *      sinon le francais s'affiche) ;
 *   3. les 3 avis clients sont deja dans "avis" (texte + prenom) ;
 *   4. passer "publier" a true.
 * S'il manque la photo, la bio ou au moins 2 avis, la section reste
 * masquee meme si "publier" vaut true.
 */
window.BELFIT_TON_COACH = {
  publier: false,

  // Photo de Raci : celle du visuel Play Store « Ton coach : Raci construit TON plan ».
  photo: "/img/ton-coach-raci.jpg",
  photoAlt: { fr: "Raci, coach BelFit", en: "Raci, BelFit coach", nl: "Raci, BelFit-coach" },
  bio: { fr: "", en: "", nl: "" },
  // Vrais avis transmis par Raci : citations exactes, gardees en francais dans toutes les langues.
  // Ne pas les traduire ni les corriger.
  avis: [
    {
      texte: "Le top du top. Très réactif. L'avantage avec le programme c'est que si je n'ai pas envie de suivre le programme à la lettre il me propose automatiquement une alternative pour rester dans la même fourchette de calories.",
      prenom: "Véronique DP"
    },
    {
      texte: "Très pratique, programme alimentaire et d'entrainement toujours à portée de main, ça change des fichiers Pdf envoyé par les coachs habituellement :)",
      prenom: "Stéphanie P."
    },
    {
      texte: "Ça fait plaisir d'avoir un programme d'entraînement précis spécifique et adapté à mes besoins. J'ai évolué dans mon développement musculaire et j'ai pu continuer à m'entraîner malgré mes blessures.",
      prenom: "Daniel P."
    }
  ],
};
