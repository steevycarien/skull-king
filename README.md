# Carnet du Skull King (version publique)

Le site statique est dans `site/` (publié par GitHub Pages à chaque push sur `main`).
La synchro en direct (TV, téléphones, plume) passe par Firebase Firestore, avec une connexion anonyme automatique.

- `src/app-claude.html` : l'appli telle qu'elle existe dans Claude (source).
- `src/shim.js` : adaptateur qui fournit `window.claude.use('db' | 'user' | 'downloads')` par-dessus Firebase.
- `build.mjs` : `npm install && node build.mjs` régénère `site/index.html` et `site/claude-shim.js`.
- `site/firebase-config.js` : configuration publique du projet Firebase + empreinte du code capitaine.
- `firestore.rules` : règles de sécurité à coller dans la console Firebase.

Capitaine (peut reprendre la plume) : ouvrir une fois `https://…/?capitaine=CODE` sur son appareil.
L'empreinte se calcule avec `printf 'CODE' | sha256sum`.

Test local : `firebase emulators:start --only auth,firestore --project demo-skullking`, puis servir `site/`
avec un `firebase-config.js` qui contient `emulator:{host:"127.0.0.1",authPort:9099,firestorePort:8080}`.
