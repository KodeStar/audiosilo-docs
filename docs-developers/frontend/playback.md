---
title: Playback
description: "The player's hardest subsystem: the PlaybackService engines (HTML5, AVQueuePlayer, Media3), the native module's surface, chapter-aware lock screens and remote moves, the whole-book timeline math, the player store with its stall-to-error watchdog and resume protection, and web transcode negotiation."
---

Playback is split into four layers, each with its own contract:

```mermaid
flowchart TD
    ui["Player UI<br/>(player modal, mini-player, docked bar, seek bar)"]
    store["usePlayer store - src/playback/store.ts<br/>whole-book timeline, watchdog, resume guard, autosave"]
    svc["PlaybackService - src/playback/types.ts<br/>per-track transport interface"]
    web["service.web.ts<br/>HTML5 Audio + Media Session"]
    native["service.native.ts<br/>thin bridge"]
    mod["modules/audiosilo-player<br/>iOS: AVQueuePlayer · Android: Media3/ExoPlayer"]
    ui --> store --> svc
    svc --> web
    svc --> native --> mod
```

The engines only know about **tracks** (individual audio files) and report raw
transport state. The whole-book timeline, chapters, resume and the error policy
live in shared JS, so all three platforms behave identically.

## The `PlaybackService` interface

`src/playback/types.ts` defines the engine contract:

- `load(tracks, startIndex, positionInTrack, chapters?, book?)` replaces the queue.
  - `tracks` are `PlaybackTrack`s: a URL, optional auth `headers`, metadata and an
    optional `duration`.
  - `chapters` is an optional list of `PlaybackChapter` clips for the native lock
    screens' chapter view on both platforms (described below). The web accepts it
    and ignores it.
  - `book` (`BookRef`: connection id, library id, path) optionally names the book.
    A native engine that outlives the JS, such as the Android service played from
    the car, can then say later which book its queue is. `swapTo` takes it too.
- `play`, `pause`, `seekTo(positionInTrack, trackIndex?)`, `skipToTrack(index, pos?)`,
  `setRate` and `reset`.
  - `seekTo`'s `trackIndex` is the file the place is in, the one the scrubber
    showed. An engine in another file moves to that one, so a scrub made just
    before JS hears a lock-screen or car move lands in the file it was made in
    (fe#509). Without it, the seek is in the current file. The web engine and the
    Cast route skip to the named file when it is not theirs.
- `swapTo?(…)` is an optional gapless queue swap. It moves a streaming book onto its
  just-finished download without an audible gap. It resolves a `SwapOutcome`:
  `'swapped'` when the copy takes over, `'moved'` when the stream moved to another
  file, a seek needs the place mapped again, or a Cast session took or gave back the
  route while the copy buffered (the caller may swap again from the current place),
  or `'refused'`. Its
  optional `onSwitch` is called as the engine switches, before the first report from
  the new source (see
  [Downloaded while streaming](offline.md#downloaded-while-streaming)).
- `setVolume(volume)` is a **required** linear output gain (0-1). It applies to the
  engine's own volume, **not** the device volume. It exists for the sleep timer's
  fade-out on **duration** timers ([The sleep timer](sleep-timer.md#the-timer-sleep-timerts)).
  - It is deliberately not optional. Both engines implement it, and each engine
    degrades its one real "no volume here" case internally, as its own private
    business ([Writing the gain](sleep-timer.md#writing-the-gain-setvolume-is-required-degraded-per-engine)).
  - Callers pass a value that is already clamped. `usePlayer.setOutputVolume` is
    the only route in, and it clamps once.
- `configure(config)` takes runtime tunables from the settings store: the
  auto-rewind window, the lock-screen skip intervals, `headphoneKeys`
  ([Next and previous track keys](#next-and-previous-track-keys)), and the `smartSpeed`
  and `voiceBoost` switches ([Smart speed and Voice boost](audio-effects.md)).
- Optional native hooks, none of which the web has:
  - `onRemoteMove(handler)` reports the file index and seconds into that file
    for a move made outside the JS API, before the listeners hear the destination
    ([Native bridge](#native-bridge-servicenativets)). The Cast route keeps the
    same order.
  - `onLanded(handler)`: a place the native service held back for a move
    ([Native bridge](#native-bridge-servicenativets)) reached the snapshot with no
    move told, after playing stopped. The store saves again.
  - `onRateChange(handler)`: the OS changed the speed, and the engine already runs
    at it.
  - `onSilenceSaved(handler)`: Smart speed's running total. It is not playback
    state, so it is not in the snapshot.
  - `adoptPlace(snapshot)`: seeds the merged snapshot without emitting, for
    [adopting](native-integrations.md#adopting-a-book-the-service-loaded) a book
    the Android service loaded. For a book the service played out at the end of a partial
    download, the snapshot says `ended`
    ([why](offline.md#standing-at-a-partial-end)). The phone's bridge keeps that. The Cast
    route keeps `paused` for itself, so a Cast session begun there still takes the book over.

  A bookmark button outside the app is not an engine hook. The car controller
  listens for the module's `onRemoteBookmark` itself (see
  [Native integrations](native-integrations.md#the-car-snapshot-srccar)).

  Nor are two things that happen on the phone outside the app: a pause
  (`onRemotePause`) and a Play at the end of a partial download (`onPlayAtEnd`).
  [The native module's events](#the-native-module-modulesaudiosilo-player) say when each
  platform sends them.
  `service.native.ts` hands them to the store through
  `src/playback/outside-presses.ts`, past the Cast route switch, because they are
  the phone's own. The store ignores them while it casts.
- `getSnapshot()` and `subscribe(listener)` give a single merged
  `PlaybackSnapshot { state, trackIndex, position, duration, rate }`, with
  **per-track** positions only. The states are `idle | loading | ready | playing |
  paused | ended | error`.

Metro resolves the implementation per platform: `service.web.ts` on web and
`service.native.ts` on iOS and Android. `service.ts` is a **throwing fallback that
exists only so `tsc` can resolve the import**. Nothing ever executes it.

Both `createPlaybackService()`s return their engine wrapped in the Cast route
switch (`routed`, `src/cast/routed-service.ts`). Behind the same interface, the
switch hands playback to a Cast receiver while a session is connected, and back
after it (see [Chromecast](chromecast.md#casting-is-a-playback-route-not-a-second-player)).

### Web engine (`service.web.ts`)

The web engine is a single `HTMLAudioElement` that it advances by hand on `ended`,
since there is no native queue. Key points:

- The session token is already in the stream URL (`?token=`, see
  [State & data](state-and-data.md)). The browser's own Range requests for seeking
  and scrubbing therefore authenticate without headers.
- **Another origin's stream loads in CORS mode.** Before every `src` change (a
  load, a file skip, the `swapTo` element), the engine sets the element's
  `crossOrigin` from `corsModeFor` (`src/lib/cors-mode.ts`):
  - `'anonymous'` for an http(s) URL on an origin other than the page's;
  - none for the player's own origin at `/web`, the service worker's `_offline/`
    copies, `blob:` and `data:`.

  The server's `cors_origins` decides whether that load succeeds. CORS mode ignores
  `Cross-Origin-Resource-Policy` ([CORS](../server/api/index.md#cors)).
- The **Media Session API** sets the track metadata and handles the system media
  controls:
  - Play signals `onRemotePlay` before calling the audio element's `play()`. On
    the local route the store records the press time, so the tab can
    [claim playback](#one-tab-plays-at-a-time-web) when sound starts. If the store
    answers `true`, it plays the book itself and the engine starts nothing. It does that
    at the end of [a download that ends early](offline.md#a-download-that-ends-early).
  - Pause, or a refused Play, signals `onPauseAsked`. That cancels a Media
    Session Play still pending, even before the first sound. A Play pressed in
    the page keeps its start window.
  - `seekbackward` and `seekforward` pass `onRemoteSeek` the configured jump
    interval, in seconds, marked `relative`. `seekto` passes it a place in the
    playing file. The engine handles `seekto`
    [for transcoded tracks only](#web-transcode-negotiation-transcodets).
    [The player store](#the-player-store-storets) does the skip or the seek.
  - `nexttrack` and `previoustrack` go through `onTrackKey` to the store, which
    skips or steps by chapter
    ([Next and previous track keys](#next-and-previous-track-keys)). Because both are
    registered, a browser may draw next and previous in its own media controls.
- **A browser autoplay refusal is a pause, not an error.** `play()` without a user
  gesture, such as a cold `/player` deep link, rejects with `NotAllowedError`. The
  engine settles its snapshot on `paused` and rethrows the error as
  `AutoplayBlockedError` (`types.ts`), which the store's `startEngine` catches.
- **A source that failed is a `PlaybackStartError('audio')`.** `playElement` reads
  two errors as a failed source: a `NotSupportedError` ("no supported sources"),
  and an `AbortError` from an element that has errored. It settles the snapshot on
  `error` and throws `PlaybackStartError` (`types.ts`) with reason `audio`. An
  `AbortError` from a healthy element is a `play()` that a pause or the next source
  superseded, so nothing is thrown.
- **A load ignores its own first `timeupdate`.** Setting `src` queues a
  `timeupdate` at `currentTime` 0 before any metadata arrives. The engine marks the
  element `placing` until `loadedmetadata` has made the start seek, or the element
  fires `seeked`, and ignores its `timeupdate`s meanwhile. The snapshot keeps the
  load's position. A source that then fails keeps it too, so Retry starts from that
  place, never from the dead element's 0:00.
- **A file advance is not a pause.** At a file's natural end the element fires
  `pause` just before `ended`. When another file follows, the engine ignores that
  `pause`, and the store keeps its intent through the next file's load. A chapter
  sleep timer aimed at that boundary therefore finds the book live and pauses it.
  Every load plays on `loadedmetadata` only while `wantsPlay`, the engine's one play
  wish, is still set: the next file, an early-end reload, a skip, a transcoded seek and
  a download swap. A `pause()` during the load clears it and settles the snapshot on
  `paused`.
- **A pause at a file's end holds** (fe#681). An ended element ignores `pause()`, so
  the wish, not the element, decides: a pause (the button, a media key, the sleep
  timer) that lands at the file's last moments, or on the element's own `pause` at its
  end, clears `wantsPlay`, and the next file loads paused at 0. The saved place is the
  boundary, the file not finished. After the book's last file the next book does not
  start on its own either (see [End of book](end-of-book.md#moving-on-end-of-bookts)).
- Auto-rewind on resume: `play()` rewinds by up to `autoRewindMax` seconds, scaled
  by how long the pause lasted.
- **Voice boost** routes the element through one Web Audio compressor, built
  lazily, where the browser allows it. It never does on Safari, and only for a
  source Web Audio can hear: a same-origin source, or another origin's loaded in
  CORS mode. See
  [Smart speed and Voice boost](audio-effects.md#web-one-web-audio-graph).
- Every element listener is guarded by an `active()` check, so a second element
  that `swapTo` is buffering can't drive the snapshot until the switch commits.
- `swapTo` buffers the new (local) source on a **separate** element while the
  current one keeps playing. It switches only once `isSwapReady` holds:
  `readyState >= HAVE_FUTURE_DATA` and the playhead within about 1.5 s of the
  target. `isSwapReady` is exported pure so it can be unit-tested.
  - It refuses outright when the target is a synthetic `…/_offline/…` URL and no
    service worker controls the page, since the URL would 404 and kill playback.
  - The copy follows the stream while it buffers. Its target is the stream's live
    place in the same file. After a seek, an auto-rewind or a transcoded reload in
    that file, the engine seeks the copy to the new place. Otherwise it seeks again
    only when the copy is `SWAP_SEEK_TOLERANCE` (1.5 s) or more off target. Every
    seek in one attempt shares one 8 s deadline.
  - It reads its own intent after the copy has buffered, not before. A pause made
    meanwhile stands, whether the listener's or the tab's own
    [giving way to another tab's play](#one-tab-plays-at-a-time-web). A speed or a
    volume set meanwhile reached only the old element, so it is applied to the copy.
  - A move to another file returns `'moved'`. So does any seek or reload when the
    download lacks the playing file, since the store has to map the place again,
    and a timeout after the copy followed a seek or a reload. A `load` or a `reset`
    meanwhile (`queueSeq`), a copy that fails, or a timeout with no move returns
    `'refused'`.
- **A `playing` from an element that is paused by then is not reported.** The
  browser can queue a `playing` before a pause lands. Reported, the store would
  read it as a new play and take the connection back from the tab that plays now.
- A **transcoded** track (`track.transcoded`, web only) is re-requested on every
  seek instead of seeking the element, and its position is reported
  track-absolute (see [Web transcode negotiation](#web-transcode-negotiation-transcodets)).

### Native bridge (`service.native.ts`)

The bridge forwards calls to `AudiosiloPlayer` and combines its state, file and
progress reports in one snapshot. A state update can carry the position from
the previous report. A lock-screen, car or headset move arrives as `onRemoteMove`
before any report of its destination ([the module's events](#the-native-module-modulesaudiosilo-player)),
so the store can tell a press of Next near the end of a file from playing through
the same boundary.

- On `onRemoteMove`, the bridge sets `trackIndex`, `position` and `duration` for
  `getSnapshot()`, calls the store's move handler, then publishes the snapshot
  to subscribers.
- A move on the latest load's queue (its `BookReport.load` is that load's number)
  passes the number to the store's handler as an optional fourth argument, and
  `RoutedPlaybackService` forwards it. When that move reaches JS before the load
  resolves, the load's answer keeps the move's file and position. Any other move
  goes to the handler without a number
  ([While the track index moves](offline.md#while-the-track-index-moves)).
- On iOS a file change reaches the snapshot, with its `duration`, before the new
  file's first progress tick. Android sends the new file's tick first, naming
  its file (`trackIndex`), so its file change then has nothing to add. Only a
  change no tick told sets the file, with Android's `position` and `duration`.
  On a move, a missing or invalid duration keeps a known length for the same
  file. For a new file, zero means the length is still unknown.
- **Compatibility with progress-first reports.** The hold is there for binaries
  that send progress first, and runs on every binary: the bridge can hold an
  unexpected tick during playback for 600 ms (`LANDING_HOLD_MS`). In the same file that
  means moving back more than 1 s or ahead by more than elapsed playback at the
  current speed plus 5 s. Across files, a tick that playback can explain from the
  previous file's end passes through. The first tick of a play and ticks during
  the app's own seek normally pass through too.
  - A remote move replaces the held tick. If the wait expires, the bridge
    publishes the latest held position. An overdue wait can also end on the next
    tick if the timer was suspended. A pause leaves the tick held so the preceding
    span can close where playback stopped. If the bridge releases the tick after
    playback stops, `onLanded` lets the store save the position again.
- `onRateChange` is passed on.
- `onProgress`'s optional `silenceSaved` feeds `onSilenceSaved`.

New **functions** are feature-detected. The JS bundle can be newer than the
installed binary, because a shipped store build lags, and an Expo function called
with more arguments than it declares throws. `load`'s 5th argument, `book`, is
passed only when the binary also has `getLoadedBook` (`moduleTakesBook`), since the
two ship together. `setVolume` is detected the same way.

`seekTo`'s second argument, the file index, goes to the module only when the
binary has the `supportsIndexedSeek` constant. On an older binary the bridge
sends a seek given a file as `skipToTrack(index, seconds)` instead, which on iOS
rebuilds the queue even within the same file. A seek given no file stays the
one-argument call there, unless a move held for its report has left the
snapshot's file.

Either way the bridge's snapshot takes the file and the seconds once the call
resolves (`ownMove`), unless something newer came first: a later move of the app's
own, a `load` or `reset`, or on iOS a remote move. AVPlayer can complete a replaced
seek after the newer call has answered, and its place would undo the newer one.

## The native module (`modules/audiosilo-player`)

A local Expo module in Swift and Kotlin:

- **Swift:** `ios/AudiosiloPlayerModule.swift` (the thin module definition),
  `ios/AudioEngine.swift` (the engine) and the files below.
- **Kotlin:** `android/…/AudiosiloPlayerModule.kt` and `AudiosiloPlayerService.kt`,
  with their helpers.

It owns the audio session, background audio, lock-screen and remote commands,
gapless multi-file playback, pitch-corrected speed, the audio effects and the car.

A JS reload does not reload native code, so a change needs a **native rebuild**
(`npx expo run:ios` or `run:android`). Only its pure parts (`TimelineMap`, the
effects processors, `VoiceBoostDSP`, `ChapterClips`, `CarArtworkPath`, `AuthScope`,
`TransportReports`, `SkipPlace`, `OneTick`, and `TrackKeys` on each platform) have checks that
need neither a device nor the Simulator
([Native checks](testing.md#native-checks)). Its
TypeScript surface is `modules/audiosilo-player/src/AudiosiloPlayer.types.ts` and
`AudiosiloPlayerModule.ts`.

The native integrations added the surface below. Every function is optional on an
older binary, and JS detects it.

| | Name | What |
|---|---|---|
| Constant | `supportsIndexedSeek` | `true` on a binary whose `seekTo` takes the file index. Absent on older binaries |
| Argument | `seekTo(seconds, fileIndex?)` | The file the seek is in. iOS rebuilds when the player is in another file; Android maps the file and seconds to its chapter item. Without it, the file JS was last told of |
| Event | `onRemoteMove { trackIndex, position, duration? }` | A lock-screen, notification, headset or car control (chapter lists included) chose a position in seconds within a file. Sent before the `onTrackChange` or `onProgress` that reports the destination. iOS sends it as the move is made. If a seek in a ready item then lands elsewhere, iOS sends a second one. iOS includes the file's duration. JS requests, auto-rewind, Smart speed and a file running on into the next send none |
| Event | `onTrackChange { index, duration?, position? }` | The file index and its duration. Android also sends seconds into that file. Older binaries send only the index |
| Event | `onRateChange { rate }` | The OS changed the speed (iOS `changePlaybackRateCommand`, CarPlay's rate button, an Android controller). Already applied |
| Event | `onRemotePause` | Android: a controller other than the app paused (the lock screen, a headset, the car). Why `onState` isn't enough: [Android](#android-media3--exoplayer). iOS: a call or another interruption began, or the headphones were unplugged, at the end of a held queue (`holdPlayAtEnd`), where [no state tells of a pause](#ios-queue-end). iOS sends it nowhere else |
| Event | `onPlayAtEnd { toggles? }` | Play was pressed outside the app at the end of a held queue (`holdPlayAtEnd`), and the engine started nothing. iOS sends it for a play or a pause press, since its remote commands all toggle. On Android, `toggles` is `true` for a headset's play/pause key, which ends a play still asked for |
| Event | `onTick` | Android: the tick JS asked for with `tickIn` |
| Event | `onRemoteBookmark { trackIndex, position, relPath?, connectionId?, libraryId?, path? }` | A bookmark button outside the app (CarPlay Now Playing, Android Auto's custom action), with the engine's own book when it has one. The car controller listens for it, not the engine |
| Event | `onCarConnection { connected }` | CarPlay or Android Auto connected or left |
| Event | `onCarPlayRequest { id }` | The car asked for a book native can't start alone |
| Event | `onCarPlayCancel { id, replaced? }` | Android: native gave up on that play request (its 10 s wait ran out, another play took its place, or the service ended), so JS must not start it late. `replaced` is true when another play took its place ([Native integrations](native-integrations.md#what-the-controller-answers)) |
| Event | `onCarPlayLoaded` | Android: the car asked for the book the service holds, and the service plays it on by itself |
| Field | `onState.resumed` | iOS: `true` on the first `playing` after the engine resumed by itself, as a call or Siri ended |
| Field | `book` on `onState`, `onProgress`, `onTrackChange`, `onRemoteMove`, `onRateChange` | The book the report is about (`BookReport`), so JS can tell a report of another book from its own ([Native integrations](native-integrations.md)) |
| Field | `BookReport.load` | The load number of the JS load that installed the queue, so two loads of the same book can be told apart. Older binaries, and queues Android started on its own, omit it |
| Field | `onProgress.silenceSaved` | Book seconds Smart speed removed since the app's process started, summed over every player the service builds. Monotonic ([Android only](audio-effects.md#why-smart-speed-isnt-on-iphone-yet)) |
| Function | `setCarSnapshot(json)` | Both platforms: the [car snapshot](native-integrations.md#the-car-snapshot-srccar) |
| Function | `getLoadedBook()` | Android: the book the service has loaded (`LoadedBook`), else null. Its `files?` are the loaded files' library-relative paths in file-index order. `ended?` says the queue has played out, and `askedAtEnd?` that a play there still stands ([Native integrations](native-integrations.md#resumed-at-a-partial-end)). iOS: null |
| Function | `consumePendingBookmarks()` | Android: bookmarks pressed while no JS ran, oldest first, cleared by the read. iOS: `[]` |
| Function | `endCarPlay(id)` | Android: ends the service's wait for that car play's load ([Native integrations](native-integrations.md#what-the-controller-answers)) |
| Function | `holdPlayAtEnd(held)` | Turns `onPlayAtEnd` on or off for the end of the loaded queue ([A download that ends early](offline.md#a-download-that-ends-early)) |
| Function | `tickIn(ms)` | Android: one `onTick` in `ms`, also with the screen off. It replaces the tick asked for before, and 0 asks for none ([Limits with the screen off](#limits-with-the-screen-off)) |
| Argument | `load(..., chapters, book)` | The `BookRef`. iOS keeps it to name the loaded book for CarPlay; Android stores it in each item's extras |
| Config | `setConfig({ smartSpeed, voiceBoost })` | The effects switches |
| Config | `setConfig({ headphoneKeys })` | `'skip'` (the default) or `'chapter'` ([Next and previous track keys](#next-and-previous-track-keys)). An older binary ignores it and steps by chapter |

Car and widget code is in [Native integrations](native-integrations.md); the effects
are in [Smart speed and Voice boost](audio-effects.md).

### iOS: AVQueuePlayer

`AudioEngine` (`AudioEngine.swift`) drives an `AVQueuePlayer` with a `.playback`
session, `.spokenAudio` mode and `.longFormAudio` policy.
`audioTimePitchAlgorithm = .timeDomain` gives pitch-corrected speed for speech.

The engine injects auth headers per asset through the undocumented
`"AVURLAssetHTTPHeaderFieldsKey"` option. It is the only mechanism AVFoundation
offers, so if Apple changes it, native stream auth breaks.

Each behavior below guards against a specific OS quirk:

- **Deferred start seek (`pendingSeek` / `applyPendingSeek`).** AVFoundation
  *silently drops* a seek on a freshly created `AVPlayerItem` that has not reached
  `.readyToPlay`, especially for streaming assets. This made resume start from 0.
  `rebuildQueue` stores the target as `pendingSeek` and applies it through a status
  KVO once the item is ready.
- **`wantsPlay` gating.** If `play()` arrives while a `pendingSeek` is still in
  flight, the engine records the intent, reports `loading`, and starts the player
  **only in the seek's completion handler**. Audio therefore never plays briefly
  from 0 before jumping. `skip(to:)` routes through `play()` for the same reason.
  - While that play waits, the rebuilt player's `.paused` status is reported as
    `loading`, not `paused` (fe#511). The JS watchdog then sees a stalled stream,
    and a press does not pause what still wants to play.
  - A `pause()` during the wait cancels the start. No status change follows,
    since the player was paused already, so the engine reports `paused` itself
    and updates Now Playing's state.
  - A play with no seek to wait for, on an item that isn't ready yet, starts the player at
    once and is `loading` too. `AVQueuePlayer` drops to paused for some ms there by itself.
    The intent to play ends once the item is ready and plays (`TransportReports.started`).
- **Whether the book is to play is the player's `rate`** (`wantsToPlay`, or a pending
  `wantsPlay`; fe#753). A play or a pause changes `rate` at once, while `timeControlStatus`
  can lag it by some ms. A skip that read the status in that moment could start a book the
  listener had paused. `isPlaying` follows `rate` too, but a queue that
  [has ended](#ios-queue-end) or stopped at [a file that failed](#ios-failed-file) isn't
  playing. The engine works out the state it reports to JS from `rate` and the status
  together, and reports it when either changes (`reportState`, `TransportReports.playerState`):
  - `playing` needs the status to say so, `rate` to be set and the file not to have failed;
  - otherwise a book that is to play, or whose file has failed, is `loading`, and any other
    is `paused`.
- **No auto-rewind over a seek still landing.** `play()` makes no rewind while a seek
  is out, the app's own or a remote one (`TransportReports.resumeRewind`, fe#724). The
  player's time can still be the place before the seek, and a rewind from there would
  replace the seek.
- **Progress suppression during (re)load.** The 1 Hz progress timer emits nothing
  while `pendingSeek != 0` or while the current item isn't `.readyToPlay`. A fresh
  item reads `currentTime() == 0`, and emitting that would overwrite the saved
  position in JS. It once made a retry after a failed reload resume from the start.
- **One real-state toggle for remote commands.** A single earbud or headset press
  is a *toggle*, but iOS delivers it as a discrete Play **or** Pause. iOS chooses
  which from its own idea of the app's play state, and a third-party app cannot
  correct that idea. A device ignores `MPNowPlayingInfoCenter.playbackState`, so iOS
  infers the state itself and can get stuck on "paused". (The engine sets it anyway
  for the Simulator, see below.) When iOS guesses wrong, it sends Play while the
  book is already playing, and the press does nothing. This was the "pause needs
  two presses" bug. The fix: `playCommand`, `pauseCommand` and
  `togglePlayPauseCommand` **all route through `togglePlayback()`**, which flips
  what the engine is really doing (`isPlaying`, above).
- **Interruption auto-resume only when it should** (`InterruptionResume`, fe#753). The book
  resumes after a call only if it was playing as the call began and the call is still what
  paused it. The interruption's `.ended` must carry `.shouldResume` too, but that alone isn't
  enough. The charging chime is a brief interruption that carries it, and it used to resume
  books the user had paused.
  - iOS may have stopped the player before the engine hears of the call, so `isPlaying` alone
    doesn't decide whether the book was playing. A `timeControlStatus` that isn't paused yet
    counts too, unless the engine itself had paused the book.
  - A pause or a stop during the call, or a load of another book, ends the intent to resume. A
    load of the same book keeps it, because the store loads the book again when its download
    finishes.
  - A book that was on headphones, in a car or on AirPlay resumes only onto such a route,
    never out of the phone's speaker. The engine reads the route once the session is active
    again. Bluetooth can take a moment to go back from the call to music, so a route change
    in the 5 s after the call is checked too (`routeSlack`).
  - A route lost during the call (`oldDeviceUnavailable`) doesn't end that intent, because a
    call that takes AirPods over may look the same as AirPods taken out. The book then counts
    as one that was on headphones.
  - The next `playing` report carries `resumed` (`TransportReports.state`), so it doesn't
    count as [a press](#last-press-wins).
- **Failures are reported as sustained `loading`, never `error`.** A failed item
  parks the player at `.paused`, which would read as a user pause. The engine
  therefore watches the item's `.failed` status, `failedToPlayToEndTime` and
  `playbackStalled`, and reports `loading` for all of them. The **shared JS
  watchdog** owns the promotion to `error` after a uniform grace. An instant native
  error caused a rapid-retry race. [A file that fails](#ios-failed-file) says where the book
  stops.
- **Rate re-assertion (`reassertRateWhenReady`).** AVPlayer can silently drop a
  rate set on a not-yet-ready item back to 1.0 once the item becomes ready. This
  showed when a mid-playback download swap replaced the streaming item. The engine
  watches the fresh item and re-asserts the intended rate.
- Other details:
  - Unplugging headphones (`oldDeviceUnavailable`) pauses. iOS posts that notification on a
    secondary thread, so the engine moves to the main thread first, where it uses the queue.
  - A queue rebuild sets a `rebuilding` flag that suppresses the transient state
    and track events `removeAllItems` fires.
  - The engine maintains Now Playing metadata and artwork by hand. It fetches the
    artwork with the auth headers through `URLRequest`.

#### Now Playing and remote commands on iOS

**The chapter lock screen matches Android's.** `load` keeps the chapter clips
(`ChapterClips.swift`), the same clips Android plays as items. If any clip names a
file outside the tracks, the engine drops back to file mode, as `buildChapterClips`
does.

With 2 or more clips, Now Playing shows the **chapter**:

- title: the chapter's title, else the track's;
- album: the book;
- artist: the author;
- duration: the clip's length;
- elapsed: the position in the file minus the clip start;
- plus `MPNowPlayingInfoPropertyChapterNumber` and `ChapterCount`.

The 1 s tick updates only elapsed and rate, unless the playhead has crossed into
another clip. That crossing rewrites the whole info, and so does every seek, play,
pause, rate change, rebuild or file advance. The commands work in chapters:

- `changePlaybackPositionCommand`'s time is chapter-relative. The engine maps it
  into the shown clip and clamps it inside the clip.
- `nextTrackCommand` and `previousTrackCommand` skip or step by chapter
  ([Next and previous track keys](#next-and-previous-track-keys)). A step forward goes
  to the next clip, across files through `skip(to:position:)`. At the last clip it
  does nothing. A step back restarts the clip when more than 3 s in
  (`ChapterClips.restartThreshold`, Media3's `seekToPrevious` rule), else goes to
  the previous one.

With 0 or 1 clips, Now Playing shows whole-file info, and a step goes to the next or
previous file. iOS chooses whether the lock screen draws the skip
buttons or the track buttons. Headsets and CarPlay send the track commands.

**Remote moves.** The lock-screen commands and CarPlay chapter list use two paths.
A skip first works out its file and position
([Native skips cross chapters and files](#native-skips)), then takes one of them.

- **Seek in a ready item.** The engine sends `onRemoteMove` with the place asked for as it
  makes the seek, then `onTrackChange` if the file changed, then `onProgress`
  (`publishPlace`). A pause or a kill while a slow link still seeks therefore keeps the
  new place (fe#724).
  - `seekOut` holds the target of the seek still landing. While that is a remote one
    (`remoteSeekTarget`), it holds back periodic progress and file-change reports, and
    `currentPosition()` reads the target. Now Playing, a car bookmark and a chapter step
    made meanwhile therefore use it.
  - On completion, the engine reads the actual current item and sends its place as
    progress. If that is not the place JS was told, because the seek failed or ran into
    another file (`TransportReports.landed` allows a small difference), it sends a second
    `onRemoteMove` first. The store drops a progress report from the place a move left
    ([A report from before a move](#a-report-from-before-a-move)).
  - If the item has failed, the place told stands, for Retry to load.
  - A newer seek, the app's own included, replaces one still landing. The generation
    check discards the old one's completion.
- **Queue rebuild.** A move to another file (a chapter or a skip that lands there, or
  the next or previous file without chapters) rebuilds the queue, and so does a remote
  seek while the item is still loading, its start seek is pending or
  [its file has failed](#ios-failed-file). A seek within the file stays in it, last file or
  not: at most the item's length when that is known, never before its start (`TransportReports.remoteSkipTarget`). As soon as the
  engine installs the item, it sends `onRemoteMove` with the chosen file and
  position, then `onTrackChange` and `onProgress`. Only this first report is a
  remote move.
  - For a nonzero start, `currentPosition()` reads the target from `pendingSeek`
    until the item is ready and the seek completes. The landing arrives as a
    file change if the seek ran into another item, then a progress tick.
  - Retry or a relaunch during the wait can use the chosen place.
- **Off the end of the queue.** A remote seek past the last file's end (a skip
  forward near the end of the book) leaves the player with no item, and the engine
  sends `ended` (`TransportReports.queueEnded`, fe#510). JS usually has the last
  file's end as the move's place by then. If it was told another place, for example
  because the file's length was not known yet, the engine first sends `onRemoteMove`
  and `onProgress` at that end, so the store sees where the move went. A natural
  end, or a last file of unknown length, sends `ended` alone. The seek's completion,
  the current-item observer and the player's status can each see the empty queue
  first; whichever does reports it, once per queue (`queueEndReported`). The end is
  the last item's measured length, else the loaded track's.
  [Once the queue has run out](#ios-queue-end) says what holds from then on.

A JS `seekTo(seconds, fileIndex)` lands in `fileIndex`, the file the scrubber
showed. When the player is in another file, because a remote move or a file change
has not reached JS yet, the engine rebuilds at that file and place. A call with no
index (older JS) lands in the file the engine last reported (`publishedIndex`).

The move, file change and progress reports all use `currentDuration()`. It
reads the measured item duration, falls back to the loaded track's duration,
and returns zero if neither is known.

**Rate command.** `changePlaybackRateCommand` has `supportedPlaybackRates` [0.75, 1,
1.25, 1.5, 1.75, 2], which CarPlay's rate button needs. It applies the rate
(`setRateFromRemote`) and sends `onRateChange` once. The engine's speed is `rate`.
Now Playing shows it as `PlaybackRate` while playing and as `DefaultPlaybackRate`
always, so CarPlay's button doesn't read 0× while paused.

**`MPNowPlayingInfoCenter.playbackState`.** The engine sets it from the same
`isPlaying` as the toggle (`syncPlaybackState`) on every change of the player's `rate` or
status, every whole-info rewrite and every `reset`. A device ignores it, but the Simulator needs
it. Without it, CarPlay's Simulator window reads the app as paused.

#### Once the queue has run out on iOS {/* #ios-queue-end */}

`AVQueuePlayer` then holds no item. Once the queue has played to its end, three rules hold
until a load or a move back into the queue (fe#752):

- **The engine sends no state after `ended`** (`TransportReports.playerState`), and the store
  [relies on that](offline.md#standing-at-a-partial-end). `AVQueuePlayer` still wants to play.
  It waits with no item, and reports that again at each speed change or play. The engine
  doesn't pass it on, and Now Playing and CarPlay show the book as not playing (`isPlaying`).
  A move back into the queue always sends a new state (`skip`).
- **The place is the last file's end** (`TransportReports.place`), or where that file stopped
  when its length is unknown. Now Playing and a CarPlay bookmark use it too. The empty player
  itself reads 0:00.
- **No state tells of a press or a pause.** The player has nothing to play or to pause. While
  the store holds that end (`holdPlayAtEnd`), the engine sends an event instead, and the store
  acts on it ([A download that ends early](offline.md#a-download-that-ends-early)):
  - A play or pause press sends `onPlayAtEnd` (`togglePlayback()`). Not yet confirmed on a
    device: whether iOS still sends the press to the app with the queue empty.
  - An interruption, such as a call or Siri, or unplugged headphones send `onRemotePause`
    (`pauseByPhone`).

A queue whose last file failed runs out too, but it hasn't played to its end. The engine never
sends `ended` for it, and the rules of the next section hold instead.

#### A file that fails on iOS {/* #ios-failed-file */}

**A file that fails stops the book there**, the last file included, as on Android and the web
(fe#753). The engine reports `loading`, and
[the watchdog](#the-stall--error-watchdog) then shows the error with Retry. The place is the
failed file's start, or the place a load or a skip into it asked for. When a damaged file fails
part-way, the place is where the sound had got to.

`AVQueuePlayer` doesn't stop by itself. It drops a failed item as it does a played one, and
plays the item behind it before the engine hears of the failure, so a whole file could go by
unheard. The engine prevents that:

- **One file ahead** (`feedQueue`). The player holds only the current file and the next one, which
  the engine adds once the current file is ready. `AVQueuePlayer` loads no further ahead
  anyway, so the hand-over stays gapless.
- **A failed preload is silent.** If a file fails while the one before it still plays, the
  engine reports nothing. It loads the file once more as the book reaches it (`goOn`, decided
  by `TransportReports.runOut`). If the file loads then, the book plays on. If it fails again,
  the book stops.
- **A damaged file** can fail part-way with the next file already waiting. The engine takes
  that next file back (`stopAtFailedFile`).

The lock screen shows the book as stopped at a failed file (`TransportReports.standsStill`),
even before the error shows, unless a damaged file is still playing. A failed item never plays
again, so one press on Play there or on a headset loads the file afresh and plays it, as Retry
does. A skip or a scrub there loads the book at its new place.

Known limit: a damaged MP3 can still be passed over. iOS mostly reports it as played to its end, so
the next file starts with no error
([frontend#760](https://github.com/KodeStar/audiosilo-frontend/issues/760)).

Known limit: with a damaged M4A, iOS reports the failure 10 to 12 s of audio before the
damage. The book stops about 3 s later, so some good audio before the damage isn't heard. Each
Retry plays a few seconds more, and near the damage it can move the place a few seconds into
silence ([frontend#757](https://github.com/KodeStar/audiosilo-frontend/issues/757)).

### Android: Media3 / ExoPlayer

Playback lives in a `MediaLibraryService` (`AudiosiloPlayerService`), so it survives
backgrounding. Android Auto browses the same service
([Native integrations](native-integrations.md#a-medialibraryservice)). The Expo
module talks to it through a `MediaController` on the main thread. The controller
connects with the `audiosilo.app` hint, so the service can tell the app's own
commands from every other controller's. That is how the service reports
[remote moves](native-integrations.md#who-moved-the-player). Media3 renders the
notification and lock-screen UI itself.

The module drops its `MediaController` when the service goes away (`onDisconnected`),
and the next `load` connects again first. A `reset` asked meanwhile waits for that load,
or the stopped book would stay loaded in the service. A `load` that can't connect, and a
move made with no controller, reject with `ERR_NO_CONTROLLER`. The store reads it as
refused and keeps the place.

**Chapters are clipped media items (Audible-parity lock screen).** When the JS side
passes chapter clips to `load`, each chapter becomes a `MediaItem` with a
`ClippingConfiguration` over its file's URL (`toClipItem`), titled with the
chapter. The system scrubber is therefore **chapter-relative**, and the standard
`COMMAND_SEEK_TO_{NEXT,PREVIOUS}_MEDIA_ITEM` buttons become **previous and next
chapter** with no extra code.

**A very long MP4-family file plays whole** (`ClipBudget` in `MediaItems.kt`).
Media3's `Mp4Extractor` keeps the file's whole sample table on the Java heap:
about 33 bytes per AAC frame, or about 120 MB for a 23.5 h m4b. Every clip is its
own extractor, and two are alive at each chapter boundary, since the next is
prepared while the current one plays. A long single-file m4b therefore ran out of
memory there.

A file whose two tables plus 64 MB don't fit `Runtime.maxMemory()` drops its clips
and plays as one whole-file item:

- For that file, the lock screen and notification have no chapter-relative
  scrubber and no previous or next chapter.
- The app's own chapters, the chapter list and the sleep timer's end of chapter are
  unchanged, since the JS side is file-based anyway.
- Other files keep their clips.
- A file of unknown duration counts as long as its clips reach (the last chapter's
  end).

The module's manifest sets `android:largeHeap="true"`. On the phones measured, that
puts the line at about 41 hours of audio in one file, against about 4 without it.
The heap varies by device. Known limit: two very long files that meet at a
boundary can still overflow, since the budget counts one file's extractors.

**Replacing a prepared queue releases the old extractors first.** Otherwise
Media3 can hold both books' extractors in memory while loading the new items.

- The app's `load` stops the prepared player and the 1 s progress loop before
  setting the new queue. The `replacing` flag suppresses the old queue's idle
  and position events. The loop restarts when the new queue plays or buffers
  with playback requested.
- Android Auto and media resumption can set the queue directly through Media3.
  For a nonempty replacement on a prepared engine, `AudiobookPlayer.replaceQueue`
  stops the engine, sets the items and prepares it again, even when setting the
  items throws. An idle engine takes its usual prepare path. When the service marks
  an identical car queue for reuse, the player keeps its place and its pause time
  for auto-rewind.

- **`TimelineMap` keeps the bridge contract file-based.** The JS store and iOS
  think in `(fileIndex, positionInFile)`; the Android engine plays clip items.
  - `TimelineMap.fileToItem` maps a file-relative position to `(clip index,
    clip-relative ms)`, and `itemToFile` maps back.
  - The map is built from each item's own extras (`fileIndex`, `startInFile`, the
    file's duration; `MediaItems.entryOf`). It is therefore right both for a queue
    the module loaded **and** for one the service loaded itself (the car).
  - `load`, `seekTo`, `skipToTrack`, the progress loop and `onMediaItemTransition`
    all translate through it. The reported positions and durations are
    indistinguishable from file mode, and the wire contract between JS and native
    stays file-based.
  - Each item's extras also carry the `BookRef`, from `load`'s `book` or the car's
    play spec. One shared `MediaItems.buildQueue` and `toClipItem` build the items.
- **The skip buttons are custom session commands** (`audiosilo.SEEK_BACK` and
  `audiosilo.SEEK_FORWARD`). They are granted in `MediaSession.Callback.onConnect`
  and run in `onCustomCommand` as `player.seekBack()` and `seekForward()`.
  - They are **not** the standard `COMMAND_SEEK_BACK/FORWARD`. Those map to the
    legacy `ACTION_REWIND` and `ACTION_FAST_FORWARD`, which the modern Android media
    UI silently ignores (`dumpsys media_session` showed `custom actions=[]` and no
    buttons).
  - They seek by the listener's skip lengths (`PlayerConfig`), across chapters and files
    ([Native skips cross chapters and files](#native-skips)).
  - Each wears the nearest of Media3's **predefined** `CommandButton` icons
    (`ICON_SKIP_BACK_5/10/15/30` and `ICON_SKIP_FORWARD_*`, available since Media3
    1.5.0). The app ships no drawable for them, and newer Android has no icon-less
    action to drop.
- **Registered with `setCustomLayout`, not `setMediaButtonPreferences`.** The
  slot-based preferences API capped the Media3 notification at 3 actions, because
  it drops the secondary slots (verified with `dumpsys notification`, `actions=3`).
  With `setCustomLayout`, the notification provider emits the standard `[prev,
  play/pause, next]` row automatically, from the player's available seek-to-previous
  and seek-to-next commands. It **also** emits the custom skip buttons: all 5
  actions alongside the draggable chapter scrubber, verified on a Pixel
  (`actions=5`).
- **`AudiobookPlayer` (a `ForwardingPlayer`)** wraps the ExoPlayer, so audiobook
  behavior applies wherever a command comes from: the lock screen, the
  notification, a headset or the JS bridge.
  - **Auto-rewind on resume** lives in its `play()`, which reads the live Settings
    value from `PlayerConfig`. It never leaves the current item.
  - **A pause by another controller** also sends `onRemotePause`. The module's
    `onState` can't tell it from the app's own pause, which reaches JS a moment late.
  - **A play by another controller at the end of a held queue** (`holdPlayAtEnd`)
    starts nothing and sends `onPlayAtEnd`. Media3 answers a play on an ended player
    with a seek to the start of its last item, then the play, so `AudiobookPlayer`
    drops both. Without the hold, that item would start over: the last chapter, or the
    last file in a queue without chapters. At the end of a partial download that the
    service started itself, the play starts nothing either, and the service
    [keeps it for JS](native-integrations.md#resumed-at-a-partial-end).
  - `prepare()` resets the pause baseline, so a fresh book never inherits the
    previous one's pause time.
  - **Previous and next are hidden only when there is a single media item**: a
    chapterless single-file book, where "previous" could only restart the book. A next or
    previous key still skips there ([below](#next-and-previous-track-keys)).
- **`SimpleCache` keeps clipped streaming gapless.** Chapter clips of a single-file
  m4b re-open the *same URL* at each boundary. A process-lifetime 64 MB LRU
  `SimpleCache` with a `CacheDataSource` means those re-opens hit bytes already
  downloaded and the parsed container header instead of the network, so there is
  no audible gap (verified on a device). Local `file://` sources bypass the cache.
- **Auth headers go only to the book's origin.** A `ResolvingDataSource` injects
  them at request time from `AuthHolder`, which holds one bearer token per book,
  set on every `load`. It adds them **only for a request to the origin of the
  loaded book's tracks**, never to another host that a media item or artwork URI
  names. The exported service also refuses playable items from any controller but
  the app's own (see
  [Native integrations](native-integrations.md#a-medialibraryservice)).
- The app logo is the notification small icon
  (`DefaultMediaNotificationProvider.setSmallIcon` with
  `res/drawable/ic_notification.xml`).
- **A tap on the notification opens the app.** The session activity
  (`setSessionActivity`) and the placeholder notification's content intent are a
  `PendingIntent` for the app's launcher activity (`openAppIntent`). It is
  `singleTask`, so the running app comes to the front rather than a second copy.
- `onTaskRemoved` records a "swiped away from recents" flag in shared prefs. On
  foreground, the JS layer reads it through `consumeTaskRemoved()` and resets to
  Home, matching iOS's cold-start behavior. iOS's `consumeTaskRemoved` always
  returns `false`; it exists only for bridge parity.

Android has **no deferred-seek problem**: Media3's
`setMediaItems(items, startIndex, startPositionMs)` honors the start position
natively.

**An MP3 with no seek header is held to the server's length** (`KnownDurations.kt`).
With no Xing, VBRI or MLLT header, Media3 1.9.0's `Mp3Extractor` guesses a constant
bitrate from the **first** frame, so a VBR file can read as a fraction of its length
(a 139 s file as 29.9 s).

- `KnownDurationMediaSourceFactory` notes each queue item's server length (its
  `KEY_FILE_DURATION` extra) by URI.
- `KnownDurationExtractorsFactory` wraps the MP3 extractor. When its
  constant-bitrate seek map disagrees with that length by more than 2 %
  (`Retimer.AGREES`), the map is stretched onto the server's length, and the sample
  times after a seek follow (`Retimer`). It reads nothing extra from the file.
  Seeks then land as close as the file's average bitrate allows, as in a browser.
- The 2 % band leaves alone a CBR file with a tag after its audio, which reads long
  by the tag's bytes.
- `FLAG_ENABLE_INDEX_SEEKING` is no fix. In 1.9.0 it replaces only a seeker that
  can't seek, and where it applies (a stream with no length) every seek reads from
  the last indexed frame on.

iOS measures these files correctly. The store's own guard
([An engine that runs off a short file](#an-engine-that-runs-off-a-short-file))
covers both platforms.

### Next and previous track keys {/* #next-and-previous-track-keys */}

`headphoneKeys` (`src/stores/settings.ts`, **Headphone next / previous** in Settings) says
what a next or previous track press does:

- `skip`, the default: a skip by the listener's skip lengths.
- `chapter`: a step to the next or previous chapter, or file in a book without chapters.

`configure` hands the choice to each engine at launch and whenever it changes. A press on
native is a [remote move](#native-bridge-servicenativets) either way. The player's
[seek lock](player-ui.md#the-seek-lock) never holds a press.

| Where the press comes from | iOS | Android |
|---|---|---|
| Headphones (wired or classic Bluetooth) and a keyboard | the choice | the choice |
| An LE Audio headset | the choice | the choice, told by the sender's package |
| A car on plain Bluetooth, its steering wheel included | the choice | the choice |
| CarPlay or Android Auto | chapter | chapter |
| The next and previous buttons the system draws | the choice | chapter |

**iOS.** `AudioEngine.trackKey` runs the pure rule `TrackKeys.skip` (`TrackKeys.swift`).
CarPlay's buttons and its wheel send the same command as headphones, so the engine tells
CarPlay by the audio route: an output of type `.carAudio` always steps by chapter. A car on
plain Bluetooth looks like headphones and follows the choice.

**Android** tells a key from a command:

- **A media key** comes to `LibraryCallback.onMediaButtonEvent`. While the choice is `skip` and
  a book is loaded, `TrackKeys.press` picks out the next and previous keys and
  `AudiobookPlayer.trackKey` skips on the first press down. The key's repeats and its release are
  consumed with it. This runs before Media3 sees the key, because Media3 drops a next key when the player has no next item.
  So a key also skips in the last chapter and in a book of one item. A key from the car's own
  controller (`isCarController`) is left to Media3, so it steps by chapter.
- **A transport command** (`seekToNext`, `seekToPrevious`) steps by chapter. The app, Android
  Auto and the buttons System UI draws send these.
- **The drawn buttons below Android 13** send keys. Media3 builds those intents with the
  session's URI in `intent.data`, which a headset's key does not have, so they still step by
  chapter.
- **A double tap on a headset's play/pause key** becomes a next command inside Media3, from the
  same controller as System UI's buttons. `playPauseKeyInProgress` marks the command as the
  headset's while that key's message runs, so it follows the choice.
- **A pause or play/pause key at the end of a held queue** (`holdPlayAtEnd`, or a partial
  download the service started) also needs handling in `onMediaButtonEvent`. The app takes a
  pause that Media3 would lose, and notes a play/pause key
  ([A headset's keys at that end](native-integrations.md#headset-keys-at-a-partial-end)).
- **An LE Audio headset** sends transport commands through Android's Bluetooth service.
  `TrackKeys.fromHeadphones` knows that service by its package (`com.android.bluetooth` or
  `com.google.android.bluetooth`), and `commandSkips` makes them follow the choice. This comes
  from reading AOSP and Media3. No LE Audio headset has been tried.

`PlayerConfig` persists the choice as `config.trackKeysSkip`, for a service started without JS
([Settings without JS](native-integrations.md#a-medialibraryservice)).

**Web.** The Media Session's `nexttrack` and `previoustrack` call `onTrackKey`, an optional
`PlaybackService` hook that only the web engine has. The store answers with `runTrackKey`
(`src/playback/track-keys.ts`), which reads the setting at the press and calls the app's own
`skipSeconds` or `stepSegment`.

Limits:

- **No next item on Android.** In the last chapter or a book of one item, Media3 drops the
  double tap and an LE Audio headset's next, whatever the choice. In a book of one item it drops
  an LE Audio headset's previous too, because `AudiobookPlayer.getAvailableCommands` removes
  both commands there.
- **The Cast notification** belongs to the Cast framework and ignores the choice.
- **The watch apps** have controls of their own and never read the setting.

### Native skips cross chapters and files {/* #native-skips */}

A skip from headphones, the lock screen, the notification or the car never passes through JS.
The engine works out the place itself: `SkipPlace.of` in `SkipPlace.kt` by queue item (a
chapter or a file), and `TransportReports.skipPlace` on iOS by file. Both follow one rule:

- **Back** goes on into the item before by whatever is left of the skip, and stops at the
  book's start.
- **Forward** goes on into the item after in the same way. From an earlier item it lands inside
  the last one, or at the last one's start when the skip would reach its end or its length is
  unknown. Only a skip made in the last item can end the book.
- **An item of unknown length is never skipped over.** Back stops at the start of the item after
  it. A press within 1 s of that start (`AT_START_MS`, `atStart`) goes to the start of the item
  of unknown length. Forward stays in it.

An item's length is the engine's own reading once it has opened the item, else the length from
the load. The engine makes one seek straight to the place, however many items the skip
crosses.
Quick presses add up, because each one counts from where the last one goes. On iOS that includes
a seek of the app's own that has not landed yet (`seekOut`).

The app's own skip (`skipPlace` in `book-queue.ts`) follows the same rule by file, with two
differences:

- **Lengths.** It uses only the server's. A file the server has no length for stays unknown to it
  even after the engine has opened the file, so a native skip can cross a file that the app's skip
  stops at.
- **The last file.** A skip from an earlier file can reach the book's end. If the last file's
  length is unknown, the skip goes into the file by whatever is left of it, not to its start.

## Building the queue: `book-queue.ts`

`buildBookQueue(api, libraryId, book, chapterData?, local?, virtualChapterInterval?, transcode?)`
turns a book and its `/chapters` response into a `BookQueue { tracks, offsets,
total, chapters, chapterClips, syntheticChapters }`.

**Track building rules (`bookFileSpecs`).** `bookFileSpecs` is the single source of
truth for a book's playable files. The download engine shares it, so download order
and play order are always the same. It takes the first of these that exists:

1. an explicit file list (`chapterData.files`, else `book.files`), sorted by `seq`;
2. else the **distinct `file_path`s referenced by the chapters**, in first-seen
   order, with durations estimated from the largest chapter `end` per file;
3. else the book's own `rel_path` as a single file.

:::danger[Stream the file, never the book]
A track URL must be a real audio *file* (a chapter's `file_path` or a
`BookFile.rel_path`), never a folder or book path. Streaming a folder path is what
produced the iOS MediaToolbox `-12864` failures. This is invariant
[#4 of the workspace golden rules](../architecture/invariants.md).
:::

When `local` is supplied (the book is downloaded), each file's track points at its
local URI instead of `api.streamUrl(...)`, and local tracks drop the auth headers.
On web, tracks carry no headers at all, since the token is in the URL. On native
they carry `api.authHeaders()`.

`playBook` decides `transcode`, on web only
([Web transcode negotiation](#web-transcode-negotiation-transcodets)). With it,
every non-local track's URL is `streamUrl(…, { transcode: true })` and the track is
flagged `transcoded: true`. The flag is present only when set, so a direct stream's
track is exactly what it always was. A local file is never transcoded.

Other queue math that lives here:

- **`buildBookQueue`** resolves each chapter's file by `file_path`, falling back
  to a valid `file_index`. It records the resolved path and index and adds the
  file's offset to the chapter's in-file start. The screens use the same sum
  (`chapterBookOffset`). Neither reads the server's `book_offset`, which comes
  back as 0 for every chapter on some books indexed on demand.
- **`buildChapterClips(specs, chapters)`** produces the native clip list. Android
  plays the clips as items; iOS uses them for its chapter lock screen.
  - Each chapter becomes one clip mapped to `(fileIndex, [startInFile,
    endInFile])`.
  - The clips run in file order. A stable sort by file keeps tied markers that
    arrive out of file order in the right place, and keeps the chapter order
    within each file.
  - The last chapter in each file clips "to end" (`endInFile = 0`), so an
    inaccurate final `end` can't cut off the file's tail.
  - It returns `[]` for **0 or 1 chapters**, and the engine then plays one item per
    file (plain file mode).
  - It returns `[]` if *any* chapter can't be mapped to a file, so a partial clip
    queue can never strand playback.

  Returning `[]` for single-file books is also the documented safety fallback if a
  future device regresses on gapless clips.
- **`synthesizeChapters`** overlays evenly spaced *virtual* chapters on a long,
  chapterless single-file book, so previous and next chapter and the
  chapter-relative seek bar have somewhere to go. The interval is a user setting,
  30 min by default. Synthetic chapters are computed **after** `chapterClips` and
  never fed to it, so native playback is unchanged. `BookQueue.syntheticChapters`
  flags them.
- **`locate(offsets, bookPosition, prefer?)`** and **`toBookPosition(offsets, index,
  positionInTrack)`** convert between the whole-book timeline and per-track
  coordinates.
- **Files that share an offset.** A file of unknown length contributes zero seconds
  to the next file's offset. Given only whole-book seconds, `locate` picks the
  first file at the latest offset reached. For a scrub or seek, `seekBook`
  passes the playing file as `prefer`. For a book with file offsets of 0, 60 and
  60 s, a scrub to 65 s stays in file three while file three plays, and a scrub to
  55 s lands in file one. A skip goes by play order instead (`skipPlace`). Every
  surface follows one rule for such files ([The tie rule](#the-tie-rule)).
- **Chapter names.** `chapterAt(chapters, bookPosition, playing?)` looks for the
  latest chapter start reached in the playing file. If none qualifies, it checks
  all files. At equal starts, `tiedMarkerWins` prefers the first file
  in play order. Within one file, a chapter with length takes precedence over a
  zero-length marker. Otherwise the first in chapter list order wins. A lone
  zero-length marker still names its chapter.
- **Chapter taps and saved places.** A chapter tap carries the file's path and the
  seconds into it, as can a saved place. `filePlaceIn` looks up the path in the
  queue that will play, which can have a different file order after a partial
  download. If the named file is missing, `locateBookPlace` uses the whole-book
  position. The companion's chapter list calls
  `seekBook(c.book_offset, { path: c.file_path, pos: c.start })`.
- **A file's length** as the player reads it is `fileDurationOf(queue, index,
  engine)`: the engine's, unless the server measured the file and the engine's is
  unknown or more than `FINISHED_TOLERANCE` (5 s) shorter, then the server's. The
  snapshot's `duration`, the seek clamp and the time left in the file use it.
  `shortOfFileEnd` and `endsShortOfBook` feed the engine fault check
  ([An engine that runs off a short file](#an-engine-that-runs-off-a-short-file)).
- **`chapterCountdowns`** starts the sleep sheet's list at the chapter found by
  `chapterAt` for the playing file. It scales the time until each end by the
  playback rate. The End of chapter tile and a shake use `nextChapterEnd`, which
  scans for the nearest qualifying end in whole-book seconds. Both functions
  calculate chapter ends with `chapterEndPosition`. `chapterCountdowns` itself keeps
  every end. Where files share an offset, the sheet's rows (`stopAfterRows`) and the
  tile's and a shake's target (`chapterTimerTarget`, through `nextChapterEnd`) keep
  only the ends `endsReachableFrom` allows ([The tie rule](#the-tie-rule)).

`total` is the largest of the book's reported duration, the summed file durations
and the furthest chapter end. Metadata with `duration: 0` then degrades instead of
breaking the seek bar.

### The tie rule {/* #the-tie-rule */}

A file the server holds at duration 0 (one it could not measure) shares its
whole-book start with the next file, and plays on past that start. Whole-book
seconds then no longer say which of two places comes first. Every surface settles
such a tie by one rule (fe#348). **A tie goes to the first equal offset, in
file order.** File order is the order the loaded queue plays its files in, the
server's natural order (`library.sortFileOrder`) unless a partial download plays
another. In a book with no shared offsets, whole-book seconds
order every place.

- **Order.** `placeBehind(offsets, place, mark)` says how far a file place is
  behind another. Within one file, or between files whose lengths are all known
  (`lengthsKnownBetween`), that is the difference in whole-book seconds. Across a
  file of unknown length, a later file is ahead and an earlier one behind, whatever
  their seconds. A place in no file of the queue compares by whole-book seconds.
- **Skips.** Across files of known length, `skipPlace` (behind `skipSeconds`) is the
  whole-book skip, held to the book's ends. It never skips over a file of unknown
  length. Forward, the place stays in that file. Back, it stops at the start of the
  file after it, and a press within 1 s of that start goes to the start of the file
  of unknown length. For files at offsets 0, 60 and 60 s, Back 30 from 10 s into file
  three stops at the start of file three, and a second press goes to the start of file
  two. The watches' `Timeline.skipPlace` has no such second step: it stays at the start
  of file three.
- **Steps.** Previous and Next order chapters by file, then by seconds into the file
  (`stepInFileOrder` in `transport.ts`). A chapter that maps to no file stands where
  a seek to its whole-book start lands (`locate`, preferring the playing file).
- **Ends.** `endsReachableFrom(offsets, trackIndex)` keeps only the chapter ends
  that whole-book seconds can place after the playing place. Each kept end belongs to
  a chapter with a length of its own, in the playing file or in a later file with
  every length up to it known. A book with no shared offsets keeps every end.
- **The book's end.** `bookEndReachable(queue, trackIndex)` says whether whole-book
  seconds can tell the book's end from a place in that file, whether or not files
  share an offset. Where they can't, the book ends when the engine says so
  ([A place at the end](end-of-book.md#a-place-at-the-end)).

Where the rule is applied:

| What | Phone and web | Apple Watch and Wear OS |
|---|---|---|
| The chapter at a place | `chapterAt`; Home's Now card by `tiedChapterIndexAt`; the book page by `rowAt` | `ChapterNav.index` |
| The playing chapter's highlight | the timeline and the companion's chapters panel by its position in the list (`selectCurrentChapterIndex`), so the book page and the player mark the same chapter of a tie | `ChapterNav.index` |
| Previous and Next | `stepSegment`; the Chapters tab of a book that is not loaded by `stepJump` from the saved file place | `ChapterNav.step` |
| Skips | `skipSeconds` by `skipPlace` | `Timeline.skipPlace` |
| The resume floor | compared by `placeBehind` ([Resume protection](#resume-protection)) | (the watches keep no floor) |
| `moved_back` | `movesBack`, by `placeBehind` | `SpanRecorder.move` with `behind` (`Timeline.placeBehind`) |
| Play running on past a file of unknown length | `playsOnBehind` ([Listening spans](#listening-spans-sync-v2)) | `Timeline.playsOnBehind`, `SpanRecorder.playsOn` ([Apple Watch](apple-watch.md#playing-and-syncing)) |
| A chapter's length on screen | the chapter scrubber (a chapter of no length shows 1 s, a known limit) | `NowPlayingTimes.of` with `offsets` ([Apple Watch](apple-watch.md#playing-and-syncing)) |
| Sleep timer End of chapter | `endsReachableFrom`, `bookEndReachable` ([An end it can reach](sleep-timer.md#an-end-it-can-reach)) | `SleepTimer.arm` over the timeline and the playing file, `Timeline.endsReachable`, `Timeline.bookEndReachable` ([Apple Watch](apple-watch.md#playing-and-syncing)) |
| A saved place read as the book's end | `queueEndsBook`, which asks `bookEndReachable` ([A place at the end](end-of-book.md#a-place-at-the-end)) | `Timeline.atEnd`, which asks `Timeline.bookEndReachable` (`Resume.plan`, [Apple Watch](apple-watch.md#the-books-end)). A place with no file goes by whole-book seconds, except where the book goes on past them |

**The shared vectors.** `watch-core/Tests/WatchCoreTests/Fixtures/timeline-ties.json`
is the rule's single list of cases. The phone's `book-queue.test.ts`, watch-core's
`TimelineTests` (XCTest) and wear-core's `TimelineTest` (JUnit) all read it. Each case
names a place and the file and chapter it selects. Some cases add `steps` (where
Previous and Next land, a chapter with no file as marker file -1) or `skips`. The
watches also read the `playsOn` cases. The phone's `playsOnBehind` is private to
`store.ts` and has its own tests. The `sleep` cases say where End of chapter stops when
armed at a file place (null for the 15-minute duration): `sleep-timer.test.ts` and both
watches run them. The `resume` cases say whether a saved place is the book's end, so
the watches start the book again (`Timeline.atEnd`) and the phone saves it as finished
(`queueEndsBook`). `book-queue.test.ts` runs the cases with a file place, and also checks
that `filePlaceIn` maps a place the watches resume at to that same file place. A new
case goes in this file, so every test that reads its kind of case runs it.

## The player store (`store.ts`)

`usePlayer` (Zustand) is the only consumer of the engine. Its snapshot is
per-track, and the selectors map it to the whole-book timeline:

- `selectBookPosition` is `toBookPosition(queue.offsets, snapshot.trackIndex,
  snapshot.position)`.
- `selectCurrentChapter` passes that position and the playing file's path to
  `chapterAt`. The full player's seek bar is **chapter-relative**.

The actions are `playBook`, `toggle`, `pause`, `retry`, `seekBook`, `seekInTrack`,
`goToTrack`, `skipSeconds`, `setRate` and `stop`. `seekInTrack` and `goToTrack`
exist for books whose file durations are unknown, which have no reliable whole-book
timeline. Speed is clamped to 0.5–2×.

**More store behaviours.** Each of these has its own regression tests.

- `playBook` decides the [web transcode flag](#web-transcode-negotiation-transcodets).
- `playBook` takes a **`startSpeed`**. Without one, a book plays at its saved speed,
  else at the default. That holds **also when it starts at an explicit place**: a
  chapter tap, a bookmark, Previously on. There the resume lookup that normally
  supplies the speed is skipped, so `knownProgress` reads the cached progress and the
  local mirror. Otherwise the default would be saved over the book's own speed.
- `playBook` takes **`goesOn`** for every start that
  [plays on past a partial download](offline.md#a-download-that-ends-early). The listener
  didn't choose that place, so another device's further place still counts.
  - The start is a `resume`, or a `jump` past a file of unknown length. It acknowledges no
    other device's row and never marks the book unfinished.
  - The download's end, where the book stood, is not saved again. A new save would carry the
    current time, so it would look newer than a place another device has left since.
  - Nothing saves its place until the first `playing` or the listener's own move
    (`quietAdopted`), so a play only paused or failed before that writes nothing. That
    `playing` runs the
    [pick-up check](#picking-up-another-devices-place-place-reconcilets).
- **A start acknowledges a server row only when its queue can land on the place asked
  for.** Asked for a place past its end, a partial queue lands at its end. Asked for a file
  index past its last file, it lands at the start of that last file. Such a start, chosen or
  resumed, acknowledges nothing, and
  [the replay guard](state-and-data.md#the-replay-guard) covers its saves.
- **`loadingBook`** is the `contentKey` of a book `playBook` just swapped in whose
  engine load hasn't landed.
  - Until the load lands, the snapshot still holds the **previous** book's place.
    Mapping that through the new queue would place the listener somewhere they have
    never been.
  - The spoiler gates wait it out through `selectPlacedBookKey`
    (`use-listening-position.ts`). Without it, switching books could reveal the new
    book's characters by the old book's position.
  - `adoptLoaded` also sets it while it reloads the engine in the adopted queue's
    order. Until then a tick still counts in the engine's old order
    ([The engine's file order](native-integrations.md#the-engines-file-order)).
  - A download that lands meanwhile is not swapped in until the load is over
    (`swapDue`), so the swap starts from the new book's place
    ([What happens during the switch](offline.md#what-happens-during-the-switch)).
    Android's load can keep `playWhenReady`, so a paused book's reload can start
    playing by itself. `reloadAdopted` pauses it before it releases the waiting
    download, unless the listener pressed Play during the reload. A pause refused
    after the load landed is logged, and the book keeps its due swap.
- **`startEngine`** is the play step of `playBook`, `toggle` and `retry`.
  - It treats `AutoplayBlockedError`, a browser refusing `play()` without a user
    gesture (a cold `/player` deep link), as a pause. It clears the play intent so
    the watchdog can't turn it into `error`, and settles on `paused`.
  - Every other failure rejects as a **`PlaybackStartError`** that says why
    (`startFailure`) and carries the book's `connectionId`. The reason is
    `offline` when the loaded book streams from a server known to be unreachable
    (`isReachable`; never for a downloaded book). Otherwise it is the engine's own
    reason (the web engine's `audio`), else `unknown`.
  - `playBook` rejects with it, and every caller of a start shows a toast through
    `playFailedToast` (`src/components/player/play-failed.ts`). The title is the
    caller's, by default `library.bookActions.playFailed`. The description is the
    reason: `player.startFailed.offline` naming the server, or
    `player.startFailed.audio`. `unknown` gets no description.
  - `toggle` and `retry` log this failure instead of rejecting
    (`startLoadedEngine`), because the error state already shows Retry and its
    error line. They can still reject when the engine refuses the `load` that
    reloads the book, for example with `ERR_NO_CONTROLLER` on Android. `retry`
    shows the error state first, at once. A press that has nothing to add calls
    them through `quietly` (`src/lib/quietly.ts`), which leaves no unhandled
    rejection.
- On the web the store registers **`onRemoteSeek(handler)`** on the engine, and the OS
  media controls' seeks call the handler with `(seconds, relative)`. A place in the
  playing file goes through `seekInTrack`. With `relative` set, the store runs
  `skipSeconds`, as the app's own skip buttons do, so a skip near a file's edge can
  land [in the file before or after it](#the-tie-rule). Both lower the resume floor
  and save like any other seek.
- On native it registers **`onRemoteMove`**. The store calls `userMoved` with
  the reported position in whole-book seconds. `lowerFloorTo`
  lowers the resume floor to it, and `localMoves` counts it, so a
  [place reconcile](#picking-up-another-devices-place-place-reconcilets) in flight
  stands back. The store ends the [listening span](#listening-spans-sync-v2) at
  the last place the engine reported before the move, read before the
  destination reaches the snapshot, and saves the destination a microtask later,
  once its snapshot contains the new place. It records the place the move left
  (`noteMoveLeft`), so a report from before the move that arrives after it is kept
  out ([A report from before a move](#a-report-from-before-a-move)).
  The store ignores a move while `loadingBook` is set. During a native download
  swap, the move's load number says which queue it is on
  ([While the track index moves](offline.md#while-the-track-index-moves)).
- **`onLanded`** (native) persists a microtask later: the save made as playing
  stopped had the place before a held jump.
- **`onRateChange`** sets `rate` and persists. The rate is clamped, and only an
  out-of-range speed goes back to the engine.
- **`onSilenceSaved`** feeds
  [time saved](audio-effects.md#time-saved-srcplaybacktime-savedts), which is also
  flushed when playback halts.
- Every `load` and `swapTo` passes the book (`bookRefOf(nowPlaying)`).
- **`adoptLoaded(book, reread)`** (Android) handles
  [adopting a book the service loaded](native-integrations.md#adopting-a-book-the-service-loaded).
- `clampRate` lives in `rate.ts`, shared with the time-left helpers.
- `maybeAutoDownloadCurrent` asks `download()` with the `'auto'` origin
  ([The end of a book](end-of-book.md#auto-download-on-play)).

`usePlayer(selector)`, the hook, does not redraw for a progress tick while the app
is in the background. `getState()` and `subscribe()` stay live
([Off screen, a tick is not redrawn](state-and-data.md#off-screen-a-tick-is-not-redrawn)).

Everything else around playback sits **outside** the store and reads it through
selectors and `usePlayer.subscribe`:
[what plays next](end-of-book.md#what-plays-next-up-next-resolverts),
[jump undo](player-ui.md#undo-a-jump-jump-undots),
[drift-offs](sleep-timer.md#fell-asleep-drift-controllerts) and
[time left](player-ui.md#time-left-time-leftts).

One important gate lives in the *screens*, not the store. **Playback starts only
after the chapters and files query has settled**, because the player screen waits
for `useChapters`. Starting early made multi-file books stream the folder path and
lose chapter info.

### The last press wins (`latest-press.ts`) {/* #last-press-wins */}

A start reads the book's item, chapters and saved place before it loads anything. The
loaded book plays on and is saved until then. Meanwhile the listener can press something
else, in the app, in the car, on a headset or on the lock screen. So `startBookInPlace`,
the player route and `playBook` note when the start was pressed (`startPressed`), and
check after their reads what was pressed since:

- **A play of the loaded book, or another start** (`overtaken`): the start ends. It loads
  nothing, moves no place and shows no error.
- **A pause** (`pausedAfter`): the start's book loads paused. An episode its server still
  has to fetch isn't fetched.

**What counts.** Only what the listener asked for:

- A play of the loaded book counts even when it already plays, such as a chapter row's
  Play or [a tap in the car](native-integrations.md#what-the-controller-answers).
- The sleep timer running out counts as a pause. So does another app taking Android's
  audio for good, which looks the same as a headset's pause.
- A play nobody pressed doesn't count. Examples are Android's audio focus coming back, the
  sleep timer resuming the book, a Cast session taking the book over, and iOS resuming by
  itself after a call or Siri (`onState.resumed`, `reportedByItself`).
- Otherwise iOS and a Cast receiver report that they play or stopped, not who asked. Either
  counts when the store didn't ask for it, except a play after a pause the engine reported
  since the start, because it can be a call ending.

**Adding a caller:**

- If it reads something before it calls `startBookInPlace`, take the press first and pass
  it as `StartHow.press`. A start that was overtaken resolves `false`, so ask `overtaken`
  before you report a failure.
- If the player starts the book by itself, pass `noPress()`. That start ends no other, and
  a press after it ends it. The next book after an end and a move to
  [another address](connect-and-addresses.md#the-runner-srcapiaddress-runnerts) also stand
  back while a start of the listener's is on its way (`startUnderWay`).
- If the player waits or looks something up before it starts a book by itself, take
  `noPress()` as that begins. The next book after an end does. Any start, play or pause
  since the credits' countdown or the lookup of the next book began means that nothing
  starts, and so does another book loaded since
  ([`mayPlayOn`](end-of-book.md#moving-on-end-of-bookts)).
- `toggle` and `retry` count as a play only without `askedAt`. If you pass it for a
  listener's press, call `playPressed` yourself.
- If something outside the start waits for it, pass a callback to `onOvertaken(press, tell)`.
  It runs as soon as a later press ends the start, even while the start's reads go on. The
  car uses it to
  [end the service's wait](native-integrations.md#what-the-controller-answers). The player
  route uses it to become the loaded book's player.

**Changing `playBook`:**

- Another start's own reads can still fail, so inside `playBook` it wins only once it gets
  there too (`playerTakenAfter`).
- As it begins, `playBook` only claims the player (`claimPlayer`, which sets
  `claimedStart`). The loaded book keeps its engine queue, its save loop, its listening
  span and its own `lastPlayRequest`. A start that ends before its load therefore has
  nothing to put back.
- Call `leaveLoaded` in the turn that swaps `nowPlaying`, with no `await` between the two,
  and before you set anything of the new book. Otherwise the old book's last save would carry
  the new book's values. `leaveLoaded` saves the place where the sound stops, then calls
  `switchBook`, which ends the span, stops the save loop and clears the rest.
- A start whose saved place can't be read also takes the loaded book down, and shows its
  own book in error. The store then empties the engine, and ignores its reports until that
  is done (`emptiedFor`).
- A start whose book is marked finished while it reads (`callOff`) takes the loaded book down
  too, empties the engine and leaves nothing loaded.
- A `stop` while a start is still reading unloads the loaded book. The start goes on.

#### Known limits {/* #last-press-known-limits */}

- On iOS, a Pause and then a Play on the lock screen or a headset while a start is still
  reading look like a call that began and ended. The start goes on, and its book plays once
  it has loaded. A Pause and then a Play on a Cast receiver's own controls do the same,
  whichever device casts.
- On Android, while a book the car asked for loads, a headset's Play can't undo a headset's
  Pause, so the book loads paused. The service plays each such book as its load lands, and
  the store can't tell that play from a press.

The smaller ones are listed in
[frontend#747](https://github.com/KodeStar/audiosilo-frontend/issues/747).

#### A start the player route makes

A tap on a phone opens the player route, and so does a link. The route reads the book
itself, so its start is a `RouteStart` (`start-book.ts`), on its way from the press. A tap
records it with `rememberRouteStart`, and the route takes it once it is on screen
(`takeRouteStart`). A link or a Retry makes one with `routeStartPressed`.

The end credits, the next book and an address move wait until a start is over
(`startUnderWay`), whether the route or `startBookInPlace` makes it. The route must call its
start's `end` on every way out, whether or not the book started. Two limits end the wait for
a start that nothing else ends, [also with the screen off](#limits-with-the-screen-off):

- **`ROUTE_START_WAIT_MS` (10 s)** for a tap that no route took, and for a route waiting for
  its server's capability flags.
- **`READ_WAIT_MS` (35 s)** for the route or `startBookInPlace` to read the book, then as long
  again for the store to read its place.

A limit only ends the wait. A book read later still starts, unless something else was started
or played since.

### The stall-to-error watchdog {/* #the-stall--error-watchdog */}

This is the part of the store that has broken most often. Its design rules, in
order of importance:

1. **It is armed by the play or retry *action*, not by interpreting engine
   events.** `beginPlaybackAttempt()` is called from `playBook`, `retry`, the play
   half of `toggle` (not at the end of a download that ends early, `atPartialEnd`, see
   [A download that ends early](offline.md#a-download-that-ends-early)), and a playing
   adoption's reload (`reloadAdopted`). It sets two
   module-level flags, `wantsPlayback` (we intend to be playing) and
   `startingPlayback` (an attempt is in flight), and starts a `STALL_GRACE_MS` (3 s)
   [`engineTimeout`](#limits-with-the-screen-off). When the timer fires, the only test is *"are we `playing`?"*, so no
   transient state the bridge left behind can stop it from firing. If not playing,
   the store synthesizes `state: 'error'`, clears the intent, and persists progress.
2. **While `startingPlayback` is set, every incoming state except `playing` and
   `error` collapses to `loading`.** On a resume or retry, `service.native.ts`
   re-emits its merged snapshot for every event, and iOS delivers
   `timeControlStatus` and status KVO asynchronously. The store sees a jumble of
   `ready`, frozen `onProgress` ticks carrying `loading`, and a spurious `paused`.
   (That `paused` is an async `.paused` from the queue rebuild that escapes the
   native `rebuilding` guard.) Interpreting those individually failed in three
   separate ways:
   - an error that flashed, then reverted;
   - a dead `ready` play button;
   - a spinner whose watchdog never armed, because the spurious `paused` cleared
     the intent.

   Collapsing to `loading` shows a spinner and lets the action-armed watchdog
   guarantee resolution. The store's `pause` clears the start window, so its
   `paused` reads as `paused`. It also pauses the engine when a play was asked of it and not
   reported yet, even if the book still shows paused. On the web a Media Session Pause
   (`onPauseAsked`) cancels a pending Media Session Play, before the engine starts. It also ends a
   [play-on past a partial download](offline.md#a-download-that-ends-early) that is still
   asking its server. It cancels no other start.
3. **A surfaced `error` is held against everything except `playing`.** After the
   watchdog, or a real web or Android engine error, lands, the engine keeps
   re-reporting around the dead stream. iOS sends frozen `loading` ticks. Android
   sends `onPlayerError`, then `STATE_IDLE` as `idle`, plus progress ticks.
   `subscribe` drops **every** incoming state except `playing` while the previous
   state is `error` and no retry is in flight. The rule is suppress-all-but-`playing`,
   deliberately **not an allow-list**. Enumerating the noisy states (`loading`,
   `ready`, `idle`, `paused`, …) broke repeatedly, as in the Android loop of an
   error flash, then a spinner. A retry releases the hold (`wantsPlayback` flips
   true), and so does a genuine `playing`.
4. **The engines never decide `error` on iOS.** iOS reports every failure shape as
   sustained `loading`: a `.failed` item, a failure to play to the end, a buffer
   stall. The web and Android engines may emit a real `error` directly, with the
   watchdog as the backstop for a buffer that never resolves. Recovery is
   `retry()`, which *reloads* the queue at the known-good position, since an
   `AVPlayerItem` that failed never plays again. Before it reloads a local file it
   checks the file is still there (`fileExists`, an unreadable store counting as
   present), and reloads the book's streams when the file or its download entry is
   gone. With no signed-in connection to the book's server it stops instead.
5. **One more normalization.** An engine `loading` that arrives when we do **not**
   intend to play is read as `paused`. No attempt is in flight then, so no watchdog
   is armed. iOS reports a failed item as `loading` even while the user has the
   book paused, and leaving it would strand an endless spinner with no retry
   button.

Keep all of this in shared JS; do not re-add a per-engine native timer.

```mermaid
stateDiagram-v2
    idle --> connecting: playBook / retry / toggle-play - beginPlaybackAttempt() arms 3s watchdog
    connecting --> playing: engine reports 'playing' (watchdog cancelled, save loop starts)
    connecting --> error: watchdog fires - still not 'playing' after 3s
    playing --> connecting: mid-playback stall ('loading' while wantsPlayback re-arms)
    playing --> paused: user / lock-screen pause (arrives after 'playing')
    playing --> ended: last track finishes
    error --> connecting: retry() reloads queue at max(resumeFloor, position)
    paused --> connecting: toggle-play (new attempt)
    note right of connecting
        while startingPlayback every state
        except playing/error renders as
        'loading' (spinner)
    end note
    note right of error
        held against every re-report
        except a genuine 'playing'
    end note
```

In the diagram, `connecting` is the store's `startingPlayback` window. The snapshot
the UI sees during it is `loading`.

**A press while a start loads.** From its play attempt until it plays, the load of a
`playBook` start is on its way (`startOnItsWay`). For a press before that, see [The last
press wins](#last-press-wins). The engine still holds the book that load replaces, and a
Cast receiver plays it until the queue lands. A pause sent to the engine then would be
played over once the load lands, so `toggle` hands the press to that start
(`pressDuringStart`):

- A press turns the start's play off. `showStartPaused` shows the book paused at once
  and sets `pausedAt`, so a play after a long pause is a
  [pick-up](#picking-up-another-devices-place-place-reconcilets). The start pauses the
  book as its load lands and never calls `startEngine`. The phone's engine is paused at
  once. A Cast receiver is left alone: the queue, sent paused, stops the media it
  replaces.
- The next press turns it on again. The spinner and the stall watchdog come back, and
  the start plays the book once it is loaded.
- A press turns the play on whenever the start would not play. That includes a start
  whose attempt ended meanwhile (a Cast hand-back, another tab's play, the stall
  watchdog), so a Play press there never pauses.
- While the play is off, `onReport` reads every engine report except `error` as
  `paused` until the load lands. The receiver's `playing` of the media the queue
  replaces never reads as the new book playing.
- A start turned off still ends as one that played, with the book paused. It flushes
  the progress queue (`flushQueue`) and asks for the
  [auto-download](end-of-book.md#auto-download-on-play).
- The store's `pause`, which the sleep timer calls, turns the start's play off too, so
  the book loads paused, and a press after it turns the play on again. Unlike a press,
  it also pauses the engine at once (`pauseOwnBook`), a Cast receiver included, so the
  book the load replaces stops there too.
- On Android, a Pause on the lock screen or a headset (`onRemotePause`) calls the store's
  `pause` while a start loads. It does the same while the engine has reported nothing yet of
  a play the store asked for, because the pause can reach the engine before that play.
- On Android, a Play on the lock screen or a headset while a start loads turns the start's
  play on again (`playAskedFromOutside`), except for a start made from the car
  ([Known limits](#last-press-known-limits)).

Only the latest start of the book the store holds takes the press (`pressableStart`),
and none does once a `stop` or a sign-out took the book. A start of the same book made
while another loads takes the press once it reaches its play attempt
(`attemptedStart`). While it still looks up its place, no start takes the press.
`toggle` pauses as usual, and the earlier start, its play still on, plays the book as
its load lands. Once the later start reached its play attempt, the earlier start never
plays the engine, even after the later one ended. The earlier start still flushes the
progress queue and asks for the auto-download.

A press on the spinner calls the start off, so every play button is named Pause while its
book is on its way to playing (`selectIsTransportLive`).

A pause by the listener or the sleep timer while a Retry's load is on its way stands. Once
loaded, the book stays paused unless a play was pressed after that pause
(`pausedAttempt`).

**Playing on through a stall.** When the listener presses Play on a chapter or bookmark
in a loaded book, `playOn` asks for the move once. If a pause or the sleep timer's end
came since the press (`playOnDue`), or another book was loaded since, `playOn` does
nothing more when the seek request returns. Otherwise, if the book is paused or stopped
then, `toggle(askedAt)` resumes it with the original press time. If the transport is
still live, `playOnThroughStall` gives the move up to 30 s from the moment the seek
call returns (`SEEK_PLAY_ON_MS`; on the web that is the moment it was asked). The
watchdog can still show Retry after 3 s, but it leaves the engine waiting for that
audio, and the next `playing` clears the error (rule 3). A new play attempt replaces
the request. A pause, a new choice of place, the sleep timer's end or the 30 s limit
stops an engine still waiting in error, and another tab taking over pauses it.

### Resume protection

The player enforces "never restart an in-progress book from 0" twice: once on the
way in and once on the way out.

**On the way in.** `loadInitialProgress` (`progress-sync.ts`) returns a
discriminated `ResumeLookup`. `resumeLookupOf` reconciles three sources by
`updated_at`, and the newest wins. The sources are the server's row, a **durable
local mirror** and the offline replay queue. All three are compared on this
device's clock. A server timestamp (the live row, or a mirror record marked
`server_clock`) is moved back by the connection's known skew (`knownSkew`, the
outbox's `clockSkewMs`, [stored per connection](offline.md#the-three-storage-documents)).
A sync answer measures that skew. Until one has this launch, a place read
(`readServerPlace`) reads the server's clock from its answer's `Date` header
(`noteAnswerClock`), so a phone or browser whose clock is off still picks the
newer place:

- The header's reading (`headerSkewOf`) is the middle of its second against the middle
  of the round trip. It replaces the known skew (the stored one, else 0) only when the
  two differ by more than half a second plus half the round trip plus 1 s. A trip over
  10 s says nothing.
- The resume lookup waits for a reading still being weighed (`knownSkew`), so the place
  read with it is compared on the clock it measured.
- Only a successful answer counts, read once its body parses as the server's. A
  proxy's sign-in page or a captive portal carries another host's clock.
- A cross-origin web page cannot read `Date` (the server does not expose it to CORS),
  so this works on the same-origin `/web` player and in the apps, not in a player on
  another origin. The watches do not read it.
- A server of the `PUT` path does not use the header (`rowsOnServerClock`, the
  outbox's `usesListeningSync`). Its rows carry each device's own `updated_at`, so
  they are read with no skew.
- A header beyond the slack replaces a stored skew too, so a proxy whose clock
  disagrees with the server's can skew the read until the next sync answer
  (server#721).

A tie prefers the server's row, then the mirror. A downloaded book's read of the
server's place has its own timing ([Starting a downloaded book](state-and-data.md#starting-a-downloaded-book)).

With nothing pending for the book (no queued save, no events waiting), a finished
server row beats a newer unfinished mirror record when its `finished_at` is newer
on that clock or its version is above the device's `ack_version`. The book then
starts again. Whether the resume plays from the saved file place is
[Resume by file](offline.md#what-the-listener-sees). The result is one of:

- `progress`: a saved position exists somewhere. `playBook` resumes from it and
  restores the saved playback speed. The exception is a finished book, which
  starts again at 0 (`resumeStart`).
  - That rule lives in `src/playback/book-source.ts`, with `bookSourceOf` and
    `localFromManifest`. `playBook`, `startBookInPlace`, `adoptLoaded` and the car
    share the module.
  - `bookSourceOf` gives a book's item, chapters and local files: the download's
    copy, else through the query cache.
- `empty`: the server answered (HTTP 200) and there is no record anywhere. This is
  a genuinely new book, so it starts at 0.
- `failed`: the server was unreachable **and** there is no local record.
  - For a *streaming* book, `playBook` fails safe. Instead of playing, it sets
    `state: 'error'` and records `resumeLookupFailed`, so `retry()` re-runs the
    lookup rather than reloading at a stale 0. Starting at 0 here would restart the
    book, and a later save could overwrite the real position. See
    [A place that could not be read](#a-place-that-could-not-be-read).
  - For a *downloaded* book, `failed` means offline-first and never started, so 0
    is correct.

A lookup whose place was never checked against the server is marked `unchecked`
([The replay guard](state-and-data.md#the-replay-guard) lists which ones). On the
`PUT` path, that session's saves carry the replay guard until one of them is `PUT`.

The mirror (`writeMirror`, key `audiosilo.progressMirror`) is written:

- on **every save**;
- **every 15 s while a book plays**, whatever the save's pace
  ([The periodic save's pace](#the-periodic-saves-pace));
- on **every successful server read**.

It keeps the newest record by `updated_at`. Unlike the replay queue, it is **never
pruned on sync**. It exists so a flaky resume fetch can't lose the position, after
a beta report of a book that "restarted from the beginning".

**On the way out: the `resumeFloor` save guard (`store.ts`).** The floor starts at
the resume position and advances as the player saves progress. The store keeps
both the whole-book seconds and the track that set the floor.
`persist` refuses to save a position more than `SLIP_TOLERANCE` (60 s) *below* that
floor, measured in play order (`floorGap`, by `placeBehind`, see
[The tie rule](#the-tie-rule)). In a book whose files share an offset, a save in a
later file is ahead of a floor in an earlier one, whatever its seconds, and a slip
back into an earlier file is behind it. A book with no shared offsets compares
whole-book seconds.

- A deliberate seek or jump can lower the floor through `lowerFloorTo`, including
  a native `onRemoteMove`.
- Raised into a later file that shares an offset, the floor takes that file's start,
  since a report naming the new file can carry the old one's seconds until its first
  tick.
- A download hot-swap first moves the floor into the playing file when play ran on
  past a file of unknown length, then maps it onto the download's queue.
- The server is last-write-wins. Without the guard, a restart at 0 that slipped
  through with a fresh timestamp would overwrite real progress for good. The guard
  makes that write impossible.
- When Retry needs the floor, `reloadPlace` uses the file that set it. This keeps
  a low engine reading from restarting a different file at the same book second.

### A place that could not be read

A streaming book whose lookup `failed` is loaded with nothing in the engine and its
snapshot at 0. `NowPlaying.unreadPlace` holds the last place this device knew of, from the
cached progress row or the progress list. It is `null` when there is none, or when the book
was finished.

- **Screens show that place.** `atShownPlace` (`shown-place.ts`) puts it over the snapshot.
  A component that shows the live place or chapter reads it through `useShownPlayer`, never
  `usePlayer`. A bookmark or note, a chapter sleep timer, the text the reader follows, and
  the iOS widget and Live Activity use it too.
- **It is never saved, and Retry never loads it.** Another device may have listened further
  since. Retry looks the place up again.
- **Skip, Previous and Next do nothing** (`placeUnread`). They would count from an old place
  and save the result. That includes the keyboard, headphones and the browser's media
  controls. The skip and chapter buttons are disabled (`usePlaceUnread`).
- **A finished download is [not swapped in](offline.md#what-happens-during-the-switch).**
  Retry plays it.

This lasts until Retry has read the place, or the listener chooses one: a chapter, a point
on the seek bar or a bookmark. `placeShown` then removes `unreadPlace`.

After a choice, Retry still runs the lookup, which finds the chosen place as this device's
newest record. The start of the book is the exception. `persist` saves no 0:00, so the lookup
would find an older place. For that choice Retry passes the chosen file to `playBook` as
`startTrack` instead, and `playBook` loads that file from its start with no lookup.

### An engine that runs off a short file

An engine can measure a file far short: Media3 can read a VBR MP3 with no seek
header at a fifth of its length (see [Android](#android-media3--exoplayer)).
Unguarded, a resume past that guess would run into the next file, and a Retry would
seek past the engine's end, get `ended` and finish the book. The store therefore never reads an engine's
move as the listener's place until the engine has played from where the store put
it.

- **Every move the store asks for** (a load, a seek, a track jump, another tab's
  place) goes through `askEngineTo`, which records it as `askedPlace`. The download
  hot-swap keeps the place and is not an ask.
- **The ask stands** until the engine has played on `PLAYED_ON` (3 s) from it in
  its file, has moved on into a later file from within `FINISHED_TOLERANCE` of the
  asked file's end, or the listener moved (`onRemoteMove`). An ask the engine
  refused lapses (`withdrawAsk`), and so does one whose engine has since moved 3 s
  in another file.
- **While it stands, `engineFault` turns two reports into an `error`** at the asked
  place. One is a later file while the listener wants playback. That counts only
  when the ask was inside its file (past 0 and more than the tolerance short of its
  server length, `shortOfFileEnd`) and the engine had not yet reported that file
  `PLAYING_PAST` (0.5 s) beyond the ask. The other is an `ended` short of the book's end
  (`endsShortOfBook`). Neither is a report still in the file the store last
  showed, or in the file of an ask this one replaced, since those are from before
  the move landed. An `ended` the store already showed is no new end either.
- On native, a suspected run into a later file has a fixed 600 ms wait
  (`FAULT_HOLD_MS`). The timer checks the latest report. A remote move ends
  the ask before its destination reaches the store.
- **A faulted book** (`faultedBook`) drops its engine's reports, and a play the
  engine starts by itself (the lock screen) is paused again. A press on play
  reloads it as Retry does. A seek or a track jump puts the engine in the target's
  file by index (`skipToTrack`). The fault outlives a source swap's new
  `NowPlaying` (`commitSourceSwap`), onto a download or off a removed one.

Once the engine has played on from the ask, its moves and its end are the book's: a server length
can overestimate the audio (ffprobe's bitrate estimate for a header-less VBR file, which a
server from 2.7.0 counts instead, except where the count gives up or runs out of time),
and a listener who played to the real end has finished.

### Picking up another device's place (`place-reconcile.ts`)

A book this device holds loaded resumes from its engine's place on every play,
without asking the server. A place another device saved meanwhile would therefore
be skipped, then overwritten, since the server is last-write-wins.

`startPlaceReconcile`, started from the root layout and the car's stack, asks the
server for the loaded book's progress whenever the book is picked up again:

- when the app comes to the foreground, or the book's server comes back, while the
  book is loaded and settled;
- when the book plays again after `LONG_PAUSE_MS` (60 s) of pause from any source.
  The store's `onPickedUpAgain` reports it before that play's first save. A play
  reported while a load holds the store (`loadingBook`) is told once that hold is
  released (`pickUpDue`).

**A Play press in the app waits for the check.** In the foreground, `toggle()`
tells the check before the engine starts and waits for it up to `PICK_UP_WAIT_MS`
(1.5 s, `pickUpBeforePlay`), so a move lands before any of the old place sounds.
The snapshot shows `loading` meanwhile, so the Play control shows its spinner. A
tap on it then pauses. Any other press in the foreground joins the same wait, and
the latest press decides whether the engine starts. A check slower than the wait
goes on while the book plays. A press from the lock screen, a headset or the car in the background
doesn't wait, not even for a check already running: the engine is already playing
there, so the move comes as early as the answer does. Only one check runs at a time.
A press in the foreground waits for a check already running, such as one started
when the app came to the front.

While the check is out, the store holds its saves (`holdSaves`, 5 s at most), so the
stale place is never written. On a `listening_sync` server the hold keeps the
[open span](#listening-spans-sync-v2) as it was before the check (`savesHeld`):

- The 5 s keep leaves the stored span at its last place and time, so a kill during
  the hold recovers the place from before the check.
- The save loop's cut waits, and so does a cut asked by the app going to the
  background, the server coming back or the web page hiding (`cutListeningSpanNow`).
  The hold records that cut as owed (`cutOwed`).
- A hold that ends with no move (released with a flush, or by its timer at the 5 s
  deadline) saves and makes the owed cut. A move cuts the span itself, so a release
  after a move makes none. A second hold takes over the first one's owed cut.
  - The exception is a hold that ends on
    [a place past a partial download](#a-place-past-a-partial-download). It saves and makes
    the owed cut only when the book played on or its speed changed during the hold.
    Otherwise a save would give the old place the current time, and it would look newer than
    the other device's.
- Where the timer cannot fire (Android pauses JS timers in the background), the
  first save past the deadline ends the hold as its flush, without the owed cut. The
  save loop's next tick cuts the span, and the keep stores it again from then on.
- A sign-out's or a removal's last send cuts the span at once, held or not.

The reconcile moves only when the server's record meets all of these:

- Another `device_id` wrote it.
- If the mirror holds this device's own save, the row is newer on the device
  clock. See [Resume protection](#resume-protection).
- The row is unfinished and its position is above zero.
- Its position is more than `MOVE_THRESHOLD_S` (30 s) from the engine's place.
- The loaded queue holds its position
  ([A place past a partial download](#a-place-past-a-partial-download)).

A seek of the listener's own while the check was out wins (`localMoveCount`). The
move is `seekBook`, so the resume floor and the undo chip see it, and a toast
("Picked up your place from another device") offers Undo. When the move is made,
the row it moved to counts as seen. On a `listening_sync` server, its version is
acknowledged (`ackVersion`, see the next section). A move also lifts
[the replay guard](state-and-data.md#the-replay-guard) (`placeChecked`), so the place an
Undo goes back to is saved.

This module is the only place that reconciles a loaded book. `toggle()` only tells
it, through `onPickedUpAgain`, and never looks anything up itself.

#### A place past a partial download {/* #a-place-past-a-partial-download */}

A [partial queue](offline.md#a-download-that-ends-early) can't play a place past its end.
A move or a Jump there would land at that end, with the other device's version acknowledged.
The next listening would then move that device's place back. `holdsPlace` (`book-queue.ts`)
tells whether a queue holds a place. No place after the start of a file of unknown length
counts as held.

When the loaded queue doesn't hold another device's place:

- **The player leaves it alone.** The reconcile stays where it would have moved
  (`past-download`), and acknowledges nothing. No toast offers the place
  (`offerLoadedPlace`), and neither does
  [the book page's line](book-page.md#the-primary-action-and-the-action-row).
- **On a `listening_sync` server** this device's listening is still sent, on the version it
  had acknowledged before. The server keeps the further place
  ([the ack rule](../architecture/cross-repo-contract.md#the-ack-rule)). A listen it answers
  as `diverged` is kept on the row as `other_place`, so the other device can offer it.
- **On the `PUT` path** the reconcile guards the book's saves from then on (`guardPlace`).
  They wait in this device's queue while the further place stands
  ([The replay guard](state-and-data.md#the-replay-guard)).

The place counts again once the loaded queue holds it. Mostly that is when the book
[plays on past the download](offline.md#a-download-that-ends-early), since its queue is then
the whole book's. The pick-up check moves to the place when it is newer than this device's
own save. Otherwise the player offers it:

- on a `listening_sync` server, from the check or a sync answer;
- on the `PUT` path, from a save the replay guard holds.

**A move back inside the loaded download doesn't answer the place.** In the loaded book, a
tap on a chapter or a bookmark is such a move (`seekBook`). There is still no toast. The
mirror keeps this device's own place until the app reads a newer row.

**A start inside the download is the listener's own choice.** A book that isn't loaded starts
at the chapter or bookmark tapped (`playBook`). Whether that wins over the further place
depends on the server:

- On a `listening_sync` server, the start acknowledges the server's row in the app's cached
  progress for the book (`knownProgress`). The choice wins while that is still the server's
  row. When the server has a newer row, it keeps the further place. With no row cached, as
  after a launch offline, the start goes on the version this device acknowledged before.
- On the `PUT` path the start is not guarded, so its saves win over any older row.

### Offering another device's place (Sync v2)

On a server with `listening_sync`, the server never moves a place back silently. A
span made without seeing the stored row is `diverged`. The server keeps the further
place, answers the other one, and keeps it on the row as `other_place`
([`POST /api/v1/me/listening/sync`](../server/api/reference.md#post-apiv1melisteningsync)).
A Stay is the exception ([Stay wins](#stay-wins)).

The player **offers** such a place and never moves to it by itself.
`offerOf(row, deviceId, ackVersion, enginePosition, answered)` (pure) finds it, in
order:

1. the kept row itself, when another device wrote it at a version above this
   device's acknowledged one (`ack_version`), the book isn't finished, it is more
   than `MOVE_THRESHOLD_S` (30 s) from here, and it is not answered yet;
2. else the row's `other_place`, when it is another device's, more than 30 s from
   here, and not answered yet. The mirror keeps the answered `device_id|updated_at`
   keys per book (`answered`).

`offerLoadedPlace` shows the offer for the loaded book as a toast, `On {device} you
were at {place}. Jump there?`, unless it is
[a place past a partial download](#a-place-past-a-partial-download). `describePlace` gives the chapter and the time into
it, or "another device" when the server has no name. The toast has two answers:

- **Jump** closes the preceding span, acknowledges the row and calls `seekBook`.
  The move's reason is `moved_back` for a move more than one second back, else
  `jump`. Playing, the new span starts with it. Paused, the move is sent at once as a
  span of its own and the next play starts with the same reason.
- **Stay**, the close button, acknowledges the row and calls `standByPlace` to
  send this device's place. See [Stay wins](#stay-wins).

**The move comes before anything is stored at the old place.** Jump, the book page's
Play from there and the reconcile's own move to a server row with a version (`decide`)
all go through `answerAfterSpan(ref, answer, move)`. It closes the span heard so far,
queues the answer behind it, and makes the move as soon as the answer is in. The span
the close reopened (at the engine's place, stamped after the answer) is stored only
when no move took it. Stored before the move, that copy is what a kill in between would
recover, and it would move this device's record back to the old place over the row
just answered. A mirror that cannot be read leaves the acknowledgement
unwritten, and the move still goes.

A toast that times out (12 s) acknowledges nothing. `ignoreOffer` only notes its
key in the mirror's `ignored` list, while Jump and Stay note theirs in `answered`
([the mirror's fields](state-and-data.md#progress-sync-srcplaybackprogress-syncts)).

The player checks for an offer on each sync answer for the loaded book
(`onSyncAnswer`, never moving a playing book), and on the foreground, reconnect and
picked-up checks above when `placeToMoveTo` finds nothing to move to. The throttles:

- A key is shown once per launch, and a device's places at most once per book every
  10 minutes (`OFFER_REPEAT_MS`), since a device that plays on sends a new place
  with every span.
- A key in `answered` or `ignored` is not offered again, on the toast or on the
  book page's line (`settledOffers`).
- **A held listen** lifts the throttles for the row the server kept. `heldListens`
  names the books where the server kept its row over a `listen` this device sent
  (`diverged` with `kept: "stored"`, or `not_applied` with `resume_behind`). When the
  answer to the listening of a new play or move here holds the row again, the toast
  offers it again, even when its key timed out or the 10 minutes have not passed. The
  row must still be unfinished, at a version this device has not acknowledged, and
  more than 30 s away. Save ticks alone keep the throttles. A held
  `stay` offers a new kept place at once ([Stay wins](#stay-wins)). An `answered`
  key is never offered again, and the book page's line never repeats an offer.
- Against a v2.6.0 server the repeat was not seen: after a timeout, a new play or
  seek brought no offer back. The first offer shows as usual.

On a server without `listening_sync`, the loaded book can still move forward
with Undo. When the replay guard holds a save, `onHeldSave` calls
`offerLoadedPlace` with `held: true`. This offer appears only in the player's
toast. If it times out, periodic saves stay quiet. The next play or move can
offer the held row again. Jump releases the session's guard before seeking.
Stay releases it and saves the current place at once (`saveLoadedPlace`).
See [The replay guard](state-and-data.md#the-replay-guard).

### Listening spans (Sync v2)

On a server with `listening_sync`, the place reaches the server as **listening
events** instead of saves, and the capture only keeps this device's mirror.
`usesListeningSync` decides which path applies. It reads the flag from the cached
`/server` answer, which a launch seeds from
[the kept `/server` answer](state-and-data.md#the-kept-server-answer-srcapiserver-snapshotsts).
While the flag is unknown, the player records events too. A `404` or `405` that
the server's own `/server` confirms turns them into `PUT` saves (`rollBack`, see
[the outbox](offline.md#listening-sync-the-outbox)).

A span runs from where playing began to where it ended. It carries:

- both ends in whole-book seconds **and**, for each end, the playing track's audio
  file (from its track id) and the seconds into it;
- the audio's length (`queue.audio`, not the timeline's, because the server
  fingerprints it). A queue over a download that ends early sends the book's length
  on its server instead, or none when that is not known (`bookAudioOf`, see
  [A download that ends early](offline.md#a-download-that-ends-early));
- the speed and the device's times;
- why it began (`start`);
- the version this tab has seen for the book (`base_version`, `seenBase`): the one
  the span opened on, raised only by what this tab acknowledged since (`acked-here.ts`),
  never a version another tab acknowledged. Every close takes it: the 15 s cut, a pause,
  a move, `pagehide`, and a span a kill left (see below). A span opened right after this
  tab's own span of the same book (a cut, a move or Stay while playing) opens on it. In
  the app there is one process, so it equals the mirror's `ack_version`.

A span's life:

- **Opens** when the engine starts playing. `start` says why:
  - `resume`: the loaded or resumed place;
  - `jump` or `moved_back`: a seek, a chapter, a bookmark, Undo, an offer's Jump, a
    lock-screen scrub, and an offer's Stay on a server without `listening_stay`;
  - `stay`: an offer's Stay on a server with `listening_stay`
    ([Stay wins](#stay-wins));
  - `restart`: starting again from 0 (a finished book first sends `unfinish`);
  - `continue`: after a cut.
- **Cut**: the span closes, and a `continue` span opens where it ended. A cut
  happens:
  - on each tick of the save loop while the server is reachable, every 15 s or
    every 60 s ([The periodic save's pace](#the-periodic-saves-pace)). The cut is
    what keeps a live session going;
  - on a speed change;
  - when the server comes back;
  - when the app goes to the background (native) or the web page goes `hidden`.
- **Closed** on a pause, a move, a stop, a book switch, a sleep stop and the end of
  the book.
  - While casting, a file change also closes the span (see
    [Receiver progress and stalled streams](chromecast.md#receiver-progress-and-stalled-streams)).
  - For a remote move, the store closes the open span at the last place the
    engine reported before the move, or a seek's target still landing, so the
    listening since the last 5 s keep counts (fe#512). A place behind the span's
    stored end, one the [rewind guard](#after-a-move-back) refuses, or none (a
    load or the hot-swap holds it) leaves the stored end. The next span starts
    at the destination. It compares places in play order (`movesBack`, by
    `placeBehind`, see [The tie rule](#the-tie-rule)), so a chapter in an earlier
    file counts as a move back, and a move into a later file that shares an offset
    is forward. A target more than one second behind a known origin gets
    `moved_back`. Other moves get `jump`.
    The origin is where the closed span ended, so a late report the span refused
    does not decide the direction.
    If buffering already closed the span, `bufferedPlay` lets the handler use
    the store's last trusted position for that book. While paused, the store
    records the move immediately with both ends at the destination. A paused
    remote move has no span to end, so its direction comes from the place the book
    showed before it, read before the move reaches the snapshot. So a paused Rewind
    15 from Control Center or the lock screen is `moved_back` (fe#585). The server
    resolves `moved_back` and `jump` the same way.
  - A deliberate move that nothing was heard after (`spanIsBareMove`: a pause or a
    cut under a second behind a seek) gives the next span its reason too, as a
    paused move does. Sent in a later post than the span before it, the move's own
    event is dated by that post's clock correction and can fall just before that
    span's end. The server applies a span up to 2 s before the end of its device's
    chain ([`span_at`](../server/data-model.md#progress)); a server without that
    allowance answers it `not_applied` `older`, and the reason carried on keeps the
    move. A reason asked for (Stay's `stay` or `jump`) still wins.
  - A move to where the place already is, in the same file (`movesNowhere`:
    Previous at the book's start), is no move. The span goes on and no event says
    it. A book with unknown file lengths starts every file at 0, so the file has to
    match too. A paused lock-screen move still counts when the engine moved first
    and there is no earlier position to compare (`from: null`). A move made while a
    seek is still landing is measured from that seek's target
    ([While a seek lands](#while-a-seek-lands)).
  - The Apple Watch and Wear OS share both rules (`Spans.isBareMove`,
    `Spans.movesNowhere`).
  - The end of the book then sends `finish` once (`finishAfter`). The outbox
    appends the finish in its turn (`appendInTurn`), behind the last span's close
    and every other close queued before it, such as the web's `paused` just before
    `ended`. One POST then carries `listen` then `finish`, so the server has the
    book's session before its finish. While the finish waits its turn it is held in
    memory (`queued`), where the web's page-hide send carries it, so a page that
    closes during the wait still sends it. The store holds nothing back meanwhile.
    A paused move's still span (`sendStill`) is appended the same way, behind the
    close of the span before it.
  - The book menu's **Mark as finished** first stops the loaded book on every
    route (`leaveFinishedBook`): it closes the span, saves where playback stopped
    and unloads the book, so nothing records past the finish. That place is
    [the one Undo goes back to](state-and-data.md#mark-as-finished-and-undo).
  - On a sync server, `recordFinishEvent` queues the finish after that close.
    If the finish fails on either route, `reloadLeftBook` reloads the book paused,
    unless a book was loaded or started since. See
    [Taking a finish back](offline.md#taking-a-finish-back).
  - Either finish is dated after its span's end is stamped (`takeSpan`). The server
    applies a batch in time order, with request order only breaking ties, so a
    finish dated earlier would be applied before the book's last span. A seek still
    landing ends that span at its target, with the seek's reason. The finish clears
    the reason. If the book started playing again while the Mark was pending,
    the next eligible span opens immediately at the close with `resume`.
  - **Listen again** on the finished book sends `unfinish`, then a `restart` span
    from 0.
  - The web's `pagehide` closes the span and sends what waits with `keepalive`.
- **Play running on past a file of unknown length.** Such a file plays on
  past the next file's start, so when the engine moves into the next file its
  whole-book seconds are behind the span's end (`playsOnBehind`, by `placeBehind`).
  That never happens when every length between the two files is known. The span then ends in the file it
  covered, at that file's last report, and the next span opens in the new file as a
  `jump`. As a `continue`, the server's `resume_behind` backstop would refuse it and
  every span after it until the place caught up. The store keeps the book's last
  span end (`lastSpanEnd`), so a span that opens after a buffer or a pause there is
  a `jump` too. A start (`switchBook`) or
  another tab's place taken (`adoptTabPlace`) clears it, so the span there opens
  with its own start (a `resume`, or the start's `jump` or `restart`), never as play
  gone on.
- **Offline**, the tick leaves the span open until it is an hour long
  (`MAX_SPAN_MS`), so a day offline is a handful of events. Offline means the
  server is marked unreachable
  ([Reachability](state-and-data.md#reachability-srcapireachabilityts)), which on a
  phone follows the system's network.
- **The open span is stored every 5 s** (`OPEN_SPAN_KEEP_MS`), online or offline,
  with the event id it took when it opened (`OpenSpan.id`), so a span closed twice
  is one event.
  - A move's span (`jump`, `moved_back`, `restart`, `stay`) is stored as it opens,
    queued behind the close of the span before it, so a kill right after a seek or
    a Stay still sends the move.
  - A kill therefore loses at most 5 s. The next launch closes the stored span into
    the outbox (`recoverOpenSpan`) and brings this device's own record of the book
    up to its end ([What a kill leaves behind](#what-a-kill-leaves-behind)).
  - `keepOpenSpan` never moves the stored end back: a place behind it is a late
    report and is ignored. After a move back, a forward one must pass the
    [rewind guard](#after-a-move-back) too.
  - An event never claims more than 23 h of wall clock (`MAX_EVENT_SPAN_MS`), for
    timers that stood still while the app slept.
- **A play with no span open gets one at the 5 s keep** (`openMissingSpan`). A
  play's own span cannot open while its place is held by a load, the hot-swap onto
  a download or an adoption's reload. The keeper opens it, since the save loop's
  tick may be a minute away and what plays before a span opens is in no listening
  event. A play on its way to a pause opens none.
- The persist guards ([Resume protection](#resume-protection)) keep a suspicious
  place out of a span too. The span then ends where it was last seen. A place that
  is not a number (an engine reporting NaN) never goes in a span.

The events go to the outbox and are sent from there
([Offline](offline.md#listening-sync-the-outbox)). On this path the player posts no
history spans, because the server writes history from the listening, and saves no
`PUT`.

#### While a seek lands

`store.ts` keeps a seek whose engine call is out as `pendingSeek` (the track and
the seconds into it). A second seek closes the first one's span at its target and
measures its direction from there. So a seek from 0 to 30 s and back to 0 sends
`moved_back` even while the engine still reports 0. Relative skips add up from the
pending target too, across files as well, and Previous and Next step from it
(`landingPlace`), so Previous pressed twice reaches the chapter before. A Retry
whose reload briefly reports 0 is read the same way.

Until the engine takes the call, no periodic save or cut runs. A pause, a
background save and a hand-over to another tab save nothing then. A stop, a book
switch, a Mark as finished and a Cast background checkpoint save the target
(`persist({ leaving: true })`). The checkpoint leaves the span alone.

Once the engine takes the call, saves use the target until a position report
shows it. A report that changed and sits at the target, or ahead of it in the same
file by no more than the time played since, shows it. A refused seek gives the
place back to the newest earlier seek still out, unless a later seek has landed.

A call still out after 10 s (`ASK_SETTLE_MAX_MS`), while reports show the engine
playing elsewhere, was never taken. `observeSeek` drops it. The span opened at the
target ends there, and a new span goes on from the engine's place (a move), so neither
span claims audio nobody heard. If that call lands after all, with no ask since,
it is the listener's move (`landGivenUpSeek`). The span moves to the target and
the resume floor is lowered to it.

#### A report from before a move

On a busy JS thread, a report the engine made before a move can arrive after the
move settled. `observeSeek` covers that only while a seek is out. After it, the store
keeps a record in `seekLeft`: the last move's target and the places recent moves left,
each with its own time and the Smart speed silence skipped since. `noteMoveLeft`
records them for the store's own seek (`askEngineTo`), a given-up seek that lands after all
(`landGivenUpSeek`) and the listener's move from the lock screen, a headset, the car or
a Cast receiver (`onRemoteMove`). It keeps the places left by earlier moves within
`ASK_SETTLE_MAX_MS` (10 s), so a report from before the first of two quick skips is
caught too. A seek still out when a new one is made leaves its target as one more
place, because the engine may already be there.

`staleSinceSeek` reads every report against that record. A report is stale when all of
these hold:

- No seek is out, and the last move was made less than 10 s ago.
- The report is in a file a move left, at most 2 s (`SAME_PLACE_S`) behind the place
  it left there and no further on from it than playing since could take it.
- It is not the engine playing on from the place the snapshot shows.
- Playing from the last move's target does not explain it. Once a play starts (asked,
  or from a pause or a stop), the record allows up to `autoRewindMax` more behind the
  target (`seekLeft.rewound`), since the engine's own auto-rewind can land there.

A stale report keeps the snapshot's file, place and length, so no span, keep, save or
kill's resume takes the place the move left, and its length is not taken as the engine's.
Its state still goes through. The record ends with the seeks (`dropSeeks`), with any ask
that is not a seek and with a refusal of the seek that made it. `moveAsk` moves it onto
the download's queue with the book, without the places in files that queue lacks, and
drops it when that queue lacks the target's file or every place's.

#### After a move back

After a move back (a span that opens `moved_back`), the engine can still report the
old, further place for a moment. A keep or a close that took it would count the
part between the two places twice. So for up to `ASK_SETTLE_MAX_MS` (10 s) after
the move (`rewindGuard`, fe#513), the time a report from before a seek can still come:

- A report behind the span's stored end is refused.
- A report ahead of it is taken only if playing could have reached it from the
  move's place. The reach is the time from the move to the latest position report,
  at the faster of the move's speed and the span's, plus the silence Smart speed
  skipped since the move (`silenceDelta`), plus 2 s (`SAME_PLACE_S`).
- A refused report leaves the span's last trusted file and seconds together.

The guard is measured from the move's own time and place (`rewindSample`), never
from a later end. An end taken since can reach JS late on a busy thread, and
counted from its arrival the play since would fall short and refuse real
listening. A cut during the guard carries it into the `continue` span.

The guard ends at the first keep that takes a forward end (`keepOpenSpan`), because
the engine then plays on from the move. Otherwise a move back told late would have
every end after it refused. Without a forward keep, the guard ends after the 10 s, so
a jump that playing cannot explain, such as the next file of one the engine measured
short, no longer freezes the span's end at the place before it. A report from before
the move is kept out before it reaches the span at all
([A report from before a move](#a-report-from-before-a-move)).

### Stay wins

A Stay is an explicit choice. On a server with `listening_stay`, the server applies
its place even when the other device kept playing after the offer appeared, and
holds it against that device's spans until it has seen the Stay
([the rule](../server/api/reference.md#a-stay)).

`standByPlace` makes the Stay's span start with `stay` when the connection's
`/server` said `listening_stay` (`usesListeningStay`), else with `jump`. An unknown
flag counts as no, unlike `usesListeningSync`, because a server without it refuses
the start as `invalid`.

- **The Stay is sent at once**, playing or paused, as a span that moved nowhere
  (`sendStill`, a paused move's), on the version the answer acknowledged. So the
  other device's sync answers stop offering this device's place from before it.
  Playing, that span ends there and the next one begins there as a `jump`.
- **One `stay` per answer.** A bare `stay` (`spanSaysSomething` counts it as a
  deliberate move) gives the next play a `jump`, not a second `stay`
  (`carriedStart`), and so does a paused Stay with no place to send. That play may
  come hours later, and the server measures a Stay's slack from its span's end, so a
  `stay` then would beat what another device chose since.
- **A Stay with no place to send** while the book plays (a load holds the place)
  goes in the span the next cut closes. With no span open, it waits for the one
  `openMissingSpan` opens, only while that play goes on. A close with none open
  (`takeSpan`: the pause, the end) leaves the next play a `jump`, and a cut with
  none open leaves it waiting.
- **The flag gone.** The outbox sends a queued `stay` as a `jump`
  ([the outbox](offline.md#listening-sync-the-outbox)).
- **A Stay held by another.** This device's `stay`, as sent, that comes back
  `diverged` `kept: stored` means another device's Stay holds the row. The kept
  place is offered at once, past the 10 minutes
  ([the throttles](#offering-another-devices-place-sync-v2)), still once a launch
  per place.

The Apple Watch and Wear OS do the same
([Apple Watch](apple-watch.md#playing-and-syncing)).

### One tab plays at a time (web)

Two tabs of the web player are one device to the server. They share its device id
and the listening outbox. If they played at once, their seconds would be recorded
twice and the saved place would go back and forth. So one tab plays at a time per
connection, and the newest play wins (`src/playback/playing-claim.ts`).
None of this runs in the apps, and it holds on any server.

**The channel** (`tabChannel`, `src/lib/tab-channel.ts`) carries messages between
the tabs of one browser profile on one origin. A tab never hears its own messages.

- `BroadcastChannel` where the browser has it. It needs no secure context, so a
  plain-http address has it too.
- Else `storage` events: the message is written to `localStorage` under
  `audiosilo-tab:<name>` and removed at once, and every other tab is told of the
  write. The message must be JSON.
- Null off the web, or in a browser with neither.

The claims and their answers go over the channel named `audiosilo-playing`
(`PLAYING_CHANNEL`).

**The claim** (`PlayingClaim`) has four fields:

| Field | Holds |
|---|---|
| `connectionId` | the connection of the loaded book |
| `tab` | the tab's id for claims, a random id made when the tab first opens the channel |
| `askedAt` | when the listener requested Play (`playAskedAt`), or when the Cast receiver first reported a play from its own controls |
| `sentAt` | when the tab began playing, which is when the claim was made |

The tab timestamps a book's Play press before looking up its metadata or saved
place (`bookPlayPressed`). It carries that time through the phone-width player
route, a seek before resuming and a podcast episode fetch. A direct player link
uses the time the route opened. The store announces the claim when the requested
play reaches `playing`, before opening the span (`claimPlaying`). A file
advance or recovery during the same play reuses the original `askedAt`. After
a tab gives way, a late load or buffer recovery cannot claim playback again.
A Cast receiver has no separate signal for its own Play, so the web store takes
its move into `playing` as a new request.

**Who gives way.** A playing or starting tab yields to a newer claim on its
loaded book's connection (`givesWayTo`). A pending Media Session Play counts
as a start. A tab still looking up a book checks for a newer claim before it
starts the engine.

**Which play is later** (`laterPlay` in `playing-claim.ts`, pure) compares both
presses against one clock reading its caller passes in. A press dated more than
60 s ahead of that reading came before the clock was set back
(`beforeClockStep`), and loses to any press made since. Otherwise the later
`askedAt` wins, and in the same millisecond the greater tab id. The same rule
decides giving way (`givesWayTo`), the newest rival claim kept per connection
(`tabClaims`) and the check of a pending start (`newerTabPlay`). That check also
ignores a stored claim whose `sentAt` is more than 60 s ahead of the current
clock.

**The tab that gives way** (`giveWayTo` in `store.ts`) does six things:

1. It saves the place it gives way at, and notes that another tab plays
   ([The tabs stay at one place](#the-tabs-stay-at-one-place)). It saves nothing
   of its own after that. A tab that was itself behind another tab's play (the
   note already standing, or a move to the shared place still out) saves
   nothing here either.
2. It notes the play request that gave way (`yieldedAttempt`). A start or a
   Retry still loading then does not play once it has loaded (`startEngine`,
   the one place every start passes, returns false).
3. It closes its listening span there and then, dated no later than the claim's
   `sentAt`, so two tabs never record the same seconds. The pause that follows
   finds no span left, so the span is one event.
4. If it had reached playback and was up to date, it answers with its last heard place
   ([The tab that gives way says where it stopped](#the-tab-that-gives-way-says-where-it-stopped)).
5. It clears the play request and pauses the engine, even while the audio loads.
   A play whose first engine event has not arrived must not go on to `playing`,
   which would read as a new play and take the connection back. On Cast the
   store asks the receiver to pause again on each late `playing` report until it
   reports `paused` or 3 s pass (`CAST_GIVE_WAY_FENCE_MS`). If the receiver
   rejects the pause, and no queue of ours is still to land there, the tab tells the
   listener to use the receiver's controls, and the asking goes on until the receiver
   pauses or a new play is asked here.
6. It tells the listener (`onGaveWayToTab`).

The tab keeps its book, and a play there claims the connection back.

A tab whose stream failed also pauses its engine on takeover, without a notice,
because a stream that came back by itself would read as a new play.

**The notice** (`startOtherTabNotice` in `other-tab-notice.ts`, one of the root's
services) says "Playback started in another tab" (`player.otherTab.title`).
It describes the takeover even if the other tab has since closed.

- It is shown once the tab is looked at (`whenActive`), since the tab is usually
  hidden behind the one that plays.
- It is one notice, however often the tab gave way while hidden.
- A tab that is playing, or loading a new play, by the time it is looked at shows none.
- On the web the root's services start after the first paint. The store keeps
  the latest notice in `gaveWayNotice` until the service registers.

#### The tabs stay at one place

A paused tab follows the saved position of the same book in the playing tab.
It reads the shared place again when the listener presses Play.

**The note** (`otherTabPlayed`). A tab with a book of the claim's connection
loaded notes the claim when it gave way to it, or was not playing (paused by
hand, a dead stream). The note keeps the time of the earliest such claim, since
the tab's place may be behind from then.

- While the note stands, the tab saves nothing of its own place
  (`behindOtherTab` in `persist`). A finish still saves.
- The reason: a paused tab can save a place dated now (a speed change, the place
  reconcile's flush on the foreground). That save would be the newest record in
  the mirror the tabs share, over the other tab's. On a server without
  `listening_sync` its `PUT` would move the server's place back too.
- The note is cleared when the tab plays (`claimPlaying`: the others follow it
  from here).
- A move of the listener's own clears it too (`userMoved`). A seek in the paused
  tab stands, and every book switch is such a move.

**A play is noted once** (`notedPlay`: the claim's tab and `askedAt`). A tab
claims on every move into `playing`, so a play that goes on claims again with the
`askedAt` it began with. That happens at the next file of a multi-file book, after
a stall it came back from, and when a transcoded stream is requested again at
`&t=`. A tab that already noted that play leaves its note as it stands, so a seek
the listener made there since is still the place it plays from. Only a new play
(a press, the OS media controls) is noted again, over a seek made since.
`switchBook` forgets the play. A book loaded after the claim resumed from the
shared place as of its load, so it notes the play's next claim and follows it.

**The shared place** (`otherTabsPlace`) is the mirror's record of the loaded
book: what a fresh load resumes from, by its file when the queue holds it. The
tab takes it when both of these hold:

- this browser's `device_id` saved it, at or after the noted claim;
- it is more than 2 s (`SAME_PLACE_S`) from the engine's place, earlier or
  later. The other tab is the latest listening, so the tab moves back as well as
  forward.

Another book played in the other tab leaves this book's record as it was, so
nothing moves. Another device's record is left to the
[place reconcile](#picking-up-another-devices-place-place-reconcilets).

| The tab | Takes the shared place |
|---|---|
| is played by a press (`toggle`) | before the engine starts (`catchUpWithOtherTab`) |
| is retried (`retry`) | by reloading there |
| starts from a Media Session Play or the Cast receiver's own controls | as it plays (`catchUpPlaying`). The store waits for the move before opening a span, recording history or saving the place |
| is paused and visible | on writes to the shared progress mirror (`showOtherTabsPlace` in response to a storage event), except on a transcoded track |
| becomes visible while paused | on foreground, including on a transcoded track. Seeking on every save could take the playing tab's transcode slot |

**The move** (`moveToTabPlace`) seeks through the engine.

- `adoptTabPlace` sets the [resume floor](#resume-protection) to the place, and
  the next span begins there as a `resume`. It clears the web engine's local
  pause time so auto-rewind does not run again on hand-off.
- No `jump` or `moved_back` event is sent. The server is never told that the
  listener chose the place the tab was at.
- The [Undo chip](player-ui.md#undo-a-jump-jump-undots) follows its own rule. It
  reads the snapshot stream, so a move of more than a minute offers the way back.
  That Undo is the listener's own `seekBook`.
- A book the other tab finished starts again from 0, as a `restart` with the
  `unfinish` owed, as a fresh load of a finished book does. Not when this tab is
  at the end itself, and not in a paused tab following the shared place
  (`showOtherTabsPlace`), which stays where it is.
- If the engine refuses the seek, the store pauses it and shows the shared
  position in the error state. **Retry** reloads the book at that position.
- After 5 s without an answer (`TAB_MOVE_MAX_MS`), a newer hand-off answer
  can take over. Until the seek lands, the tab suppresses saves, spans and
  hand-off answers from the old place. A download that replaces the queue
  during this late seek remaps the target by file, or by whole-book seconds if
  the file is missing (`moveLateTabSeek`). One that commits inside the 5 s wait
  takes the move's ask with it (`moveAsk`), and the wait's end reads the book, the
  place and the resume floor from before the move onto the swapped queue
  (`tabPlaceOnto`, `floorOnto`).
- If the seek lands late, `landTabPlaceLate` starts listening at the target.
  A Cast receiver can confirm the move before it reports its new position.
  At 10 s from the request (`ASK_SETTLE_MAX_MS`), a confirmed seek also
  counts as landed when playback has moved on from the target by about the
  elapsed time at the current speed (`playedOnFromLateTabPlace`). Otherwise
  the store pauses as for a refused seek. A move of the listener's own (a seek,
  a track jump, a book started) or a later move the store asks of the engine
  clears a late seek still out (`userMoved`, `askEngineTo`). Stay does not.
- A book switch drops a move still out (`switchBook` clears `catchingUp`), so it
  holds none of the next book's saves or spans.

#### The tab that gives way says where it stopped

The mirror holds the other tab's last record of its place. A playing tab writes
it every 15 s, hidden or playing a download too (`placeLoop`,
[The periodic save's pace](#the-periodic-saves-pace)). Only what such a tab sends
the server slows, to every 60 s. So a tab that takes over from one still playing
starts up to 15 s behind it. A paused tab saved as it paused, so its record is its
exact place. The new tab can start at the saved place and move when it hears
where the other tab stopped.

**The answer** (`GaveWay` in `playing-claim.ts`, sent by `tabClaims().answer` on
the same channel, over both transports) is told from a claim by its `kind`:

| Field | Holds |
|---|---|
| `kind` | `'gave-way'` (a claim has none) |
| `connectionId`, `libraryId`, `path` | the book the tab was playing |
| `position` | where its span ended, in whole-book seconds |
| `file`, `filePos` | the playing file and the seconds into it, when known |
| `finished` | whether that place is the book's end |
| `tab` | the tab that gave way |
| `to`, `askedAt` | the play it answers: the tab that claimed and when that play was asked for |

Only a tab that was playing and up to date answers. A tab buffering mid-play
can give its last heard place. A tab still loading its first audio, behind
another tab or catching up to the shared place sends no answer.

An answer belongs to a play, not to one claim message. A tab claims on every move
into `playing`, so one play can claim twice a few milliseconds apart, and the
answer to the first claim can arrive after the second. The tab that gives way
answers a play once (it sends nothing for a play it already noted, `notedPlay`).
The tab that claimed matches the answer on `to` and `askedAt` against its own
play (`ownPlay`), which a second claim of the same play leaves untouched.

**The tab that claimed** (`onGaveWayAnswer`) moves there by `moveToTabPlace`,
the same path as the mirror's place:

1. It drops the listening it began at the older place (`dropListening`: the open
   span, stored or not, and the history's start), with no event.
2. It begins again at the place taken, as a `resume`.
3. It saves the place at once.

So the spans are one chain (one tab's begins where the other's ended), and the
saved place never goes back. The answer is read against the place the play began
at (`ownPlay.pos`, moved with each tab place taken), not where it has played to
since.

An answer is ignored when it:

- answers a play other than the one the tab last claimed, or comes more than 5 s
  (`GAVE_WAY_ANSWER_MS`) after that play's first claim;
- is for another connection or another book, or comes while a book loads;
- would move a place the listener chose here (`placeChosen`: an explicit start,
  a seek or Stay, from the moment it is chosen);
- comes when yet another tab plays by now;
- is within 2 s of the place the play began at;
- says the book was finished. A book is not started again under a listener
  hearing it, and the next resume reads the save.

An answer waits for a move to the mirror's place already in progress
(`catchingUp`). While a download swaps the queue
([While the track index moves](offline.md#while-the-track-index-moves)), the
mirror lookup and the answer wait up to 10 s for `swapHold` to clear, then map
the file and its offset against the settled queue (whole-book seconds when the
file is gone). A swap that began during the mirror read reads the mirror again.
A new play or choice of place cancels the old move, and the answer keeps its own
5 s deadline.

#### Known limits {/* #one-tab-known-limits */}

- A tab on a build before the rule (one left open across an update) neither
  claims nor gives way, and sends no answer.
- An Undo of a finish can wait on another tab's mark
  ([Offline](offline.md#across-tabs)).
- The channel reaches one browser profile on one origin. Another browser, a
  private window or the same server at another address is another device, and
  is not paused.

What the tabs share of the listening outbox, an Undo of a finish included, is in
[Offline](offline.md#across-tabs).

### Progress autosave and sync triggers

These are the saves on a server without `listening_sync`. A server with it gets
[listening spans](#listening-spans-sync-v2) instead; the loops are the same.

- A periodic save loop (`saveLoop`, every 15 s or every 60 s, see
  [The periodic save's pace](#the-periodic-saves-pace)) runs **only while actually
  playing**. The engine's `playing` transition starts it, and `paused`, `ended` or
  `error` stops it (through `haltAndPersist`). That covers lock-screen pauses and
  books that finish without a `stop()` call.
- More saves fire on every seek (`seekBook`, `seekInTrack`, `goToTrack`), on
  `setRate` and on `stop`.
- Saves go through `saveProgress` (`progress-sync.ts`): the mirror first, then the
  network if reachable, else the offline replay queue (latest save per book).
  - `finished` is set where the engine ended the book, and at a place the player can
    tell is the end ([A place at the end](end-of-book.md#a-place-at-the-end)).
  - Each save carries `version: 0`, a per-install `device_id` and a capture-time
    `updated_at`. The server's last-write-wins reconciliation then orders saves
    correctly, offline replays included.

  Details are in [State & data](state-and-data.md).
- Listening **history spans** are recorded around the same transitions. A span
  opens on `playing` and closes on leaving `playing`, or on a track change
  mid-playback, so each file logs as it finishes. Spans under 20 s are ignored, and
  none is recorded while the server is unreachable.
- On the web, the history span is also written as the page goes (`watchPageHide`,
  `flushHistoryOnHide`), posted with a `keepalive` request that outlives the page:
  - `pagehide` (the tab closed, reloaded or navigated off) ends the span;
  - the document going `hidden` splits the span once it is long enough to keep, and
    a new span opens while playback goes on. This covers a phone's browser, which
    may close a tab with no `pagehide`.

  Ending a span clears it first, so it is never posted twice. Every span on the web
  goes as a `keepalive` request, because a hard navigation mid-play pauses the audio
  before `pagehide`, and the span that pause ended would otherwise be aborted with
  the page. Only the hide path skips the history refresh.
- When playback halts, the store invalidates the `['progress', 'all']` query, so the
  Home and Browse "continue listening" and "finished" lists re-read from the server.
  It does not invalidate on every periodic save.

`switchCurrentBookSource` changes the loaded book's audio source when
[its download finishes](offline.md#downloaded-while-streaming) or when
[the listener removes it](offline.md#removing-the-loaded-download).

### Limits with the screen off

Android stops plain JS timers while the app is in the background, whether the screen is off or
another app is in front. The API client's request timeout stops too. The timers run there only
[while a headless task runs](native-integrations.md#booting-js-without-an-activity).

Put a limit that must end there on `engineTimeout` (`engine-ticks.ts`). The limits on a start,
the stall watchdog and `withTimeout` (`src/lib/with-timeout.ts`) use it. It fires from
whichever of these comes first:

- its own timer;
- the first engine event past its deadline;
- on Android, a native tick. An engine whose book is paused or has ended sends no events, so
  JS asks the module for one tick at the earliest deadline (`tickIn`), and `onTick` runs every
  limit that is due.

For a wait of up to a minute, `OneTick.kt` holds a wake lock, so the phone doesn't sleep
through the tick. The lock ends 2 s after the tick, so that JS can act on it. If the last
limit is cancelled or runs before the tick, the lock ends at once.

A repeating job uses an `engineTicker` instead, as the periodic save does.

### The periodic save's pace

Three loops run while a book plays (`startSaveLoop` in `store.ts`). Each is an
`engineTicker` (`engine-ticks.ts`), so the engine's own events keep it going where
Android has paused the JS timers.

| Loop | Every | Does | Uses the network |
|---|---|---|---|
| `saveLoop` | 15 s or 60 s (`saveIntervalMs`) | the save: the legacy `PUT`, or on a `listening_sync` server the span's cut and its send | yes |
| `placeLoop` | 15 s, always | writes this device's own record of the place, the mirror (`persist({ local: true })`) | no |
| `spanKeeper` | 5 s (`OPEN_SPAN_KEEP_MS`) | stores the open span, and opens one for a play that has none | no |

`saveIntervalMs` answers **15 s** while the app is in front and the playing file
streams from the server. It answers **60 s** otherwise:

- **The app is away** (`isAway` in `src/lib/app-activity.ts`): `AppState` is
  `background` or `inactive`. That is a locked phone, another app in front, iOS's
  app switcher or a system alert, and on the web a hidden tab.
- **The playing file is one this device holds** (`PlaybackTrack.local`, set by
  `buildBookQueue` for a download's file), with the app in front too.

Streaming in front, the radio is up for the stream anyway. In every other case each
save would wake it for itself, 240 requests an hour. A Cast receiver streams
whatever the phone holds, so a downloaded book cast with the app in front keeps
15 s. Away, casting is 60 s like everything else. The watch app keeps 15 s
throughout.

**The pace is the network's alone.** The mirror and the open span are storage
writes, so slowing them would save no radio and only leave a kill further behind.

- On a `listening_sync` server `persist` only ever writes the mirror, so
  `placeLoop` keeps it at 15 s whatever the cut's pace.
- On the `PUT` path the `local` capture writes the mirror and sends nothing. While
  the server is known to be away it goes through `saveProgress` whole, which sends
  nothing either and queues the save, so the queue holds the place the mirror does.
- A save writes the mirror itself and re-bases `placeLoop`, and a save due at the
  moment `placeLoop` is goes in its place. The two never write the mirror twice for
  one tick, and at the 15 s pace `placeLoop` never writes.
- Every guard of `persist` holds for the local capture too.

A new periodic job follows the same split. A request goes on `saveLoop`; a storage
write does not.

**The pace is read at every check**, not set by an event. The next save is due that
long after the last one. A change mid-play therefore drops no save and doubles
none, whether it is the hot-swap onto a download, a next file of the other kind, or
the app leaving or coming back. Two edges do act (`onAwayChange`, told once per change by `onAppStateEdge`,
so iOS's `inactive` then `background` is one leaving):

- **Leaving the front**, the place is saved at once and the loops are re-based, so
  the save the 15 s pace owed never waits a minute. A listening span is cut as the
  app leaves the front, iOS's `inactive` included, or the page hides
  ([Listening spans](#listening-spans-sync-v2)).
- **Coming back**, a save the 15 s pace already owes goes at once.

Neither does anything while nothing plays. Nothing else re-bases a running loop:
`loading` does not stop it, so a play back from a buffer leaves the next save due
from the last one. Otherwise a book that buffers more often than the period would
never save.

**Only the periodic save slows.** A pause, a move, a speed change, a stop, the end
of the book, a tab giving way and the app leaving the front still save at once. On
a `listening_sync` server so does a page closing, which closes the span and sends
it. On the `PUT` path a closing page sends no `PUT` of its own, only its history
span. What waits up to a minute is what the server holds, and so what other
devices, the console and Listening in the house see.

The server reads a session as `playing` for 150 s after its last save or span
(`playingWindow`, [how sessions are derived](../server/data-model.md#listening-sessions-how-they-are-derived)),
so a book played in a pocket keeps reading as playing between its saves. The server's
`resume_behind` backstop is not touched by the pace.

#### What a kill leaves behind

The worst case when the OS or the listener kills the app mid-play, in playing time.
Multiply by the speed for book seconds.

| Where | Holds | Behind by at most |
|---|---|---|
| This device, a `listening_sync` server | the open span, once it is recovered: at the next launch in the app or on a reload, [later for a span another web tab left](#on-the-web-the-recovery-can-wait-30-s) | 5 s |
| This device, a start that does not see the recovery within its 2 s wait | the mirror | 15 s |
| This device, a server without `listening_sync` | the mirror | 15 s |
| Other devices, a `listening_sync` server | the last cut, until this device launches again, recovers the span and sends it | 60 s, then 5 s |
| Other devices, a server without `listening_sync` | the last `PUT`, until this device saves again | 60 s |

At the next launch `recoverOpenSpan` closes the stored span into the outbox, and
`mirrorSpanEnd` (`progress-sync.ts`) brings the mirror's record of the book up to
the span's end. An offline start then resumes there. Online, the span reaches the
server with the launch's send and the resume reads it back.

**The place readers wait for the recovery, 2 s at most.** Every reader of the place
a play starts from waits for `spanRecovered()` (`span-recovery.ts`) before it reads
this device's places, online or offline:

- `playBook`, before either start: a resume's lookup, and a start at a given place
  (a chapter tap, a bookmark, a deep link) reading the book's speed and finish
  (`knownProgress`, read only there), so a record the recovery finished (a kill in
  the book's last seconds) is seen and the start sends its `unfinish`;
- Previously on's Resume (`resumeWithOverlap`);
- the book page's place (`fetchBookProgress`, alongside the server's read);
- the car's play specs for downloaded books (`playSpecs`).

The wait is bounded by `SPAN_RECOVERY_WAIT_MS` (2 s), one deadline per recovery
shared by every reader, counted from the first reader's wait. So Previously on or
the car, which wait and then start a play, never wait twice. Past the deadline each
reader reads the places as they are and the recovery lands later, as it would have.
The recovery is local, but on the web it takes its turn behind every other tab's span
writes. Home's rows and a sync answer's `bookPlace` do not wait.

`mirrorSpanEnd` treats the span's end as the capture it would have been when the
span was last kept, under the mirror's own rule that the newest record wins:

- an existing record changes only when it is older than the span's end, only
  forward, and never when it is finished;
- a book with no record gets its first one, but only from a span that says
  something (heard, or a deliberate move: `spanSaysSomething`). It holds the span's
  last file, offset, speed and time, and the span's base version as its
  `ack_version`. It is never finished: the span's length is the audio's, and a save
  measures the end against the book's (`bookLengthOf`);
- never finished at the end of a download that ends early (`ProgressSave.partial`, or
  `downloadEndsBefore` unless the span ended in the book's last file; see
  [A download that ends early](offline.md#a-download-that-ends-early));
- never finished where the span ended in, or before, a file the server lists no length
  for. The recovery has no queue to ask, so the stored span says so
  (`OpenSpan.endUnknown`; [A place at the end](end-of-book.md#a-place-at-the-end));
- never stamped later than now: a keep's time ahead of a clock set back since would
  outrank every place saved after it, here and on other devices;
- never for a connection removed since the recovery began;
- so a place written since stands: the listener's own move, another tab's play, a
  server row.

The mirror's changes read it strictly, and read it once more before they give up
(`readMirrorMapStrict`): the stored span is cleared all the same, so a change that
failed would lose the recovered place.

On the web it also runs for a span another tab left behind, dated when that tab
kept it.

A recovered span goes on the `base_version` stored with it, never on the version
acknowledged when it is recovered (`closeLeftBehind`, fe#689). Each 5 s keep stores the
base its own tab has seen (`keptBase`, the same `seenBase` rule every close takes). A
version another tab acknowledged while it played, such as one resuming from an old app's newer place, is one the span never
saw: sent with it, the server would take the span as made after that place and replace
it. With the stored base the server sees a diverged span, keeps the further place and
offers the other. A span an older build stored goes on the base it was stored with.

##### On the web the recovery can wait 30 s

In the app every span a launch finds is a previous launch's, so it is recovered at
once. On the web a reload recovers its previous document's span at once too, but
another tab's span waits.

- **Its own previous document.** While a document has a span stored it holds a Web
  Lock named for its tab id (`audiosilo-open-span:<id>`). Each launch writes its id to
  sessionStorage (`audiosilo.openSpanOwner`) once its recovery sweep is done. At
  launch, a span whose owner is the id
  sessionStorage names, with no lock of that name held, was left by the previous
  document in this tab, and is recovered at once. A duplicated tab inherits the
  sessionStorage, but the live tab it copied still holds the lock, so its span is left
  alone. Without Web Locks (a plain-http address) only a navigation of type `reload`
  claims it.
- **Another tab's span.** A page cannot tell a crashed tab's span from one a live tab
  still keeps until it has gone unkept for 30 s (`LIVE_SPAN_MS` in
  `listening-outbox.ts`, [the stored span](offline.md#listening-sync-the-outbox)).
  - A page opened after those 30 s recovers the span as it launches.
  - A page opened sooner leaves the span alone and looks again 30 s later. Then it
    closes the span, brings the mirror up and sends the event.
  - Until then this device resumes from the mirror, up to 15 s behind, and other
    devices hold the last cut, up to 60 s behind. The launch's recovery is over once
    its first sweep is, so the place readers' 2 s wait never waits for that look.

## Web transcode negotiation (`transcode.ts`)

Browsers can't decode some codecs a book may use (AC-3, E-AC-3, ALAC...), nor the
Matroska container (`.mka`, indexed from server 2.4.0). The server marks those books
`direct_playable: false`. When it has ffmpeg (capability `transcode`), it streams
them re-encoded to MP3 with `?transcode=1&t=<seconds>`
([cross-repo contract §5](../architecture/cross-repo-contract.md#5-transcode-negotiation-direct_playable-and-transcode1)).

The exception is an `.mka` that holds MP3, on a server with ffmpeg. The server
[remuxes it](../server/media.md#remuxing-matroska-medianewremuxer) to MP3 at the
same URL and reports `true`, so it plays like any MP3: Range seeks, no `&t=`, and
browser download allowed.

The web player negotiates all this by itself. Native engines never transcode,
because they rely on the platform's own decoders (there is no FFmpeg extension on
Android). A downloaded (local) file is never transcoded either.

**The rule** is pure and lives in `src/playback/transcode.ts`:

- `isBrowserUndecodable(book, chapterData?)`: only an **explicit**
  `direct_playable === false` counts. The chapters response is preferred, since it
  is fetched fresh for playback. An older server omits the field and an unprobed
  codec reads as playable; both stream exactly as before.
- `needsWebTranscode(book, chapterData, canTranscode)` holds when the platform is
  web (`Platform.OS`, read inside through `mayNeedWebTranscode`), the capability is
  `true`, and the book is undecodable. An **unknown** capability (`/server` not
  loaded) reads as no. The player then streams directly, and the error and retry
  path speaks up if the browser can't play it.

**Reading the capability** lives in `src/playback/transcode-capability.ts`, kept
apart so the rule stays framework-free. The pieces:

- `mayNeedWebTranscode` (in `transcode.ts`) is the cheap synchronous pre-check. It
  is false off the web and for every ordinary book, so those skip the lookup and its
  await.
- `resolveWebTranscode` reads `capabilities.transcode` through `fetchCapabilities`
  (`api/hooks.ts`). That is the shared `/server` entry via `fetchFailFast`, normally
  a cache hit. A failed read falls back to the cached flags, else "no".
- `webTranscodeFromCache` is the synchronous form, for the download path.
- `useNeedsWebTranscode` is the UI's form, for the book page's note, the download
  controls and the Downloads page's failed row.

**Where it's decided.** `playBook` decides once, before `buildBookQueue`, and only
for a streaming book (`!local && mayNeedWebTranscode(…) && await resolveWebTranscode(…)`).
The queue then carries `transcoded` tracks, so every later reload (`retry`, seeks)
reuses them without asking again.

**The web engine** (`service.web.ts`) is where the work is. Transcoded output has no
byte ranges and no length the `<audio>` element can know (`duration` reads
`Infinity` or `NaN`), so:

- `sourceFor(track, positionInTrack)` (pure, exported) returns the element's source
  and the **offset** its `currentTime` 0 stands for. A direct stream is its own URL
  at offset 0. A transcoded one is requested *at* the position, with that `t` as the
  offset. `transcodeUrlAt(url, t)` replaces any `t` and keeps every other param, the
  media token included.
- A transcoded stream is never requested inside its last second
  (`transcodeStartAt`). There is nothing left to encode there, and the element
  errors instead of ending.
- Every seek, every auto-rewind, and every resume after a pause longer than
  `TRANSCODE_STALE_PAUSE_MS` (30 s) goes through `reloadTranscodedAt`, which re-runs
  `loadTrack` at the target. After such a pause, the server or a proxy may have
  dropped the paused, back-pressured transcode.
  - `loadSeq` makes a stale `loadedmetadata` handler do nothing, when a second seek
    comes before the first source loaded.
  - `wantsPlay` keeps the play intent across the `loading` window, which now
    recurs on every seek.
- The snapshot's `position` stays **track-absolute**. `transcodedTrackPosition`
  returns `currentTime + offset`, clamped to the queue's known file duration. The
  encoder can run a frame past it, which would read as the next file's first
  instant. The duration always comes from the queue (`track.duration`), never the
  element.
- The rate is applied as `defaultPlaybackRate` *and* `playbackRate` (`applyRate`).
  The media element load algorithm resets `playbackRate` on every `src` change, and
  a transcoded seek is one.
- An `ended` well before the known end is the connection dying, which an unsized
  stream reports as a normal end. `isEarlyTranscodeEnd` catches an end more than
  `EARLY_END_SLACK_S` (10 s) short. The engine then reloads at the position instead
  of skipping the rest of the file. A second early end without
  `EARLY_END_MIN_PROGRESS_S` (5 s) of progress counts as the real end: a file whose
  audio is shorter than its probed duration.
- The Media Session gets a `seekto` handler for transcoded tracks only; direct
  streams keep the browser default. The handler goes through the store's seek, so
  the OS scrubber re-requests too. The engine also sets an explicit
  `setPositionState` with the track-absolute position and known duration, and
  clears it again once a direct track plays.

:::info[Why the offset keeps positions track-absolute]
Everything above the engine assumes `snapshot.position` is the position **in the
file**: `selectBookPosition` (`toBookPosition(offsets, trackIndex, position)`),
chapter detection, the `resumeFloor` save guard, progress saves, the sleep timer's
chapter targets and jump-undo's detector. If a transcoded seek let `currentTime`
restart at 0, every one of them would see the book jump backwards on each seek. The
save guard would refuse the saves, the chapter would read as the first, and a jump
chip would appear. Folding the offset in at the engine keeps the transcoder
invisible to the store.
:::

**Downloads.** A book that streams transcoded on the web must not be downloaded raw,
since its files would not play offline in that browser.

- `useDownloads.download()` refuses it (`webTranscodeFromCache`). That covers every
  path: the book page, the automatic download and keep-ahead.
- `useDownloadControls` exposes `needsTranscode`, so the control says "Can't
  download in this browser" instead of the generic "Downloads unavailable".
- A download already on disk stays removable. A failed one is blocked like a new
  one: only the Downloads page can clear it, with no Retry (see
  [Offline](offline.md#lifecycle)).

**The book page** shows `TranscodeNote` (`src/components/library/transcode-note.tsx`)
under the stats ("AC-3 audio is converted to MP3 for this browser"). It shows
exactly when `needsWebTranscode` holds, and never for a downloaded book.
`codecLabel` maps ffprobe names (`ac3` to AC-3, `wmav2` to WMA...) and falls back to
upper case.

## Elsewhere

- [The end of a book](end-of-book.md): finishing a book, what plays next, the
  automatic download of the book you start.
- [Podcasts](podcasts.md): an episode not on its server yet starts through the
  episode-fetch controller (`src/playback/episode-fetch.ts`), never `playBook`;
  `NowPlaying.episode` (a view field from `nowPlayingOf`) marks an episode for
  the cast, credits and download rules.
- [The sleep timer](sleep-timer.md): the timer, drift-offs, the grace card.
- [Player UI](player-ui.md): jump undo, time left, the companion, the controls,
  sheets, and the compact and full players.
- [Smart speed and Voice boost](audio-effects.md): the audio effects on every engine,
  and time saved.
- [Native integrations](native-integrations.md): CarPlay, Android Auto, the widgets
  and the sleep timer Live Activity.
