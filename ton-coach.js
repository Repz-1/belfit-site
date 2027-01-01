/* ===== BELFIT — contenu de la section « Ton coach » (accueil) =====
 *
 * La section « Ton coach » de la page d'accueil reste MASQUEE tant que
 * ce fichier n'est pas rempli. Pour l'afficher, quand Raci a fourni le
 * contenu :
 *   1. la photo est deja indiquee dans "photo" (/img/ton-coach-raci.jpg) ;
 *   2. ecrire la bio dans "bio" (fr obligatoire ; en et nl si possible,
 *      sinon le francais s'affiche) ;
 *   3. ajouter 2 ou 3 vrais avis clients dans "avis" (texte + prenom),
 *      avec l'accord des clients ;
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
  avis: [
    // { texte: { fr: "", en: "", nl: "" }, prenom: { fr: "", en: "", nl: "" } },
  ],
};
