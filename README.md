# Kitty Player

A personal music player for a phone. Songs you add stay on the device. Suno links open in Suno’s player. There is no Kitty Player account.

## Android app

The sideload APK uses this same screen and a native player, so the queue keeps going with the screen off. Download the APK from the GitHub Releases page, open it in Chrome, and allow installs when Android asks. Then open Kitty Player and tap Add folder. The songs stay in that folder. The app does not change the files.

In Android settings, set Kitty Player’s battery use to Unrestricted. If the home-screen icon is still Chrome, set Chrome instead.

If the app closes on its own, open Phone setup and tap Copy crash log, then paste that text into a message.

## Install on a Motorola Moto G

Use Chrome. An in-app browser (from another app) will not install it or keep playing reliably.

1. Open the Kitty Player link in Chrome.
2. Tap the Chrome menu (three dots, top right).
3. Tap **Install app**. If that row is missing, tap **Add to Home screen**, then add it.
4. Open Kitty Player from the new home-screen icon, not from a Chrome tab.

Chrome offers **Install app** once the page is loaded over HTTPS. If it never appears, update Chrome from the Play Store and reload once.

On Violet Echoes the same app is at `/player/` (`https://violetechoes.ai/player/` and `https://violetechoes.vercel.app/player/`). Open that page in Chrome and use **Install app**. Songs still stay on the phone. A library already imported on another address does not come with you; add the songs again on this one. Rebuild that copy with `npm run build:echoes`.

### Keep music playing with the screen off

Motorola’s battery features will pause Kitty Player if they treat it as idle.

1. Play a song once so the app shows up in the system list.
2. Open **Settings → Apps → See all apps → Kitty Player**.
   - If it is not listed, it is still running inside Chrome. Use **Chrome** for the steps below, and prefer **Install app** so Kitty Player is its own app.
3. Tap **App battery usage** (some Moto G models call this **Battery**) and choose **Unrestricted**.
   - On older Android builds the same control is **Settings → Battery → Battery optimization → Kitty Player → Don’t optimize**.
4. Turn off **Pause app activity if unused**.
5. Open **Settings → Battery** and leave **Battery saver** and **Extreme power saver** off while you listen. Extreme power saver on a Moto G freezes almost every app.
6. In the recent-apps view, lock Kitty Player so a swipe does not close it.
7. Do not Force stop it. Force stop kills the audio until you open the app again.

Lock-screen and Bluetooth buttons (play, pause, next, previous) talk to Kitty Player through the phone’s media controls. Local songs are loaded before the current one ends, so the queue should keep going. A very short gap can still happen. A long stall means the battery setting above is still restricting the app, or the song was opened from a browser tab instead of the home-screen icon.

### Your music

Tap **Add songs** or **Add folder**.

- On a phone, Add songs and Add folder copy the music into Kitty Player. Playback does not ask Chrome for file permission. The dock shows how much those copies use.
- Songs added earlier as links still make Chrome ask once per track. Tap **Re-import into app storage**, choose the folder they came from, and Kitty Player copies them. Playlists stay. Nothing is uploaded.

Playlists, the queue, shuffle, and repeat are saved on the phone. You can reorder a playlist with Up and Down.

### Suno

Paste a `https://suno.com/song/…` link. Kitty Player does not download that audio. It opens Suno’s embed player (`https://suno.com/embed/…`) and, when Suno allows it, reads the public title and artwork. If Suno doesn’t share a title, rename the song yourself.

Suno songs live on the Suno tab. They do not enter the gapless queue, and a local song will not roll into a Suno embed.

### Privacy

The catalog stays in this browser. Sign-in, if you see one, is only Cursor’s gate on the private link.

## Develop

```bash
npm install
npm test
npm run dev
npm run build
```

Playback goes through a small source adapter in `src/sources`. Local files and Suno are the two adapters. AethrMusik is not connected. Add it later as another adapter once its owner says yes.
