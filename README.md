# Práctica ICT

App de Android para estudiar conceptos de ICT con velas reales de BTC/USDT. No opera ni es asesoría financiera.

- `src/`: la app. `engine.js` detecta zonas y arma ejercicios, `chart.js` dibuja, `lessons.js` tiene las lecciones, `app.js` las pantallas.
- `www/`: lo que descarga el teléfono. Se genera; no se edita a mano.
- `android/`: el programa instalable, que muestra `www/` y busca actualizaciones.

## Publicar una actualización
1. Cambia `src/`.
2. Sube `version` y escribe `notes` en `release.json`.
3. `node --test test/engine.test.cjs && node build.mjs`
4. Sube todo a `main`. El teléfono la descarga al abrir la app y se aplica al reiniciarla.

Si una versión no arranca dos veces seguidas, el teléfono regresa solo a la del APK.

## Nuevo APK
Solo si cambia `android/`. Sube `SHELL` en `MainActivity.java`, `versionCode` en el manifiesto y `minShell` en `release.json`. Se firma con la llave original (`KEYSTORE`, `KEYPASS`), que **nunca** se guarda en este repositorio. Con otra llave, Android pide desinstalar la app.

    ANDROID_HOME=... KEYSTORE=... KEYPASS=... android/build.sh
