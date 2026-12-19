---
title: Listen on your Wear OS watch
description: "Set up AudioSilo on your Wear OS watch, send it books from your Android phone, and listen without your phone."
---

The AudioSilo watch app plays books downloaded to your Wear OS watch, with no phone needed. It sends what you heard back to your server when it next has a connection, so your other devices pick up the same place.

The watch is a device of its own, with its own sign-in and its own copy of each book. Your Android phone only signs it in and sends it books.

:::note[Tested on the emulator]
The Wear OS app has been tested on the Wear OS emulator, not yet on a real watch. Battery saving, Bluetooth headphones and download speeds may behave differently on your watch.
:::

## What you need

- An **Android phone** with the AudioSilo app 2.7.0 or later, paired to a watch on **Wear OS 3** or later.
- A **server on 2.6 or later** with ffmpeg, which makes the watch's smaller copy of each book. See [Server > Transcoding](../admin/server.md#transcoding).
- Headphones, or the watch speaker (see [Playing a book](#playing-a-book)).

## What it doesn't do

- **No library browsing.** The watch lists only your Continue listening books and the books you send it.
- **No podcasts**, only books.
- **One account.** A watch signs in to one account on one server.
- **One watch at a time.** With two watches paired, the phone works with the one it last heard from.
- **No kids accounts or demo.**
- **Bookmarks, notes, the ebook and casting stay on your other devices.**
- **English only** for now.

## Setting it up

:::note[Coming to Google Play]
The Wear OS app is coming to Google Play, where it is reviewed apart from the phone app. Until it is there, install the watch APK from GitHub (see [Install both apps from the same place](#install-both-apps-from-the-same-place)) and skip step 2.
:::

1. On your phone, open your [account page](account.md#opening-it) for the server.
2. On the **Wear OS watch** card, tap **Install on watch**. Google Play opens on your watch at AudioSilo. Install it there.

   ![The Wear OS watch card before AudioSilo is on the watch, with Install on watch](pathname:///img/screenshots/wear/phone-card-install.png)

3. Back on the card, tap **Set up your watch**.
4. Keep the watch close. It signs in by itself, with nothing to type and no need to open the app.

![The Wear OS watch card on an Android phone, with Set up your watch and Books on your watch](pathname:///img/screenshots/wear/phone-card.png)

If AudioSilo is already on the watch, the card offers **Set up your watch** straight away.

The sign-in works once, for 10 minutes. If the watch says **Waiting for your server to sign in**, it can keep trying by itself while AudioSilo is open in that time. If the watch hasn't signed in, open AudioSilo on it. If the time runs out, tap **Send again** on the card. When the watch already uses this account and can reach your server, Send again keeps its sign-in, so the watch doesn't show up twice under **Signed-in devices**.

If the watch loses power or AudioSilo closes while it's signing in, open AudioSilo on the watch. It's signed in, carries on signing in, or asks you to set it up or send again from your phone.

If a different server answers at your server's address, the watch doesn't keep that sign-in and, where it can, ends it on that server. The watch can then say *Another server answered. Send again from your phone.*

Until it is signed in, the watch asks you to set it up from your phone. If your phone doesn't have AudioSilo, tap **Get AudioSilo on your phone** on the watch.

![The watch before it is set up: Open AudioSilo on your phone, and Get AudioSilo on your phone](/img/screenshots/wear/watch-set-up.png)

After the first sign-in, a watch on Wear OS 4 or later asks whether AudioSilo may show notifications. Allow it to see how a download is going.

Once signed in, the card shows the account and how syncing is going. **Books on your watch** opens them in [Downloads on your phone](#in-downloads-on-your-phone). The watch also shows under [Signed-in devices](account.md#signed-in-devices) as a Wear OS device.

## Choosing books

### On the watch: Continue listening {/* #on-the-watch-continue-listening */}

On the watch's home screen, **Continue listening** shows up to 10 books you've started and haven't finished. Tap one to download it. If all those books are already on their way, a message points you to **On the way** above.

Tap **Refresh** to get the latest titles and authors from your server. The watch also checks a book when you open the app, if it last checked that book more than a day ago. Offline, it keeps the titles it has. If your server sends a book with no title, the watch keeps the title it was showing.

When a book is renamed on your server, the new title shows in **Continue listening**, in **On this watch** and, if the book is loaded, in **Now playing**. Its chapters and your place stay as they were. The ongoing activity on the watch face may keep the old title until the book next loads.

![Continue listening on the watch, a book with Download](/img/screenshots/wear/watch-continue-listening.png)

### From your phone: Send to watch

On your phone, open a book's [book menu](browsing.md#the-book-menu), or **More** on its [book page](book-page.md), and tap **Send to watch**. If the watch isn't signed in to this account yet, the phone signs it in first. After you change your password on this phone, the next book you send can sign the watch in again.

If the phone says the watch is being set up for another account, wait for that setup to finish. You can also choose [**Keep this account** on the watch](#signing-out-and-switching-accounts) and send the book again.

![The More sheet of a book page on an Android phone, with Send to watch](pathname:///img/screenshots/wear/phone-send-to-watch.png)

You don't need to open AudioSilo on the watch. The watch takes the book and starts the download in the background.

If the watch is still signing in or uses another account, it holds up to 20 books for up to 7 days and starts each one once it can.

### How a download goes

**On the way**, on the watch's home screen, shows each book coming and how far it has got. The server first prepares the watch's copy, about 430 MB for a 20-hour book. That can take a while for a long book the first time. You can put the watch down while it works. When it's done, the book moves to **On this watch**.

![On the way on the watch: Preparing on the server](/img/screenshots/wear/watch-on-the-way.png)

While a book downloads, a notification on the watch says *Getting (the book) ready*.

The watch downloads over Wi-Fi. If it finds no Wi-Fi within 30 seconds, the row says **Waiting for Wi-Fi** and offers **Use the phone's connection (slow)** for that book. That goes through your phone over Bluetooth, which can be much slower for a large book.

![On the way on the watch: a book Waiting for Wi-Fi, with Use the phone's connection (slow)](/img/screenshots/wear/watch-waiting-for-wifi.png)

Wear OS can hold background work back to save battery. If a book stays waiting, open AudioSilo on the watch. If it says **Couldn't download**, tap **Try again** on its Continue listening row, or send it again from your phone. If it says **Signed out**, tap **Send again** on the account's card on your phone. Once the watch has signed in, tap **Try again** on the book's Continue listening row, or send the book again from your phone.

If a book says the server's sign-in proxy turned the watch away, the watch is still signed in. See [If a sign-in proxy turns the watch away](#if-a-sign-in-proxy-turns-the-watch-away).

If the row says *Your server sent something this watch can't read.*, the watch stops retrying on its own.

## In Downloads on your phone

The [Downloads](offline-downloads.md#the-downloads-page) page on your phone has an **On your watch** section. It lists every book you sent and every book the watch holds.

![On your watch in Downloads on an Android phone: a book with its size](pathname:///img/screenshots/wear/phone-downloads-section.png)

Each row says how far the book has got: sent, delivered to your watch, waiting on your watch, preparing on the server, downloading, then on your watch. While the watch [waits for Wi-Fi](#how-a-download-goes), even before the download starts, the row can say **Waiting for Wi-Fi**. A row can lag behind the watch's own screen.

If your watch was away from your phone for a week or more, it may ignore the books you sent and the removals you asked for in that time. Tap **Send again** or **Remove** to ask again. Send again shows only while your server can still make the watch's copy.

If a row says it couldn't reach your watch, tap **Send again**. If you no longer want the book, tap the cross (**Stop showing**) to take its row off the list.

![On your watch in Downloads on an Android phone: one book downloading to the watch, one preparing on the server](pathname:///img/screenshots/wear/phone-downloads-preparing.png)

To take a book off the watch from your phone, tap **Remove** on its row. If the book is playing on the watch, it stops. You keep your place in the book.

If you send the book again, or download it again on the watch, while that removal is still on its way, the watch keeps the new copy. Tapping **Remove** again while the row still says "Removing from your watch" doesn't take that new copy either.

## Storage

The watch needs room for the book plus 200 MB spare. If there isn't room, the download stops, and the book's row in **On this watch** says how much space it needs.

Books stay on the watch until you remove them, even finished ones. To remove one:

1. On the watch, open **On this watch**.
2. Tap **Remove** under the book.
3. Tap the tick to confirm.

The book leaves **On this watch**. Or [remove it from your phone](#in-downloads-on-your-phone). What you heard still syncs.

![On this watch: a book with its size and Remove](/img/screenshots/wear/watch-on-this-watch.png)

## Playing a book

Tap a downloaded book in **Continue listening** or **On this watch**. The book's name at the top of the home screen comes back to it.

![Now playing on the watch: chapter, book, progress, back 15, play and forward 30](/img/screenshots/wear/watch-now-playing.png)

You get back 15 seconds, forward 30 seconds, **Speed** (0.8x to 2x) and a **Sleep timer**. With two or more chapters, you can also go to the previous or next chapter or pick one from **Chapters**. The chapter's title shows above the book's, unless the two are the same.

The book keeps playing after you leave the app. Tap the ongoing activity on the watch to return to it.

At any speed other than 1x, a small line under the progress says how long the chapter will really take, such as *"27s left at 1.5x"*.

![Now playing at 1.5x, with the real time left under the progress](/img/screenshots/wear/watch-now-playing-speed.png)

Before it plays, the watch asks your server for your place if it can. If another device is somewhere else in the book, it offers **Jump there** or **Stay here**. See [Listening on more than one device](playback.md#listening-on-more-than-one-device).

### The watch speaker

With no headphones connected, AudioSilo asks once whether to play on the watch speaker. **Play on speaker** plays there from then on. **Choose headphones** opens the watch's audio output settings so you can connect a pair.

![Play on the watch speaker?, with Play on speaker and Choose headphones](/img/screenshots/wear/watch-speaker.png)

AudioSilo pauses the book when your headphones disconnect.

## A run without your phone

1. **Before you go**, with the watch online, download the book and check it's in **On this watch**.
2. **Leave the phone.** Connect your headphones and play. No connection is needed.
3. **Come back.** The watch sends what you heard to your server, with the times you heard it.

Listening is sent when you open the app, and about once a minute while it's open. With the app closed, the watch sends it in the background when Wear OS allows, which may take a while. Opening the app is the sure way.

If the watch skips ahead in a book without you asking, the part it skipped doesn't count as listened.

## Sync status

**Sync**, on the watch's home screen, shows the last sync and how many updates are waiting. **Sync now** sends them. Below that, it lists anything the server turned down, then the server's name, address and version.

![Sync on the watch: the last sync, 2 updates waiting, and Can't reach your server](/img/screenshots/wear/watch-sync.png)

Your phone's card shows a short version of the same.

## If the server is too old

If the server is older than 2.6 or has no ffmpeg, the watch says so instead of showing its home screen. Fix the server, then tap **Try again**.

![The watch against a 2.5.1 server: too old for the watch app, with Try again](/img/screenshots/wear/watch-too-old.png)

## If the watch can't read its storage

If the watch can't read some of its own files when the app starts, it doesn't guess. These files hold its sign-in, your places and recent listening, and which books you finished or removed. The watch shows *Waiting to read your watch storage.* and tries again every 5 seconds. Once the files read, the watch carries on by itself.

If they still can't be read after about 30 seconds, the screen adds *Some files on this watch still can't be read.* and a **Start over** button. Tap it, and the watch asks **Start over?**: *The watch stops waiting and carries on without the files it can't read. They stay on the watch, unused. Your place in some books may be lost, and you may need to pair again from your phone.* Tap the tick, **Confirm**, to start over, or the cross, **Dismiss**, to keep waiting.

Start over doesn't delete anything. It renames only the files that still can't be read, so they're kept aside on the watch, and carries on without them. Files that read fine stay in use, and so does anything that reads again in the meantime. What the set-aside files held isn't used, but your server keeps the listening the watch already sent.

If the files that hold the watch's sign-in read fine, the watch stays signed in and goes to its home screen. If they were set aside, the watch asks to be set up again. Tap **Set up your watch** on the account's card on your phone. Setting the watch up from your phone while it's waiting also starts over, without the 30 seconds.

## At home and away

The watch uses home and away addresses, like the iOS and Android apps (see [At home and away](connecting.md#at-home-and-away)). The address in use is under **Server** on [Sync](#sync-status).

Once signed in, the watch checks that the server at an address really is yours before it uses the address. It doesn't send its sign-in to check. If your server answers at none of its addresses, for example because another server now has one, the watch says *Can't reach your server.* You stay signed in, and downloaded books still play.

**Continue listening** tries again by itself while the watch's home screen is open. If it already has books to show, the warning can clear as soon as your server answers. With an empty list, it clears when the watch reads the list successfully.

If a proxy sends your server's `http://` address on to `https://` on the same server name, the watch uses the `https://` address once it recognises your server there. It won't follow the address anywhere else. If the proxy briefly loses contact with your server, the watch keeps the address and checks again. See [how to update the address on your phone](../getting-started/remote-access.md#http-to-https).

### When the first address doesn't answer {/* #when-the-first-address-doesnt-answer */}

During setup, the watch first checks the address from your phone. If it can't reach your server there, for example because a [sign-in proxy turns it away](#if-a-sign-in-proxy-turns-the-watch-away), it tries your away address if you have one.

If your server doesn't answer at any address, or the first address turns the watch away or belongs to another server and the away address doesn't answer, the watch shows **Waiting for your server to sign in**. Keep AudioSilo open so it can try again.

If you have an away address but no home address, the watch keeps using the away address until your server answers at the first address. It checks the first address each time you open AudioSilo and every 90 seconds while it's open and using the away address.

### A self-signed server {/* #a-self-signed-server */}

The watch can't accept a self-signed certificate. So, as on your phone:

- **At home**, it uses the server's [plain HTTP at home](../getting-started/remote-access.md#plain-http-at-home-how-the-phone-apps-connect). Set the watch up on the same network as the server.
- **Away from home**, it needs an address with a trusted certificate. See [Reach your server from outside your home](../getting-started/remote-access.md).

Without a trusted away address, the watch still plays its books anywhere, but syncs only at home.

## If a sign-in proxy turns the watch away {/* #if-a-sign-in-proxy-turns-the-watch-away */}

A [sign-in proxy](../getting-started/remote-access.md#behind-a-sign-in-proxy) in front of your server, such as Cloudflare Access or Authelia, can turn the watch away. The watch can't send the proxy headers your phone can, so it needs an address the proxy lets through. It signs in at the address your phone set it up with or at your away address. Once signed in, it can also use your home address at home.

At the address the watch uses, the proxy must let the server's `/api/v1/` paths through without the proxy's sign-in. That includes `/api/v1/server`, where the watch checks the server is yours before it sends its own sign-in.

When the watch recognises the proxy's refusal, it stays signed in:

- **During setup**, the watch can [try your away address](#when-the-first-address-doesnt-answer). If it says the proxy turned it away, tap **Set up your watch** or **Send again** on the account's card on your phone once the proxy lets the watch through.
- **Once it's signed in**, a book, or **Continue listening**, says *The server's sign-in proxy turned this watch away. Try again once it lets the watch through.* Then tap **Try again** on the book's Continue listening row, or send the book again from your phone.

The watch can't recognise every proxy refusal. Some leave the watch on **Waiting for your server to sign in**, make it say *Can't reach your server.*, or make a book say *This book is no longer on the server.* With a server older than 2.7, a book may say **Signed out** instead.

## Signing out and switching accounts

**Sign out** on the watch's home screen removes the account and its books from the watch. If listening hasn't synced yet, it asks you to sync first, or to discard it.

Signing out also ends the watch's sign-in on your server, so it leaves [Signed-in devices](account.md#signed-in-devices). If the watch can't reach that server when you sign out, it tries again later, even if you've signed in to another account meanwhile.

While AudioSilo stays open and the watch has a network, it tries several times over about 16 minutes. It also tries when you open AudioSilo again, and can try when the watch gets back online. If the watch can't reach that server within 30 days, it stops trying. In that case, sign the watch out under **Signed-in devices** instead.

![Sign out on the watch: 2 listening updates not synced yet, and Sync now](/img/screenshots/wear/watch-sign-out.png)

To switch accounts, tap **Set up your watch** on the other account's card on your phone. If the watch has no listening waiting to sync, it switches at once. Switching removes the old account's books from the watch, and ends the old account's sign-in on its server, like **Sign out** (later, if the watch can't reach that server).

If listening is waiting to sync, the watch asks first. You can sync and then tap **Switch**, or choose **Discard and switch**. If the watch couldn't reach your server after you chose **Discard and switch**, it may ask again when new listening is waiting.

Tap **Keep this account** to stay signed in. The watch drops the books the other account sent. Once the watch tells your phone, the other account's card can say the watch is signed in to another account, and you can send books from the account you kept.

![Another account wants this watch, with Switch and Keep this account](/img/screenshots/wear/watch-another-account.png)

Signing out on your phone leaves the watch signed in. To cut off a lost watch, tap **Sign out** on its row under [Signed-in devices](account.md#signed-in-devices).

Sometimes the watch signs in but can't keep the sign-in, for example when you sign out on the watch, or it loses power, while it's signing in. It then ends that sign-in on your server too. If it can't reach the server at once, it tries again later, for up to 30 days.

When a new sign-in replaces the watch's old one for the same account, the watch tries to end the old one in the same way.

If you set the watch up again for the same account before it has finished signing out, it finishes the sign-out before it signs in.

## Install both apps from the same place {/* #install-both-apps-from-the-same-place */}

A watch and a phone only talk to each other when both apps come from Google Play, or both from [GitHub](mobile-apps.md#android-without-google-play). Each app release on GitHub has a watch APK, like `AudioSilo-wear-2.7.0.apk`, beside the phone's.

Installing it on a watch needs a computer with `adb`.
