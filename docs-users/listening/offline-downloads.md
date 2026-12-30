---
title: Listen offline
description: Download books to your phone, tablet or browser so they play with no connection to your server.
---

A downloaded book plays entirely from your device, with no connection to your server. Downloads work in the iOS and Android apps and in the web player.

## Downloading a book

1. Open the [book's page](book-page.md#listening-and-the-buttons).
2. Tap **Download for offline** (just **Download** on a phone). You can also choose it from any book's [menu](browsing.md#the-book-menu).
3. Wait for the button to read **Downloaded**. It shows the progress meanwhile, and you can tap it to cancel.

If the app reports **Not enough space for the ebook**, free up storage and try again. See [ebook size and storage errors](../troubleshooting.md#the-app-says-an-ebook-is-too-large-or-theres-not-enough-space).

The cover comes too, and so does the book's ebook, when it has one. To free the space later, tap **Downloaded**, then **Remove download**.

You can download [podcast episodes](podcasts.md#download-an-episode) the same way.

:::tip
Audiobooks are big, often hundreds of megabytes each. Download on Wi-Fi when you can.
:::

## The Downloads page

The **Downloads** tab shows everything stored on the device you're using.

![Downloads showing an episode being fetched on the server, Retry beside a stopped episode, and a book ready offline](/img/screenshots/web-player/downloads.png)

Here the server is getting one episode, and **Retry** starts the stopped one again. **Ready offline** shows how much space the downloaded book uses.

- **Storage**: how much room your downloads take, by server, and how much is still free. The figure grows while a download runs. A finished download shows the space its files actually use. A stopped download still counts the files it finished, which stay on the device.
- **Automatic downloads**: the rules for downloads you don't start yourself (below).
- **In progress**: downloads running now, waiting, or stopped.
- **On your Apple Watch** on iPhone, or **On your watch** on Android, lists the books on the paired watch and the ones on their way to it. See [Apple Watch downloads](apple-watch.md#in-downloads-on-your-iphone) or [Wear OS downloads](wear-os.md#in-downloads-on-your-phone).
- **Ready offline**: the books on this device. Tap one to open it, or **Remove** to delete it from the device. The book, your progress and your bookmarks stay safe on the server.
- **Podcast episodes**: the episodes on this device, each with its show.

If you remove the book that's in your player, it streams from your server instead, at the same place. Offline, it [stops with an error](../troubleshooting.md#playback-stops-with-an-error-mid-book): tap **Retry** once you're back online. If this device is signed out of that server, the player closes and keeps your place.

Downloads belong to each device. What you downloaded on your phone isn't on your tablet.

## Automatic downloads {/* #automatic-downloads */}

The **Automatic downloads** card holds five settings. They're the same ones as in [Settings](settings.md#up-next-and-downloads), and each device has its own.

![The Automatic downloads card: On Wi-Fi is chosen, and Keep the latest episodes is set to 3 and says the latest episodes are ready offline](/img/screenshots/web-player/downloads-automatic-dark.png#gh-dark-mode-only)
![The same Automatic downloads card in the light theme](/img/screenshots/web-player/downloads-automatic-light.png#gh-light-mode-only)

- The picker at the top: **Never**, **On Wi-Fi** or **Always**. With On Wi-Fi or Always, the book you start listening to downloads as you play it. The apps start at **On Wi-Fi** and the web player at **Never**. A browser can't tell Wi-Fi from mobile data, so there On Wi-Fi downloads on any connection.
- **Download podcast episodes when you start them**: the same for episodes, under the picker's rule. It's off unless you turn it on.
- **Keep the latest episodes**: **Off**, **1**, **3** or **5** episodes of each podcast you follow (below).
- **Keep the next books ready**: **Off**, **1**, **2** or **3** (below). It never downloads episodes.
- **Remove a download when you finish the book**, to free up space as you go. It removes finished episodes too. Your place is kept. It's on unless you turn it off.

When several downloads are waiting, the book you start goes first, even if it was already waiting as a next book. Then come the downloads you asked for yourself, the next books, and the latest episodes.

### Keep the next books ready

Choose **1**, **2** or **3** to download that many books ahead while a book is loaded. The setting starts at **Off**.

- AudioSilo takes books from the top of [Up next](up-next.md) first, then from the series you're playing. It skips finished books.
- It follows the picker at the top of the card. With **Never**, it does nothing.
- If you leave Wi-Fi while the picker says **On Wi-Fi**, books still waiting don't start. AudioSilo picks the next books again once you're back on Wi-Fi.
- If you cancel a next book that's still waiting, AudioSilo leaves it out until you restart the app.
- With **On Wi-Fi**, a next book that isn't downloaded yet streams if it starts playing away from Wi-Fi. It downloads once you're back on Wi-Fi, if it's still in your player and you haven't cancelled or removed its download. If you restarted the app meanwhile, it downloads the next time you play it on Wi-Fi.
- If you turn the setting **Off**, books still waiting don't start. Finished downloads stay on your device.
- Leaving Wi-Fi or turning the setting **Off** doesn't stop a book that's already downloading. After you leave Wi-Fi, it can carry on over mobile data. If the lost connection stops it, tap [**Retry**](#when-a-download-stops).
- It leaves at least 1 GB free, or a tenth of your storage if that's more.

If you switch books, it picks the next books after the new one and keeps the downloads you already have, even offline. Say Up next is empty, **2** is selected and you switch from book one to book three. Books four and five download next, once your connection allows it.

A line under the setting says what it's doing. Books it downloaded are marked **Kept ahead**.

### Keep the latest episodes

Choose **1**, **3** or **5** to keep that many of the newest episodes of each show you [follow](podcasts.md#following-a-show) on this device. The setting starts at **Off**. It doesn't appear where the device or browser can't keep downloads.

- It downloads only episodes that are already on your server. It never asks the server to fetch one, and it skips trailers.
- It follows the picker at the top of the card, as the next books do. With **Never**, it does nothing.
- It leaves the same free space as the next books do.
- The app looks for new episodes when you open it or come back to it.

It removes an episode it downloaded when:

- enough newer ones are on the device (sooner, if there's no room for both);
- you finish it, even with **Remove a download when you finish the book** off;
- you unfollow the show.

A newer episode that you've already finished or removed counts as one of the latest too.

It never removes:

- an episode you've started and not finished, or the one in your player;
- an episode you downloaded yourself, or tapped **Retry** on;
- an episode that **Download podcast episodes when you start them** downloaded.

If you remove one of its episodes yourself, it leaves that episode alone until you restart the app or reload the web player. Turning the setting off removes nothing. If you turn it on again, the same rules apply to the episodes it downloaded before.

Episodes it downloaded are marked **Kept automatically**.

## When a download stops

If a download stops (the connection dropped, say), it stays in **In progress** and says why. The button on the book's page becomes **Retry download**.

Many audiobooks are made of several files. Files that finished before the download stopped are kept, so **Retry** fetches only the missing ones. This survives closing the app too.

**Retry** first asks your server for the book's current list of files. A file added since is fetched, and a file the server no longer has is skipped. Files already saved are kept, even if the list now has them in another order. With no connection, **Retry** uses the list it already has.

If some files of a downloaded book disappear from your device, the book moves back to **In progress** and says some of its files are no longer on this device. **Retry** fetches only those files. A book that [Keep the next books ready](#keep-the-next-books-ready) downloaded is removed instead, and downloaded again while it's still one of your next books.

## Downloads belong to their server

Each download belongs to the server you downloaded it from, and to the person who downloaded it. If you [share the device](profiles.md), the Downloads page shows only your own.

:::warning
**Removing a server** or **signing out** of it deletes the books you downloaded from that server on this device. Any listening that hadn't synced yet goes too. The app warns you first. To free space, use **Remove** on a single book instead.
:::

A watch has its own downloads, separate from your phone's. See [Apple Watch](apple-watch.md#storage) or [Wear OS](wear-os.md#storage).

## How downloaded playback differs {/* #how-downloaded-playback-differs */}

- A downloaded book plays from the device, so it never buffers.
- It starts where you left off, even offline. If you listened later on another device, it starts at that place when you've opened the app online since, and otherwise moves there once your server answers. See [Listening on more than one device](playback.md#listening-on-more-than-one-device).
- Chapters, the sleep timer and speed all work the same. So do bookmarks and notes while the app can reach your server (see [With no connection](#with-no-connection)).
- Your listening is saved on the device and syncs the next time the app reaches your server. See [Listening on more than one device](playback.md#listening-on-more-than-one-device).
- If a book's chapters change on the server, the download picks them up next time you're online. The audio isn't downloaded again. See [When the book on the server has more files](#when-the-book-on-the-server-has-more-files).
- **Read the ebook** opens the downloaded ebook with no connection. See [Read the ebook](reading-the-ebook.md#reading-offline).
- A book's [read-along](companion.md#text) comes with the download, so **Text** and **Follow narration** work offline too.
- The book's page still opens offline, and its **Details** tab says **Plays from this device**.

## When a download finishes while you listen

If a book you're streaming finishes downloading, the player moves it onto the download at the same place. A playing book keeps playing and a paused one stays paused.

- In the web player, the stream plays on while the download gets ready. If you skip or seek meanwhile, the player tries the download at your new place.
- If a streamed book stops with **Retry** and its download finishes meanwhile, **Retry** plays it from the download, at the same place.
- While you [cast](chromecast.md), the Cast device keeps playing from your server. When you [stop casting](chromecast.md#stopping), the book comes back to your device on the download, paused where the Cast device got to.

## With no connection

When your device loses its network connection, downloaded books keep playing. On a phone, a bar under the page title says **Offline - changes sync when reconnected**. On a tablet or computer, that bar shows too, and the top bar says **Offline · downloads play** (just **Offline** where this device can't download).

- **Home, the Library, Folders** and every other page keep what they've already loaded. Where a list still needs your server, it says **You're offline** and loads by itself when the network returns. The web player keeps Home's shelves, Up next and your [signed-in devices](account.md#signed-in-devices) even when you reload the page.
- **Wi-Fi with no internet isn't offline.** The apps still reach a server on the same network. If one server stops answering, Home names it and **Retry** asks it again.
- **Dialogs and forms** keep what they've already loaded and what you type. A line such as **You're offline. Reconnect to change collections.** names what waits for the connection. Those buttons work again as soon as the connection returns, without reopening the dialog.
- **If your AudioSilo sign-in has ended**, **Reconnect** shows even while you're offline. Signing in again needs a connection. See [Getting back in](connecting.md#getting-back-in-after-signing-out).
- A [one-tap bookmark](bookmarks-and-notes.md) or a **Fell asleep** bookmark stays on this device until it syncs, even if you close the app.
- Notes and ratings need a connection in the phone apps. In the web player they can wait while the tab stays open.
- **The player's [Text tab](companion.md#text)** is hidden for a book that isn't downloaded.

## Community notes offline

When your server has [community metadata](book-page.md#about-this-book) switched on, a downloaded book keeps its description, [recaps and characters](recaps-and-characters.md) and Series tab. They still [hide what you haven't reached](recaps-and-characters.md#nothing-gets-spoiled-before-you-reach-it). They're refreshed when the copy is over a week old and the app can reach your server. A book your admin matched by hand can keep them too.

A book you haven't downloaded keeps the community details the app has already loaded. Until they load, **About** says they'll load when you reconnect, and so does a **Previous books** row you open. They load by themselves once you're back online.

## Downloads in a web browser {/* #downloads-in-a-web-browser */}

Before you go offline, open the web player once over **HTTPS** in the language you want to use. Your browser saves the player's pages during that visit. You can then reopen it offline, even on a page you've never visited. The saved pages also open when your server is down behind Cloudflare or a reverse proxy that answers with an error 502 or 504, as nginx and Caddy do.

Download each book or episode you want to play. Pages can show [details you've already loaded](#with-no-connection). If you choose a language the browser hasn't saved, the player shows English until you can load that language online.

- On plain `http://`, the Downloads tab doesn't appear.
- **Clearing the browser's site data deletes your downloads.** Your books and progress stay safe on the server.
- A browser can clear stored data when the disk runs very low. Installing the web player as an app (below) makes the browser protect it more. For long trips, the [iOS or Android app](mobile-apps.md) is the safest choice.
- On an **iPhone or iPad**, Safari stops playback in the background. Use the iOS app to listen with the screen off.
- A book the browser [can't play directly](playback.md#books-a-browser-cant-play-directly) can't be downloaded in the browser.
- **With more than one tab open**, a download runs in the tab that started it. Other tabs show it as **In another tab**, with its progress, and can cancel or remove it. If you close the tab running it, the other tabs show it as stopped, and **Retry** fetches only the missing files.
- If the browser's storage is full, the Downloads page says **Downloads list not saved** and keeps trying.

If a browser can't keep audio offline at all, the Downloads page says why. A book's page then shows **Downloads unavailable** where the download button would be. For a book the browser can't play directly, it reads **Can't download in this browser**. Tap either to see why, for example a private window, which can't keep downloads, or a page opened over `http://`.

When the web player starts, it checks whether the browser can keep downloads. Until it knows, a book's download button stays blank and the book's menu has no **Download**.

## Installing the web player (PWA)

Install the web player for its own icon and window. To use it without a connection, follow [Downloads in a web browser](#downloads-in-a-web-browser).

- **Chrome or Edge on a computer**: click the **install icon** in the address bar.
- **Android**: in Chrome's menu, choose **Add to Home screen** or **Install app**.
- **iPhone or iPad**: in Safari, tap **Share**, then **Add to Home Screen**.

The iOS and Android apps add more than this. See [Get the apps](mobile-apps.md).

## Good to know

### When the book on the server has more files

If audio files were added to a book on your server after you downloaded it, your download doesn't have them. The book still plays:

- **Online**, with your server reachable, the player plays what's on your device and streams the rest from your server.
- **Offline**, or when your server can't be reached, a download that's missing the end of the book pauses where the downloaded part ends. The player says **The rest of this book isn't downloaded**, and the book isn't marked finished. Pressing play there shows the message again.
- **Back online**, press play at that point to stream the rest from your server. If the network comes back before the book gets there, it plays on past it. On Android, play also works from the lock screen, your headphones and the car, even after Android has closed the app. In a browser, your keyboard's media keys work too. On an iPhone or iPad, use the app's own play button.
- **If another device got further than the downloaded part**, your server keeps that place. Once this book plays on past the download, the player jumps to that place or asks if you want to (see [Listening on more than one device](playback.md#listening-on-more-than-one-device)). If you move back in the player before that, your place changes on this device only.
- A download that's missing only an earlier file, such as an intro added later, still has the book's end. Offline, reaching that end finishes the book as usual.
- **Mark as finished** on a download that's missing the end of the book shows the whole book as 100% finished, not just the downloaded part.
- Your listening on such a download syncs like any other, and the player's percentage is of the whole book. While your server can't be reached, Home, your lists and the book's page can show a higher percentage, because it's of the downloaded part only.
- If an earlier version of the app sent listens from such a download with the wrong length, your server may have turned them down. The app sends those again by itself, whatever version your server has. See [Listening sync](account.md#listening-sync).

To hear the rest offline, remove the download and download the book again.

### Books in MKA files {/* #books-in-mka-files */}

A book in `.mka` (Matroska) files with MP3 inside downloads as MP3 when your server has ffmpeg. It then plays offline in the apps and the web player.

A copy saved before your server could do this holds the Matroska file, which an iPhone can't play. Remove the download and download it again.

An `.mka` book with other audio inside can't be downloaded in the browser, and won't play on an iPhone. See [Supported formats](../getting-started/organizing-your-library.md#supported-formats).
