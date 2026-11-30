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
after, so a battery death never leaves an empty file. Only `outbox.json`, `open-span.json`,
`open-span-move.json` and `places.json` are durable, since losing them loses listening. Everything else is rebuilt from the
server or the phone. While playing, a plain 5 s tick syncs only the open span, and the 15 s cut
syncs the outbox, then the next span, then the place. `places.json` is synced on a pause, seek,
stop, rate change, the end, a call's hold, a closed span, the background, a removal and sign-out. On the plain
tick the place changes in memory only.

**After a kill**, `SpanRecorder.recover(carry)` hands the span a kill left to
`PlaceStore.recover` before it leaves its file. That takes the span's newest end: its own event's
when the outbox already holds it (a kill between a close's append and the span file's change), else
its last keep's. It takes only a place heard, one the span moved to by a second or more, or its
start when a cut or a playing Stay opened it where the closed span ended (`OpenSpan.fromHeard`).
It never compares by the clock, because a wall clock set back would hide the newer span. The keep
and a cut end when the audio last moved (the engine's `lastAdvance`), so buffering never stamps the
place later than it was heard. The book's last span and its `finish` go into the outbox in one
append (`SpanRecorder.finish`), so a kill inside the last close can't restart the book at 0. A move
a kill cut short is kept in `open-span-move.json` until a span opens, as on the Apple Watch, and
sign-out forgets it. An outbox with nothing waiting removes its file.

## Downloads

On Home, `WearApp.kt` leaves the books under **On the way** out of **Continue listening** and
passes both counts to `ContinueOrder.status`, whose notes are the Apple Watch's
([The watch screens](apple-watch.md#the-watch-screens)). `ContinueRows.build` takes each
book's title and author from its cached item and reads `/item` only when none is cached.
So Wear has no retag to take: `TitleRefresh` (in `ContinueOrder.swift`) is not ported yet, and
**Refresh** on Wear updates the places, not the titles of books it has cached.

One WorkManager `BookWorker` per book (unique work `book:<name>`, `KEEP`, any connected
network) runs `BookDownload`:

1. It reads the item and chapters, then `POST .../renditions`.
2. It polls at `retry_after_seconds` (15 s at least) for up to 30 min, then hands over to
   WorkManager's backoff.
3. It checks the free space against the rendition's bytes plus 200 MB.
4. It fetches each file into `books/<folder>/` with `Range` and `If-Range` on the strong ETag.
   A `.part` and an `.etag` sit beside the file, so every run is idempotent. A 416 starts that
   file again from 0.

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
during that wait, the next run picks up where it was. `DownloadRecord.stateBook` can report
`waiting: "wifi"` even for a queued book. When unmetered Wi-Fi arrives or the listener chooses
the slower connection on the watch, the next state drops the wait from the phone's Downloads row.
An older phone ignores the unknown wait value and can still show the download stage.

Each run picks its own address over its own network (`AddressPicker.pick`, home only after the
`server_id` probe). A run can outlast that network, so `ProvenBookServer` proves a home pick
again once it is 90 s old.

The worker runs in the foreground (`dataSync`) with a "Getting (title) ready" notification. The
watch asks for `POST_NOTIFICATIONS` once, after the first sign-in (Wear OS 4 and later; Wear OS 3
has no such question).

## Sync

`AppModel.schedule(trigger)` runs `SyncSchedule.plan`. In the foreground the watch flushes at
launch (after `spans.recover()`), on the foreground, after each closed span, every 60 s while
events wait, and when a network comes up. In the background `SyncWorker.expedite` enqueues
unique work `sync` (`KEEP`, `CONNECTED`, `RUN_AS_NON_EXPEDITED` out of quota), with the 15 min
`sync-periodic` backstop while events wait.

**Differs from the Apple Watch:** the worker builds the body when it runs, so each attempt sends
a fresh `sent_at` and needs no `clock_offset`. The worker runs the `server_id` probe itself, so
the home address is allowed in the background too. It never gates on a connectivity API: a
`NetworkCallback` only triggers a try.

Sign-out, and a replacing account, are blocked while events wait unless the listener discards
them. Sign-out stops the player first.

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

Chapters that share a start follow the Apple Watch's rules
([Playing and syncing](apple-watch.md#playing-and-syncing)): `ChapterNav.index`,
`ChapterNav.step` and `Timeline.resumePlace`, with `PlayerEngine.seek` taking the
file path and seconds. For a system scrub, `ChapterPlayer.seekTo` passes the
Media3 item index so the engine seeks in that file.

**The speaker.** `setSuppressPlaybackOnUnsuitableOutput(true)` holds until the listener confirms
the speaker (prefs `player`, `speakerConfirmed`). A play with only the built-in speaker shows the
one-time question in `Prompts.kt`. Yes rebuilds the player without suppression and hands it to the
session. No opens `OutputSwitcher`: the media output panel, else the Bluetooth settings, because
Media3 1.9.0 opens neither.

**A pause the system makes** is read from Media3's reasons (`SystemPause`). A focus loss, noisy,
an unsuitable output or suppressed-too-long ends the span where the audio last moved. A transient
focus loss closes the span but keeps the wish to play.

Resume, spans, the pull before play, the offer and its throttles, the bare move and the move
to nowhere, and Stay with its outbox rules are the Apple Watch's (`PlayerRules.kt`,
`SpanRecorder.kt`, `AckAndOffer.kt`, `Outbox.kt`, `PlayerEngine.stay`; see
[Apple Watch](apple-watch.md#playing-and-syncing)).

## Storage and identity

`TokenStore` seals the token with a non-exportable Android Keystore AES-GCM key
(`audiosilo.session`). The ciphertext and `device_id` live in `noBackupFilesDir`.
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
- Book folders no record names are dropped only once the index is read, and never while a corrupt
  index set aside is still there.
- An index the sign-out could not delete is deleted again on the durable writer, ahead of a new
  sign-in's token. Removing the last record counts as saved only once the file is deleted or surely
  gone.

`network_security_config.xml` allows cleartext, as the phone's `usesCleartextTraffic` does, for
the [home address after the probe](connect-and-addresses.md#pairing-at-a-self-signed-servers-home-http).
It trusts system CAs only. An away address needs trusted HTTPS.

## Sign-in

`AppModel.receive` handles one message at a time. Both watches follow the same
[exchange, retry and account-switch rules](apple-watch.md#pair-phone-to-watch). Wear keeps
the phone's pair DataItem pending while an exchange has no answer or an account switch needs
a decision. Its retry reads the current item again, so a newer pair can take the older one's
place. At startup or on return to the foreground the watch can recover the item even if it
missed the original delivery. With no node advertising `audiosilo_phone_app`, Setup offers
"Get AudioSilo on your phone", which opens Play on the phone (`RemoteActivityHelper`).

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

Wear publishes the [shared setup receipt and password stamp](apple-watch.md#watch-state-watch-to-phone).
`AppModel.settlePair` saves the finished attempt's ID across restarts. For an older phone
without `pair_id`, Wear can recognise a repeat locally by `sent_at`. **Keep this account**
reports the refused attempt, so its account card can show that the watch is signed in to another
account. Once the phone sees the matching `password_epoch`, it can send books after a phone
restart without signing the watch in again.

**Send again and Remove** follow the [shared rules](apple-watch.md#remove-phone-to-watch)
(`DownloadIndex.noteAsked`, `PhoneMessages.removeApplies`). A Send for a copy already here stays
held until the index has saved its newer time, and one given up on leaves the time alone. While a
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

**One listener per side.** On the watch, an item under `/audiosilo/v1/to/` can wake
`PhoneLinkService` even after the listener swipes the app away. The service and the running app's
DataClient listener both call `PhoneLink.onEvents`, which handles one event at a time. On the phone, Play services
can wake `WearLinkService` for receipts under `/audiosilo/v1/from/`. A state change alone
does not wake the phone app. The running app listens for changes and reads the latest retained
`watch-state` at startup.

**Phone writes.** `WearMutation` waits up to five seconds for each put or delete. A phone send
has a 30-second deadline including the wait for the lock. A Play services task can finish after
a timeout. Before reading its own items or starting another write, the phone waits for that
task to settle, so a late delete cannot overtake a new send. The phone's JSON codec accepts
up to 32 nested objects and arrays, counting the root. It rejects a deeper outgoing message
before the put and returns no object for a deeper incoming item.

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

**Expiry and cleanup.** The phone checks `expires_at` for pairs at startup, on snapshots and
on sends. For a node advertising the watch app, it also prunes book and removal items at the
shared seven-day limit. For a known node missing from a successful all-node capability lookup,
the phone saves the first observed absence. Seeing the capability again resets that clock.
At 30 days of observed absence, a sweep deletes the phone's items addressed to that node and
ignores its retained state. This cleanup acts on messages held by the phone. A single inexact
alarm covers the earliest pending pair, book or absence deadline. A receipt or successful sweep
updates it.

**What the phone refuses to send** is what the watch would refuse to take (`WearRules.slot` in
the phone's module). Each send needs a nonempty `sent_at`. A `pair` needs a nonblank
`server_id` and `pairing_token`, a user ID and a readable `expires_at`. A `book` or `remove`
needs a nonblank `server_id` and `path`, a user ID and a library ID. Numeric IDs must be
whole numbers in JavaScript's safe integer range.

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
tests ([Apple Watch tests](apple-watch.md#tests)). `WatchScreenTest` ports the Swift
`WatchScreenTests` cases for the Continue status, chapter heading and chapter controls.

After `npx expo prebuild -p android`, from `android/`:

```sh
./gradlew :wear:assembleDebug :wear:testDebugUnitTest :app:assembleDebug
./gradlew :audiosilo-watch:testDebugUnitTest    # the phone's WearRules
```

`:wear`'s JVM tests cover `ApiClient` on MockWebServer, the router, `TokenStore`, Continue
listening, the Media3 constants and the screens' words. `.github/workflows/wear.yml` runs the
core tests, then a prebuild and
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
