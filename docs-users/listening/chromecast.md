---
title: Cast to a speaker or TV
description: "Play a book on a Chromecast, a TV with Google Cast or a Nest speaker, with your phone or computer as the remote."
---

Play a book on a **Chromecast**, a TV with Google Cast or a Nest speaker. Your phone or computer controls playback and saves your place to your server.

## The Cast button

1. Start a book.
2. Open the [full player](full-player.md) and tap the **Cast** button, next to speed, sleep and bookmark.
3. Pick your Cast device.

The book carries on there from where you were. On a tablet or computer, the Cast button is also on the player bar when the window is wide enough.

![The web player's full player in Chrome: the Cast button next to speed, Sleep and Bookmark](/img/screenshots/web-player/player-cast.png)

You can cast from:

- the **iOS and Android apps** (Android needs Google Play services);
- the **web player** in Chrome, Edge and other Chromium browsers, opened over **HTTPS**. Safari, Firefox and browsers on iPhone or iPad can't cast.

On an iPhone, allow AudioSilo to use your **local network** when it asks. That's how it finds Cast devices.

In the iOS and Android apps the Cast button shows only once a Cast device is found on your network. On an iPhone it shows until you first tap it, because that tap starts the search for Cast devices. With no network, the button is hidden unless you're already casting.

If you don't see the Cast button, check that a Cast device is on and on the same network, then update the server and the app.

## What you need

- **A Cast device on the same network** as your phone or computer.
- **A server address the Cast device can reach.** The Cast device fetches the book from your server itself, using the address your app is connected through.

Which addresses work:

- **Plain HTTP on your home network** works from the app, for example `http://192.168.1.20:8080`. A server on its default self-signed certificate offers the apps this address at home ([plain HTTP at home](../getting-started/remote-access.md#plain-http-at-home-how-the-phone-apps-connect)).
- **HTTPS with a trusted certificate** works, such as [Let's Encrypt](../getting-started/remote-access.md#a-real-certificate-with-autocert-lets-encrypt) or a [reverse proxy](../getting-started/remote-access.md#behind-a-reverse-proxy) with a real certificate.
- **A self-signed `https://` address doesn't work.** A Cast device can't click through a certificate warning.
- **`localhost` doesn't work.** Connect to the server by its network address instead.
- **An address behind a sign-in proxy doesn't work.** A Cast device can't send the [proxy headers](../getting-started/remote-access.md#behind-a-sign-in-proxy), so the app won't cast through that address.

A downloaded book still casts from your server, so the server must be reachable.

Most audio formats cast directly. Formats a Cast device can't play, such as Apple Lossless or WMA, need ffmpeg on your server to convert them (see [Do I need ffmpeg?](../faq.md#do-i-need-ffmpeg)).

## While casting

- Chapters, skipping and speed all work, and your place keeps saving.
- Smart speed, Voice boost and auto-rewind don't apply while casting.
- The sleep timer pauses the Cast device when it runs out.
- You can also pause and play with the TV remote or the Google Home app. After a skip on your phone, the book plays or stays paused as you last left it on either device.
- If you [start playback in another browser tab](playback.md#switch-between-browser-tabs), the Cast device pauses. If AudioSilo says it couldn't pause it, use the TV remote or the Google Home app.

**On an iPhone or iPad**, keep the app open while casting. iOS stops AudioSilo soon after you leave it, so your place only saves up to then. When you come back, it catches up.

**On Android**, a Cast notification has the controls and keeps your place saving in the background.

## Stopping

Tap **Cast** again and choose to stop casting. The book comes back to your device, paused where the Cast device got to. If the book finished downloading during the cast, it comes back on the download. Press **Play** to carry on.

Stopping a cast from the iOS or Android app also stops the book on the Cast device.

## Good to know

- **Podcast episodes don't cast.** An episode always plays on your device.
- **If the Cast device can't play a file**, the player holds your place while the Cast device tries again. If it still can't play that file and moves on to a later one, the player follows it there. If you stop casting meanwhile, the book comes back to your device paused at the place the player held.
- **If the Cast device refuses a skip**, the player leaves the skipped-to place and shows the place the Cast device is still playing.
- **If you tap the play button while a new book is still loading**, the new book loads paused. The book you were casting keeps playing on the Cast device until the new one arrives (see [Play a book](playback.md#good-to-know)).
- **If the Cast device can't play the book**, the book comes back to your device, paused. If it played part of the book and can't play the rest, the player shows **Retry**. If you cast a book while it plays, and the Cast device refuses it and then stops responding, the player shows a spinner, then **Retry**.
- **If the sound stops and your place stops moving**, the player saves only the place the Cast device reached. Parts it skipped or never played don't count as listening time. After about a minute, a spinner appears, then **Retry**. The same happens when the Cast device drops the book without saying so. Tap **Retry** to load the book on the Cast device again from that place.
- **If the server drops the Cast device's access to the book**, the player asks for fresh access and tries once more at your place.
- **If your phone drops off the Wi-Fi**, the Cast device keeps playing.
- **If casting doesn't start**, the book stays on your device and the player says why. Usually the Cast device couldn't reach your server: check the [address and certificate](#what-you-need). If it couldn't connect to the Cast device, check it's on and on the same network.
