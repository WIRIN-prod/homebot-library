#!/bin/sh
# Builds the signed APK in Docker. Your server's addresses and its certificate go into the APK, never into git.
#   android/build.sh [path to Homebot's .env] [output folder]
# By default the app lands in dist/ beside that .env, where Homebot offers it to signed-in people.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
env_file=${1:-$here/../.env}
out=${2:-$(dirname "$env_file")/dist}
# this key signs every update: lose it and the app must be uninstalled before a new one installs
keys=${HOMEBOT_KEYS:-$HOME/.config/homebot/android}
sites=$here/app/src/main/assets/sites.txt
cert=$here/app/src/main/res/raw/homebot_ca.crt
mkdir -p "$out" "$keys" "$(dirname "$cert")"
chmod 700 "$keys"
[ -f "$keys/password" ] || (umask 077; openssl rand -hex 16 > "$keys/password")
grep '^HOMEBOT_SITES=' "$env_file" | cut -d= -f2- | tr -d '"' | tr ',' '\n' | sed 's/^ *//;s/ *$//;s:/$::' | grep '^https://' > "$sites"
docker exec ignis-caddy cat /data/caddy/pki/authorities/local/root.crt > "$cert" # the public certificate, not its key
version=$(sed -n "s/.*versionName '\(.*\)'.*/\1/p" "$here/app/build.gradle")
KEY_PASSWORD=$(cat "$keys/password") docker run --rm -e KEY_PASSWORD \
  -v "$here":/src:ro -v "$out":/out -v "$keys":/keys -v homebot-gradle:/root/.gradle \
  ghcr.io/cirruslabs/android-sdk:35 sh -ec "
    [ -f /keys/homebot.jks ] || keytool -genkeypair -keystore /keys/homebot.jks -alias homebot -keyalg RSA -keysize 4096 \
      -validity 36500 -storepass \"\$KEY_PASSWORD\" -keypass \"\$KEY_PASSWORD\" -dname CN=Homebot
    cp -r /src /build && cd /build && rm -rf out app/build .gradle
    ./gradlew --no-daemon -q lintRelease assembleRelease
    cp app/build/outputs/apk/release/app-release.apk /out/homebot.apk
    chown $(id -u):$(id -g) /out/homebot.apk /keys/homebot.jks"
echo "$version" > "$out/homebot.version"
chmod a+r "$out/homebot.apk" "$out/homebot.version"
echo "$out/homebot.apk ($version)"
