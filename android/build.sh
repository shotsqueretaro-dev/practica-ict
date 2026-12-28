#!/bin/bash
# Arma y firma el APK sin Gradle. Requiere ANDROID_HOME, KEYSTORE y KEYPASS.
set -euo pipefail
cd "$(dirname "$0")"; B=$(ls -d "$ANDROID_HOME"/build-tools/*|sort -V|tail -1); J=$(ls "$ANDROID_HOME"/platforms/*/android.jar|sort -V|tail -1)
rm -rf out; mkdir -p out/{cls,dex,assets}; cp ../www/index.html ../www/version.json out/assets/
"$B/aapt2" compile --dir res -o out/res.zip
"$B/aapt2" link -I "$J" --manifest AndroidManifest.xml -A out/assets -o out/u.apk out/res.zip
javac -nowarn --release 11 -cp "$J" -d out/cls $(find src -name '*.java')
"$B/d8" --release --min-api 26 --lib "$J" --output out/dex $(find out/cls -name '*.class')
(cd out/dex && zip -q ../u.apk classes.dex); "$B/zipalign" -f 4 out/u.apk out/a.apk
"$B/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out out/practica-ict.apk out/a.apk
"$B/apksigner" verify --verbose out/practica-ict.apk | head -4; ls -la out/practica-ict.apk
