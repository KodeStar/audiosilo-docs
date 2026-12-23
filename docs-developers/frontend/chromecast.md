---
title: Chromecast
description: "Casting in the player (src/cast/): a playback route behind the store's service indirection, cast tokens in the receiver's URLs, the native and web drivers, the Android rejoin, the Cast button, the withCast config plugin, the Android notification decision, and the known limits."
---

The player casts a book to a Chromecast or any Google Cast device, such as a TV with
Cast built in or a Nest speaker. It uses the **Default Media Receiver** (app id
`CC1AD845`, no Cast registration), which plays the book's files as they are.

- Native uses `react-native-google-cast` (4.9.1, pinned exactly) over the Google Cast
  SDKs for iOS and Android.
- The web uses Google's Cast Web Sender on Chromium.

The server side is capability `cast` and its cast tokens (see
[Casting in the API reference](../server/api/reference.md#casting)).

## Casting is a playback route, not a second player

`createPlaybackService()` (in both `service.native.ts` and `service.web.ts`) returns the
platform engine wrapped in `routed(...)`. The result is a **`RoutedPlaybackService`**
(`src/cast/routed-service.ts`), the one `PlaybackService` the store ever gets. It
forwards every call to the route in use, and forwards only that route's snapshots. The
route is the device's own engine or, while a Cast session is connected, a
**`CastPlaybackService`** (`src/cast/cast-service.ts`).

`book-queue.ts` and `progress-sync.ts` use the same service on both routes.
The store reads the receiver's snapshots for chapter changes and progress saves.

A download that finishes during a cast does not change what the receiver plays.
The receiver streams from the server whatever the phone holds. What the phone does
with the download depends on its files:

- **The receiver's files in the receiver's order.** `switchCurrentBookSource`
  hands the route the local copy (`rememberLoad`), and the hand-back loads it.
- **Other files, or a book on its way back to the phone.** `deferLocalSwap` parks
  the swap with the route. Once the hand-back's paused load lands, the store maps
  the receiver's last file and seconds onto the download, or the whole-book
  position when the download lacks that file.
- **A web copy still buffering when casting starts.** The route's `swapTo` answers
  `'moved'` for the same book, so the store runs the swap again. While the session
  lasts, that run takes one of the two cases above. When the session has already
  ended, it tries the download on the phone at the returned place.

Removing the download during a cast hands the route the book's streams instead
(`rememberLoad`), and the hand-back loads them. A book already on its way back to
the phone has the removal parked with the route (`deferLocalSwap`), and the store
moves it onto its streams once the hand-back's load lands.

`adoptLoaded` also hands the route the adopted book's queue (`rememberLoad`).
`isCasting`, `rememberLoad` and `deferLocalSwap` are optional `PlaybackService`
members that only the route switch implements.

Switching routes is a pause on one side and a paused load on the other:

- **`beginCast`** runs when a session connects. It pauses the local engine and emits a
  `paused` snapshot at its place, which the store saves as any pause. It then unloads
  the local engine, loads the book on the receiver at that place and the same speed,
  and plays it when the phone was playing. A book that can't be cast stays on the
  device, paused, and `onCastFailed` explains why and ends the session. The phone
  then loads the copy the route last remembered for that book, so a download that
  landed while the receiver was asked plays from the device.
- **`endCast`** hands the book back to the local engine paused. As the session
  ends, `refresh({ final: true })` reads the receiver once more. While a skipped
  file is held ([When the receiver skips a file](#when-the-receiver-skips-a-file)),
  the phone takes back the held place. The final read cancels the timers and
  prevents a pending token request from reloading the receiver. A session that begins
  meanwhile waits for that read and the hand-back before it takes the route.

`CastPlaybackService` implements the engine contract over one session's
`CastRemote`. `load` sends the receiver a queue with **one item per track**, in the
store's track order, so a queue index is a track index. Each item has:

- the stream URL as its `contentId`, with its MIME type (`castContentType`),
- `streamDuration`,
- `musicTrack` metadata, and the book's cover when the
  [server has one](#a-book-with-no-cover),
- `customData` (`itemCustomData`) with the track index, the book (`connectionId`,
  `libraryId`, `path`) and the [sender mark](#the-sender-mark).

The queue goes in an `audioBook` container, starting at `(startIndex, startTime)` with
the store's `playbackRate`. `castStartPlace` can change that start for a transcoded file
(see [Where a transcoded start begins](#where-a-transcoded-start-begins)).

The receiver's status maps back into the same per-track snapshot (`castTrackIndex`,
`castState`). A buffer during play keeps the `playing` state until the stall
window ends (see
[Receiver progress and stalled streams](#receiver-progress-and-stalled-streams)).
So does the receiver going on to its next file, in either shape it reports that
in: an idle with no reason, or `loading` with a `loadingItemId` (`loadingOn`).
While a load of ours is in flight, both show `loading` instead.
A move that nobody here asked for, from the TV remote,
Google Home or the Cast notification, is reported through `onRemoteMove`. The native
engines report the lock screen's moves the same way, so the store lowers its resume
floor and saves, in the same order as the native engines (see
[Native bridge](playback.md#native-bridge-servicenativets)). The route passes the local engine's
`onLanded` on only while it plays locally.

`startCastSync()` (`src/cast/cast-session.ts`) starts once from the root layout. It
follows the driver's session events, switches the route and keeps the `useCast` store
(`supported`, `status`, `deviceName`) current.

On native, a session can resume with our media playing while the app has no book
loaded, because the app was killed or relaunched mid-cast. The session sync adopts that
session the way the Android car adoption works (`adoptLoaded`, so the
[play rule](profiles.md#switching-and-the-play-rule) applies), then gives it the queue
the store built. It adopts only media that carries this install's
[sender mark](#the-sender-mark). When it adopts nothing, it leaves the session without
stopping the receiver. The exception is iOS, where it keeps a session whose receiver gave
no answer. On Android, [the rejoin](#rejoining-a-cast-on-android) covers a session with no
answer, and one the SDK does not resume.

`adoptReceiverBook` identifies the current file by the library-relative `path`
in the current item's URL. `receiverContentId` reads the status's `contentId`, else
the queue's URL at the item's slot. For a transcoded file it adds the URL's `t`
offset to the receiver's time. When the URL has no `path` or names a file the book
lacks, nothing is adopted. When the receiver identifies the current file and its
queue URLs list each of the book's files exactly once, `buildBookQueue` uses that
order for the tracks, offsets and chapters. A partial list can identify a file
without changing the book's order.

Both drivers read the receiver queue's item IDs (`queueItemIds`) and URLs
(`queueContentIds`) in queue order, with `null` where the SDK gave no value
(`fromSdkStatus`). `adoptQueue` keeps the adopting status's lists (`adopted`), so a
later status that names only its `currentItemId` still identifies the file. The
item's numeric index is the fallback when no URL is known for it. A reload's fresh
token keeps `adopted`, and the URLs and offsets last sent, until its queue goes out.
Sending the phone's own queue drops `adopted`. Adopting also records the adopted
queue's item IDs, so that queue's last error is never read as the refusal of a later
reload ([`ofEarlierQueue`](#a-receiver-refused-its-token)).

While sends are out, the service keeps the mapping the receiver plays (`sending`).
It names each send by its `queueSeq`. The mapping starts as the one from before the
sends and moves to the newest send the receiver took. Only a send newer than the one
kept moves it, so answers that arrive out of order never restore the wrong mapping.

- If the SDK rejects the latest send outright, with no error from the receiver, the
  kept mapping comes back, because the receiver plays on what it had and its
  statuses must read as before. That is the adopted order, or the URLs and offsets
  of the newest send the receiver took, including a transcoded file's `&t=`.
- If the receiver takes an earlier send after that rejection, and that send is newer
  than the one kept, its mapping applies from then on.
- An earlier send that gets no answer within
  [`LOAD_ANSWER_MS`](#receiver-progress-and-stalled-streams) (`answered`) leaves the
  kept mapping alone, whether its wait ran out before or after the rejection. The
  latest send counts as taken when its answer never comes.
- When the receiver lands the place the latest queue asked for, the kept mapping
  moves to that queue, unless the book reads by a mapping a rejected send restored.
- The place this phone means (`intended`, see
  [A receiver refused its token](#a-receiver-refused-its-token)) goes back too, once the
  latest send fails for good. `sending.meant` holds the place that goes with the kept
  mapping: the one from before the sends, then the place of each newer send the
  receiver takes or lands. An earlier send taken after the rejection makes its place
  the one meant at once. When the latest send fails for good (`sendFailed`), the place
  meant is the one kept with the restored mapping (`restoredMeant`). A fresh-token
  resend keeps that place, because it asks the rejected place again first. The
  receiver's statuses and errors on the file it still plays then never read as it
  skipping past the rejected place, and an error there never reloads the rejected
  place. An adopted mapping is read by file, so it restores no place.
- A book's first queue has no place to go back to (`bookQueued`), and `load` and
  `adoptQueue` drop `restoredMeant` with `sending`, so a new book's rejected first
  queue never restores the previous book's place.

`sending` lives on the service, not on a `Loaded`, so it survives a fresh token
minted while a send is out (`mintFresh`). When the SDK rejects the latest send
outright after the mint, the kept mapping is restored onto the new token's `Loaded`.
The service drops `sending` once no send is out, and when a book is loaded, adopted
or reset (`load`, `adoptQueue`, `reset`).

If the receiver later reports a file the rebuilt book lacks, the player keeps its
last known place. A confirmed pause or stop there leaves the book paused; an
Android error while the receiver loads its next item is a refusal, not a stop.
The next play or seek reloads it.

These guards keep a route switch correct:

- **Stale work is dropped.** The router's switches (`beginCast`, the hand-back) and
  the session sync's event handling each carry a generation. A switch or event that a
  newer one overtook while it awaited does nothing when it resumes. A status from
  the queue a load replaced cannot change the new book's place. A load the route
  makes on the phone by itself (a hand-back) names its book (`OwnLoadHandler`), and
  the store follows it only while that is still the store's book, so a Play on
  another book during a hand-back keeps that book.
- **Foreign media is left alone.** The route tells our media apart by stream identity
  or by the book a receiver item names. `streamIdentity` in `cast-media.ts` compares the
  URL's route and its `path` and `transcode` parameters, ignoring the address, `token=`
  and `t=`. The cast route's controls never pause, seek, re-rate or stop another
  sender's book, or another app's media on the same receiver. Ours waits, paused, and
  the next play loads it back. Ending the session is not guarded. A car play
  (`endCastForCar`) and a book that can't be cast (`onCastFailed`) end it with
  `endSession(true)`, which stops whatever the receiver plays, another sender's book
  included.
- **The receiver can finish while the sender is suspended.** When the last file
  reports `finished`, `endedEarly` checks whether the receiver could have reached
  the end since its last report at its playback speed. If it could, the book
  ends. If the stream ended early, a recent play reloads at the last reported
  place. An older play leaves the book paused there until the next Play. A second
  early end without progress past the reload counts as the end.
- **The car wins.** A CarPlay or Android Auto play request while a book is on a
  receiver ends the cast first (`endCastForCar`). It reads the receiver's place, brings
  the book back paused there, then ends the session. So the car's play starts on this
  device, never on the TV.

## Rejoining a cast on Android

On Android the receiver can play on after the app has lost its session, in two ways:

- The app's process ends mid-cast. At the next launch the SDK resumes its saved session,
  but that resume can stall. It then never connects, and the library reports no failure.
- The phone's Wi-Fi drops and the SDK ends the session. The book then comes back to the
  phone paused. With the screen off, the SDK may not end it
  ([Known limits](#known-limits)).

So the app keeps its own record of the session (`src/cast/cast-rejoin.ts`), and
`startCastSync` uses it to search for the device and join its receiver again. iOS and the
web keep no record. The iOS SDK resumes its own sessions, and the web never adopts the
receiver's book ([Web](#web)).

### The rejoin record

The record is stored under `audiosilo.castRejoin` (`CAST_REJOIN_KEY`). It never holds a
URL, a token, a path or a title.

| Field | What it holds |
|---|---|
| `deviceId` | The Cast device's id. |
| `connectionId` | The connection of the book on the receiver. |
| `at` | When the session took the route. |
| `droppedAt` | When the network ended the session. |
| `searches` | How many searches for the device the record has used. |

**When it is written.** `remember` writes it once a session has become the route. When the
app adopts the receiver's book, that is after the adoption. A session the listener starts
clears the earlier record first. A session whose device id could not be read leaves no
record, except a rejoined one, which keeps the id the app searched for. `named` updates
`connectionId` when the receiver plays another connection's book.

**When it is kept.** A session the network ended keeps its record, with `droppedAt` set.
The app learns of the end from the driver's `ended` event, and `isNetworkEnd` reads that
event's error. It accepts the SDK's network and timeout codes, and
`Cast session status code 2155`, which a Pixel reported for a Wi-Fi drop in a test.

**When it is dropped:**

- The session ended with no error. This happens when the listener chooses Stop casting in
  the app, the Cast dialog or the notification. It also happens when a car takes the book.
- The session ended with any other error. In a test on a Pixel, Google Home's Stop casting
  reported `Cast controller status code 2055`. The book then comes back paused at the
  receiver's last known place.
- A session failed to start.
- The phone's own engine plays. Two devices playing one book are worse than a missed
  rejoin.
- The record's connection was removed.
- The record is 24 hours old (`REJOIN_MAX_AGE_MS`), or 30 minutes have passed since the
  drop (`DROP_REJOIN_MS`).
- It names no connection, so this phone never had a book on that receiver.
- Its searches are used up, or a joined receiver held nothing to adopt.
- The receiver held our book, but the store or `adoptQueue` could not take it. For
  example, the server was out of reach, so `prepareCast` could not get a cast token.

### The sender mark

Every item a session loads carries `customData.sender`, on native and on the web
(`markedRemote`, `itemCustomData`). It is a random id for this install (`castSender`),
made once and stored under `audiosilo.castSender` (`CAST_SENDER_KEY`). When the stored
mark can't be read, the app uses a new one for that launch and leaves the stored one
alone.

`connectionId` is the same on every device a person uses, so it can't show which device
started a cast. The mark can. The app never adopts media with another install's mark, or
media with no mark from an older build.

### A session the SDK holds at launch

`awaitResume` treats that session as `connecting` until its receiver answers a status
read or the SDK reports `resumed`. Only then does the session sync take it as a resumed
session.

- **No answer within 10 seconds** (`SDK_RESUME_WAIT_MS`). `leaveForRejoin` ends the
  session with `endSession(false)`, which leaves the receiver alone, and keeps the
  record. The app searches once that session's `ended` arrives, or after 3 seconds
  without one.
- **A play on the phone during the wait** stands. The app leaves the session, and the
  receiver keeps what it plays.
- **An `ended` event during the wait** drops the record when it carries an error that the
  network did not cause, as Google Home's Stop casting did in that test. After any other
  end, the app keeps the record and searches.

A resumed session whose receiver never answers the adoption's reads is left for the
rejoin in the same way.

### When it searches for the device

`tryRejoin` runs at three moments:

- at launch, when the SDK holds no session or its session was left;
- when the phone is back on Wi-Fi or Ethernet (`watchLanBack` in `src/lib/network.ts`);
- when the network ends a session and the Wi-Fi is already back (`isOnLan`).

`watchDeviceOnline` can't report the Wi-Fi's return, because mobile data keeps the phone
online through a Wi-Fi drop.

`tryRejoin` does nothing while a session is connecting or connected, or while the phone
plays. Coming back to the foreground does not start a search. A search that falls due in
the background waits for the foreground, because Android discovers devices only while the
app is resumed. That wait does not count as a search.

A record gets three searches (`REJOIN_MAX_SEARCHES`), and `searches` goes up as each one
starts.

One search is the driver's `rejoin(deviceId, waitMs, cancelled)`. It starts discovery and
gives the SDK's own resume 3 seconds. Then it calls `startSession(deviceId)` every second
until the SDK accepts it, for 15 seconds from the start (`REJOIN_WAIT_MS`). `cancelled`
stops it when the phone plays or another session comes.

### What it adopts

Joining a device says nothing about what its receiver plays, so the app reads the receiver
first. It asks up to four times, 750 ms apart, until it gets an answer. A session the SDK
resumes for the same device during a search gets the same check. The app takes the route
only when all of these hold (`holdsOurCast`, `phonePlaying`):

- the receiver holds media that is not idle;
- the media carries this install's sender mark;
- the media's connection is the record's;
- the phone is not playing.

It then calls `beginCast(cast, { adopt: true })`, which does not send the phone's book to
the receiver. The phone holds the book at the older place where the network dropped, and
sending it would move the receiver back there. Instead, the store adopts the receiver's
book and place (`adoptReceiverBook`) without a new load. Until the adoption finishes, the
router forwards none of the receiver's reports, because the store would save them as the
place of the book it still holds. If the session ends first, the phone keeps its own place.
`beginCast` also gives way to a book the store is loading on the phone.

The adoption fails when the route can't rebuild the receiver's queue (`adoptQueue`). That
needs the book's server unless the app still holds a cast token for the book. The app then
leaves the session and drops the record, so no later search follows.

If the listener sends a book to the receiver while the adoption runs, the session continues
as an ordinary cast. In every other case the app leaves with `endSession(false)`, so it
never stops media it did not adopt. It also leaves a receiver app that its own
`startSession` launched on an idle device ([Known limits](#known-limits)). A rejoin that fails
shows no message. Its steps go to the device log as `[cast] rejoin` lines (`castTrailLine`).

## The receiver never gets the session token

`prepareCast` (`src/cast/cast-prepare.ts`) builds the receiver's queue:

- It resolves the book's client (`resolveClient`) and its capabilities. Without `cast`
  there is no casting.
- It builds the URLs on the connection's **address in use now** (`client.baseUrl`, the
  `effectiveUrl`), which is the home address when that was picked. A second `ApiClient`
  builds them, constructed with a **cast token** in place of the session token, so the
  existing `streamUrl` and `coverUrl` builders put the cast token in the `?token=`. A
  downloaded book casts from its server too, because the receiver can't read this
  device's files.
- `castTokens` (`cast-token.ts`) mints a token with `client.castToken(libraryId,
  path)`. It reuses the token for that book until an hour before it expires
  (`CAST_TOKEN_MARGIN_MS`), because a receiver still fetches later files and seeks with
  it. Concurrent asks share one request. Tokens live in memory only and are never
  persisted, and a removed connection's tokens are dropped (`onConnectionRemoved`). What
  a cast token may read and how long it lives are the server's rules (see
  [Cast tokens](../server/auth-and-security.md#cast-tokens)).
- When the receiver refuses its token, `prepareCast(..., { freshToken })` mints a
  new one to replace the cached one (see
  [A receiver refused its token](#a-receiver-refused-its-token)).

The pure rules are `cast-media.ts`:

- **`castBlockReason`** says why a book can't be cast. The Cast button and the cast
  engine share it.

  | Reason | When |
  |---|---|
  | `unsupported` | The server has no `cast` flag. |
  | `local-address` | The address is this device: `localhost`, `*.localhost`, the loopback range, `::1`, `0.0.0.0` (`isReachableByReceiver`). |
  | `codec` | The book needs the transcoder and the server has none. |
  | `no-connection` | The book's server isn't signed in. |
  | `episode` | A podcast episode, which never casts. |
  | `proxy` | The address in use is the origin of the connection's [proxy headers](state-and-data.md#proxy-headers) (`behindProxy`). The receiver fetches by itself and can't send them, so the proxy would turn it away. |

- **`castNeedsTranscode`** is true for the server's `direct_playable: false`, or for a
  codec the Default Media Receiver doesn't play (`CAST_UNPLAYABLE_CODECS`: ALAC, the
  AC-3 family, DTS, TrueHD, WMA, AMR). Such a book casts with `?transcode=1` when the
  server has `transcode`. The receiver can't seek a transcoded stream, so a start or
  seek inside one asks for the stream from that point (`&t=`, `itemStartingAt`). A full
  transcoder (`503`) can also cause the receiver to report a refusal.

### Where a transcoded start begins

In tests, the Default Media Receiver kept buffering on a transcoded stream only a second
or two long. `castStartPlace` therefore moves a start or seek that falls within two
seconds of a transcoded file's end (`CAST_TRANSCODE_TAIL_S`):

- **The book has a later file.** The queue starts at that file's beginning, with no
  `&t=`.
- **It is the book's last file.** The queue starts five seconds before the file's end
  (`LAST_FILE_TAIL_START_S`). In tests, the receiver played a stream that long to its end.

The snapshot reports the place where the queue starts, not the place that was asked for.

### A book with no cover

In tests, the Default Media Receiver asked for a missing cover again about once a second.
So before a cast, `castCovers` sends the server one `HEAD` of the cover URL the receiver
would get. On a `404` the queue carries no image. `castCovers` keeps the answer in memory
per book and `cover_version`, until the connection is removed.

If the server gives no answer within 3 seconds, or an error other than `404`, the queue
carries the cover and the next cast asks again.

### AirPlay and the browser's own prompt

The web player does not use the browser's Remote Playback prompt (`el.remote.prompt()`),
because it hands the receiver the element's own URL, which carries the session token.

The web's route picker offers only Safari's AirPlay. `service.web.ts`'s
`canShowRoutePicker` and `showRoutePicker` answer only where the element has
`webkitShowPlaybackTargetPicker` (`hasAirPlayPicker`). The output pill beside the Cast
button is labelled "Audio output" on every platform. It opens AirPlay on iOS and
Safari, and the media output panel on Android.

### A receiver refused its token

The server can evict a cast token while the sender still has it cached (see
[Cast tokens](../server/auth-and-security.md#cast-tokens)). The server answers
the receiver's stream request with a `401`, which the sender never sees. A receiver error can be the first sign, even after the SDK acknowledged the load.
The receiver can also skip straight to a later file without sending the error.

`CastPlaybackService` keeps the requested file and time in `intended`. While a
queue loads, it ignores statuses from the media it replaces. A playing or paused
status for the requested item can confirm the load before the SDK answers.
A later file playing first can signal a refusal during the load or within the
eight-second move window (`ASKED_MOVE_MS`). On a refusal, the sender retries
the queue once with a fresh token at the intended place (`refusedPlace`). An
error eight seconds or more after the move goes to where the receiver was last
seen in that file, when that is further on.

`remintDue` allows at most two replacements per book in a minute. The second
requires proof that the receiver played the intended file with the first
replacement. Concurrent retries of the same queue share the token request.
A reload uses the latest play or pause from the phone or receiver
(`playIntent`). A null status (no media) counts as a stop from elsewhere only
after `NULL_SETTLE_MS` (1 s, `holdStop`), because the Android SDK reports a refused
queue's final error first as a null. A status of our book, a play or a queue sent
in that second stands the stop down; a pause lets it land.
On Android a refused queue can report its next file playing at the refused time
for a moment; the sender still waits for that queue's last error before it
reloads. While a reload's load is in flight, an error heard before any status
naming a newer item than the receiver named or listed before (`ofEarlierQueue`)
is taken for the old queue ending. An error that names no item and no media
(`namesNoItem`) can belong to either queue, so once the load answers the sender
reads the receiver again: if it still reports that end, the error is the reload's
refusal. A playing or paused status of an item from before the send is ignored
while the load is in flight, even when it names the URL the load asks for (a
resend with the same token). One with no media counts as the old queue only for an
item that was current or listed before the send, not for one only ever seen
loading. If the listener stops casting
while the fresh token is being fetched, the book goes back paused at its place
with no error. If the receiver starts a later file after rejecting a pause,
the sender resends the pause unless a newer command superseded it.

A play asked while a refused load is on its way is held back (`play`), for at most
`PLAY_HOLD_MS` (25 seconds) after the last load, mint or send of ours began
(`flightAt`), and `load` sends it once it finds the receiver holds the book. With the
receiver stopped there, `load` loads the place again playing, since a bare play would
reach no media. A newer queue sent since the refusal carries the place and the play
intent instead. `load` sends neither while another load or mint of ours is in flight
(`loadsInFlight` above 1), since a play sent now would reach the media that load
replaces. That load goes out playing or is played once it answers. If its queue neither
lands nor is answered within `LOAD_ANSWER_MS` (20 seconds), it becomes the unlanded queue
below.

The last queue sent, if the receiver neither answered it within `LOAD_ANSWER_MS` nor
landed it, is an unlanded queue (`unlandedQueue`). The receiver may still hold the
media it replaces, so no play, seek or speed goes there:

- A play is held. A paused landing within `PLAY_HOLD_MS` of the send plays it. A play
  pressed after those 25 seconds, or once the receiver said it has no media, sends the
  queue again, playing, at the place the queue asked for.
- A seek sends the queue again at the new place.
- A speed set since the send goes out as the queue lands.
- A pause is owed to the queue (`pauseOwed`): should the queue land playing, it is paused,
  unless a play, pause or queue came since. It is also sent at once, because it stops
  whatever the receiver still plays. It is not sent when the receiver last said the media
  is paused, or when a pause is already owed and the receiver last said nothing plays,
  unless a play went there since. A `playing` of the replaced media within
  `PAUSE_CROSS_MS` (2 seconds) of a pause not sent gets one (`crossesPause`). If the
  receiver rejects the pause, no error is raised. The book shows paused at once, unless
  it shows playing and the receiver last said its media plays.

Some of what the replaced media says is not taken as the book's:

- Its late `interrupted`.
- The statuses of any book replaced since a queue last landed (`replaced`).
- Its `paused` within the 25 seconds while the book is meant to play (`underUnlanded`).
  On the file the queue asked for, only a `paused` naming another URL is left out. On
  another file where the media was, its `paused` is left out only when the queue was sent
  paused or a pause was owed to it.

Its `playing` on another file than the queue asked for is followed as the receiver's own.
If the receiver then buffers on the file the queue asked for, it has taken the queue
(`takesLate`), unless the status names an item known before that queue went out. The book
goes to the place the queue asked for, reported through `onRemoteMove`.
On the file it was on when the queue was sent, a play from the TV remote also ends the
owed pause. On any other file, or when that file is not known (a cast just begun), the
owed pause is sent there once.

A play held this way on a book not shown playing shows a spinner and then **Retry**, and
so does a handover's (`showHeldPlay`).

A queue sent paused (a load, or a reload sent before the store's play came) lands
paused even when a play reached the receiver while it still took the queue. When the
receiver lands the place a queue of ours asked for paused while this phone means it to
play, `settleLanding` sends the play then. It goes once: the load's answer, if it comes
later, sends no second play (`landingPlay`) unless a play or pause was asked since. If
the receiver rejects the landing's play before that answer, the answer sends one. If it
rejects it after the answer, the service sends the play then, while the play is still
meant and no play, pause or queue went out since.

## When the receiver skips a file

The receiver can report each file it tries, including files it never plays.
If it leaves a file mid-stream and buffers on a later one, `stalledPlace` holds
the original file at its last reported time. If the receiver was within ten
seconds of the file's end and moves on without an error, `endedThere` treats
the transition as a normal file end.
When the book moves on to a file on a status that says the receiver is stuck
there (`fromStart`), that file is held from its start, so a skip past it is a
refusal of that file.
A pause during the hold reloads the held file paused. A seek acts on that file too.

An idle report at zero can mean the receiver has stopped reporting a time.
The sender keeps the known place in that file. The receiver can also name a new
file while still reporting the time from the previous one. After a refused
retry, `takeSkippedFile` follows the later file and `playsThere` treats a time
too far ahead to have played as the new file's start.

Hold deadlines use the monotonic clock (`performance.now()`), so changing the
device clock cannot shorten or extend them. The sender allows 60 seconds for
the receiver to settle after the first skip and eight seconds after the last
unsettled report in that window, up to about 68 seconds in total. When the hold
expires, the sender follows confirmed playback on the later file or reads the
receiver before retrying the held place. If the app was suspended, a playing or
paused report on a later file takes precedence once `HOLD_LIMIT_MS` (93 seconds
from the first skip) has elapsed.

After the fresh-token retry, the sender checks what the receiver still has to play.

- If the receiver still holds media of the book (`holdsBook`: playing, paused,
  buffering or loading one of its files), the cast stays connected. The player
  follows that file's place and its play and pause controls.
- If the read finds no media of the book, and the receiver never played any of
  it, `returnUnplayable` ends the cast and restores the book on the phone paused.
- If the read gets no answer, nothing is known about the receiver, so the book
  stays on the cast. A refused reload that showed `playing` on the phone's word
  alone turns to `loading`, which the store's watchdog turns into **Retry**. A
  refused first load goes the same way when the receiver also rejects the play that
  follows it and that play's own status read gets no answer (`play`). The book shows
  `playing`, then `loading`, rather than a plain Play, unless a play or pause was
  asked since or the receiver landed the place.
- If the receiver runs out of playable files after playing part of this book,
  the player stays connected and offers **Retry** at the failed place. A retry
  of the same book preserves `bookPlayed`.

## Receiver progress and stalled streams

A progress tick reads the receiver's status through the driver
([Reading the receiver](#reading-the-receiver)).

Only receiver-reported progress advances the saved place and listening spans.
On a file change, `store.ts` closes the old file's span at its last reported
position before publishing the new file. If the receiver plays on, the next
span starts at its place in the new file. The unheard end of the old file and
any skipped files contribute no listening time.

A receiver can keep reporting `playing` at a frozen time, keep buffering, stay
idle between files, or drop its media without sending a status. After 60 seconds
without progress (`STUCK_MS`) the sender reads its status once more (`stuckLapsed`).

- If the receiver is still stuck, the sender reports `loading` at the last
  confirmed place, and the store's
  [watchdog](playback.md#the-stall--error-watchdog) turns that into **Retry**.
- If the read answers `null`, the receiver has no media. The sender reports
  `loading` for the same **Retry** and sets `needsReload`, so the next play loads
  the book again at the last confirmed place rather than playing media that is
  gone. A `null` is the receiver's answer
  ([Reading the receiver](#reading-the-receiver)), so it decides even after a
  `playing`. A pushed `null` that `holdStop` holds as a stop is the exception, and
  it pauses the book.
- If the last status said `playing` and the read gets no answer, the sender waits
  for another report at that place before declaring a stall.

A frozen `playing` status pushed once the window has run out (as after the app was
suspended) gets a fresh read before the phone shows `loading`. After a `null` read,
a later settled status of the book on the same queue means the receiver holds it
after all. The sender then clears `needsReload` (`emptyReadQueue` records the queue),
and the cast is followed as before. A seek stays a seek, a play is not a reload, and a
pause during a stalled skip reaches the receiver. A frozen `playing` at the window's
time does not count, because it is the SDK replaying its last status.

A reload has a separate deadline so the store can give the receiver time to
take the queue. A reload meant to play shows `playing` while the sender gets
the token and sends the queue. If the receiver neither answers nor starts the
requested file within 20 seconds (`LOAD_ANSWER_MS`), the sender shows
`loading`. The same applies if the receiver acknowledges the reload, then
sends no status event and never confirms the requested place for 20 seconds.

## The drivers

`castDriver` (`driver.native.ts`, `driver.web.ts`, behind the `CastDriver` type)
reports the session's life (`starting`, `started`, `resumed`, `startFailed`,
`suspended`, `ending`, `ended`) and gives a connected session's `CastRemote`, with the
device's name and, on native, its id. On Android it also has `rejoin`
([When it searches for the device](#when-it-searches-for-the-device)).

### Reading the receiver

A progress tick asks for the receiver's current status. The native driver calls
`requestStatus()`, then takes `streamPosition` from `getMediaStatus()`. The web
driver calls `getStatus()` and reads `currentTime` from the same media session.
Both bound the read to 1.5 seconds, because an Android getter can hang. Native
callers share an outstanding request and can start a new one if it is still
pending after 10 seconds. A newer status event takes precedence over a poll that
was already in flight.

A read tells two answers apart (`CastStatusRead`): `null` means the receiver has
no media, and `undefined` means the read got no answer (the driver's read timed out
or failed, or a newer queue or load overtook the service's read). The web driver
answers `null` only when the media session is gone; if other media replaced it
meanwhile, the read is `undefined`.
Only a `null` can hand the book back to the phone (`checkUnplayable`, `holdsBook`);
after an `undefined` the book stays on the cast.

`fromSdkStatus` (`sdk-shapes.ts`) reads the idle reason only on an `idle` status.
The Android SDK merges each media status into the last and changes the idle reason
only when a status carries one, so a receiver going idle again could still report
the `cancelled` or `error` of a queue it ended long ago. The patched Android bridge
(`RNGCMediaStatusMessage`) gives an explicit `IDLE` with no idle reason the reason
`NONE` before the SDK merges it. Other states can still carry the previous idle's
reason, which is why only an `idle` status's reason is read. A status with no
player state that names a `loadingItemId` reads as `loading`; with none, as `idle`.

### Native

Discovery, the device chooser and the session are the SDK's. `supported()` is false
in two cases:

- This binary has no Cast module, as in a store build older than the JS bundle. Nothing
  touches the library then.
- On Android, Google Play services isn't available.

The load request (`nativeLoadRequest`, `sdk-shapes.ts`) carries the place twice: in
the queue data (`startIndex`, `startTime`) and as a top-level `startTime`, as the web
sender's request does (`currentTime`). Without the top-level `startTime`, a receiver
started a queue sent paused at 0:00 rather than at the asked place.

### Web

The web driver uses Google's Cast Web Sender (`cast_sender.js?loadCastFramework=1` from
`https://www.gstatic.com`). It runs only on Chromium on an **https** page.
`webCastSupported` checks for a secure context, `location.protocol` `https:`, and a
Chromium brand, so it is never Safari, Firefox or any iOS browser. A secure context
alone is not enough. On `http://localhost` the sender loads its framework from
scheme-relative URLs that become `http://`, which the CSP refuses, and a receiver
couldn't reach a localhost server anyway.

The sender is loaded **lazily** (`ensureCastReady`, 15 s timeout), the first time the
Cast button shows for a book it can cast. It never loads at startup, and never for a
button that can only explain a blocked book. A failed load is kept for the page rather
than retried.

**One tab owns a session.** Once loaded, the sender joins any session this origin has,
but only the tab that started it follows it, marked in that tab's `sessionStorage`.
Any other tab leaves the session it was joined to without stopping the receiver, so two
tabs never drive one receiver.

Since the sender loads only when the Cast button shows for a loaded book, a reload
mid-cast doesn't pick the cast up by itself. Nothing is joined until the listener
starts a book. That book is then handed to the receiver at its own place, replacing what
the receiver played; the web never adopts the receiver's book.

The server's web CSP admits the sender's three scripts by path in `script-src` (see
[Web UI](../server/web-ui.md#per-document-csp-htmlcsp)).

## The Cast button

`CastButton` (`cast-button.native.tsx`, `cast-button.web.tsx`) sits in the full
player's action row. It is in the docked player too, but only when the dock has room for
all its actions (`dockLayout`'s `allActions`). Its rule is the pure `castButtonModel`,
read through `useCastButton`.

The button shows only when all of these hold:

- a book is loaded;
- the device can cast;
- the playing book's server has `cast`, so an older server or flags not known yet
  mean no button;
- the device has a network (`online`, from `useDeviceOnline`), since offline no Cast
  device can be found (the SDK's button would show an empty pill).

While a session is connected it shows whatever the book and the network, so a cast can
always be stopped.

The button is not offered for a podcast episode (`episode` in the model, from
`NowPlaying.episode`). A cast token never covers podcasts, and the server answers
`403 not_a_book` to `POST /cast/token` for one. An episode started while a book is cast
is refused before any token is asked. `prepareCast` blocks it as `episode` when its item
says so (`book.episode`) or its library is a podcast library (`cachedPodcastLibrary`),
and reads a `not_a_book` refusal of the token the same way. The cast session then ends
and a toast says "This episode can't be cast" ("Podcast episodes can't be cast yet, so
this one stays on this device.").

Native renders the SDK's own `CastButton` in a 44 pt frame. The web draws our own,
which opens Chrome's Cast chooser.

**Native hides the pill while the SDK's button draws nothing** (`sdkButtonDraws` in
`cast-button-model.ts`, read by `useSdkButtonDraws`). The SDK hides its button while
no Cast device is found (`noDevicesAvailable`), which left an empty pill on a network
with no Chromecast. On iOS the button still draws before discovery has run, since
discovery starts on its first tap, so there the pill hides only while discovery runs
and the SDK reports no devices.

The iOS bridge (`patches/react-native-google-cast+4.9.1.patch`,
`didStartDiscoveryForDeviceCategory:`) publishes the device list when discovery
starts, even an empty one. `useSdkButtonDraws` reads `isRunning()` on mount and
again on each SDK device-list or Cast state event, so the pill hides once
discovery runs with no device and shows again when a device appears.

On Android the SDK's state can stay `noDevicesAvailable` while the media router
lists devices (Play services found them before the app asked), so the pill also
draws while `getDiscoveryManager().getDevices()` lists one (`onDevicesUpdated`, and
read again every 2 s, 15 times, after mount and after each return to the foreground).
The patched Android bridge asks the media router to discover the app's receivers
(the Cast context's selector, which includes `CC1AD845`) on each resume and on each
`startDiscovery`, and withdraws the request on pause. Each of those read windows
calls `startDiscovery` too. A request is made only while the app is resumed and its
Cast context exists, which an app started while the phone was locked can miss, so it
still finds devices once the phone is unlocked.
A cast state not read yet, or a read that fails, draws the button as before. A book
that can't be cast keeps our own button, which says why. When `castBlockReason` blocks the book, the button
explains why in a toast rather than casting. Strings are in the `cast` namespace.

## What doesn't apply while casting

- **Smart speed, Voice boost and auto-rewind**: `configure` keeps the config, but the
  receiver plays plain audio. These effects belong to the device engine.
- **Volume**: `setVolume` is a no-op. Its only caller is the sleep timer's fade, and
  the receiver's volume is the TV's own, which a fade and its restore must never
  touch. The sleep timer still **pauses** the cast (the sender drives it).
- Skip lengths are the store's own and work as usual.

## Native configuration (`plugins/withCast.js`)

This is the library's own Expo config plugin with the app's options, plus one Android
addition. It is listed in `app.json` **before** `./plugins/withCarPlay`. Mods of one
kind run in reverse registration order, so withCarPlay's exact match still sees Expo's
AppDelegate template and the Cast edits land after it. `withCast.test.ts` runs both, in
that order, over the SDK 58 AppDelegate fixture.

- `receiverAppId: 'CC1AD845'`, `expandedController: false` (the app's own full
  player is the controller).
- **iOS**: discovery starts on the first tap of the Cast button
  (`iosStartDiscoveryAfterFirstTapOnCastButton`), so the local network prompt comes
  when the listener asks to cast. Sessions are suspended in the background
  (`iosSuspendSessionsWhenBackgrounded`). `NSLocalNetworkUsageDescription` in
  `app.json` names both uses: "AudioSilo uses your local network to reach your
  AudioSilo server and to find Cast devices to play on." It is localised in
  `assets/locales`.
- **Android**: `play-services-cast-framework` is **pinned** to `22.3.1`. The library's
  default is `+`, a build that changes under us. The library's expanded controller
  activity is declared here, not exported, because the Cast notification opens it. The
  plugin declares it only with `expandedController`, which would also turn on iOS's
  automatic expanded controls. The library's Android bridge is patched
  (`patches/react-native-google-cast+4.9.1.patch`) to request device discovery on
  resume and `startDiscovery` ([The Cast button](#the-cast-button)) and to give an
  explicit `IDLE` with no idle reason the reason `NONE` before the SDK merges it
  ([Reading the receiver](#reading-the-receiver)). `withCast.test.ts` checks both
  are in place.
- **Stop casting stops the receiver's app**, with the book, on both platforms. Left
  alone, the Cast dialog's Stop casting only leaves the session, so the TV plays on
  while the book comes back to the phone paused. A network drop never stops it (see
  [Rejoining a cast on Android](#rejoining-a-cast-on-android)).
  - iOS sets `stopReceiverApplicationWhenEndingSession` in the plugin's options
    block (`addStopReceiverOnEnd`). A Wi-Fi drop suspends an iOS session rather than
    ending it, so the option does not apply there.
  - Android can't use that option, because the SDK also applies it to the end it
    makes itself when the phone's Wi-Fi drops. Instead
    `patches/react-native-google-cast+4.9.1.patch` (patch-package) adds
    `RNGCStopCastingDialogFactory`, whose Stop casting ends the session with the
    receiver stopped, as the notification's stop already did. The expanded
    controller stops it the same way. Dependabot ignores `react-native-google-cast`,
    so the patch stays pinned to its version.

### The Android notification

While a book casts, the app's Media3 engine is unloaded. The **Cast SDK's own media
notification and media session** are then the lock screen's and the notification
shade's controls for the cast:

- For a book in several files, the receiver's queue has more than one item, and
  previous and next step by file.
- A one-file book gets rewind and forward instead. The library's
  `GoogleCastOptionsProvider` shows the skip actions only when
  `getQueueItemCount() > 1`.

The SDK's foreground service also keeps the app alive, so the app keeps saving the
receiver's place.

### iOS in the background

iOS suspends an app that plays no audio itself, and the device's engine is unloaded
while casting. A silent keep-alive wouldn't pass App Review. The TV keeps playing. The
app saves the receiver's place as it leaves the foreground (`checkpoint`), and reads
where the TV got to when it comes back (`refresh`).

## Known limits

- Android: when the Wi-Fi drops while the phone's screen is off, the SDK can drop the
  route without ending the session. The app then gets no `ended` event, so no rejoin
  follows, and the receiver plays on.
- Android: a rejoin that finds an idle device launches the Default Media Receiver there.
  The app then finds nothing to adopt and leaves, and the receiver's start screen can
  stay on the TV.
- iOS: the sender is suspended in the background (above), and there are no iOS
  lock-screen controls for a cast.
- The receiver shows no chapter list.
- The native SDK (v4) has no "jump to item": moving to another file reloads the queue
  from there.
- The docked player shows the Cast button only when it is wide enough for all its
  actions; the full player always has it.
- Hardware checks have used the Android sender with a TV and a Cast speaker.
  The iOS sender's behaviour after suspension and the web sender still need
  checks with a receiver.

## Testing

The tests in `src/cast/` are `cast-media.test.ts` (the pure rules),
`cast-rejoin.test.ts` (the record and the sender mark), `cast-token.test.ts`,
`cast-prepare.test.ts`, `cast-service.test.ts`,
`routed-service.test.ts`, `cast-session.test.ts`, `cast-store.test.ts`,
`cast-button-model.test.ts`, `cast-button.test.tsx`, `driver.native.test.ts`,
`driver.web.test.ts` (one tab owns a session), `sdk-shapes.test.ts` and
`web-sender.test.ts`. `plugins/withCast.test.ts` covers the config plugin.

`cast-store.test.ts` checks the saved place and **Retry** against a receiver
whose time has frozen. It also checks the controls after a refused file and the
paused return to the phone. `src/playback/store-listening.test.ts` checks both
span endpoints when a receiver skips the rest of a file. A pass with a real Cast
device is still owed for some senders (see [Known limits](#known-limits)).
