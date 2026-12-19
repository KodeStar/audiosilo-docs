---
title: Listen on your Apple Watch
description: "Set up AudioSilo on your Apple Watch, send it books from your iPhone, and listen without your phone."
---

The AudioSilo watch app plays books downloaded to your Apple Watch, with no phone needed. It sends what you heard back to your server when it next has a connection, so your other devices pick up the same place.

The watch is a device of its own, with its own sign-in and its own copy of each book. Your iPhone only signs it in and sends it books.

## What you need

- An **iPhone** with the iOS app 2.6.0 or later, paired to an Apple Watch on watchOS 11 or later.
- A **server on 2.6 or later** with ffmpeg, which makes the watch copy of each book, a smaller copy for the watch. See [Server > Transcoding](../admin/server.md#transcoding).
- Headphones, or the watch speaker (see [Playing a book](#playing-a-book)).

## What it doesn't do

- **No library browsing.** The watch lists only your Continue listening books and the books you send it.
- **No podcasts**, only books.
- **One account.** A watch signs in to one account on one server.
- **No kids accounts or demo.**
- **Bookmarks, notes, the ebook and casting stay on your other devices.**
- **English only** for now.

For a Wear OS watch, see [Listen on your Wear OS watch](wear-os.md).

## Setting it up

1. On your iPhone, open the **Watch** app and install AudioSilo on your watch.
2. In the iPhone app, open your [account page](account.md#opening-it) for the server.
3. On the **Apple Watch** card, tap **Set up Apple Watch**.
4. Open AudioSilo on your watch to sign in. There's nothing to type.

![The watch before it is set up: Open AudioSilo on your iPhone and choose Set up Apple Watch](/img/screenshots/watch/watch-set-up.png)

The sign-in works once, for 10 minutes. If the watch says **Waiting for your server to sign in**, it can keep trying by itself while AudioSilo is open in that time. If you set the watch up just after it restarted, it may finish signing in by itself once you unlock it. If it hasn't, open AudioSilo on the watch before the 10 minutes are up.

If it runs out, tap **Send again** or **Set up Apple Watch** on the card. When the watch already uses this account and can reach your server, it keeps its sign-in, so the watch doesn't show up twice under **Signed-in devices**.

If the watch can't reach your server, see [A self-signed server](#a-self-signed-server).

Once signed in, the card shows the account and how syncing is going. **Books on your watch** opens them in [Downloads on your iPhone](#in-downloads-on-your-iphone).

![The Apple Watch card on an iPhone, with Send again and Books on your watch](/img/screenshots/watch/phone-card.png)

The watch also shows under [Signed-in devices](account.md#signed-in-devices) as **Apple Watch**.

## Choosing books

### On the watch: Continue listening {/* #on-the-watch-continue-listening */}

On the watch's home screen, **Continue listening** shows up to 10 books you've started and haven't finished. Tap **Download** beside a book to get the watch copy. If all those books are already on their way, a message points you to **On the way** above.

Tap **Refresh** to get the latest titles and authors from your server. The watch also checks when you open the app, if it last checked more than a day ago. Offline, it keeps the titles it has. If your server sends a book with no title, the watch keeps the title it was showing.

A downloaded book's new title also shows in **On this watch** and on your iPhone. **Now playing** shows it the next time the book loads: after you've played another book, or after the watch app restarts.

![Continue listening on the watch, with a Download button](/img/screenshots/watch/watch-continue-listening.png)

### From your iPhone: Send to watch

On your iPhone, open a book's [book menu](browsing.md#the-book-menu), or **More** on its [book page](book-page.md), and tap **Send to watch**. After you change your password on this iPhone, the next book you send can sign the watch in again.

![The More sheet of a book page on an iPhone, with Send to watch](/img/screenshots/watch/phone-send-to-watch.png)

Then open AudioSilo on the watch to download the book.

If the watch is still signing in or uses another account, it holds up to 20 books for up to 7 days and starts each one once it can.

If your iPhone says the watch is being set up for another account, wait until the watch has signed in. If the watch asks whether to switch, you can instead tap [**Keep this account**](#signing-out-and-switching-accounts) on it. Then send the book again.

### Watch copy or original quality {/* #watch-copy-or-original-quality */}

When you send a book from your iPhone, it can offer **Original quality** instead of the watch copy. It offers it only when every part of the book is AAC audio in an M4B, M4A or MP4 file. MP3 books and books that mix AAC with another format go as the watch copy, with no question. So do books sent to an older Apple Watch app or a [Wear OS watch](wear-os.md).

Your iPhone checks the audio first. If the check is slow, a message offers **Watch copy** so you can skip it. Close the message to send nothing. If the check takes more than 10 seconds for one part, or 30 seconds in all, your iPhone sends the watch copy.

For a book that qualifies, your iPhone shows the size of each and asks which to send. **Original quality** keeps the audio as it is in your library and may take longer to download. **Cancel** sends nothing.

![The download quality question on an iPhone: both sizes, with Watch copy, Original quality and Cancel](/img/screenshots/watch/phone-quality-prompt.png)

Your iPhone asks only for a book that isn't on the watch or on its way. To change the quality of one that is, [remove it](#in-downloads-on-your-iphone). Once it leaves the list on your iPhone, send it again.

### How a download goes

**On the way** shows each book coming to the watch. For a watch copy, your server may start preparing it before you open AudioSilo on the watch. While the book says **Preparing on the server**, another book may be ahead of yours. If your server has only a home address, preparing starts when you open AudioSilo on the watch at home. An original skips this step. It starts downloading once you open AudioSilo on the watch.

The row shows how far the download has got, such as *Downloading 3 of 10 files · 45%*. When it's done, the book moves to **On this watch**.

![On the way on the watch: Preparing on the server](/img/screenshots/watch/watch-on-the-way.png)

If your server goes offline while a book downloads, the row may say **Waiting for a connection**. Open AudioSilo on the watch once your server is back.

If another server or a sign-in page answers at the download address, the watch stops downloading from there. It also stops if the address sends the watch somewhere it won't follow, or if you remove the address or replace it with **Send again**. The watch keeps finished files and downloads the rest when AudioSilo is open and it finds your server.

A short outage doesn't stop a download that is already under way.

If a file's download breaks off at the same address, the watch can usually carry on from where it stopped, even after AudioSilo on the watch has closed. It starts that file again if the file has changed on your server, if the watch has signed in again since, or if it moved to another address. Then the book's percentage can drop.

If an address refuses a file, the watch checks that your server is the one refusing before it marks the book **Couldn't download**. If a different server answers, the book waits for yours.

If a book says **Couldn't download** and **Signed out**, tap **Set up Apple Watch** or **Send again** on the account's card on your iPhone. **Try again** can't help until the watch has signed in again. Once it has, the download can carry on by itself. If a book says **Couldn't download** for another reason, tap **Try again** or send it again.

If a book says the server's sign-in proxy turned the watch away, the watch is still signed in. See [If a sign-in proxy turns the watch away](#if-a-sign-in-proxy-turns-the-watch-away).

If the files of an original are no longer on your server, the row says *This book is no longer on the server.* and the watch deletes what it had downloaded of the book. If the whole book is gone from your server, the row says so again when you try again.

When an original couldn't download, **Try again** on the watch, or **Send again** on your iPhone, downloads the watch copy instead. The watch deletes what it had of the original. To try the original again, [remove the book](#in-downloads-on-your-iphone), then send it again and choose **Original quality**.

If the row says *Your server sent something this watch can't read.*, the watch stops retrying on its own. **Try again** asks your server afresh.

After a restart, unlock the watch once so AudioSilo can find your books. A book you send before then may wait until you've unlocked the watch. If the watch app quit before you unlocked, a file that finished downloading meanwhile may download again.

## In Downloads on your iPhone

In [Downloads](offline-downloads.md#the-downloads-page), **On your Apple Watch** lists the books you sent and the books the watch holds, for one account at a time. **Books on your watch** on an account's card opens it for that account. Otherwise it shows your default account.

![On your Apple Watch in Downloads on an iPhone: books with their sizes](/img/screenshots/watch/phone-downloads-section.png)

A book on its way says where it has got to:

- **Preparing on the server**, with how many of its files are ready, such as *2 of 10 files ready*.
- **Downloading to your watch**, with a percentage, such as *45%*. The watch fetches the book from your server, not from your iPhone.
- **On your watch**, with its size, once it's done.

With no files ready yet, the book may be waiting for your server to finish another one. If the watch is waiting for a connection or for your server, a second line says so.

A row can lag behind the watch's own screen. With AudioSilo closed on the watch, the percentage moves only as each file arrives. If a row says it couldn't download or reach the watch, tap **Send again**. Send again shows only while your server can still make the watch's copy.

If you no longer want a book that couldn't reach the watch, tap the cross (**Stop showing**) on its row to take it off the list.

To take a book off the watch, tap **Remove** on its row and confirm, then open AudioSilo on the watch. You keep your place, and you can send the book again later.

If the watch hasn't confirmed the removal ten minutes later, the row says so. Tap **Remove** again and confirm. The row goes once the watch has removed the book.

If your watch was away from your iPhone for a week or more, it may ignore the books you sent and the removals you asked for in that time. Tap **Send again** or **Remove** to ask again.

## Storage

A watch copy of a 20-hour book takes about 430 MB. An original takes the size your iPhone showed when you sent it. Either way, the watch needs room for the book plus 200 MB spare. If there isn't room, the download doesn't start and says how much space it needs.

Books stay on the watch until you remove them, even finished ones. To remove one:

1. On the watch, open **On this watch**.
2. Swipe the book and tap **Remove**.
3. Tap **Remove from watch**.

The book leaves **On this watch**.

Or [remove it from your iPhone](#in-downloads-on-your-iphone). What you heard still syncs.

![On this watch: one book with its size](/img/screenshots/watch/watch-on-this-watch.png)

## Playing a book

Tap **Play** on a downloaded book, or tap it in **On this watch**. **Now playing** at the top of the home screen comes back to it.

**Play** shows a spinner while the book starts. Tap it to cancel. It turns into **Pause** once the audio plays.

![Now playing on the watch: chapter, progress, back 15, pause and forward 30](/img/screenshots/watch/watch-now-playing.png)

You get back 15 seconds, forward 30 seconds, **Speed** (0.8x to 2x) and a **Sleep timer**. With two or more chapters, you can also go to the previous or next chapter or pick one from **Chapters**. The chapter's title shows above the book's, unless the two are the same. The book keeps playing after you leave the app.

At any speed other than 1x, a small line under the progress says how long the chapter will really take, such as *"59m left at 2x"*.

![Now playing at 2x, with the real time left under the progress](/img/screenshots/watch/watch-now-playing-speed.png)

Before it plays, the watch asks your server for your place if it can. If another device is somewhere else in the book, it offers **Jump there** or **Stay here**. See [Listening on more than one device](playback.md#listening-on-more-than-one-device).

With no headphones connected, watchOS asks where to listen. If you pick the watch speaker, AudioSilo checks once that you mean it.

Disconnecting your headphones pauses the book, even while it's starting. Reconnecting them leaves it paused.

After a call or Siri, the book can carry on by itself in the same headphones once everything that interrupted it has ended. On the watch speaker it stays paused. Tap **Play** to continue.

## A run without your phone

1. **Before you go**, with the watch online, download the book and check it's in **On this watch**.
2. **Leave the phone.** Connect your headphones and play. No connection is needed.
3. **Come back.** The watch sends what you heard to your server, with the times you heard it.

Listening is sent when you open the app, and about once a minute while it's open. With the app closed, watchOS sends it when it can. Listening recorded offline may take longer. watchOS decides when, and may not send it at all until you open the app.

If the watch skips ahead in a book without you asking, such as past a file that can't play, the part it skipped doesn't count as listened.

## Sync status

**Sync**, on the watch's home screen, shows the last sync and how many updates are waiting. **Sync now** sends them. It also lists anything the server turned down, and the server's address and version.

![Sync on the watch: last sync, 2 waiting, and the server can't be reached](/img/screenshots/watch/watch-sync.png)

Your iPhone's card shows a short version of the same.

## If the server is too old

If the server is older than 2.6 or has no ffmpeg, the watch says so instead of showing its home screen. Fix the server, then tap **Try again**.

![The watch on an old server, with Try again and Sign out](/img/screenshots/watch/watch-too-old.png)

## At home and away

The watch uses home and away addresses, like the iOS and Android apps (see [At home and away](connecting.md#at-home-and-away)). **Address** on [Sync](#sync-status) shows which one is in use.

Once signed in, the watch checks that the server at an address really is yours before it uses the address. It doesn't send its sign-in to check. If your server answers at none of its addresses, for example because another server now has one, the watch says *Can't reach your server.* You stay signed in, and downloaded books still play.

**Continue listening** tries again by itself while the watch's home screen is open. If it already has books to show, the warning can clear as soon as your server answers. With an empty list, it clears when the watch reads the list successfully.

A download that started at home can keep using that address, with your sign-in, after you leave home, until you next open AudioSilo. Opening the app moves the download to your away address.

Listening recorded offline can be handed to watchOS, when the address starts with `https`, isn't your home address, and your server has answered there since the watch signed in. watchOS sends it there, with the watch's sign-in, once the watch is online. It can't first check whose server is there. The watch checks again the next time you open AudioSilo online, and takes back what is not sent yet if something else answers there.

If a proxy sends your server's `http://` address on to `https://` on the same server name, the watch uses the `https://` address to sign in, download and sync once it recognises your server there. See [how to update the address on your iPhone](../getting-started/remote-access.md#http-to-https).

### When the first address doesn't answer {/* #when-the-first-address-doesnt-answer */}

During setup, the watch first checks the address from your iPhone. If it can't reach your server there, for example because a [sign-in proxy turns it away](#if-a-sign-in-proxy-turns-the-watch-away), it tries your away address if you have one.

If your server doesn't answer at any address, or the first address turns the watch away or belongs to another server and the away address doesn't answer, the watch shows **Waiting for your server to sign in**. Keep AudioSilo open so it can try again.

If you have an away address but no home address, the watch keeps using the away address until your server answers at the first address. It checks the first address each time you open AudioSilo and every 90 seconds while it's open and using the away address.

### A self-signed server {/* #a-self-signed-server */}

The watch can't accept a self-signed certificate. So, as on your phone:

- **At home**, it uses the server's [plain HTTP at home](../getting-started/remote-access.md#plain-http-at-home-how-the-phone-apps-connect). Set the watch up on the same network as the server.
- **Away from home**, it needs an address with a trusted certificate. See [Reach your server from outside your home](../getting-started/remote-access.md).

Without a trusted away address, the watch still plays its books anywhere, but syncs only at home.

If watchOS asks whether AudioSilo may use your local network, allow it. Over plain HTTP, a home address must be an IP address, a `.local` name, or a single word like `audiosilo`. A name like `nas.lan` doesn't work.

## If a sign-in proxy turns the watch away {/* #if-a-sign-in-proxy-turns-the-watch-away */}

A [sign-in proxy](../getting-started/remote-access.md#behind-a-sign-in-proxy) in front of your server, such as Cloudflare Access or Authelia, can turn the watch away. The watch can't send the proxy headers your iPhone can, so it needs an address the proxy lets through. It signs in at the address your iPhone set it up with or at your away address. Once signed in, it can also use your home address at home.

At the address the watch uses, the proxy must let the server's `/api/v1/` paths through without the proxy's sign-in. That includes `/api/v1/server`, where the watch checks the server is yours before it sends its own sign-in.

When the watch recognises the proxy's refusal, it stays signed in:

- **During setup**, the watch can [try your away address](#when-the-first-address-doesnt-answer). If it says the proxy turned it away, tap **Set up Apple Watch** or **Send again** on the account's card on your iPhone once the proxy lets the watch through.
- **Once it's signed in**, a book's row, or **Continue listening**, says *The server's sign-in proxy turned this watch away. Try again once it lets the watch through.* Then tap **Try again** on the book's Continue listening row, or send the book again from your iPhone. Setting the watch up again doesn't restart that download.

The watch can't recognise every proxy refusal. Some leave the watch on **Waiting for your server to sign in**, make it say *Can't reach your server.*, or make a book say *This book is no longer on the server.* With a server older than 2.7, a book may say **Signed out** instead.

## Signing out and switching accounts

**Sign out** on the watch's home screen removes the account and its books from the watch. If listening hasn't synced yet, it asks you to sync first.

To switch accounts, tap **Set up Apple Watch** on the other account's card on your iPhone. Switching removes the old account's books from the watch.

If listening is waiting to sync, the watch asks first. You can sync and then tap **Switch**, or choose **Discard and switch**. If the watch couldn't reach your server after you chose **Discard and switch**, it may ask again when new listening is waiting.

Tap **Keep this account** to stay signed in. The watch drops the books the other account sent. Once the watch tells your iPhone, the other account's card can say the watch is signed in to another account, and you can send books from the account you kept.

Signing out on your iPhone leaves the watch signed in. To cut off a lost watch, tap **Sign out** on its row under [Signed-in devices](account.md#signed-in-devices).
