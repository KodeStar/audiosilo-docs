---
title: Cast to a speaker or TV
description: "Play a book on a Chromecast, a TV with Google Cast or a Nest speaker, with your phone or computer as the remote."
---

Play a book on a **Chromecast**, a TV with Google Cast or a Nest speaker. Your phone or computer controls playback and saves your place to your server.

## The Cast button

1. Start a book.
2. Open the [full player](full-player.md) and tap the **Cast** button, next to speed, sleep and bookmark.
3. Pick your Cast device.

The book carries on there from where you were. In a wide window, the Cast button is also on the player bar.

![The web player's full player in Chrome: the Cast button next to speed, Sleep and Bookmark](/img/screenshots/web-player/player-cast.png)

You can cast from:

- the **iOS and Android apps** (Android needs Google Play services);
- the **web player** in Chrome, Edge and other Chromium browsers, opened over **HTTPS**. Safari, Firefox and browsers on iPhone or iPad can't cast.

On an iPhone, your first tap on **Cast** starts the search for Cast devices. Allow AudioSilo to use your **local network** when it asks.

On Android, and on an iPhone after that first tap, the Cast button shows only when the app finds a Cast device. If you don't see the button, check that the Cast device is on and on the same network. Then update the server and the app.

## What you need

You need a Cast device on the same network as your phone or computer, and a server address the Cast device can reach. The Cast device fetches the book from your server itself, even a downloaded book. It uses the address your app is connected through.

Which addresses work:

- **Plain HTTP on your home network** works from the app, for example `http://192.168.1.20:8080`. A server with the default self-signed certificate offers the apps this address at home (see [Plain HTTP at home](../getting-started/remote-access.md#plain-http-at-home-how-the-phone-apps-connect)).
- **HTTPS with a trusted certificate** works, from [Let's Encrypt](../getting-started/remote-access.md#a-real-certificate-with-autocert-lets-encrypt) or on a [reverse proxy](../getting-started/remote-access.md#behind-a-reverse-proxy).
- **A self-signed `https://` address doesn't work.** A Cast device can't accept the certificate warning.
- **`localhost` doesn't work.** Connect to the server by its network address instead.
- **An address behind a sign-in proxy doesn't work.** A Cast device can't send the [proxy headers](../getting-started/remote-access.md#behind-a-sign-in-proxy).

Most audio formats cast directly. Others, such as Apple Lossless or WMA, need ffmpeg on your server to convert them (see [Do I need ffmpeg?](../faq.md#do-i-need-ffmpeg)).

## While casting

- Chapters, skipping and speed all work, and your place keeps saving.
- Smart speed, Voice boost and auto-rewind don't apply.
- The sleep timer pauses the Cast device when it runs out.
- The Cast device keeps playing if your phone loses the Wi-Fi.
- You can also pause and play with the TV remote or the Google Home app.
- If you [start playback in another browser tab](playback.md#switch-between-browser-tabs), the Cast device pauses. If AudioSilo says it couldn't pause it, use the TV remote or the Google Home app.

**On an iPhone or iPad**, keep the app open while casting. iOS stops AudioSilo soon after you leave it, so your place saves again only when you come back.

**On Android**, a Cast notification has the controls and keeps your place saving in the background.

## Stopping

Tap **Cast** again and choose to stop casting. The book comes back to your device, paused where the Cast device got to. Press **Play** to carry on.

Stopping a cast from the iOS or Android app also stops the book on the Cast device. If you stop an Android cast in the Google Home app, the book usually comes back to your phone the same way.

## Pick up a cast again on Android

If the Android app loses the Cast device, it tries to pick its own cast up again:

- **If AudioSilo closed**, open it again on the same network, within a day of starting the cast. Once it reaches the Cast device and your server, the player shows the place there and controls it again.
- **If the Wi-Fi drops while AudioSilo is on your screen**, the book comes back to your phone, paused. If the Wi-Fi returns within 30 minutes, AudioSilo looks for the Cast device again.

If you press **Play** on your phone first, the book plays on both. If that happens, or AudioSilo doesn't find the cast, use the TV remote or the Google Home app to stop the Cast device.

AudioSilo never picks up a cast you started from another device.

## Good to know

- **Podcast episodes don't cast.** An episode always plays on your device.
- **If casting doesn't start**, the book stays on your device and the player says why. Usually the Cast device couldn't reach your server, so check the [address and certificate](#what-you-need).
- **If the sound stops and your place stops moving**, a spinner appears after about a minute, then **Retry**. Tap **Retry** to load the book on the Cast device again from the last place it reached.
- **If the Cast device can't play a file**, the player holds your place while the Cast device tries again. If the Cast device moves on to a later file, the player follows it. If you stop casting before that, the book comes back at the held place.
- **If the Cast device refuses a skip**, the player goes back to the place the Cast device is still playing.
- **If the Cast device can't play the book**, the book comes back to your device, paused. If the Cast device already played part of it, the player shows **Retry**.
