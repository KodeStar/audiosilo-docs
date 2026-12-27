---
title: Wear OS
description: "The standalone Wear OS app (wear/, wear-core/, plugins/withWearApp.js) and the Android phone's side (modules/audiosilo-watch/android): the Gradle wiring, the pure Kotlin core and its tests, downloads and sync in WorkManager, playback, the Data Layer contract with its receipts, the phone in Downloads, the release check, and what the emulator can't show."
---

A standalone Kotlin app for Wear OS 3 and later (minSdk 30), written with Compose for Wear OS
Material 3. It is the Apple Watch app's twin: its own token, `device_id`, outbox and downloads,
talking to the server directly. The Android phone hands it a pairing token and books over the
Wear Data Layer and nothing else. There is no sync relay through the phone. The listener's side
is in the [User Guide](/users/listening/wear-os).

The authoritative rules live in the frontend's `CONVENTIONS.md`, "Wear OS app" and the phone's
"Android: the Wear OS phone side". This page is the map. Most rules are the
[Apple Watch's](apple-watch.md), ported, and this page names where Wear differs.

| Piece | Where |
|---|---|
| The watch app, module `:wear` | `wear/` (package `app.audiosilo.wear`, outside `android/` so it survives `prebuild --clean`) |
| Pure rules, the tested part | `wear-core/` (Kotlin/JVM, package `app.audiosilo.wear.core`, a composite build) |
| The Gradle wiring | `plugins/withWearApp.js` |
| The watch's end of the messages | `wear/.../phone/PhoneLink.kt`, `PhoneLinkService.kt`; `wear-core`'s `PhoneMessages.kt`, `PhoneInbox.kt` |
| The phone's module | `modules/audiosilo-watch/android/`: `WearLink.kt` (the only Data Layer user), `WearRules.kt` (its pure rules), `WearLinkService.kt`, `AudiosiloWatchModule.kt` |
| The phone's TS surface | `src/watch/`, shared with the Apple Watch: `link.native.ts` for iOS and Android, `link.ts` the web no-op, `watch-model.ts` with `watchKindOf` and `watchWording` |
| The phone's UI | `src/components/account/watch-card.tsx`, `src/components/downloads/watch-section.tsx`, the `'watch'` action in `book-actions.tsx` |

## The build

The package is `app.audiosilo`, the same as the phone's. The Data Layer only connects apps
with the same package and the same signing certificate.

`withWearApp` adds one tagged block after `include ':app'` in the generated
`android/settings.gradle`: `include ':wear'` with its `projectDir` at `../wear`, and
`includeBuild('../wear-core')`. Prebuild twice leaves one block. Nothing goes into the root
`build.gradle`: `wear/build.gradle` puts the Compose compiler plugin on its own `buildscript`
at the root's `kotlinVersion`, and applies EAS's `eas-build-inject-android-credentials.gradle`
and `eas-build-configure-version.gradle` when they are present. Its versionCode comes from
`:app`'s `defaultConfig`, so EAS gives each Wear build a code of its own.

React Native's root plugin makes `:app:preBuild` depend on `:wear:preBuild`, so a broken
`:wear` breaks the phone's build. `AUDIOSILO_NO_WEAR=1` skips the wiring, and a prebuild with
it set takes the block out of an `android/` already wired.

Media3 is the phone's strict 1.9.0. There is no Horologist, because its alpha needs a newer
Kotlin standard library than the SDK resolves.

The EAS profiles all extend `production`:

| Profile | Builds | For |
|---|---|---|
| `production-wear` | an AAB, `:wear:bundleRelease` | Google Play's Wear OS track |
| `production-wear-apk` | a signed APK, `:wear:assembleRelease` | the GitHub release, as `AudioSilo-wear-X.Y.Z.apk`, beside the phone's `production-apk` |
| `preview-wear` | an APK | emulator installs |

With `appVersionSource: remote`, each of these builds, `preview-wear` included, takes the next
remote versionCode, which is harmless since codes only have to rise.

## The Core boundary

`wear-core/` imports nothing from `android.*`, so `npm run test:wear` runs it on any JDK 17.
It ports `targets/watch/Core/*` file for file, with the Swift suites' vectors as JUnit tests:
Timeline, PlayerRules, SleepTimer, SpanRecorder, Outbox, AckAndOffer, ClockSkew,
AddressPicker, AccountRules, ClientHeader (`audiosilo-watch/<ver> (wearos)`), RenditionPlan,
PhoneMessages, HeldBooks, StatePublication, ContinueOrder, QueryString and JsonFile. A rule
changed on one watch changes on both, tests included. Swift's `rounded()` is `roundHalfAway`
here, since Kotlin's `round` rounds half to even.

Not ported, because they are Apple-only: `Outbox.backgroundBody` and `applyBackground`,
`ClockSkew.clockOffset`, `BackgroundSync`, `AddressPicker.unattended`,
`RenditionPlan.keepsTransfer`, `DownloadProgress` and `StartRefusal`, which follows
AVFoundation's interruption and route-change timing. Wear's `SyncSchedule` says when a send runs
instead, and `SystemPause` reads Media3's reasons for a pause.

`PlaybackAttempt` is ported too, its failures read from Media3's error codes (mirrored as
constants, checked against Media3 by `:wear`'s PlaybackTest). Wear's own pure pieces are
`Downloads.kt` (the account, the item cache, the downloads index, Continue listening's rows),
`BookDownload` (one book's run), `SystemPause` (in `PlaybackAttempt.kt`), `PhoneInbox`,
`FileSpanStore` (in `SpanRecorder.kt`) and `Labels` (the screens' words).

**Durable files.** `JsonFile(durable = true)` syncs the bytes before its rename and the folder
after, so a battery death never leaves an empty file. The listening files are durable:
`outbox.json`, `sent-places.json`, `open-span.json`, `open-span-move.json` and
`places.json`. So are the account's files. Everything else is rebuilt from the server or the
phone. While playing, a plain 5 s tick syncs only the open span, and the 15 s cut
syncs the outbox, then the next span, then the place. `places.json` is synced on a pause, seek,
stop, rate change, the end, a call's hold, a closed span, the background, a removal and sign-out. On the plain
tick the place changes in memory only.

**Waits for the disk** (fe#459):

- Before each chunk it sends, the outbox waits for the first try of both listening writers,
  the one for `outbox.json` and the one for `sent-places.json`. Once both have landed, the next
  chunk waits only if something was recorded since (`Outbox.protect`).
- A play that takes a finished server row waits for the `removed` marker to be on disk before it
  acknowledges the row. It waits off the main thread (`Outbox.forgetPlaceOffMain`) and goes no
  further if another play, a sign-out or a removal has ended it meanwhile.
- A change to the signed-in account, such as fresh addresses, is written to `account.json` off the
  main thread (`AppModel.keep`). `TokenStore.keepAccount` writes it only over the same sign-in's
  account, so it never brings back an account that left.

**After a kill**, `SpanRecorder.recover(carry)` hands the span a kill left to
`PlaceStore.recover` before it leaves its file. That takes the span's newest end: its own event's
when the outbox already holds it (a kill between a close's append and the span file's change), else
its last keep's. It takes only a place heard, one the span moved to by a second or more, or its
start when a cut or a playing Stay opened it where the closed span ended (`OpenSpan.fromHeard`).
The keep
and a cut end when the audio last moved (the engine's `lastAdvance`), so buffering never stamps the
place later than it was heard. The book's last span and its `finish` go into the outbox in one
append (`SpanRecorder.finish`), so a kill inside the last close can't restart the book at 0. A move
a kill cut short is kept in `open-span-move.json` until a span opens, as on the Apple Watch, and
sign-out forgets it. An outbox with nothing waiting removes its file.

**A clock set back.** The keep goes on and the 15 s cut waits, as on the
[Apple Watch](apple-watch.md#a-clock-set-back). Wear's stall check waits with the cut. After a
kill, a place from a span that ends before it starts is dated at the span's start, so the watch's
own server row of the cut before it doesn't read as newer.

**Resume records.** `sent-places.json`, the records' ids, a removal's `over` and
`OpenSpan.after` follow the Apple Watch's [resume records](apple-watch.md#resume-records),
read at launch by `Outbox.recoverListening` (`SentPlace` in `SentPlaces.kt`, `overtakenBy`).
Wear differs in the order of its writes, since the sent places have a writer of their own:

- The first cut that replaces a `removed` marker waits for that writer before the engine saves
  the place. A kill then never finds the place beside the marker that would drop it.
- The launch's record of a span that follows a marker is on disk before the span leaves its
  file.
- A record is dropped on the writer that writes `places.json`, so after every place asked for
  before it has landed.

## Downloads

On Home, `WearApp.kt` leaves the books under **On the way** out of **Continue listening** and
passes both counts to `ContinueOrder.status`. While Home is resumed and shows "Can't reach
your server.", `AppModel.retryContinue` follows the [shared retry schedule](apple-watch.md#the-watch-screens).

`ContinueRows.build` reads each book's `/item` again on **Refresh** (`refreshTitles`), and otherwise when the row's
`metadataReadAt` is a day old (`ContinueRow.needsMetadata`, `METADATA_MAX_AGE`, a clock moved
back reads again). The automatic refresh runs at each return to the foreground. A failed read
keeps the row's last title; a row with none falls back to the cached item, then the file name.
A fresh read goes through `TitleRefresh.of` (in `ContinueOrder.kt`, the port of
`ContinueOrder.swift`'s, with its vectors): the server's title and author, except that a blank
title keeps the one shown. It reaches the item cache (`Files.refreshTitle`, which replaces a
corrupt item with the fresh read), the download record (`DownloadRecord.withTitle`, so **On this
watch**) and a loaded book (`PlayerEngine.refreshTitle`, so Now Playing at once, unlike the
Apple Watch). Chapters, files and the saved place stay. Media3's `MediaMetadata` (the ongoing
activity, the system controls) keeps the old title until the book next loads. A sign-out or a
newer refresh while a read is in flight drops it: `Files.refreshTitle` asks `stillWanted` under
the lock `Files.clearItems` takes, and the record is retitled only if the refresh is still
current.

One WorkManager `BookWorker` per book (unique work `book:<name>`, `KEEP`, any connected
network) runs `BookDownload`:

1. It reads the item and chapters, then `POST .../renditions`.
2. It polls at `retry_after_seconds` (15 s at least) for up to 30 min, then hands over to
   WorkManager's backoff.
3. It checks the free space against the rendition's bytes plus 200 MB.
4. It fetches each file into `books/<folder>/` with `Range` and `If-Range` on the strong ETag.
   A `.part` and an `.etag` sit beside the file, so every run is idempotent. A 416 starts that
   file again from 0.

A book removed during its download stops asking the server (fe#413). The run reads the index
again after `/item`, after `/chapters`, before the prepare and after each wait between rendition
polls, and ends as `Gone`, with no further request for that book, once its record is not there.

A success the watch can't decode (another build's format, a proxy's page) fails the book with "Your
server sent something this watch can't read." (`RenditionPlan.UNREADABLE`, the Apple Watch's
words). It is no wait on the connection, and Try again asks afresh.

The worker can prepare and download a book sent from the phone with the watch app closed.
Home shows Preparing, then Downloading. Each stage change publishes `watch-state`, so the phone's row follows.

**Wi-Fi.** The worker asks for unmetered Wi-Fi (`WifiRequest`, `TRANSPORT_WIFI` and
`NOT_METERED`) and binds OkHttp to it, as Wear's guidance asks for large transfers. After 30 s
with none, the record says "Waiting for Wi-Fi" and the row offers "Use the phone's connection
(slow)". Taking it sets `slow` on the record and replaces the work on the default network. The
worker waits up to 10 min for Wi-Fi before the backoff takes over. If the process is killed
during that wait, the next run picks up where it was. `DownloadRecord.stateBook` sends the wait
to the phone as `waiting: "wifi"`, a queued book's too, until Wi-Fi comes or the listener takes
the slow connection ([the shared field](apple-watch.md#watch-state-watch-to-phone)).

Each run picks its own address over its own network (`AddressPicker.pick`). Wear measures
the [shared 90-second proof lifetime](apple-watch.md#how-the-watches-check-an-address) with
`elapsedRealtime`, which runs through Doze. Wear keeps no remembered upload address and handles
downloads in its own worker.
When no address answers, the book waits for a connection and the worker retries with backoff. When a
sign-in proxy turns the tokenless check away with its own 401 (`ApiClient.whyNoAnswer`), the book
fails with the proxy's message.

A run can outlast the network it picked on. `ProvenBookServer` makes the pick again, with no token,
before the next request once it is 90 s old or disproved (`disproved`, after a 401 that isn't the
account's server's). One that proves nothing ends the run, and so does a session that has been
replaced (`ApiClient`'s `signedIn`, [below](#sign-in)). In the app, Refresh, the pull before play, a
flush and a same-account sign-in's `GET /me` wait for `AddressRouter.proven`. Every request of their
clients asks `AddressRouter.holds`, then `signedIn`, and fails as offline when the proof has
ended or the session has been replaced.

The worker runs in the foreground (`dataSync`) with a "Getting (title) ready" notification. The
watch asks for `POST_NOTIFICATIONS` once, after the first sign-in (Wear OS 4 and later; Wear OS 3
has no such question).

## Sync

`AppModel.schedule(trigger)` runs `SyncSchedule.plan`. In the foreground the watch flushes at
launch (after `spans.recover()`), on the foreground, after each closed span, every 60 s while
events wait, and when a network comes up. In the background `SyncWorker.expedite` enqueues
unique work `sync` (`APPEND_OR_REPLACE`, `CONNECTED`, `RUN_AS_NON_EXPEDITED` out of quota), with the 15 min
`sync-periodic` backstop while events wait.

**One expedited run per ask** (`ExpediteGate` in `SyncSchedule.kt`). An expedite is appended behind
any run already going, unless an expedited run still waits to start: that run sends every event
when it starts.

- Each ask has an id, carried in its run's input data. Only that ask's run opens the gate again,
  as it starts. The backstop's run carries no id, and a retry of a run that already started is
  not the waiting ask's, so neither lets a second run be appended behind the one still waiting
  (fe#411).
- A run that throws fails every run appended after it, even one appended before WorkManager
  records the failure. So after an expedited run throws, the next ask starts a new chain
  (`REPLACE`), never appends to the failed one (fe#414). While events wait, `AppModel.syncRunFailed`
  asks for that replacement at once, up to `MAX_REPLACEMENTS` (3) in a row
  (`SyncSchedule.replaceFailed`). A run that keeps throwing then waits for the next trigger or the
  backstop. The backstop's own failure leaves the gate alone.
- A run with no id lets go of a waiting ask whose run will never start (`ExpediteGate.lost`),
  when `getWorkInfosForUniqueWork("sync")` shows no run still to finish. Its enqueue was dropped,
  or a run before it failed with no word to the gate, and it would hold every expedite back. In
  practice that run is the backstop's (`sync-periodic`). An expedited run an older build enqueued
  carries no id either, but it sits in the `sync` chain itself and is still running when it
  looks, so it never finds the chain finished.
- WorkManager's `Result.retry()` is not used for a throw: behind a run that keeps throwing, the
  expedites would wait out its backoff.

**A full or failing disk** (`WorkRequests` in `WorkStorage.kt`). WorkManager keeps its work in a
database of its own. A request that finds no free space, or that fails on the storage, is tried
again after 30 s. Meanwhile (fe#459):

- It holds back only its own kind: all the books' work, `sync` or `sync-periodic`.
- A cancellation goes ahead of the enqueues that wait. Once WorkManager runs, it goes on a full
  disk too.
- At most one enqueue each of `sync` and `sync-periodic` waits, and a new one takes the place of
  the one waiting.
- When WorkManager refuses a sync request for any other reason, `AppModel.askSyncAgain` checks
  30 s later what still needs a run and asks again. If the ask it lets go of was to replace a failed
  chain, the next one replaces it (`ExpediteGate.unscheduled`).

**Differs from the Apple Watch:** the worker builds the body when it runs, so each attempt sends
a fresh `sent_at` and needs no `clock_offset`. The worker runs the `server_id` probe itself, so
the home address is allowed in the background too. With no address proven it counts a failed
attempt (`NoServer`) and the next run picks again. It never gates on a connectivity API: a
`NetworkCallback` only triggers a try.

Sign-out, and a replacing account, are blocked while events wait unless the listener discards
them. Sign-out stops the player first, then sends what waits and goes on once it has gone. An event
that lands as that wait ends is sent and waited for on the same tap (`AccountRules.awaitSignOut`).

## Playback

`PlayerEngine`, the twin of `WatchAudioEngine.swift`, owns one ExoPlayer with one `MediaItem`
per downloaded file. Audio focus and becoming-noisy are handled, with speech attributes.
`PlaybackService` (a `MediaSessionService`) holds the session over `ChapterPlayer`, a
`ForwardingPlayer` that sends every outside command through the engine: next and previous are
chapters, the skips are 15 and 30 s, and a scrubber is a move. `OngoingNotification` adds the
`OngoingActivity` while playing.

The screen's chapter heading (`NowPlayingTimes.heading`) and its Previous, Next and
**Chapters** (`Timeline.hasChapterChoices`) follow the Apple Watch's
[Now playing rules](apple-watch.md#the-watch-screens).

Chapters that share a start follow the Apple Watch's rules, which are the phone's
[tie rule](playback.md#the-tie-rule)
([Playing and syncing](apple-watch.md#playing-and-syncing)): `ChapterNav.index`,
`ChapterNav.step`, `Timeline.skipPlace`, `NowPlayingTimes.of` with the offsets and
`Timeline.resumePlace`, with `PlayerEngine.seek` taking the file path and seconds.
`Resume.plan` reads [the book's end](apple-watch.md#the-books-end) with
`Timeline.atEnd`, and `SleepTimer.arm` takes the
timeline and the playing file (`where()`, else `locate(position)`) for End of chapter.
For a system scrub, `ChapterPlayer.seekTo` passes the
Media3 item index so the engine seeks in that file.

**The speaker.** `setSuppressPlaybackOnUnsuitableOutput(true)` holds until the listener confirms
the speaker (prefs `player`, `speakerConfirmed`). A play with only the built-in speaker shows the
one-time question in `Prompts.kt`. Yes rebuilds the player without suppression and hands it to the
session. No opens `OutputSwitcher`: the media output panel, else the Bluetooth settings, because
Media3 1.9.0 opens neither.

**A pause the system makes** is read from Media3's reasons (`SystemPause`). A focus loss, noisy,
an unsuitable output or suppressed-too-long ends the span where the audio last moved. A transient
focus loss closes the span but keeps the wish to play.

Resume, spans, play running on past a file of unknown length, the pull before play, the
offer and its throttles (the held-listen repeat and `BookAck.ignored` too), the bare move
and the move to nowhere, and Stay with its outbox rules (a `stay` refused alone sent again
as a `jump`) are the Apple Watch's (`PlayerRules.kt`,
`SpanRecorder.kt`, `AckAndOffer.kt`, `Outbox.kt`, `PlayerEngine.stay`; see
[Apple Watch](apple-watch.md#playing-and-syncing)). That includes audio passed over
(`Spans.passesOver`, `Spans.end`). Here `SpanRecorder.playingTick` reports a keep
that cut for it as a cut, and a close keeps the player's own place (`keepPlace`), not the
span's end. A Continue row keeps the progress row's `last_span` (`ContinueRow.lastSpan`),
so a first play while offline dates this watch's own cut by it, as the Apple Watch does.

## Storage and identity

`TokenStore` seals the token with a non-exportable Android Keystore AES-GCM key
(`audiosilo.session`), made by one thread at a time (`KeystoreCipher.key`). The ciphertext and
`device_id` live in `noBackupFilesDir`.
`allowBackup=false`, and `data_extraction_rules.xml` excludes every domain. `device_name` at the
exchange is `Settings.Global.DEVICE_NAME`, else `Build.MODEL`, so the User Guide does not promise
the watch's own name.

**A file that can't be read yet.** `JsonFile.load` tells a missing file, a value, an unreadable one
and a corrupt one apart, with the Apple Watch's vectors. A file whose read fails is missing only
when it is surely gone, so one in a folder that can't be searched is unreadable. The download
index and `held-books.json` then follow the rules for a file not read yet that the
[Apple Watch](apple-watch.md#before-the-first-unlock) shares: an unreadable one is never
written over and is read again, a corrupt index is moved aside (`downloads-unread-*.json`), no
`watch-state` goes until both are read, and an account left meanwhile takes what the file holds for
it (`DownloadIndex.removeAll`, `HeldBooks.forget`). The outbox moves an unreadable or corrupt file
aside before it writes, as the Apple Watch's does. Wear OS is not direct-boot aware, so the rest of
the first-unlock rules has no twin here. What is Wear's own:

- The index is read again at each return to the foreground, each `BookWorker` run (which asks
  WorkManager to retry while it fails) and each change to a record. The held books are read again
  by `releaseHeld` and `publishState`. A read that lands with nothing changed still bumps
  `downloads.news`, or tells the phone itself (`releaseHeld`), so the state held back goes.
- Books queued or sent meanwhile wait in memory and join the file's when it reads. In the index
  the file's record wins for the same book (`DownloadIndex.reload`); in the held books the new
  arrival does.
- A current `remove` from the phone gets no receipt until both files are read, so the next sweep brings
  it again.
- Removing a book queued meanwhile takes only its record and its own folder. The item and place
  under its ref may belong to the copy the index names, so they stay (`removeDownload`).
- Book folders no record names are dropped once a launch, off the main thread
  (`DownloadIndex.dropOrphans`). A launch that waited for its storage drops them after the wait.
  They stay while the index is unread, and while a corrupt index set aside is still there.
- An index the sign-out could not delete is deleted again on the durable writer, ahead of a new
  sign-in's token. The account's book folders [don't wait for it](#sign-in). Removing the last
  record counts as saved only once the file is deleted or surely gone.

**Unreadable is not missing.** The session, the account, places, acks, sync state,
`sent-places.json` and Continue listening's rows tell a file that won't read from one that isn't
there. `TokenStore.load` answers `JsonLoad.Unreadable` only when the file's bytes won't read;
bytes that read but won't open (a reset Keystore key) count as no token, so setup shows and a
re-pair recovers. An unreadable session or account (`restoredPhase`) puts the app in
`Phase.StorageUnavailable`. For the account on disk, with no sign-out of it under way, so does
any of the listening files that won't read (`listeningRead`): places, acks, sync state,
`sent-places.json`, `open-span.json` and `open-span-move.json`. Read as empty, one of them would
be written over, losing a span or a Removed or Finished marker, so `Outbox.recoverListening`
recovers nothing until the sent places read. The span files are read only at launch, so the gate
reads them itself. The screen says *Waiting to read your watch storage.*, and the files are read
again every 5 s. Until they read, no sync runs, no `watch-state` goes, and a phone message other
than a fresh pair gets no receipt, so the next sweep brings it again.

The caches never hold the watch back. An unreadable `server.json` (a cache of `GET /server`)
counts as missing and is fetched again. An unreadable `continue.json` (a cache of
`/me/progress`) is read again at each refresh and each `keptPlace` until it reads. A refresh's
answer rebuilds the rows, which are written over the file. Without an answer the file stays as it
was.

Places, acks and sync state are each a `RestoredDocument` (`wear-core`): edits made while the
file won't read queue in order and apply to the disk value once it reads, and each queued save
carries only the edits before it, so a later seek or ack never lands ahead of its listening event.

`StorageWait` offers the way out. Once the wait has lasted `OFFER_AFTER_MS` (30 s, a monotonic
clock), the screen adds *Some files on this watch still can't be read.* and **Start over** with a
confirm dialog (`AppModel.startOver`). It renames each file of `Files.storageGate` that still
won't read (the session, the account and the listening files above) to
`<name>.unreadable-<epoch ms>` in its own folder, and never deletes it. It then runs
`restoreSession` again and does the launch's skipped work (`storageRead`). A file that reads
again meanwhile stays and is used. The moves hold `TokenStore`'s lock (`TokenStore.holding`), so a
pending-logout pass never counts a session file as gone when it is put back at once, and a token
opened before the move is forgotten when its file stays aside. A fresh pair from the phone while
waiting (not expired, not the last pair taken: `startsOverWhileWaiting`) starts over at once and
signs in.

`network_security_config.xml` allows cleartext, as the phone's `usesCleartextTraffic` does, for
the [home address after the probe](connect-and-addresses.md#pairing-at-a-self-signed-servers-home-http).
It trusts system CAs only. An away address needs trusted HTTPS.

## Sign-in

`AppModel.receive` handles one message at a time. Both watches share the
[pair message and account switch](apple-watch.md#pair-phone-to-watch) and the
[pairing address rules](apple-watch.md#choosing-a-pairing-address). On Wear, a pending
pair stays in the phone's DataItem without a receipt (`PhoneInbox.take`). The 30-second retry
reads the current item again, so a newer pair takes the older one's place. The sweep at each start
and foreground finds it too. A book failed as signed out stays failed until Try again. With no node
advertising `audiosilo_phone_app`, Setup offers "Get AudioSilo on your phone", which opens Play on
the phone (`RemoteActivityHelper`).

Whose a 401 is, and what a proxy's 401 does at sign-in and to a book, are the
[Apple Watch's](apple-watch.md#how-the-watches-check-an-address) (`UnauthorizedOrigin.kt`, the same
`unauthorized-origin.json` and `unauthorized-server.json` cases; `RenditionPlan.Refusal.Proxy`), except
that a new token takes up no failed book here (above) and there is no background download session.
`ApiClient` takes `marksUnauthorized` from the kept `/server`, in `AppModel.tokenClient` (the app's and the sync
worker's clients) and `BookWorker`. The kept `/server` is this server's, as the
[Apple Watch's](apple-watch.md#how-the-watches-check-an-address) is (`AddressPicker.isThisServer`, and
`keptServerOf` at launch).

Before pairing, `ApiClient.pairingBase` makes the tokenless check. Pairing, signed-in requests,
workers and logout use the base that answered under the [shared address and redirect rules](apple-watch.md#how-the-watches-check-an-address).
`ApiClient.shared`'s network interceptor (`OwnAddressOnly`) enforces the redirect rules for the workers
and a client bound to a network. It decides as the redirect arrives, before anything is looked up or
opened at the target.

**Sign-out on the watch** (`AppModel.forgetAccount`) empties `session.bin` before it removes
anything else. Once the file is empty the sign-out stands, even if syncing it failed
(`TokenStore.beginSignOut`), because the token is gone. The empty file stays until the
account's other files are removed, so a launch that finds it finishes the sign-out.

The account's book folders are deleted whether or not `downloads.json` can be removed
(`removeDownloads`). Otherwise the old account's books could fill the disk and leave no room to
save a new sign-in. A sign-out on the watch deletes them at once. A launch that finishes an
interrupted sign-out lists them under the index's lock and deletes them on a worker thread, so
they don't hold up the first frame. If a kill comes before they are gone, a later launch drops
them.

A launch with nobody signed in removes listening only where an interrupted sign-out left some
(`listeningLeft`).

**Sign-out ends the session on its server, later if need be.** Before a sign-out or an account
switch (`leaveAccount`) removes the local session, the watch seals a `RevokeRequest` (the
server id, its home and away addresses and server URL, and the token) with its own Keystore key
(`audiosilo.revokes`) under `noBackupFilesDir/pending-revokes/`, as `<SHA-256 of the token>.bin`.
That name also marks the session as left (`PendingRevokes.contains`). The request keeps each address
once, whatever its trailing slash (`AddressPicker.trimSlashes`). `PendingRevokes.retry` runs at
launch, each return to the foreground, each network return, each wall-clock set, after the storage
wait, after each sign-out, when the one try of an unkept or replaced session (below) doesn't end it,
and when a sign-in that would have replaced a session isn't kept. For each request it probes the
saved addresses without a token (`ApiClient.probeServer`) and sends `POST /auth/logout` only to an
address whose server id matches, since a saved address can belong to another server on another
network.

While the app then stays in front, what is left is tried again after 15 s and at doubling waits, six
times over about 16 min (`PendingRevokes.retryInFront`, `FRONT_RETRY_MS`). Each try probes one saved
address, the next in turn. One that falls due with no network is skipped. Each of the times above
starts the six again. Going to the background cancels them.

A successful logout, or a 401 `invalid or expired token` (the first logout landed before a kill or a
lost answer), drops the file. Any other failure keeps it for the next attempt. A request for the
session still on disk waits. While the session file won't read,
a pass sends no logout, since any request may be for a live session. A request kept across later
sign-ins still goes to its own server. If the watch can't save the request (a full disk), the
sign-out goes ahead, and the watch tries again to save it once the account's files are gone. If that
fails too, the watch asks the address in use, then the account's others, for their `server_id` without
a token, and sends one logout to the first that matches (`PendingRevokes.endUnrecorded`).

A file is dropped at once when no key opens it, it doesn't decode or its `server_id` is empty (no
address can match that), and after 30 days (`PendingRevokes.MAX_AGE_MS`) without a logout, also while
the session file won't read. While the
session file won't read or open, a sign-out's request is emptied in place where it would be dropped,
for one of these reasons or because its logout landed: its token goes, and the name still marks the
session as left, so a later launch that can open the session doesn't sign the account back in.

The 30 days are counted like this:

- The request carries the boot that wrote it (`boot`, from `PendingRevokes.bootId`: the kernel's
  `/proc/sys/kernel/random/boot_id`, else `Settings.Global.BOOT_COUNT`) and `sinceBootMs`
  (`elapsedRealtime`). The file also has both in the clear before the sealed bytes (`clearStamp`),
  for a pass where the request won't open. A sealed stamp of the current boot always wins. Within
  the boot that wrote the request, its age is monotonic, so a wall clock behind at the sign-out and
  set right since never drops it early. Each pass in that boot also moves the file's write time
  forward to where the wall clock now puts the write, never back.
- In a later boot, or with no boot identity (a request an earlier build wrote, or a boot that
  can't be read), the age is counted from the file's write time. A write time ahead of the clock
  (set back since, or a boot not given the time yet) starts the count again from now, and the
  request is stamped with this boot where it can be.
- A request that won't open on this pass (a read that fails, a Keystore that refuses) ages by its
  stamp in the clear within the boot that stamp names, else by the write time. One whose write time
  is ahead of the clock is stamped with this boot in the clear alone (`restamp`). The next pass
  tries to open it again.
- When the wall clock is set (`ACTION_TIME_CHANGED`), `ClockChangeReceiver` moves forward at
  once, never back and with no network, the write times of the requests this boot wrote
  (`PendingRevokes.reanchor`), and asks for a pass, which it doesn't wait for. The move doesn't
  wait for a pass in flight either, but takes the same write-time lock a pass does, so neither
  puts back what the other moved on. The receiver runs with the app closed too. It is off in the
  manifest and on only while a request or an exchanged session's record waits
  (`ClockChangeReceiver.enable`), so a watch with none isn't woken each time the clock is set. An
  emptied request doesn't keep it on. A time zone change leaves the wall
  clock's milliseconds as they were, so it isn't listened for.
- A gap remains. A request written while the clock was wrong, followed by a reboot before the
  clock is set right, is still aged from the write time the wrong clock gave it, so it can be
  dropped early.

**A session is recorded before it is kept.** `PendingRevokes.takeExchanged` records it as soon as the
exchange answers, synchronously, before the watch tries to keep its token and before the phone is
told. So if the app is closed or the watch loses power once the session is recorded, a later start
finishes: either the watch is signed in, or the session is ended on the server once the watch can
reach it, within the 30 days above. The record is a sealed request like a sign-out's, as
`<SHA-256 of the token>.exchanged`, so it never marks a session as left. The address that answered
the exchange comes first in its list, however old that answer is. A pass leaves the
record alone while the sign-in is under way (`inHand`, in memory).

| How it ends | The record |
|---|---|
| The token is kept | dropped, with no logout |
| Not kept: the account changed meanwhile, or the watch couldn't clear the previous account or keep the new token | renamed to a sign-out's `.bin`, then its logout is tried once at the address that answered (`PendingRevokes.endUnkept`); if that doesn't end it, `retry` runs at once and at its usual times |
| A kill in between, that token in the session on disk | dropped by a later pass, with no logout |
| A kill in between, no session on disk or another one | logged out by a later pass |
| A kill in between, the session on disk won't read or open | waits, up to its 30 days |

The one try first asks the address for its `server_id` again, without a token, and sends the logout
only if it is the issuing server's, because the watch may have changed network. When a session can't be
recorded (a full disk), the watch tries to record it again if it isn't kept. If that fails too, the
session gets that one try at most. A session whose exchange answer never reached the watch has no
record.

A kill inside the write of a record or a sign-out's request leaves its sealed bytes under the
temporary name (`JsonFile.temporary`). The next pass deletes them when that token has a request or a
record already, else takes them as a record (`takeCutShort`).

**The session a sign-in replaces is recorded too** (`replacedSession`). That is the one a Send again
writes over after it exchanged, or one that didn't open at launch and does now. An account switch
signs the old account out instead (above). `takeExchanged` records the replaced session as
`.exchanged` before the new token is written, and it stays in hand with the new one. When both are
on the same server, the address that answered the exchange and the new account's addresses go ahead
of its own.

- **The new token is kept.** The old session's logout is tried once where the exchange was answered
  (`endUnkept`), under the one try's rules above and only on the same server. If that doesn't end it,
  `retry` tries again.
- **The new token isn't kept, or a kill comes first.** A pass decides by the session on disk. While
  the old token is still there, the pass drops its record with no logout. Once it is gone, the pass
  logs it out.
- **The old session can't be recorded** (a full disk). The watch tries once more to record it. If that
  fails too, the old session gets only the one try, and only when the new token is kept.

A request that still uses the replaced token fails as offline. `ApiClient` asks `signedIn` before each
request and again after a 401, so a 401 that crosses the logout is not a sign-out and fails no book.
A `BookWorker` run, or a `SyncWorker` run still looking for an address, is retried with the new token.

A session issued by another server, or as another user, is never kept (`AppModel.endStray`). It is
recorded under the server that issued it and logged out only at the address that issued it.

**A pair for the account on disk** signs in over it, keeping its listening, only when no sign-out of
it is under way (`signsInOverOwner`): no emptied session (`signOutPending`), and no request
recorded for the token still on disk (as at launch, that request marks a sign-out whose two local
markers both failed). Otherwise the pair goes through `forgetAccount`, whose drain waits for the
sign-out's queued removals, so they never land on the new sign-in.

A book sent for an account that is not ready yet is held with the
[Apple Watch's](apple-watch.md#held-books) limits and account rules (`HeldBooks.due`,
`HeldBooks.forget` on **Keep this account**). Unlike the Apple Watch, Wear's `HeldBooks` keeps
only the book refs of the `remove`s not handled yet, in memory and never on disk, so `forget`
has no tickets to clear.

## The Data Layer contract

The JSON messages are the [Apple Watch's](apple-watch.md#the-message-contract), each a DataItem
of UTF-8 JSON (not a DataMap). Every message from the phone carries `sent_at` (RFC 3339, set by
`watch-model.ts` on every platform). It makes each send a new DataItem, since an identical put
sends nothing, and it stands in for `asked_at` from a phone that sends none: a `book` or `remove`
is ordered by `asked_at`, else `sent_at` (`orderedAt`). Each book in `watch-state` carries
`added_at`: that time for a book the phone sent, else the time the watch queued it
(`DownloadRecord.queuedAt`) or, for a held book, when it arrived.

`received_pair_id`, `rejected_pair_id` and `password_epoch` are the
[Apple Watch's](apple-watch.md#order-and-pairs-on-the-phone). `AppModel.settlePair` keeps the
settled attempt's ids across restarts. For a pair from an older phone, with no `pair_id`, the
watch knows a repeat by its `sent_at`.

**Send again and Remove** follow the [shared rules](apple-watch.md#remove-phone-to-watch)
(`DownloadIndex.noteAsked`, `PhoneMessages.removeApplies`). A Send for a copy already here stays
held until the index has saved its newer time, and one given up on leaves the time alone.
A held Send beside a playable copy (`HeldBooks`' `hasCopy`: the current account's record is
`ready`) takes no waiting slot and never ages out, `watch-state` reports the copy's own stage
rather than the held row (`HeldBooks.stateBooks`), and a released row goes only once the index is
saved (`settle(saved)`). The running process retries an unsaved index with the durable writer's
backoff (`DownloadIndex.retrySave`), even with no account to release held books to. While a
full disk keeps that time unsaved, a `remove` measures the copy by the later of its time and the
waiting Send's (`RemoveTicket.takes`), so a Remove asked before that Send leaves the copy.

`<node>` is the target watch's node id. DataItems reach every node, so a watch ignores items
addressed to another.

| Item | Path | Put by |
|---|---|---|
| `pair` | `/audiosilo/v1/to/<node>/pair` (one path, so a new pair replaces an undelivered one) | the phone |
| `book`, `remove` | `/audiosilo/v1/to/<node>/book/<key>`, `<key>` the hex SHA-256 of `<server_id>.<user_id>\|<library_id>\|<path>` (one path per book, so the latest intent wins) | the phone |
| receipt | `/audiosilo/v1/from/<node>/taken/<last>`, `<last>` the item's last path segment (`pair` or the book's key), `{v:1, type:"taken", path, sent_at}` | the watch |
| `watch-state` | `/audiosilo/v1/watch-state` (the latest only) | the watch |

**Delivery receipts.** Once the watch has handled an item, it puts a `taken` receipt naming
the path and echoing its `sent_at` as text. Only the phone deletes its own item, after matching
both values and the sending watch. A late receipt therefore leaves a newer send in place.
The watch drops its receipt once the item is gone. `PhoneInbox.take` withholds the receipt for
an unsettled pair. It can acknowledge an expired book or removal without applying it, using
the [seven-day request age rule](apple-watch.md#request-age-on-both-watches).
An unknown message type gets no receipt.

**Starts.** An item put before the watch app was installed fires no change event, so the watch
reads all of `/audiosilo/v1/to/<me>/` and its receipts at every start and every return to the
foreground. A sweep drops settled receipts before it takes items. The watch ignores DELETED under
`/to/<me>/`: uninstalling the phone app deletes its items on the watch.

There is no state request. Play services keeps the watch's items for a reinstalled phone app.

**One listener per side.** On the watch, `PhoneLinkService` (the one `WearableListenerService`,
filtered to `/audiosilo/v1/to/`, so Play services starts the app for an item even when it was
swiped away) and the running process's DataClient listener both hand events to
`PhoneLink.onEvents`, which handles one at a time under a lock. On the phone, `WearLink.kt` is
the only code that puts or deletes under `/audiosilo/v1/`. `WearLinkService` is woken for
receipts only (`/audiosilo/v1/from/`). A `watch-state` wakes nothing: the running app listens
for it and reads the latest retained one for each snapshot.

**Phone writes.** `WearMutation` waits up to 5 s for each put or delete, and a whole send has
30 s, the wait for the lock included. A Play services task can still finish after a timeout, so
the next read of its own items or write waits for it too, up to 10 s from the task's issue in
all (two waits, measured as a `nanoTime` difference), and a late delete cannot overtake a new
send. Past that the task is dropped and the next read or write goes ahead: a Play services task
that never answers can't hold the phone's watch features for good.

**Watch reads and writes.** Every Data Layer call on the watch (item reads, receipt puts,
deletes, the `watch-state` put, the local node lookup) gives up after 5 s (`dataLayerAnswer`),
so a stalled Play services task fails the turn instead of hanging until the process dies. A
timed-out receipt stays unacknowledged and the next sweep tries again. A `watch-state` put that
timed out and lands later may have replaced a newer state, so its success marks it taken and
checks `StatePublication.due` again, reasserting the latest.

**Installed and paired.** The watch advertises `audiosilo_wear_app` and the phone
`audiosilo_phone_app` (each module's `res/values/wear.xml`). Only Play services reads those
arrays, by name, so a raw keep file holds each through release resource shrinking. A
`tools:keep` on a values file's root is dropped when the values merge. `wear.yml` fails if the
watch's release APK loses its capability.

The phone's snapshot (`WearRules.snapshot`) is `paired` when the Wearable API answers and a watch
is connected or has a `watch-state`, and `installed` when a target exists. `isSupported` is Play
services being there. A Data Layer that fails or gives no answer in 5 s is not "no watch":
`getSnapshot` rejects with `ERR_NO_ANSWER`, and JS keeps its last answer.

**One watch at a time.** The phone targets the eligible watch whose state it saw change most
recently. It records live reports as they arrive. At the next snapshot or send, it compares
each retained state's fingerprint with the one saved on the phone. A change missed while the
app was closed counts as seen then. Ties go by node ID. With no report history the phone prefers
a nearby connected watch, then any connected watch, then any eligible watch. A new pair drops
pairs held for other watches.

**Expiry and cleanup.** At every snapshot, send and start the phone sweeps its own items
(`WearRules`):

- a `pair` past its `expires_at`, so a pairing token does not linger on a watch;
- a `book` or `remove` for a node advertising the watch app, past the
  [seven-day request age](apple-watch.md#request-age-on-both-watches);
- everything addressed to a node missing from a successful all-node capability lookup for 30
  days, whose retained `watch-state` the phone then ignores. The clock starts at the first absence
  seen and starts over when the node comes back.

One inexact alarm, allowed while idle, wakes the sweep for the earliest of those deadlines
(`PairPruneReceiver`). A send, a receipt or a sweep moves it. A reboot or an app update drops it, so
`PairPruneBootReceiver` then runs the sweep, which sets it again. That receiver is on only while
the alarm is set (`PruneAlarm`), so a phone with nothing to clean up doesn't start the app at boot.

When the alarm's sweep or the boot receiver's fails or gets no answer, the phone tries again, waiting
1, 2, 4, 8, 16 and then 32 minutes. If the sixth retry fails too, the phone turns the boot receiver
off, so a phone whose Wearable service is gone doesn't start the app at every boot. It leaves the
receiver on if a send or another sweep has set a new deadline meanwhile. Otherwise the next send, or
an item still held at the app's next start, turns it on again.

**What the phone refuses to send** is what the watch would refuse to take (`WearRules.slot` in
the phone's module). Each send needs a nonempty `sent_at`. A `pair` needs a nonblank
`server_id` and `pairing_token`, a user ID and a readable `expires_at`. A `book` or `remove`
needs a nonblank `server_id` and `path`, a user ID and a library ID. Numeric IDs must be
whole JSON numbers in JavaScript's safe integer range, and the watch refuses a string of digits
([The message contract](apple-watch.md#the-message-contract)). The phone's JSON codec takes 32
levels of nested objects and arrays, the root counted: a deeper message is refused before the put, and a deeper
item read back is no message.

### Cancelled setups

[Removing a connection or changing its password](apple-watch.md#order-and-pairs-on-the-phone) calls
`WearLink.cancelPair` with the account, `<server_id>.<user_id>`. It deletes that account's `pair`
items, whichever watch they are for. If a pair for the account is still waiting in `send`, `send`
refuses it with `ERR_PAIR_CANCELLED`. It also deletes the undelivered pair that one was to replace,
whichever account that is for, since `send.ts` already counts it as replaced.

The phone keeps the cancellation across app restarts, for the pairing token's life or until `send`
accepts the account's next pair, which the cancellation would otherwise delete too. It matches held
pairs by account alone, never by time, so a change to the phone's clock doesn't spare one.

`cancelPair` waits 5 seconds at most and never fails. If the Wearable service gives no answer, the
next read of the phone's own items (`ownItems`) carries the cancellation out. If the cleanup alarm is
set, the phone moves it to a minute later before it asks the service, in case the app closes before
an answer comes. With no alarm set, the phone sets one only after a sweep that failed or got no
answer, and none when the Wearable API isn't available.

## The phone in Downloads

The ledger and its rows are the [Apple Watch's](apple-watch.md#the-watch-in-downloads). On
Wear, `outstanding` is the phone's own `book` and `remove` items still present, never `failed`,
since a DataItem waits for the watch. The 7-day hold ends one the watch never takes. "Delivered"
means the watch app took the item, so the row never asks the listener to open the watch app.

`watchWording` maps each Apple-worded key to its Wear twin: the card is "Wear OS watch", the
section "On your watch", and Set up is "Set up your watch". The card's `install` status offers
**Install on watch** (`openInstallOnWatch`, `RemoteActivityHelper` on every connected watch). The
card, the action and the section hide for a kid's or demo account, as on iOS.

## Tests

```sh
npm run test:wear    # wear-core's JUnit suites (JDK 17 or later); skips, and passes, with no JDK
```

`TimelineTest` reads the same `timeline-ties.json` vectors as the Swift and phone
tests ([Apple Watch tests](apple-watch.md#tests)), its `playsOn`, `resume` and `sleep`
cases included. `SyncScheduleTest` covers the expedite gate, the lost ask and the replacement
after a throw. `BookDownloadTest` removes a book during its item, chapters and place reads,
and during a wait between rendition polls.
`WatchScreenTest` ports the Swift
`WatchScreenTests` cases for the Continue status, chapter heading and chapter controls.

After `npx expo prebuild -p android`, from `android/`:

```sh
./gradlew :wear:assembleDebug :wear:testDebugUnitTest :app:assembleDebug
./gradlew :audiosilo-watch:testDebugUnitTest    # the phone's WearRules
```

`:wear`'s JVM tests cover `ApiClient` on MockWebServer (which address a request reaches, and the
recovery after a gateway error), the router, `TokenStore`, `PendingRevokes`, the book folders a
sign-out deletes, `WorkRequests`, Continue listening, the Media3 constants and the screens' words.
`.github/workflows/wear.yml` runs the core tests, then a prebuild and
`:wear:assembleDebug :wear:testDebugUnitTest :wear:assembleRelease :app:assembleDebug`. It then
checks that the release dex holds no debug sign-in and the release APK keeps its capability, and runs the phone
module's `:audiosilo-watch:testDebugUnitTest`. The phone's TS side is ordinary jest with the
module mocked ([the list](testing.md#whats-covered-today)).

**The debug sign-in** (debug builds only) reads intent extras on `MainActivity`: `debug_pair`,
`debug_book` and `debug_remove` take v1 messages as JSON, as if the phone sent them, and
`debug_play` plays the first book. `src/release` has an empty stand-in that R8 removes. The
recipe is in `CONVENTIONS.md`:

```sh
node scripts/watch-debug-pair.mjs http://10.0.2.2:8080 <user> <password>
adb -s <wear> shell am start -n app.audiosilo/app.audiosilo.wear.MainActivity --es debug_pair "'<json>'"
```

Force a background sync with `adb shell cmd jobscheduler run -f app.audiosilo <job id>`
(`dumpsys jobscheduler | grep app.audiosilo` lists them).

### What the emulator can't show

The Wear OS emulator can pair with a phone emulator or an Android phone for the Data Layer.
The pair retry, receipt-only wake and Wi-Fi wait in phone Downloads still need a real-watch check.
Other checks that need a real watch include a run with the phone off, 30 min or more with the
wrist down, Doze and battery saver delaying the workers, Bluetooth headphones and the
unsuitable-output guard on a watch with a speaker, download speed over Wi-Fi against the phone's
Bluetooth link, storage on a small watch, Samsung's background limits, the real `device_name` and
a phone call during speaker playback. Their sentences in the [User Guide](/users/listening/wear-os)
stay hedged until they have been.

## The release check

After the phone's AAB and APK, build the watch's:

```sh
eas build -p android --profile production-wear --local
eas build -p android --profile production-wear-apk --local
```

Check the AAB with `bundletool dump manifest`: its versionCode differs from the phone AAB's,
`versionName` equals `expo.version`, and `android.hardware.type.watch` is required. The first
time, Play Console needs the Wear OS form factor added, Wear screenshots and a listing mention.
The AAB goes to the Wear OS track, whose review is separate from the phone's. The APK goes on the
GitHub release beside the phone's. A GitHub APK and a Play-installed app are signed with
different keys, so they can't talk to each other over the Data Layer. See
[Releasing](../contributing/releasing.md#the-app-store-track-ios--android).
