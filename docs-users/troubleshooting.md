---
title: Troubleshooting
description: Fixes for common AudioSilo problems, by symptom.
---

Find the symptom that matches what you see. Each entry gives the usual cause and the fix.

## Server

### I can't reach the server at all

Work through these in order:

1. **Use `https://`.** The server speaks HTTPS by default. Plain `http://` only works from your home network ([plain HTTP at home](./getting-started/remote-access.md#plain-http-at-home-how-the-phone-apps-connect)). Try `https://your-server:8080`.
2. **Check the port.** The default is 8080. Under Docker, check the port is published (`"8080:8080"`).
3. **Check the firewall.** If it works on the server itself but not from your phone, allow the port through the server's firewall.
4. **From outside your home?** See [Reach your server from outside your home](./getting-started/remote-access.md).

### The container stops at start-up with "pthread_create failed" {/* #the-container-stops-at-start-up-with-pthread_create-failed */}

Your Docker is older than **20.10.10** and blocks something the server needs. Update Docker (on a NAS, update its container app or system), then start the container again. `docker version` shows your version.

### The container keeps restarting, or the log says the server can't write to a folder {/* #permission-denied */}

Open the container log and find the path in the warning. The server needs to write to its data and backups folders and to read your books. Each pair of numbers is a user ID followed by a group ID.

**Permission denied on the data folder.** This example shows a server running as `1000:1000` and a folder owned by `1026:100`.

```text
audiosilo: WARNING: the server can't write to /data: permission denied. The server runs as user 1000:1000 and the folder belongs to 1026:100. Set PUID=1026 and PGID=100 (the folder's owner) on the container, or give user 1000:1000 read and write access to the folder. Changing its owner to 1000:1000 failed.
```

Give the server account read and write access on the host. You can also set `PUID` and `PGID` to the IDs the warning suggests and recreate the container. With a non-root Compose `user:` or Docker `--user`, change that setting instead. For the owner in this example, use `user: "1026:100"`.

If the owner is `0:0` (root), grant your existing server account access. If the IDs already match, check the folder permissions on the host.

The warning lets startup continue. If the server then reports `the data folder isn't usable`, it can't start until you fix that path. On Synology, see [Give that user access](./getting-started/install-synology.md#3-give-that-user-access).

**The owner or group is nobody.** If the log shows `65534` or `4294967294`, keep `PUID` and `PGID` set to your server account's real IDs and follow the warning's advice.

```text
audiosilo: WARNING: the server can't write to /data: permission denied. The server runs as user 1000:1000 and the folder belongs to 4294967294:65534. Its owner or group is nobody, an ID that maps to no account. If the folder is on an NFS share, check the export's root_squash or all_squash setting and that the NAS and this computer map user IDs the same way. Otherwise give user 1000:1000 read and write access to the folder. Changing its owner to 1000:1000 failed.
```

**Read-only backups.** A share mounted at the default `/data/backups` can have different permissions from `/data`. The log can show:

```text
audiosilo: WARNING: the server can't write to /data/backups: read-only file system. It is on a read-only mount: mount it read and write (in Docker, without :ro).
```

Allow writes on the backups mount and give the server account read and write access to the share. The server can start while backups are unavailable. See [A backups folder on another disk](./admin/backups.md#a-backups-folder-on-another-disk).

**An unreadable file.** A mounted file such as `config.yaml` gets its own warning:

```text
audiosilo: WARNING: the server can't read /data/config.yaml: permission denied. The server runs as user 1000:1000 and the file belongs to 0:0. Give user 1000:1000 read access to the file, for example by making 1000:1000 its owner on the host.
```

Give the server account read access to that file. A readable configuration file can pass this check on a read-only mount.

**An offline books folder.** A permission warning for a mounted books folder ends with `Until then, a library in that folder shows as offline.` Let the server account open and list the folder on the host. The books mount can stay read-only. In **Library > Libraries**, press **Retry**.

**A share that doesn't answer.** Check that the share is online and mounted on the Docker host. The log names each path that timed out:

```text
audiosilo: WARNING: /library didn't answer within 5s. Check the network share.
```

**The data folder stopped answering during startup.** If the container makes no progress changing file ownership for 30 seconds, it logs:

```text
audiosilo: WARNING: /data stopped answering while its files were being given to user 1000:1000, so some may still belong to another user. If the folder is on a network share, check that the share is up. Starting the server anyway.
```

Once the folder is available, restart the container. It keeps the ownership changes already made and tries the remaining files again.

### The data folder is on a network share

Your audiobooks can stay on a share, but keep the data folder on a local disk. The container logs this at startup, even when it can write to the data folder:

```text
audiosilo: WARNING: The data folder /data is on a network share (nfs4). Keep it on a local disk if you can: the server's database needs file locking a share may not give (an SMB share needs the nobrl mount option), and the server can crash when the share stops answering.
```

On SMB, mount the share on the host with the `nobrl` option, or SQLite reports `database is locked`. On Unraid, a user share under `/mnt/user` counts as a local disk and gets no warning. See [Appdata on a user share](./getting-started/install-unraid.md#appdata-on-a-user-share).

### My browser warns about the certificate

That's expected with the default self-signed certificate. At home, accept the warning; the connection is still encrypted. To get rid of it, use Let's Encrypt or a reverse proxy. See [Reach your server from outside your home](./getting-started/remote-access.md).

### Where do I find the server's log?

In the admin console under [Server > Logs](./admin/server.md#logs). It holds the newest lines since the last restart. For older lines and the first-run banner, use `docker compose logs`, `journalctl -u audiosilo`, or the terminal you started the server from. On a NAS, use its container app's log view ([Unraid](./getting-started/install-unraid.md#2-save-your-password), [Synology](./getting-started/install-synology.md#5-save-your-password)).

### I lost the first-run admin password

The server prints it only once. From least to most drastic:

1. **Check the logs.** `docker compose logs` often still has it, unless the container was recreated.
2. **Ask another admin** to set a new password for you in [Invite people](./admin/users-and-invites.md).
3. **Run `reset-admin`.** It sets a new admin password and prints it, and your books, people and listening stay as they are. [If you lose the password](./getting-started/first-run.md#if-you-lose-the-password) has the command for each install, and what to do if it refuses.
4. **Reset the database**, only if `reset-admin` can't run. Stop the server, move `audiosilo.db` (and any `audiosilo.db-wal` / `audiosilo.db-shm`) out of the data folder, and start it again. You get a new password.

:::warning
Resetting the database never touches your audiobooks, but it erases all accounts, listening progress, bookmarks, notes and shares. Move the files aside rather than deleting them.
:::

### I went back to an older server version

An older server may not understand what a newer one added to the database. Run the newer version again, or [restore the backup](./admin/backups.md#before-an-upgrade) the server made before the update.

## Connecting

### My invite code doesn't work

- **It expired or was used up.** An invite from the admin console lasts 7 days and 5 uses by default. Ask the admin to **Rotate** it.
- **A newer invite replaced it.** Each person has one active invite. Use the newest one.
- **Too many wrong tries.** The message says how long to wait. Then copy the code exactly.
- **This device already used it.** A device holds one sign-in from each invite at a time. Sign in with your password, or ask the admin to sign this device out on the [Devices page](./admin/users-and-invites.md#the-devices-page) first.

See also [When signing in doesn't work](./listening/connecting.md#when-signing-in-doesnt-work).

### Scanning the QR code opened a web page, not the app

The phone's camera app opens a QR code in the browser. Open the AudioSilo app instead, tap **Scan a QR code** and scan the code there. See [Sign in the app with a QR code](./listening/connecting.md#scanning-the-qr-code-with-your-phone).

### Everyone gets "Too many tries" at once

The server is behind a reverse proxy that isn't in **Trusted proxies**, so every visitor looks like the same address. One device retrying an old sign-in then locks everyone out for a while. Add the proxy's address under **Server > Settings > Network & HTTPS > Trusted proxies** (see [Behind a reverse proxy](./getting-started/remote-access.md#behind-a-reverse-proxy)). It applies at once.

:::tip
[Set a password](./listening/account.md#password) on your account so you can always sign back in without a new invite.
:::

### Single sign-on says no account on this server is mine yet

You signed in at the provider, but the server didn't know which account is yours. Your admin finds your sign-in under **Waiting sign-ins** on the People page and links it to your account, or makes one. Then sign in again. See [Deal with a waiting sign-in](./admin/single-sign-on.md#deal-with-a-waiting-sign-in).

If your email matches an account but the sign-in still waits, the provider may not mark your email as verified, or the account is an admin's, which is never linked by email.

### Single sign-on isn't available, took too long, or was refused

- **"Isn't available right now"**: the server can't reach the identity provider, or its settings have a problem. An admin sees why in **Server > Settings > Sign-in**. Sign in with a password or invite meanwhile.
- **"Took too long, or finished in another browser"**. Choose **Web player** or **Admin console** to start again. Finish signing in within ten minutes in the same browser you started in.
- **"Didn't finish"**. This can happen if you cancel at the provider or the server restarts during sign-in. Select **Back to sign-in** to try again. If you see **Web player** and **Admin console**, choose the one where you started.
- **"Couldn't finish signing you in"** or **"Could not reach the server to finish signing in"**: the server or your connection failed just after the provider sent you back. The web player keeps that sign-in for a minute, so select **Try again**. After the minute it says the sign-in expired. Start again from the button.
- **"Wasn't the one started on this device"**: in kids mode, the web player keeps only the single sign-on a grown-up started from its sign-in screen. Hold **Grown-ups** and start again from the button on this device.
- **The button is missing**: single sign-on is off, or you opened the web player from somewhere other than your server's own address. The phone apps don't offer it.

### I was signed out, or a "Reconnect" bar appeared

Tap **Reconnect** to sign in again. The address is already filled in. An admin may have signed this device out, your password may have changed, or the server may have been rebuilt. Listening that waited on this device is sent as soon as you're signed in.

If the message names a sign-in proxy instead, your AudioSilo sign-in is fine. See [Behind a sign-in proxy](./getting-started/remote-access.md#behind-a-sign-in-proxy).

### The top bar says a server "isn't answering"

The player can't reach that server. This can happen while the server starts after an upgrade, or when the server is down behind Cloudflare or a reverse proxy that reports it as down or timed out (an error 502 or 504, as nginx and Caddy do). Leave the player open and its lists will refresh by themselves when the server is ready.

Meanwhile:

- A book, folder or episode page, or the player, says the server **isn't answering**, with no **Retry**. It loads again by itself once the server answers. Other pages, such as the Library's sections, keep their **Retry**.
- A book or folder the player saw before shows its last copy, with **This is the last copy we had**.
- Your listening waits on this device and is sent once the server answers. Downloaded books keep playing.
- In a browser that has opened the web player over HTTPS before, reloading still opens the player, not the proxy's error page. See [Downloads in a web browser](./listening/offline-downloads.md#downloads-in-a-web-browser).
- If a rating, a listening goal or a book action says **The server is starting. Try again in a moment.**, the server is still starting. Wait a moment and try again.

Books from your other servers keep working. If the message stays, see [I can't reach the server at all](#i-cant-reach-the-server-at-all).

### A page says "You're offline"

Your phone, tablet or computer has no network, so the page can't ask your server. Turn on Wi-Fi or mobile data. The page loads by itself once the network is back.

Meanwhile, your downloaded books still play. [With no connection](./listening/offline-downloads.md#with-no-connection) lists what works offline.

Search says the same when none of your servers answer. If your device has a network, see [I can't reach the server at all](#i-cant-reach-the-server-at-all).

### A bookmark, note or rating won't save

These are stored on your server, so saving one needs a connection to it. Check the connection, then add it again. [With no connection](./listening/offline-downloads.md#with-no-connection) says what the apps do with one made offline.

### The app can't connect, but the browser can

The iOS and Android apps can't accept the default self-signed certificate. At home they use [plain HTTP](./getting-started/remote-access.md#plain-http-at-home-how-the-phone-apps-connect) instead. Check:

- **Your phone is on the same Wi-Fi as the server.** Away from home, the apps need [Let's Encrypt or a reverse proxy](./getting-started/remote-access.md).
- **Plain HTTP at home is on** under [Server > Settings > Network & HTTPS](./admin/server.md#network--https).
- **No VPN is on in the phone.** A VPN can make your phone look like it's outside your home.
- **The server and app are up to date.**

Test in the phone's browser with `http://` in front, like `http://192.168.1.20:8080/web`. If that loads, type the same address into the app.

### The app doesn't use the home address at home

See [If the app doesn't switch to the home address](./listening/connecting.md#if-the-app-doesnt-switch-to-the-home-address).

## Playback

### A book plays in the app but won't play in the browser

Some formats (Apple Lossless, AC-3) don't play in browsers, so the server [converts them](./listening/playback.md#books-a-browser-cant-play-directly) as you listen. If one still won't play:

- Ask your admin to check [Server > Transcoding](./admin/server.md#transcoding) shows ffmpeg as found.
- Ask your admin to rescan the book once ffprobe is available.
- Or listen in the [iOS or Android app](./listening/mobile-apps.md), or convert the file to `.m4b` or `.mp3`.

### A book plays in the browser but not in the app

It's probably an `.mka` file with AAC, Opus or FLAC inside. The apps can't play those reliably. Convert them to `.m4b` or `.mp3` (see [Supported formats](./getting-started/organizing-your-library.md#supported-formats)). For a download on an iPhone, see [Books in MKA files](./listening/offline-downloads.md#books-in-mka-files).

### Playback stops with an error mid-book

Usually a flaky connection. Press **Retry**, which reloads the track. For travel, [download the book](./listening/offline-downloads.md) first.

If it stops at or near the same place every time, the file there may be missing or damaged. Pick a later chapter to carry on, and ask your admin to check the book's files.

### A book won't start

The message says why when it can. If the server isn't answering, see [I can't reach the server at all](#i-cant-reach-the-server-at-all). If one book's audio keeps failing, ask your admin to check its files. Your place is kept, and **Retry** starts from there.

### "This book isn't in the library"

The book was moved, renamed or removed since the link was made, or you can't see its library. Search for it, or find it in its new folder.

### A podcast episode won't start

An episode marked **Plays on demand** downloads first, which can take a minute or two. If it stops with a message, see [Playing an episode](./listening/podcasts.md#playing-an-episode). If **Try again** keeps failing, wait an hour and try once more. The podcast's site may have asked your server to wait. Your admin can check that **Podcasts** is on in **Server > Settings > Modules** and the [Bridge](./admin/bridge.md) is online.

If the episode says your server can't read this show's folder, the server can't get any of its episodes. Ask the person who runs your server to check that folder's permissions. Trying again won't help until they do.

If it says the episode changed in its feed, open the show and tap **Check for new episodes**. The button is there only if you follow the show. Then try the episode again. If it still won't play, the show may have replaced it with a newer episode, and your server can't get the older one any more.

If an episode plays a different episode's audio, ask the person who runs your server to [replace the file](./admin/podcasts.md#replace-an-episodes-wrong-audio).

No podcasts at all? Update the app, and ask your admin whether you can see the podcast library.

### An episode download says the server couldn't get it {/* #an-episode-download-says-the-server-couldnt-get-it */}

If the server cannot read the show folder, check its permissions before retrying. If the Bridge logs that an old folder still holds a download, check both folders for a copy of the same show before moving or deleting any files.

An episode that isn't on your server yet has to be fetched there before it can download. The message under the download says why your server couldn't fetch it. Tap **Retry download** on the episode's page, or **Retry** on the Downloads page, to ask again. If it says your server can't fetch episodes now, ask your admin.

### My book restarted from the beginning

If a book shows 0:00 or an old place, with **Retry** and dimmed skip buttons, press **Retry** to fetch your real place. Don't move the seek bar first, or the book starts from the point you picked. Your place is saved on the server and on the device, so losing it is very unlikely.

### AudioSilo doesn't appear in Android Auto or CarPlay

See [Getting AudioSilo into the car](./listening/in-the-car.md#getting-audiosilo-into-the-car).

## Library and files

### My library shows no books, or books suddenly vanished

- **Wrong folder path.** Under Docker, the library's folder is the path inside the container (like `/library`), not on the host. Check it in [Libraries](./admin/libraries.md).
- **A network share dropped.** The server keeps every book and everyone's progress, and marks the library **Folder unavailable**. Remount the share, then press **Retry** on the library.
- **The server can't read the folder.** The library also shows **Folder unavailable**. See [Permission denied](#permission-denied).

AudioSilo never deletes your files.

### A scan says part of the folder couldn't be read

When a folder of a library, or a file in it, doesn't answer during a scan, the scan skips that folder and keeps its books as they were. In [Health > Jobs](./admin/health.md#jobs) the scan says "Part of the folder couldn't be read, so nothing was removed". Its **Log** names each folder it skipped and why.

It usually means a network share or a sleeping disk stopped answering. Check that the share is mounted and the NAS is awake, then scan the library again.

A book you deleted stays listed until every folder reads again. If one folder or file stays unreadable, such as a file the server isn't allowed to read, fix its [permissions](#permission-denied) or move it out of the library.

### "Couldn't read the files" says the drive or share is not answering

The drive or share holding the book stopped answering. **Read the files again** gives up after about 10 seconds and keeps the book as it was. A book that is starting to play gives up after about 45 seconds with "Couldn't start this book" (on the web, also "Its audio didn't load from the server"). A book that was already playing stops with "Playback stopped. Your place is saved". Check that the share is mounted and the disk is awake, then try again.

### New books I added aren't showing up

The folder view shows new files at once. Search and lists need a scan. Press **Rescan** on the library, or [scan on a schedule](./admin/libraries.md#scanning-on-a-schedule). A waiting scan shows in [Health > Jobs](./admin/health.md#jobs).

Some network drives report a creation date in 1970. The server then dates the
book by its files' modification time instead, so it is not listed as added in
1970. Upgrading fixes books that already show that date.

### One folder shows as one giant book, or as many one-chapter books {/* #one-folder-shows-as-a-single-giant-book---or-as-lots-of-one-chapter-books */}

Set a per-folder override with **Folder detection...** on the library: **Separate books** or **Always one book**. See [Folder detection](./admin/libraries.md#folder-detection) and [Books split into disc folders](./admin/libraries.md#books-split-into-disc-folders).

### A book has no chapters (or only a few broad ones)

A long file without chapter marks shows 30-minute **Parts**. To use chapters from the community database:

1. Turn on community metadata in **Server > Settings**.
2. Match the book with **Match with community metadata** on its page.
3. Check its **Community chapters** panel.

If they're "for another edition", your copy differs and they can't be used. See [Community chapters](./admin/books.md#community-chapters).

### Covers are missing

Drop a `cover.jpg` into the book's folder and rescan. Or upload a cover on the book's page in the admin console (see [Covers](./admin/books.md#covers)).

## Reading

### A book has no Read the ebook button

- The folder must hold exactly **one** `.epub`.
- For a single-file book, the EPUB needs the **same name** as the audio file.
- Rescan the library after adding it.
- Update the iOS or Android app.

See [Which books have it](./listening/reading-the-ebook.md#which-books-have-it).

### The ebook reader doesn't start

**In a browser**, it's usually a reverse proxy adding its own security headers. Let the proxy pass the server's own headers through for `/web/reader.html`. An old browser can't run the reader either.

**In the app**, the phone probably ran short of memory. Press **Try again**, and close other apps if it keeps stopping.

### The app says an ebook is too large, or there's not enough space

- **This ebook is too large**: the iOS and Android apps open EPUBs of up to 512 MB. The app says so before it fetches a bigger one. The web player has no such limit, so try reading it there.
- **Not enough space for the ebook**: the device has no room to save the EPUB. To make room, the app first removes the copies of ebooks it keeps for reading, the ones you opened longest ago first. Your downloads are never touched. If removing them all wouldn't make enough room, it keeps them. Free up space on the device and tap **Try again**.

Your place in the book is kept either way.

## Downloads

### My downloads are gone after reinstalling the app

Updating the app keeps downloads. Deleting and reinstalling it removes them, so download the books again. Your listening progress is on the server and is safe.

### The web player won't offer downloads (or downloaded books won't play offline)

Offline listening in a browser needs HTTPS. Over plain HTTP, downloads are hidden. Use HTTPS (see [Reach your server from outside your home](./getting-started/remote-access.md)) or the iOS or Android app. If downloads say offline playback isn't ready, reload the page once.

## Demo

### "This server has no demo"

Only servers set up for it offer a demo. Try the [public demo](./demo.md).

### The demo says it's at capacity

Too many demo accounts are live at once. The server removes idle ones after about a day, so try again later.
