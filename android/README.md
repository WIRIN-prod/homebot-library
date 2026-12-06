# Homebot for Android

A window onto your own Homebot. It tries every address in `HOMEBOT_SITES`, trusts your server's certificate authority, and keeps only your server's pages inside the app.

```sh
android/build.sh /path/to/.env      # needs Docker and the running ignis-caddy container; writes dist/homebot.apk beside the .env
```

- **Install:** open Homebot in the phone's browser, sign in, and choose **Get the Android app** in the sidebar (or copy the APK over). Needs Android 10 or newer.
- **Notifications** when an agent needs you or finishes: tap **Also notify me outside this tab**. They work while the app is open or recently in the background; Android may stop it later, and nothing arrives once it is closed.
- **Attach** uses the phone's file and photo picker. **Downloads** are saved to Downloads.
- **Share to Homebot:** in another app, share text or pictures and choose Homebot: they open in a new chat, ready to send.
- **Volume keys** scroll the terminal, chat or file on screen; turn that off in the sidebar. **Back** closes a dialog or menu first.
- **Updates:** raise `versionCode` and `versionName` in `app/build.gradle` and build again; the app then offers the update in its sidebar. Android asks you to allow Homebot to install apps the first time.

The APK contains your addresses and public certificate, so don't publish it. Rebuild if either changes. It is signed with the key in `~/.config/homebot/android/`: **back that folder up**, because without it the app must be uninstalled before a new build installs.
