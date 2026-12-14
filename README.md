# Kitty Player

A personal music PAW for a phone. Songs you add stay on the device. There is no Kitty Player account.

## On a phone

Use the phone’s own browser, not an in-app browser from another app. On Android that is Chrome. On an iPhone that is Safari. Kitty Player may work on an iPhone too: there is no separate iPhone app, so add the page to the Home Screen and try it. Adding songs and keeping the queue going with the screen off is more settled on Android.

1. Open the Kitty Player link.
2. On Android, tap the Chrome menu (three dots) and **Install app**. If that row is missing, choose **Add to Home screen**. On an iPhone, tap Share, then **Add to Home Screen**.
3. Open Kitty Player from the new home-screen icon.

**Install app** shows up once the page is loaded over HTTPS. If it never appears on Android, update Chrome and reload once.

On Violet Echoes the same app is at `/player/` (`https://violetechoes.ai/player/` and `https://violetechoes.vercel.app/player/`). Songs still stay on the phone. A library already imported on another address does not come with you; add the songs again on this one. Rebuild that copy with `npm run build:echoes`.

### Android app

The sideload APK uses this same screen and a native player, so the queue keeps going with the screen off. Download the APK from the GitHub Releases page, open it, and allow installs when Android asks. Then open Kitty Player and tap Add folder. The songs stay in that folder. The app does not change the files.

In Android settings, set Kitty Player’s battery use to Unrestricted. If the home-screen icon is still the browser, set that browser instead.

If the app closes on its own, scroll to the bottom of the library and tap Copy crash log, then paste that text into a message.

### Keep music playing with the screen off

Android’s battery features will pause Kitty Player if they treat it as idle.

1. Play a song once so the app shows up in the system list.
2. Open **Settings → Apps → Kitty Player**. If it is not listed, it is still running inside the browser. Use the browser for the steps below, and prefer a home-screen install so Kitty Player is its own app.
3. Set battery use to **Unrestricted**. On older Android builds the same control is **Settings → Battery → Battery optimization → Kitty Player → Don’t optimize**.
4. Turn off any setting that pauses the app when it is unused.
5. Leave battery saver off while you listen.
6. In the recent-apps view, lock Kitty Player so a swipe does not close it.
7. Do not Force stop it. Force stop kills the audio until you open the app again.

Lock-screen and Bluetooth buttons (play, pause, next, previous) talk to Kitty Player through the phone’s media controls. Local songs are loaded before the current one ends, so the queue should keep going. A very short gap can still happen. A long stall on Android usually means battery use is still restricted, or the song was opened from a browser tab instead of the home-screen icon. On an iPhone, screen-off playback is less predictable.

### Your music

Tap **Add songs** or **Add folder**.

- In the browser, Add songs and Add folder copy the music into Kitty Player. Playback does not ask for file permission again. The dock shows how much those copies use.
- Songs added earlier as links still make the browser ask once per track. Tap **Re-import into app storage**, choose the folder they came from, and Kitty Player copies them. Playlists stay. Nothing is uploaded.
- In the Android app, songs stay in the folder you picked. The files are not changed.

Playlists, the queue, shuffle, and repeat are saved on the phone. Drag a song’s handle to reorder a playlist.

### Privacy

The catalog stays in this browser. Sign-in, if you see one, is only Cursor’s gate on the private link.

## Develop

```bash
npm install
npm test
npm run dev
npm run build
```

The Gradle wrapper jar is not stored in the repo. The Android release workflow downloads the official Gradle 8.11.1 wrapper and checks its checksum before it builds.

Playback goes through a small source adapter in `src/sources`. Local files are the adapter in use. AethrMusik is not connected. Add it later as another adapter once its owner says yes.
