#!/bin/bash
# Prepara en $WORK un APK de prueba que busca actualizaciones en un servidor local, y las versiones 2, 3 y 4.
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p "$WORK"; cp -r android www src data build.mjs release.json "$WORK/"; cd "$WORK"
export KEYSTORE=$WORK/prueba.jks KEYPASS=prueba123
keytool -genkeypair -keystore "$KEYSTORE" -alias app -keyalg RSA -keysize 2048 -validity 30 -dname CN=prueba -storepass $KEYPASS
sed -i 's#https://raw.githubusercontent.com/shotsqueretaro-dev/practica-ict/main/www/#http://10.0.2.2:8099/#' android/src/com/ictbtc/practica/MainActivity.java
sed -i 's/usesCleartextTraffic="false"/usesCleartextTraffic="true"/;s/<application /<application android:debuggable="true" /' android/AndroidManifest.xml
grep -q 10.0.2.2 android/src/com/ictbtc/practica/MainActivity.java
sed -i 's/"version": [0-9]*/"version": 1/' release.json; node build.mjs; ./android/build.sh
for v in 2 4; do sed -i "s/\"version\": [0-9]*/\"version\": $v/;s/\"notes\": \"[^\"]*\"/\"notes\": \"prueba v$v\"/" release.json; if [ $v = 4 ]; then sed -i '1i throw new Error("rota");' src/engine.js; fi; node build.mjs; mkdir -p srv$v; cp www/* srv$v/; done
mkdir -p srv3; sed 's/"version": 2/"version": 3/' srv2/version.json > srv3/version.json; (cat srv2/index.html; echo dañada) > srv3/index.html
