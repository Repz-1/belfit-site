# Notifications dans l'app Android (29/11/2026)

L'app Play `be.belfit.app` est une **TWA** (Bubblewrap) : elle ouvre le site
`https://www.belfit.be/v2/?source=twa` dans Chrome, sans WebView. Les
notifications sont donc les **notifications web** du site (Firebase Cloud
Messaging + `v2/push-sw.js`), déjà en place depuis v753.

## Ce qui change côté Android (version 1.0.2, code 3)

La version 1.0.1 (code 2) a été construite avec `enableNotifications: false`.
La 1.0.2 active la **délégation des notifications** :

- `android.permission.POST_NOTIFICATIONS` (Android 13+) ;
- `NotificationPermissionRequestActivity` : quand le client touche
  « Activer » dans Paramètres, Android affiche la demande de permission au
  nom de **BelFit** (et non de Chrome) ;
- les notifications s'affichent comme venant de BelFit, avec la petite icône
  `ic_notification_icon`.

Sans cette version, les notifications passent par Chrome (affichées « Chrome »,
et bloquées si Chrome n'a pas lui-même la permission de notifier).

## Construire (sur OK de Raci uniquement)

```
cd /workspace/belfit-android/twa-notifs   # copie de twa/ avec enableNotifications=true
bubblewrap build                          # demande les mots de passe de la clé d'upload
```

Puis importer `app-release-bundle.aab` dans la Play Console (test fermé
d'abord). Rien n'est publié par ce document.
