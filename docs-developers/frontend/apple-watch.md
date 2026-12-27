---
title: Apple Watch
description: "The standalone watchOS app (targets/watch/) and the phone's side (modules/audiosilo-watch, src/watch/): the target, the Foundation-only Core and its tests, starting to play and the spans, the phone-watch message contract, downloading a watch copy or the original files, how downloads check the connection and when the watch publishes its state, held books, the watch before its first unlock, the phone's ledger and the watch in Downloads, one WatchConnectivity delegate per side, the release check, and what paired simulators can't do."
---

A standalone SwiftUI watchOS 11 app: its own token, `device_id`, outbox and downloads,
talking to the server directly. The phone hands it a pairing token and books over
WatchConnectivity and nothing else. There is no sync relay through the phone. With the
phone in reach, watchOS already routes the watch's `URLSession` through it. The listener's
side is in the [User Guide](/users/listening/apple-watch).

The authoritative rules live in the frontend's `CONVENTIONS.md`, "Apple Watch app". This
page is the map.

| Piece | Where |
|---|---|
| The watch app | `targets/watch/` (Swift, not bundled by Metro) |
| Pure rules | `targets/watch/Core/` |
| Host tests | `watch-core/` (SwiftPM, with symlinks under `Sources/` to `Core/`, `Net/APIClient.swift` and the phone's `RowTransfers.swift`) |
| The watch's end of the messages | `targets/watch/Phone/PhoneLink.swift`, `Core/PhoneMessages.swift` |
| The phone's module | `modules/audiosilo-watch` (its `ios/` half; the `android/` half is [Wear OS](wear-os.md)): `WatchLink.swift`, `RowTransfers.swift`, `AudiosiloWatchModule.swift`, the `AudiosiloWatchAppDelegateSubscriber` |
| The phone's TS surface | `src/watch/`: `watch-model.ts` (messages and visibility, pure), `watch-rows.ts` (the Downloads rows, pure), `watch-ledger.ts`, `send.ts`, `use-watch.ts`, `watch-store.ts`, `original-quality.ts` and `watch-quality-dialog.tsx` (the quality choice), `link.native.ts` (iOS and Android), and `link.ts` (the no-op for web) |
| The phone's UI | `src/components/account/watch-card.tsx` (`WatchCard`), `src/components/downloads/watch-section.tsx`, the `'watch'` action in `src/components/library/books/book-actions.tsx` |
| The scheme | `plugins/withWatchScheme.js` |

## The target

`@bacons/apple-targets` (an exact pin, **last** in `app.json`'s plugins) adds
`targets/watch/` to the Xcode project at prebuild. It edits only the project, never the
AppDelegate, so `withCarPlay`'s exact-text rewrite still applies. `expo-target.config.js`
declares `type: 'watch'`, the name `AudioSiloWatch`, the bundle `.watchkitapp`
(`app.audiosilo.watchkitapp`), deployment target 11.0, and system frameworks only. No Swift
package or pod goes on this target (apple-targets #171).

Every file under `targets/watch/` is compiled into the target (a synchronized group), so keep
notes and fixtures out of it. `Assets.xcassets` is regenerated from the config's `icon`.

After prebuild adds the native targets, the finalized mod in `plugins/withWatchScheme.js`
finds `AudioSiloWatch` in the generated Xcode project. It uses `@bacons/xcode`'s
`createSchemeForTarget` and `saveScheme` to write a shared scheme that builds only the watch.
To build it for the simulator, run these commands from the frontend root.

```sh
npx expo prebuild -p ios --no-install
xcodebuild -project ios/AudioSilo.xcodeproj -scheme AudioSiloWatch \
  -destination 'generic/platform=watchOS Simulator' build
```

Build the phone scheme with `-destination` only, never `-sdk iphonesimulator`.

`Info.plist` sets `WKRunsIndependentlyOfCompanionApp`, `UIBackgroundModes: [audio]` and ATS
`NSAllowsLocalNetworking` with `NSLocalNetworkUsageDescription`, and no arbitrary loads. It also lists
`sync` in `BGTaskSchedulerPermittedIdentifiers`, or watchOS 27 logs a rejected registration. That key
doesn't make the [background refresh](#background-sync-and-signing-out) run. There is
no certificate override. A self-signed server is reached over its
[home HTTP](connect-and-addresses.md#pairing-at-a-self-signed-servers-home-http), with the same
home names as the phone.

## The Core boundary

`targets/watch/Core/` imports only Foundation, so `watch-core/` can compile it on the host. It also
compiles `Net/APIClient.swift`, which uses only Foundation and Core, and the phone's
`RowTransfers.swift`, which uses only Foundation. No Core file uses `APIClient`. The rest of `Net/`,
with `Storage/`, `Phone/`, `Playback/` and `UI/`, is the platform shell around it, and only Xcode
compiles that.

The watch is a **hand port** of the rules it shares with the player, so a change to one of
these changes both sides, with tests on both:

| The player | The watch |
|---|---|
| `book-queue.ts`, `transport.ts` | `Core/Timeline.swift` (file places); `ChapterNav` in `Core/PlayerRules.swift` (finding and stepping chapters) |
| `listening-sync.ts`, `listening-outbox.ts` | `Core/SpanRecorder.swift`, `Core/Outbox.swift` |
| `progress-sync.ts`, `place-reconcile.ts` | `Core/AckAndOffer.swift` |
| `server-address.ts`, `pairingFallback` | `Core/AddressPicker.swift` |
| `client-id.ts` | `Core/ClientHeader.swift` (`audiosilo-watch/<ver> (watchos)`) |

Sync is [Sync v2](../architecture/cross-repo-contract.md#19-listening-sync-sync-v2) with no
`PUT .../progress` fallback. A server without `listening_sync` and `"watch"` in `renditions` gets
the "too old" screen. A server without only the rendition (ffmpeg gone) still takes the
listening that waits.

The watch reads `GET /server`, `GET /addresses`, `GET /me/progress`, and the `/progress`,
`/item` and `/chapters` routes under `/libraries/{id}`. It posts to `/auth/exchange`, `/auth/logout` and
`/me/listening/sync`. Downloads use `POST`/`GET /libraries/{id}/renditions` and
`GET /libraries/{id}/stream` ([below](#downloading-a-watch-copy-or-an-original)).

## Downloading a watch copy or an original

On the phone, **Send to watch** for a book the watch doesn't list yet checks the book when the
watch's state has [`original_downloads`](#watch-state-watch-to-phone). The item must report AAC
and a known duration, and every file a positive size and an `.m4b`, `.m4a` or `.mp4` extension.
For a multipart book, `src/watch/original-quality.ts` also checks every part with AVFoundation,
four at a time, because the item reports only the first part's codec.

`OriginalAudio.isAAC` allows 10 seconds per part. JavaScript allows 12 seconds for the native
call to return and 30 seconds for the whole lookup, including the item request. If the item request
or a check fails, times out or the listener taps **Watch copy** during the check, the iPhone sends the
watch copy without asking.
For an eligible book, the dialog in `src/watch/watch-quality-dialog.tsx` shows the
total original size and the estimated watch copy size. Choosing **Original quality** adds the
digest to the [book message](#book-phone-to-watch). **Cancel** in the dialog, or closing the
checking toast (shown after 0.8 seconds), ends the send.

In the foreground, the watch reads the item and chapters. `RenditionPlan.originalSizes` checks
the book codec, file extensions and digest against the fresh timeline. A match sends the files
straight to the background `URLSession`, skipping rendition preparation and polling. A missing
digest or a failed check selects the [watch copy](../server/media.md#watch-renditions-medianewrenditioncache).

Both qualities use `GET /libraries/{id}/stream?path=<file>&download=1`. The watch adds
`rendition=watch` only for the watch copy. Both send the watch's token in
`Authorization: Bearer`, never `?token=`. The background session reuses resume data
only for the same URL and Authorization header (`RenditionPlan.canResume`). Otherwise the file
starts again.

**Resume data on disk.** When a transfer breaks, `DownloadResumeStore` (`Core/DownloadResumeStore.swift`)
saves its resume data in `downloads/.resume` (`Files.resumeData`), so a file broken before a
relaunch carries on from where it stopped instead of starting over. The data can hold the request's
bearer header, so the store is bounded: at most 32 files (`maxFiles`) of 256 KiB each
(`maxBytesPerFile`), the oldest evicted first, in the downloads directory that is excluded from
backup. Each file is keyed by book, copy folder and path. `take` reads and drops it in one step
when that file starts again, and gives nothing when the file's expected size changed since. The
watch drops a file's resume data when the file finishes, on a refusal, when the book is removed or
its files are forgotten, and all of it on a new token (`tokenReplaced`), on sign-out (`removeAll`)
and with a corrupt download index.

The watch reserves 200 MB beyond the space it needs for the remaining files. It saves originals
with numbered names that keep the lowercase container suffix, such as `000.m4b`. Watch copies
use numbered `.m4a` files. Playback reads the saved filename, including for older downloads.

If the [address check](#how-downloads-check-the-connection) confirms that the server returned 404
or 403 for an original file, `DownloadManager.forgetFiles` stops the book's run, cancels its
transfers, removes its downloaded files and their resume data, and clears
its file list (`DownloadRecord.forgetFiles`). That gives its tasks a new folder in their tag, so the
watch discards a late completion. A watch copy whose rendition list no longer holds the book's
files fails the same way.

A manual retry takes the quality asked for now (`DownloadRecord.retried`). **Try again** on the
watch asks for the watch copy. So does a phone Send again, which carries no
`original_files_sha256`: the phone asks about quality only for a book the watch doesn't list, and
a failed row is listed. When the failed copy was an original, its files, transfers and resume data
go as above, so the original's `NNN.m4b` files never stay beside the watch copy's `NNN.m4a`. A
retry with the failed copy's own digest keeps its files. If the item itself now answers 404 or
403, the book fails again with the same message.

When a phone message wakes the app, `AppModel.preparePhoneBooks` can start preparing a watch copy
before the listener opens AudioSilo. It needs a ready account, a loaded download index and a
server that supports watch downloads. It uses the away address, else the paired URL, from
`AddressPicker.unattended`, once that address is proven. It is asked within the wake's budget
(`PhoneBookWake.within`), and not at all with no book to prepare. A watch paired at its home
address with no away address waits for the foreground.

`AppModel.preparePhoneBooks` passes only queued watch copies (`DownloadRecord.preparesOnWake`), so an
original waits for the foreground. `PhoneBookWake` tries `POST /libraries/{id}/renditions` once per
queued copy while time remains. A failed file makes the book `failed`. Otherwise, a pending
or ready file makes it `preparing`. With only
missing files, an empty file list or no answer, the book stays `queued`. Before applying a reply,
the watch checks that it is still in the background with the same account and queued copy.
It saves a changed state in the download index and offers it to WatchConnectivity before the wake returns.

The server queues each rendition under `baseCtx` (`FileCache.Queue`) and can keep preparing
it while the watch app is closed. In the foreground, `DownloadManager` polls
`GET /libraries/{id}/renditions` and hands each ready file to the background session.
Once it knows the file list, a preparing row with no other message explains that another book may be ahead.

## The watch screens

**Setup** uses an inline navigation title for AudioSilo. The status and held books scroll
inside a clipped view below the navigation bar (`SetupView`).

**Home** lists held, queued, preparing and downloading books under **On the way**, above
**On this watch** and **Continue listening**. A downloading row shows the file count and,
when available, the percentage from `DownloadManager.percents` (`Labels.downloading`).
See [How far a book has come](#how-far-a-book-has-come).

`ContinueSection` filters out books already on their way. If that hides every row,
`ContinueOrder.status` points to **On the way**.
An empty list shows **Loading** during a refresh or **Nothing in progress** after a successful
read. A failed refresh shows the problem alongside any visible cached rows.

On both watches, while Home is active and shows "Can't reach your server.", **Continue listening**
retries after about 10, 20 and 40 seconds, then every 60 seconds while the warning lasts.
Each retry uses the current account's addresses: a live proof, the paired URL's proof renewed
when the regular address check would skip it, or that check. Leaving Home or going to the
background stops the retries, and so does lowering the wrist on Apple Watch.

In the foreground a fresh proof clears the warning over cached rows and starts a read at once
(`ContinueListening.reachedServer`). It does neither while a read is running or after a retry's
read failed: then the warning waits for the next retry. With no rows, Home waits for a
successful read before showing an empty list.

`continue.json` stores each `ContinueRow`: the whole `ProgressRow`, `last_span` included,
with the title, author and `metadataReadAt`. The decoder also accepts older rows with flat
progress fields. It defaults a missing version to zero and treats a missing read time as due
for refresh. If the watch cannot reach the server before play, the resume rules take the newer
(by version) of this stored progress (`keptPlace`, with any saved speed and device ID) and the
place the download kept when it started (`ItemCache.serverPlace`).

`ContinueListening.refresh` reads `GET /me/progress` and selects up to ten unfinished books
with a positive position, most recently updated first. On foreground refresh, it fetches
`/item` for rows whose last successful metadata read is missing, at least 24 hours old or
dated in the future. The **Refresh** button requests fresh titles and authors for the whole list.
If an item request fails, the row reuses any cached details and takes the latest progress.
A fresh read with a blank title keeps the title shown: the row's before the refresh, else the
item cache's, else the folder name (`ContinueRow`'s `shown`, looked up only for a blank read).

After a successful item read, `ItemCache.refreshTitle` updates the cached book's title and
author. It preserves the files, chapter offsets and saved server place. `DownloadManager.refreshTitle`
also updates the download record when either field changes. **On this watch** shows its title,
**Now playing** takes it when the book next loads (not while it is already the loaded book), and
`watch-state` carries the title, not the author, to the phone.

**Now playing** shows a chapter heading above the book title only when the two differ
(`NowPlayingTimes.heading`). `Timeline.hasChapterChoices` shows Previous, Next and **Chapters**
only when the timeline has more than one chapter. On a single-chapter timeline the skip, speed
and sleep controls still work.

`Skips.figures` gives the elapsed and remaining audio time for the chapter. At speeds other
than 1x, `Skips.wallClockLine` also shows the wall-clock time remaining, using the phone's
wording (`formatTimeLeft`).

## Playing and syncing

Both watches follow the phone's [tie rule](playback.md#the-tie-rule) for files
that share a start (a file the server holds at duration 0), and run its shared
vectors ([Tests](#tests)):

- `WatchAudioEngine` passes the playing file and the timeline's offsets to
  `NowPlayingTimes.of`, which finds its chapter with `ChapterNav.index`. In a book
  whose files share a start, a chapter's length runs to the next chapter in its own
  file, else to its own end, else to its file's end when that is known. With none,
  Now Playing shows no length for it.
- When files share a start, `ChapterNav.step` steps Previous and Next in file order,
  from the playing file and the seconds into it, as the
  [phone's transport](player-ui.md#rings-the-transport-and-titles) does. A chapter
  that maps to no file stands where a seek to its whole-book start lands
  (`Timeline.locate`, preferring the playing file). When no two files share a start,
  it uses whole-book seconds.
- A chapter tap or a step between tied files gives `WatchAudioEngine.seek` the
  chapter's file path and in-file start. `Timeline.resumePlace` resolves those to a
  queue index and seconds. For a scrub given only book seconds, it prefers the
  playing file among tied files.
- A skip goes by play order (`Timeline.skipPlace`), as the phone's
  [skips](playback.md#the-tie-rule) do.
- A move behind in play order is `moved_back` (`SpanRecorder.move` with `behind`,
  `Timeline.placeBehind`), so a step into a later file that shares a start is a
  `jump`.
- The End of chapter sleep timer (`SleepTimer.arm`, on both watches) follows the
  phone's [`chapterTimerTarget`](sleep-timer.md#an-end-it-can-reach), with the book's
  end allowed: it takes the timeline and the playing file and keeps the ends
  `Timeline.endsReachable(from:)` and `Timeline.bookEndReachable(from:)` keep. With no
  end left it arms the 15-minute timer. The playing file and its seconds come from one
  reading (`located(b)` on the Apple Watch; on Wear `where()`, else `locate(position)`),
  so just past a file of unknown length the last tick's seconds still belong to the file
  before.

**Starting to play** (`Playback/WatchAudioEngine.swift`):

- **The first audio.** Now Playing shows a cancellable spinner during session activation and
  while the queue settles at the requested place. Once the player is running and its position
  advances from that place, `WatchPlaybackState.heard` returns the starting position.
  `audioBegan` opens the listening span there and the control shows Pause. If the queue fails
  to settle or advance within 30 seconds, `watchStart` stops the attempt and asks for Play again.
- **A refused start.** A start the player refused before its audio moved is often the system
  pausing it: Siri, a call or an alert, whose interruption `began` can arrive up to 2 s after the
  pause, or headphones that went away. So the "couldn't start" message waits
  `StartRefusal.INTERRUPTION_SLACK` (2 s, `Core/StartRefusal.swift`), on the engine's own timer.
  An interruption's `began`, or a route change whose old device is gone, within it makes the pause
  the system's: nothing shows. The stamps are a monotonic clock's (`StartRefusal.Stamp`), so a
  clock step within the slack can't read Siri's pause as a failed start. `StartRefusal` is Apple
  Watch only: Wear OS reads Media3's reasons (`SystemPause`).
- **After a call or Siri.** `InterruptionResume` remembers whether playback wanted to continue
  when the first interruption began. An overlapping interruption increments the count and keeps
  that first decision. Playback can resume once, after the last interruption ends, if every end
  reported `shouldResume`. A hold or a manual Play clears the pending resume.
  The engine checks for the same single external output (by port UID) and no active call in
  `CXCallObserver` before and after activation and when starting the queue. A route change can
  stop an automatic start and release the session. The watch speaker needs a manual Play.
- **Headphones disconnected.** A route change with reason `oldDeviceUnavailable` or an
  interruption with reason `routeDisconnected` clears any pending resume and pauses a playing
  or settling queue. Reconnecting the headphones leaves that queue paused until Play.
  A Play the listener tapped that is still activating the session keeps the output activation finds.
- **A media services reset.** `mediaServicesReset` ends active listening at the last audio
  advance and replaces the player and its observers. A book that was playing, starting or
  activating asks the listener to play again. A paused book keeps its message. The next
  Play rebuilds the queue at the saved place, preferring the old queue's file when files share
  a start.
- **A file that fails** stops the book. `AVQueuePlayer` can move on to the next item before the
  failure arrives, so `WatchQueuePlaces` (`Core/PlaybackAttempt.swift`) keeps each file's own last
  observed seconds for the life of the queue. `fail` takes the failed file's place (`dropped`), or
  the current or last observed file for a start that timed out or a media services reset. A file
  that failed before its first tick starts at 0. The span ends where the audio last moved in or
  before that file (`lastAdvance`), not at the moment of the failure, and the next Play builds the
  queue from that file at its own seconds.
- **A system pause** (`WatchPause.system`, `Core/StartRefusal.swift`): an interruption's `began`,
  headphones gone, a failed file or a refused automatic resume. Its notice can come after the
  audio stopped, so it closes the span and stamps the place at `lastAdvance`, when the audio last
  moved. `SpanRecorder.close` keeps that end between the span's start and now. The listener's own pause
  (`WatchPause.requested`) uses the time of the tap.

**Resume** (`Resume.plan`, `Core/PlayerRules.swift`) follows the phone's
([Resume protection](playback.md#resume-protection)) on the watch's clock. It moves
these server times back by `clockSkewMs`: another device's `updated_at`, a finish's
`finished_at`, and the time of the watch's own row when the server sends no
`last_span`. The skew is 0 until the answer to a foreground batch measures it (a single-event retry's or a background upload's
never does). Unlike the phone, which weighs the times alone, another device's row
replaces the place here only when it is newer and its version is above the watch's
acknowledged one, and an unfinished row with no device id never does.

The watch's **own row** (its device id) replaces the place it keeps only when all of
these hold:

- The row is unfinished, and its version is at least the acknowledged one.
- Its position is more than 0.01 s (`Resume.REMAP_SLACK`) from the place kept. The
  server can move a row by less when it puts it on its own file order, and the place
  kept knows its file.
- The place kept doesn't [follow the row's cut](#a-place-that-follows-the-rows-cut).
- The row is newer than the place kept.

When the server sends
[`last_span`](../server/api/reference.md#get-apiv1meprogress), newer means the
span's `ended_at`, already on the watch's clock, is more than 1 ms
(`Resume.SAME_MOMENT`) after the local place. Both watches compare in whole
microseconds. A row without `last_span` (from an older server, or written since by
anything but a listen) keeps the earlier rule: the row's `updated_at`, moved back by
the skew, is later than the local place.

The span is read first because the row's `updated_at` carries the batch's
[clock shift](../server/api/reference.md#how-a-batch-is-applied), which includes
the request's time on the way. A seek made just before a reload could read as
older than the cut before it, and so could a skip back made offline before a
background upload landed.

A row whose `position` is more than `Resume.REMAP_SLACK` from
`last_span.to_pos` was moved onto the server's file order and carries no file, so
it never replaces a place kept here. With no place kept, the row is the place to
start from, as any row is.

When the watch takes its own unfinished row, that row becomes its place
(`LocalPlace.taken`), so the place stays even if the next play saves none. The place is
dated by the span's end when the row has one, else by `updated_at` moved back by the skew,
and never later than now. Without that limit, a server ahead of a watch that has measured
no skew yet, or a watch clock set back since, would date the place in the future, and it
would beat what is heard next.

Both Cores run the shared vectors in `resume-own-row.json` and `own-row-date.json`
(`watch-core/Tests/WatchCoreTests/Fixtures/`).

#### A place that follows the row's cut

A seek made offline after a cut must stay when the watch's clock is set back in between,
when the answer to the cut is lost, or when the server sends no `last_span`. The times
alone can get those cases wrong, so `Resume.plan` first looks at the book's events still
waiting in the outbox and goes by their order (`followsCut`, fe#459).

The place kept follows the row's cut when it is where the book's last heard event still
waiting ended: less than 1 s away (`Spans.EMPTY_SPAN`), and in the same file when both name
one. One of these must be true too:

- That event was made on the row's version or a later one, so the watch already had the
  server's answer to the cut.
- The cut itself still waits because its answer was lost. The watch finds it by the row's
  `last_span`.

In every other case the times decide. An event from before the row proves nothing, since
the outbox's file can hold old events when a full disk stopped its writes. Neither does a
place anywhere else, since the writes after it can have failed.

#### The book's end

A place at the end (or a finished row taken) starts the book again
from 0, with an `unfinish` and a `restart` span. `Resume.plan` takes the timeline and asks
`Timeline.atEnd(position:file:filePos:)`, which reads the place where it will resume
(`resumePlace`):

- A place in a file of the book is the end only when every file from that one to the
  last has a length the server lists (`Timeline.bookEndReachable(from:)`). This is the
  phone's rule ([A place at the end](end-of-book.md#a-place-at-the-end)). The server
  lists a file it could not measure at 0 s. A place in such a file can count past the
  next file's start, and past the book's total, while still in that file. So it resumes
  there.
- A place with no file goes by whole-book seconds. That is a server row, or the total
  the watch keeps for a book played to its end. It resumes instead of restarting where
  `Timeline.locate` puts it:
  - in a file with a length, when a later file has none, since the book goes on past
    the total;
  - in a file with no length, past the total;
  - in a last file with no length, short of a total that a chapter end raised past
    that file's start.

A chapter end inside a last file with no length raises the total. It doesn't give that
file a length (`lengthOf`). The `resume` cases of the
[shared vectors](playback.md#the-tie-rule) say which places restart.

#### Spans

Spans follow the phone's rules
([Listening spans](playback.md#listening-spans-sync-v2)), except that the watch cuts every 15 s
while its last sync answered. A bare move and a move to nowhere are the phone's
(`Spans.isBareMove`, `Spans.movesNowhere`; the phone's `spanIsBareMove` and `movesNowhere`).
The watches store every span when it opens, and the phone a move's, so a move that a kill cut
short within the 5 s keep is recovered. The next span takes the move's reason (`recoveredMove`)
when it is that book's and a resume from this watch's own place, not when `Resume.plan` took the
server's row (`loadsFromRow`). The move is kept on disk too (`open-span-move.json`,
`OpenSpanStore.saveMove`) until a span opens, so a launch that ends before the book plays (a
background wake) leaves it to the next. It leaves the store only once that span is stored, and
leaving the account forgets it. A move, a Stay or a cut while playing closes the
span into the outbox, and the stored span is replaced by the next one in a single
write (`SpanRecorder.close`'s `clearStore`).

#### A clock set back

Both watches time the 5 s keep and the 15 s cut by the wall clock. While the clock reads
behind the last keep, a keep is due at once and then every 5 s again (`Spans.due`), so a
kill loses about 5 s at most. The checks for a minute's pause (`PICKED_UP_AFTER`) and for
the offers' 10-minute throttle use `Spans.due` too.

The 15 s cut is not made while the clock reads behind the last one (`Spans.cutDue`). Such
a cut would end the span at its start, on the later clock. The server orders a batch by
its ends, so it would put the book back there. The span stays whole until the clock
catches up, or until a pause, a move, a speed change, a Stay or going to the background
closes it.

#### Resume records

`Outbox` keeps each book's newest resume record in `sent-places.json`, so the place
survives once the listening behind it is sent. It writes the record as it queues the
event, before either uploader sends it. A record is one of:

- `heard`: the place of the last heard cut;
- `finished`: the book's finish;
- `removed`: the marker left by a removed download or by a finished server row the watch
  took. It keeps older listening still in the outbox from restoring a place.

Each record has an `id`: its event's, or the removal's own. A removal can also have an
`over`, the id of the book's last cut or finish still waiting when it was removed.
Records from an earlier version have neither and still read.

A span keeps the id of the book's newest record as it opens (`OpenSpan.after`). At the
launch after a kill, `Outbox.restorePlaces` takes the span the kill left over the record
its `after` names, whatever the clock says (`OpenSpan.follows`). So the place survives a
kill before the first cut in these cases:

- the listener downloaded the book again after removing it;
- the listener started the book again after a finished server row;
- the last cut or pause was sent, then the clock was set back.

Any other span is compared with the record by time, and loses to a `removed` marker.

Four more rules apply at that launch:

- **Which record is newest.** The outbox's last cut or finish replaces the one in
  `sent-places.json` when it surely came later (`overtaken`): the record's own event, or
  the one `over` names, waits in the outbox before it. Otherwise the later by time
  stands, and a `removed` marker over both. The two can differ when a full disk held the
  outbox's file back.
- **A book still marked removed** loses its place in `places.json` too, since a full disk
  can have held that removal back. A marker with no `id` leaves `places.json` as it is.
- **Which events are the recovered span's.** The watch weighs the queue by its order and the
  recovered span by time, so it tells the two apart by event id, not by count. Saving the span
  can bring back an outbox that didn't read at launch, and those events join in front.
- **A record of the same moment as the place kept** (at most 1 ms later) doesn't replace it
  (`LocalPlace.newer`). The Apple Watch rounds a cut's time to the millisecond when it
  writes it, so a cut can read as later than a speed change made right after it. The new
  speed then survives a kill. Wear OS cuts the fraction off instead, so it needs no such
  allowance.

A record is dropped once none of its book's heard listening waits in the outbox and
`places.json` holds what it says (`Outbox.placesSaved`, `PlaceStore.saved`).

#### Skipped audio, Jump, Stay and offers

**Audio passed over.** A span never counts audio the player passed over, and never runs
backwards (both watches, `Spans.passesOver` and `Spans.end`, shared cases in `span-ends.json`).
`AVQueuePlayer` can skip a failed file before its failure arrives, so a 15 s cut in that gap
would count the rest of the failed file as heard. The span ends where it was last seen, never
before its start, when the place is:

- further on than the wall clock since the span was last seen allows, at the span's speed plus
  `Spans.SKIP_SLACK` (3 s). A wall clock set back says nothing either way, and the place is taken.
- behind the span's start: a failed file's last tick after a cut moved on, or a file of unknown
  length, which starts where the one before it did.

Either way a cut opens the next span where the player is. A `keep` that finds such a skip cuts
too, so a span offline (cut only after `MAX_SPAN`) goes on counting what is heard after it.

**Play running on past a file of unknown length** follows the phone's
[run-on rule](playback.md#listening-spans-sync-v2). The engine hands every tick
while playing to `SpanRecorder.playsOn`. When play has gone on from the open span into a
later file whose whole-book seconds are behind the span's end (`Timeline.playsOnBehind`,
with the play order from `PlayingBook.timeline`), the span ends at the earlier file's last
tick and the next opens in the new file as a `jump`. When the earlier span closed some
other way first (a 15 s cut, a Wear stall), the span that opens in the later file is a
`jump` too, until the next load (`prepareStart`). On the Apple Watch, `AVQueuePlayer`
can skip a failed file before its failure arrives. Nobody heard that file, so the check
does not run once the player is past a failed file, and the failure ends the span instead.

**Jump.** When the listener accepts another device's place for the loaded book, `SpanRecorder.move`
closes the old span using the version acknowledged before the Jump, then acknowledges the offered
version in memory.
While playing, it opens the new span on that version before the engine saves the target place.
While paused, the engine saves the target place before the recorder emits the move on that version.
`AppModel.jump` writes the acknowledgement to disk after the move, so a restart cannot apply the
new version to listening at the old place.

**Stay** is the phone's too ([Stay wins](playback.md#stay-wins)):
`SpanRecorder.standBy(..., stay:)`, gated by the cached `/server`'s `listening_stay`
(`AppModel.takesStay`), and `Spans.carried`. `Outbox` reads the flag as it builds each
request, a single-event retry's and the background upload's too, and sends a queued
`stay` as a `jump` while it is off. As on the phone, a `stay` refused alone with a
`400` (a server rolled back under a stale cached `listening_stay`) goes once more as a
`jump`, and the server's `/server` is asked again once (`Outbox.onStayRefused`, the
phone's `sendOneByOne`). A batch's events are sent in order. A v2.6.0
server's `rejected` `invalid` inside a 200 moves the `stay` to the couldn't-sync
list.

**Offers** (`Core/AckAndOffer.swift`) follow the phone's
[throttles](playback.md#offering-another-devices-place-sync-v2), its held-listen
repeat included:

- `AckRules.heldListens` names the books where an answer kept the stored row over a
  listen from here: `diverged` with `kept: "stored"`, or `not_applied` with
  `resume_behind`. A held `stay` (sent as a `stay`) offers the kept place again at
  once. A `stay` that went as a `jump` is judged as a listen.
- After a held listen, `OfferThrottle.offer` offers that row again once the listener
  has played or moved since it was last offered (`LocalMoves`, the engine's count of
  plays and moves), past the once-per-launch and 10-minute throttles. A pull alone
  never brings it back.
- An offer made by the pull before a Play belongs to that play
  (`LocalMoves.askingPlay`), so the same play's held span does not offer it again.
- After Stay, a move made while the offer showed is the Stay's (`OfferThrottle.stayed`),
  so only a later one offers the place again.
- The offer is a sheet with no timeout. When the listener swipes it away unanswered
  (`AppModel.ignore`), `ignoreOffer` notes its key in `BookAck.ignored` and
  acknowledges nothing. Jump and Stay note theirs in `answered`. Only a held listen's
  new play or move offers an ignored key again. An answered key is never offered
  again.

`ignored` is an additive field of `acks.json`. A file from an older build, whose closed
offers sit in `answered`, decodes unchanged. None of this adds to the phone-watch
messages.

### How the watches check an address

Before sending a session token, both watches check the server's identity at the address,
even when it is the only address. If no address answers as the account's server, the watch
says it can't reach the server and keeps the account signed in. A sign-in proxy must let
the `/api/v1/` paths through, including `GET /api/v1/server`, because the watch sends no
proxy headers. See also the [phone's address rule](connect-and-addresses.md#the-pick-rule-srclibserver-addressts)
and [how the watches choose a pairing address](#choosing-a-pairing-address).

- **The pick** (`AddressPicker.candidates` and `pick`, both watches, shared cases in
  `address-pick.json`) asks home, then away (else the paired URL). With no home address it asks the
  paired URL, then an away address that is another one, so a sign-in that moved on to away stays
  there until the paired URL answers. The first that answers with the account's `server_id` is the
  pick. When none does, the watch acts as if offline. An address has 2.5 s to answer, and the last one
  left to try 10 s (`patientProbe`). With a home address, and nothing proven or under 15 s of the
  proof left, the address to fall back to is asked beside home and used as soon as it answers, unless
  the pick is home.
- **What counts as an answer.** Both watches check `GET /server` without a token. The check can
  follow an HTTP to HTTPS redirect on the same host, including one to a custom HTTPS port.
  It stops before contacting another host, changing ports within the same scheme or returning to HTTP
  (`AddressPicker.probeRedirect`, shared cases in `probe-redirect.json`). If the exact, nonempty `server_id` matches, the watch sends
  the pairing token and subsequent signed-in requests directly to the base that answered, including
  its HTTPS port and path. A successful exchange can also establish the initial pick.
- **What follows a redirect** (both watches, `AddressPicker.followsRedirect`, shared cases in
  `redirect-followed.json`). A POST (the exchange, a sync, a rendition request, a logout) follows
  a 307 or 308 within its original scheme, host and port, or from HTTP on port 80 to HTTPS on
  port 443 of the same host. A 301, 302 or 303 would make it a GET without its body, so it is not
  followed. Nothing is sent to the refused target. Any 3xx not followed, whatever the request, is no answer: listening and
  the pairing token are kept, a Wear logout waits, and nobody is signed out. Only the Apple Watch's
  tokenless ask takes one as something else answering, so it drops what is remembered there (below).
- **The token on a redirect.** A GET can follow a redirect anywhere, but its token stays at the
  original scheme, host and port. OkHttp does that itself. watchOS drops the token on every redirect, so
  `Core/Redirects.swift` puts it back on one that stays there. In the app's own requests a server's 401
  to a request whose token a redirect dropped counts as no answer.
  Every request the app makes itself goes through `Redirects.data` (Wear:
  [its interceptor](wear-os.md#sign-in)), and a new one must too.
- **A background session's redirects can't be refused.** The system follows them without asking its
  delegate. The token doesn't go along, but an upload's body does on a 307 or 308. An answer
  that came by a redirect the rule above refuses is not the batch's (`BackgroundSync.outcome`, `itself`),
  so the events stay in the outbox and the address is asked again (`AppModel.recheck`). A background
  download follows as a GET, and one whose redirect ends in a 401 that counts (**Whose a 401 is**,
  below) still fails its book as signed out.
- **How long a proof lasts.** Both watches measure 90 seconds from the start of the check on a
  clock that runs through sleep (`AddressPick.PROOF`). They ignore a reply read 90 seconds or
  more after the request began, even one naming another server: it neither confirms nor ends a
  proof for the configured address or its HTTPS redirect target.
  A proof ends sooner if a fresh check times out, returns HTTP 408, 429 or any 5xx, or finds
  another server or none (a refusal, a page or a redirect not followed). An unconfirmed 401
  also ends it (`disproved`). Signing in or out clears the proofs, and backgrounding clears
  home's (`AddressRouter.leaveHome`). An answer requested before a disproof cannot restore
  the proof. Proofs are kept in memory only.
- **Each request asks first.** `client()` is nil while no address is proven. A client outlives
  neither its address's proof nor its session. Before it sends, each of its JSON requests asks `holds`
  (`AddressPick.holds`, Wear `AddressRouter.holds`), which probes nothing, and fails as offline when
  the answer is no.
- **What waits.** `AppModel.provenClient()` joins the pick under way or starts one. When going to the
  background drops the one it started, it starts one more on both watches
  (`AddressPick.proven`, Wear `AddressRouter.proven`), so a Send again can still ask `GET /me`.
  Refresh and a book's run use `serverClient()`, which throws why there is none. That is the sign-in
  proxy's refusal when the proxy turns the tokenless ask away with its own 401 (`APIClient.whyNoAnswer`),
  else no answer. With no answer, Refresh says "Can't reach your server." and a book waits on the
  connection. The outbox counts a failed attempt (`NoServer`).
- **Ending a session.** On **Sign out** or an account switch, the Apple Watch asks the account's
  addresses again with a tokenless `GET /server`, because it may have joined another network since the
  last answer. It asks the pick first while its proof holds, for up to 10 s, then the rest of
  `AddressPicker.candidates`, home included (`AddressPicker.logoutBase`). It sends one
  `POST /auth/logout` to the first that answers with the account's exact, nonempty `server_id`, or
  none if no address does. Nothing waits for this, and the watch saves no logout for retry, where a
  Wear OS watch [does](wear-os.md#sign-in). A session issued as another server or user than the pair
  names (`WrongServer`) ends the same way, at the address that issued it and only where that answers
  as the issuer (`APIClient.endStray`).
- **When it asks again.** `AddressRouter` asks every 90 s (`HOME_RECHECK`) in the foreground while
  nothing has answered, while there is a home address, or while away stands in for the paired URL
  (`AddressPicker.rechecks`).
- **In the background** an Apple Watch asks no home address while another is known, except to end a
  session. A Wear OS worker [makes its own pick](wear-os.md#sync), home included. A watch that knows
  only a home address asks it for each `provenClient()`, and it never becomes the pick. The background
  upload goes to the away or paired address, never home (`AddressPicker.unattended`), and is built only
  once that address is proven (`AddressPick.proves`) or, with nothing proven now, when it is remembered
  (next point). The system's own later send or retry can't be probed, and neither can a background
  download's.
- **What is remembered** (`AddressPicker.remembered`, shared cases in `unattended-upload.json`). Only
  the Apple Watch's background upload uses this: no request the app makes itself, no download and
  nothing on Wear OS does. The address must be `https`, must not have home's scheme, host and port,
  and must have answered as the account's server earlier in this sign-in. `ProvenAddresses` keeps that
  in `proven-addresses.json`, written when a pick, an upload's ask or a sign-in's exchange proves an
  address. All of it is dropped at a sign-in, a sign-out, a Send again or a changed away address. One
  address is dropped when the check finds another server, a page, another refusal (a 403, say) or a
  forbidden redirect. A timeout, HTTP 408, 429 or any 5xx is no answer (`APIClient.answerAt`): it ends
  the live proof but drops nothing, so the background upload can still use the remembered address.
  An upload already handed over to an address disproved this way, to an away address the account no
  longer has, or to the old paired URL after a Send again with another one, is taken back
  (`SyncUploader.cancel`). One whose task isn't made yet gets none (`UploadTurn`). A sign-out, or a Send
  again that exchanges a new token, takes back every upload handed over, whatever its address
  (`ProvenAddresses.end`). The events stay in the outbox.

**The kept `/server` is this server's.** `checkServer` turns down a `/server` answer whose
`server_id` is missing or isn't the account's (`AddressPicker.isThisServer`, both watches,
shared cases in `server-check.json`), so an address that now reaches another server can't
change whose a 401 is or put up the "too old" screen. An answer from another server that an
earlier build kept is dropped at launch (`readKept`; Wear `keptServerOf`). The phone makes the
same `server_id` check ([`acceptsServerAnswer`](connect-and-addresses.md#the-pick-rule-srclibserver-addressts)).

**Whose a 401 is.** A watch can't send proxy headers, so it ports the phone's
`unauthorizedOrigin` for a request without them (`Core/UnauthorizedOrigin.swift`; shared cases in
`watch-core/Tests/WatchCoreTests/Fixtures/unauthorized-origin.json`, which `client.test.ts` reads
too):

1. A 401 marked `X-AudioSilo-Unauthorized` is the server's.
2. On a server whose last `/server` answer said `unauthorized_mark`, an unmarked 401 is a sign-in
   proxy's, whatever its body.
3. Otherwise the body decides. Every refusal the server sends is JSON with an `error` string, so
   a page, an empty body or other JSON is the proxy's.

`APIClient` carries the flag (`marksUnauthorized`, from the kept `/server`) and sets
`APIError.fromProxy`. A sign-in knows the flag only when the kept `/server` is the pair's
server. A proxy's 401 never signs out:

- A book fails with `UnauthorizedOrigin.REFUSED` (`RenditionPlan.Refusal.proxy`), and Try again
  asks afresh. Unlike a book failed as signed out, a new token does not take it up again
  (`RenditionPlan.resumesWithNewToken`).
- Continue listening shows the same words.
- At sign-in it leaves the pairing token unused. The [pairing address rules](#choosing-a-pairing-address)
  determine which address the watch can try next.

A 401 to the session's token counts only while its address still answers as the account's server.
The watch asks the address again with no token (`UnauthorizedOrigin.stands`, shared cases in
`unauthorized-server.json`). When another server answers there, or none does, the 401 is thrown as
no answer and the address's proof ends. A proxy's 401 stands with no answer too. A
[background download's 401](#how-downloads-check-the-connection) follows the same rule.

The background download (`BackgroundDownloads`) reads the flag from `ServerCache`. A refusal whose
body file can't be read (before the first unlock) counts as the server's unless the server marks
its 401s (`APIError.downloadRefused`), so a new token still takes that book up again. The watches
port only the 401 half of the phone's rule: a proxy's 403 fails a book as gone. The Apple Watch's
background download asks first, so its 403 does that only when the
[download's address check](#how-downloads-check-the-connection) finds the server there. Wear OS
asks nothing more than the 90-second proof before a 403.

### Background sync and signing out

**Background sync.** Going to the background cuts the span. Once the address is proven (the app
is kept running for that, `BackgroundSession.keepingAlive`), the watch queues the outbox's first
chunk with `clock_offset`. It also requests an app refresh. With no address proven now, as after
a run without the phone, it hands the upload to the system only for a remembered address
(above), and the system sends it when a network appears. Otherwise nothing is handed over. That
listening is then sent when a later span closes while the app still runs, or when the app is
opened. The refresh is asked for 15 minutes ahead (`REFRESH_INTERVAL`), but watchOS runs it only
for an app with a complication on the active watch face. AudioSilo has no complication, so the
request is refused and nothing should count on it. (Seen in the watchOS 26.5 and 27.2 simulators,
and not yet checked on a real watch.) A refresh is scheduled before a
background send, since the wake can end during it, and by a background launch that reads back
listening a crash left (`scheduleRecovered`). Replays are safe (event ids are the idempotency keys). An answer that
arrives on a wake is applied like a foreground one, for the account it was sent for. An upload's
401 signs nobody out. After any answer that is not the batch's, the watch asks that address again with
no token (`AppModel.recheck`). If something else answers there, the address is no longer proven or
remembered. With no answer to that ask, it is dropped only when the upload's answer was that address's
own 401 and reads as a server's. The upload's tag (`SyncUploadTag`) records that account, the event ids
and whether the body sent a `stay` (`sentStay`), so the wake judges a held Stay by what was sent.
In the foreground the watch sends the outbox at launch, on the foreground, after each closed span, and every 60 s while
events wait. It never gates on `NWPathMonitor`, which was seen reporting `unsatisfied` while
`URLSession` worked. It tries, and a failure with no answer means offline.

The foreground and background sends build the same JSON `POST /me/listening/sync` request,
with the watch's client header and bearer token, in `APIClient.listeningSyncRequest`. `syncListening` sends it
directly, and `SyncUploader.enqueue` moves the encoded body to a file for the background
`URLSession` upload.

**Signing out, or replacing the account,** is blocked while events wait unless the listener
discards them (`Core/AccountRules.swift`). Both delete the account's downloads, held books,
places and resume records. `DownloadManager.removeAll` drops the downloads without marking each
book as removed, since `places.json` and `sent-places.json` go whole right after. A JSON file that
can't be removed is emptied in place (`JSONFile.write(nil)`). If `sent-places.json` still names
another account, it counts as none and is written over.
A `pair` for the account already signed in is a Send again, which keeps the token when the server
still takes it ([`pair`](#pair-phone-to-watch)).

## Tests

```sh
npm run test:watch    # swift test on watch-core/; skips, and passes, without swift
```

`.github/workflows/watch.yml` runs it on a macOS runner when `targets/watch/**`, `watch-core/**`,
`modules/audiosilo-watch/ios/**` or the script change, since the Linux `ci` job has no Swift toolchain.
`TimelineTests`, the phone's Jest tests and Wear's JUnit tests all read
`watch-core/Tests/WatchCoreTests/Fixtures/timeline-ties.json`, the
[tie rule's shared vectors](playback.md#the-tie-rule). The watches also run its
`playsOn` cases (`Timeline.playsOnBehind`), its `resume` cases (`Timeline.atEnd`) and its
`sleep` cases (`SleepTimer.arm`).

The other Swift tests carry the TS test vectors too. They cover the rest of the
timeline, spans, the outbox, acks and offers, addresses, message decoding and encoding, the rendition plan, held books, the `remove` decision, `StatePublication`,
the download percent (`DownloadProgress`), a refused start (`StartRefusal`), `AccountRules` and
`JSONFile.load`, the shared download check (`DownloadProbeTests`), staged download events and
orphan folders (`DownloadIndexJoinTests`) and overlapping interruptions (`InterruptionResumeTests`).
`RowTransfersTests` covers which of the phone's transfers count as failed.
`WatchScreenTests` covers the Continue status, chapter headings and chapter
controls, a blank title falling back to the folder name, `TitleRefresh`, old flat Continue rows,
and a failed item read that keeps the book's details while taking the new progress.
`AddressProofTests` covers which HTTPS base gets the token, when a gateway error ends a proof, and
when a download is kept or cancelled and then waits for a newly proven address.
`AddressAndMessageTests` and Wear's `AddressAndMessageTest` read `probe-redirect.json` (same-host
upgrades, custom ports, downgrades, another host).
`RedirectsTests` and `LogoutTests` send real requests to a local server. `LogoutTests` also checks the
order a logout asks the addresses in.

The phone's side is ordinary Jest with the module mocked ([the list](testing.md#whats-covered-today)).

Neither proves anything about the rest of the shell. How to run the app on a simulator, including the
`DEBUG`-only launch variables (`AUDIOSILO_DEBUG_PAIR`, `_BOOK`, `_REMOVE`, `_PLAY`, compiled out
of release, with `scripts/watch-debug-pair.mjs` to mint a pair) is in `CONVENTIONS.md`. Reaching
any screen beyond Home needs a tap: `simctl` can't, `idb ui tap` can.

### What paired simulators can't do

**`transferUserInfo` does not reach the watch between paired simulators, and the phone can't
tell.** It was seen with Xcode 26.6, and with a bare control app, so it is the simulator and not
this code. With the watch simulator up, the transfer finishes at IDS level, so it leaves
`outstandingUserInfoTransfers` and the Downloads row reads "Delivered" within seconds, but the
watch never receives it. With the watch simulator shut down, it times out after about 30 s and the
row reads as failed. Don't take "Delivered" on a simulator as proof of anything.

`sendMessage` and `updateApplicationContext` can deliver on simulators. Testing the queued
`transferUserInfo` fallback for a `pair`, or delivery of a `book` or `remove`, needs a
**real device**. `AUDIOSILO_DEBUG_BOOK` and `AUDIOSILO_DEBUG_REMOVE` stand
in on a simulator, entering at `AppModel.receive` as a received message does, but past
`PhoneLink`'s own checks ([the request age](#request-age-on-both-watches) and the marked
`pair_in_context` copy), which they skip.

The simulator may send the app to the background after about a minute without input and stop its
audio, so background playback needs a device too. On real hardware (TestFlight builds 28 and 29),
playing on after a crown press, the route picker and one-time speaker question with no headphones
connected, removing headphones pausing the book, a `book` sent with the app closed arriving (a few
minutes to "Delivered") and the watch reaching a LAN server have all been seen. Still to run on a
device: playback and seeking in a full-length original audiobook, a long stretch
with the wrist down, a background upload with the app closed, and a run with the phone off.
Their sentences in the [User Guide](/users/listening/apple-watch) stay hedged until they have been.

## The message contract

The phone and both watches use `v: 1`. They ignore unknown message types and newer versions,
and every field added since is optional both ways, so an older build leaves out what it doesn't
know. Keep the three definitions in step, with tests on each: `src/watch/watch-model.ts`,
`Core/PhoneMessages.swift` and wear-core's `PhoneMessages.kt`. Every message from the phone
carries `sent_at`, its RFC 3339 send time. User ids, library ids and `v` are numbers only:
like `watch-model.ts`, both watches refuse a string of digits (`PhoneMessages.int`, and Wear's
`PhoneMessages.id`, fe#412). No shipped phone build has sent string ids. The phone's Jest tests
and both watches' tests read the shared `numeric_ids` cases in
`watch-core/Tests/WatchCoreTests/Fixtures/phone-messages.json`. WatchConnectivity takes plain
property lists only, so an empty address map is `{}`, never a null, and the native side rejects
the rest. Wear OS carries the same fields as [JSON in the Data Layer](wear-os.md#the-data-layer-contract).

### `pair`, phone to watch

Each setup attempt has its own random `pair_id`. After a password change on this phone,
`password_epoch` identifies that change for this server and user. On iOS the pair goes as the
application context, with an ordinary copy marked `pair_in_context: true` for a watch not yet
known to read it there ([Apple Watch delivery](#order-and-pairs-on-the-phone)).

```json
{"v": 1, "type": "pair", "server_id": "...", "server_name": "Home",
 "user_id": 1, "user_name": "sam", "base_url": "https://...", "server_url": "https://...",
 "addresses": {"home": "http://...", "away": "https://..."},
 "pairing_token": "...", "expires_at": "2026-11-05T12:00:00.000Z", "phone_name": "Sam's iPhone",
 "pair_id": "attempt", "password_epoch": "change", "sent_at": "2026-11-05T11:50:00.000Z"}
```

`server_name` is the label the phone shows for the connection: `serverDisplayName` over the saved
connection names, as on the card, which adds the host and port only when another saved server has
the same name. It is never the pairing payload's own `server_name`, which after a rename on the
server would disagree with the card. A label change on a watch already paired takes Send again.

The phone mints the single-use token with `POST /auth/pair {"ttl_seconds": 600}` and counts
`expires_at` from before the request, but the server truncates its own expiry to whole seconds, so
the phone's can run under a second later. It is only a hint: the exchange
(`POST /auth/exchange {pairing_token, device_name}`) decides. Past it the watch tries nothing and
asks to send again.

**Send again for the account signed in.** A `pair` for the account the watch already holds first
asks `GET /me` with the token it keeps. The token stays only when the server answers with the
pair's own user (`AccountRules.keepsToken`), so a Send again adds no session on the server, and
the watch takes the pair's label, user name and addresses (`keepSignIn`). A refusal or no answer
exchanges the pair's token as a first sign-in does. The token kept is then ended on the server, best
effort (`AccountRules.endsKeptToken`), but only once `DownloadManager.tokenReplaced` has cancelled
the transfers and runs still carrying it and, in the foreground, asked for them again with the new
one. Ended first, they would be refused `401` and fail their books as signed out.

That logout follows the rule under [Ending a session](#how-the-watches-check-an-address), at one address alone: the
one that answered the exchange, if it answered itself. A new session the watch doesn't keep, because
the pair is no longer current or the Keychain refuses its token, ends the same way. Wear OS keeps the
token the same way, and [records the session it replaces](wear-os.md#sign-in), so it can retry the logout.

#### Choosing a pairing address

Both watches try `base_url`, then a distinct `away`, then the HTTP `home` under
[`pairingFallback`'s rule](connect-and-addresses.md#pairing-at-a-self-signed-servers-home-http)
(`AddressPicker.exchange`).
Before sending the single-use token, `pairingBase` checks the address without a token.
Only a [fresh reply with the expected server ID](#how-the-watches-check-an-address) allows
the exchange. If home redirects to HTTPS on the same host, the watch exchanges at the
verified HTTPS address and drops that address when it leaves home.

- **Checking the base.** No answer (a timeout, no connection, a refused TLS certificate or a
  redirect not followed), HTTP 408, 429 or any 5xx leaves the server's identity unknown. So
  does an unreadable page or a late reply. The watch can still try away and then home. If
  the server or a proxy refuses the check with another HTTP status, or the check identifies
  another server, the watch skips the HTTP home fallback and tries a distinct away address.
  If that address gives no answer, the pair waits for it. With no distinct away address, the
  watch reports the base's error.
- **Checking away.** A sign-in proxy's 401 or a different server ID still allows an eligible
  home fallback. The server's own refusal at away ends the attempt.
- **Exchanging the token.** The server's own answer to `POST /auth/exchange` settles the
  attempt. A gateway's 502 or 503 at the base still allows fallback. If the POST times out,
  returns 504, or loses its reply through a dropped connection or an unreadable response,
  the server may have used the token, so that token never goes to the HTTP home fallback,
  later retries included (remembered in memory). A verified HTTPS away address
  can still be tried after a lost reply at the base.

**Retry and expiry.** If the attempt ends with no answer, no word from the tokenless check
(`AddressPicker.ProbeNoWord`) or a gateway's 502, 503 or 504 (`AddressPicker.noAnswer`),
it stays pending and shows "Waiting for your server to sign in". While the app runs, the
watch retries a pending pair after about 30 seconds with the same token, up to `expires_at`.
If the base returns an unreadable page to the exchange itself and no other address answers,
the watch asks the listener to send again.

A switch waiting on the listener's choice also stays pending. A retry keeps an earlier
**Discard and switch** only while every unsent event was waiting when the listener chose it
(`AccountRules.keepsDiscard`). New listening prompts the watch to ask again.

### `book`, phone to watch

Always `transferUserInfo`, which survives the watch app being closed:

```json
{"v": 1, "type": "book", "server_id": "...", "user_id": 1, "library_id": 1,
 "path": "Author/Other", "title": "Other", "author": "Author",
 "asked_at": "2026-11-05T11:58:00.000Z", "sent_at": "2026-11-05T11:58:01.000Z"}
```

`asked_at` (RFC 3339) is when the listener tapped Send, the ledger row's `sent_at`. The watch keeps
it as the copy's `added_at`, the time it was added. A book sent for a copy already on the watch
moves that time on, never back (`DownloadManager.noteAsked`). The Download button and Try again
stamp the watch's own clock.

After an explicit **Original quality** choice, the iPhone includes the optional v1 string
`original_files_sha256` if the watch still advertises support at send time. It is the lowercase
hex SHA-256 of one UTF-8 string. For each file in playback order, append its library-relative path,
a NUL byte, its byte count in decimal and another NUL byte. Replacing the audio at the same path
with the same byte count gives the same digest. An older iPhone omits this field, so a new
watch receiving its book message downloads the watch copy.

### `watch-state`, watch to phone

Sent by `updateApplicationContext`, the latest only:

```json
{"v": 1, "type": "watch-state", "signed_in": true, "server_id": "...", "user_id": 1,
 "app_version": "2.7.0", "original_downloads": true, "unsent_events": 0, "couldnt_sync": 0,
 "last_sync_at": "2026-11-05T12:00:00Z", "launch_id": "...",
 "received_pair_id": "attempt", "password_epoch": "change",
 "books": [{"library_id": 1, "path": "Author/Book", "title": "Book",
            "state": "ready", "bytes": 12345, "added_at": "2026-11-05T12:00:00.000Z"},
           {"library_id": 1, "path": "Author/Other", "title": "Other",
            "state": "downloading", "progress": 45, "files_ready": 10, "files_total": 10,
            "added_at": "2026-11-05T11:58:00.000Z"}]}
```

`state` is `queued`, `preparing`, `downloading`, `ready` or `failed`. The phone reads a state a
newer watch app names as `queued`, and leaves out a book without its ids.

The optional fields:

| Field | Meaning |
|---|---|
| `original_downloads` | `true` from an Apple Watch that can download a book's original files; older watches and Wear OS leave it out, and the phone then sends the watch copy without asking |
| `added_at` | on a book: when this copy was added, the phone's `asked_at` for a book it sent, else the watch's clock; a watch from before 2.7.0 leaves it out |
| `files_ready`, `files_total` | on a book preparing or downloading: how many of its files the server has ready, of how many |
| `waiting` | on a book not yet ready: what it waits for (`DownloadWait`), `connection` or `server` from an Apple Watch, `wifi` from a [Wear OS watch](wear-os.md#downloads); a phone shows the stage for a value it doesn't know |
| `progress` | on a book downloading: the share of its audio on the watch, a multiple of 5 from 0 to 95 |
| `launch_id` | new at each launch; the phone ignores it |
| `received_pair_id` | the `pair_id` of the last setup the watch settled, kept across launches, `""` with none; its presence tells the phone the watch reads the pair from the context ([which attempt finished](#order-and-pairs-on-the-phone)); a watch from before 2.7.0 leaves it out |
| `password_epoch` | on a signed-in watch: the stamp saved at a successful exchange or a verified same-account sign-in, `""` until it has one ([password changes](#order-and-pairs-on-the-phone)); a watch from before 2.7.0 leaves it out |
| `rejected_pair_id` | the `pair_id` of the latest setup the watch refused, kept across launches ([refused sign-ins](#order-and-pairs-on-the-phone)) |

`launch_id` exists because the session drops a context identical to the last one it took. A phone
app installed again, which has lost what it held, would otherwise hear nothing until the watch's
state changed.

### How far a book has come

`DownloadManager.stateBook` fills in the download fields.

- **`files_ready`** counts files ready to transfer, already with the download session or already
  on disk (`DownloadProgress.filesReady`). All approved originals are ready to transfer together.
- **`waiting`** is the record's message as a code. The watch clears it when the server answers
  the renditions request or the watch starts transferring approved originals. A connection wait
  also ends when a file lands while no other file's transfer is broken (`DownloadWait.ends`).
  Bytes in flight never end it: a transfer the server dropped still
  delivers what was on the wire, and one file's bytes say nothing of another's broken transfer.
  How the watch asks again is in [How downloads check the connection](#how-downloads-check-the-connection).
  A renditions answer the watch can't decode (another build's format, a proxy's page) is no wait:
  the server answered and would say the same again, so the book fails with "Your server sent
  something this watch can't read." (`RenditionPlan.UNREADABLE`), and Try again asks afresh.
- **`progress`** measures audio time for both qualities (`Core/DownloadProgress.swift`). Each
  file counts in proportion to its duration. If any duration is missing, all files count equally.
  The landed files count whole and a transfer in flight by its
  share, from the session's `didWriteData`. It stays under 100 until every file has landed, at
  which point the book is `ready`. It goes in steps of 5 (`DownloadProgress.published`), so the
  phone hears of a download about 20 times.

The bytes in flight come only while the app runs. A suspended app hears of a file when it lands.
`DownloadRecord.reached` keeps the furthest percentage the book got across launches. When a file restarts
at byte zero, `DownloadManager.restart` clears that file's partial progress and the book's saved
percentage. This also happens when the session cannot use the file's resume data. The book's
percentage can fall to the share covered by completed files and known progress on other transfers.

A Wear OS watch sends `waiting` only for its [Wi-Fi wait](wear-os.md#downloads), and none of the
other three.

### How downloads check the connection

In the foreground, the books with no rendition request running that either wait for a connection
or are downloading with every remaining file handed to the background session share one tokenless
`GET /server` at the current address. A book waiting for the server or still preparing is not in
it. A reply applies only to the same account and copies, while the watch has not picked a different
address. `DownloadManager.scheduleProbe` uses the timing rules in `DownloadProbe`.

- When every remaining file of a downloading book is already with the background session,
  the check runs every 30 seconds. Raising the wrist again, with the app never in the background,
  keeps a scheduled 30-second check if no book is waiting for a connection. After the background,
  the check starts again at 30 seconds.
- A book that starts waiting for a connection replaces a scheduled transfer-only check with a
  10-second wait. Consecutive misses while books are waiting increase the interval to 20, 40,
  then 60 seconds. Returning to the foreground with a waiting book schedules an immediate check.

If the check gets a missing or different `server_id`, a page, a definitive refusal or a forbidden
redirect, `DownloadManager.checkTransfers` cancels the tasks at that address, including tasks
watchOS restores after launch. It does the same when **Send again** replaces the paired address or
a home or away address moves or is removed. This includes the HTTPS base the old address proved.
A base that still belongs to the account keeps its transfers.

The book keeps its completed files and shows **Waiting for a connection**. Once the
app is active and an address answers as the account's server, it restarts the withdrawn files from zero.
A timeout, HTTP 408, 429 or any 5xx on the address check leaves existing transfers running. So does a
background check that skips home. With no live proof, new requests wait for `serverClient()` to
find the server.

When a download itself returns a 4xx other than 408 or 429 (`DownloadEvent.asks`), the watch makes a
fresh tokenless check before it can fail the book or discard its files (`DownloadEvent.settled`).
The server's own refusal stands. Another server's answer or no answer makes the transfer wait for a connection,
with the [sign-in proxy's 401](#how-the-watches-check-an-address) handled separately. A download's 408, 429
or 5xx takes the ordinary retry path.

A matching ID resets the backoff. Healthy transfers continue. A waiting watch copy asks for
its renditions again. An original retries the direct transfer. Both check an existing
transfer's authorization and address before reuse (`RenditionPlan.keepsTransfer`). A transfer with
another token, or at the account's first address (home, else the paired URL) once the pick has left
it, is cancelled and asked for again. If the book's own request gets no answer (any error that is
neither a server refusal nor an unreadable body, `RenditionPlan.Trouble.noAnswer`), the shared
delay starts again at 10 seconds. Backgrounding the app or replacing the token cancels the check.

### When `watch-state` goes

`Core/StatePublication.swift` and `Phone/PhoneLink.swift` decide. A launch owes the phone the state
whatever it says, so a reinstall or a sign-out corrects a phone holding an older one. That waits
until what is kept has been read: the first unlock, then the download index
([Before the first unlock](#before-the-first-unlock)). After the launch, only a change is owed. A
state counts as sent only once `updateApplicationContext` took it. A refusal stays owed and goes
again at activation, `becameActive`, a reachability or companion change, or with the next changed
state, never on a timer. Content identical to the session's last context returns success and sends
nothing (seen in the watchOS 26.5 framework), so that is no error.

`PhoneLink` logs the error domain and numeric code when the session refuses a context.
Consecutive refusals with the same code produce one log entry. A different code or a successful
handoff allows the next refusal to be logged.

An activation that failed is not retried by the system. `becameActive` activates again once the
delegate has reported one that failed (`retryState(activating:)`). `.notActivated` alone can also
mean an activation still on its way, so it is not enough. The retry never runs from the delegate,
where a failing activation would loop.

### `remove`, phone to watch

Always `transferUserInfo`:

```json
{"v": 1, "type": "remove", "server_id": "...", "user_id": 1, "library_id": 1,
 "path": "Author/Book", "asked_at": "2026-11-05T11:59:00.000Z", "sent_at": "2026-11-05T12:05:00.000Z"}
```

`asked_at` is when the listener tapped Remove: here 11:59, asked again at 12:05 while the row
still said removing, which carries the first tap's time
([The watch in Downloads](#the-watch-in-downloads)). A `remove` takes only a copy added no later
than it was asked, a held row too (`RemoveMessage.covers`, Wear's `PhoneMessages.removeApplies`),
so a copy the watch added at 12:00 stays. Once the phone sees that copy in `watch-state`, the row
stops saying removing, and a Remove tapped then is a new one, asked at that tap. With either time
unknown, from an older phone or a copy from before 2.7.0, it takes the copy as before.

The watch's own Download button and Try again stamp a copy by the watch's clock, which can run
ahead of the phone's. When the listed copy's `added_at` is later than the phone's time, a first
Remove sets its `asked_at` to one second after that stamp (`askedOver` in `watch-rows.ts`). The
Remove then takes that copy, and still leaves one the watch adds later. The phone can't detect a
watch clock that runs behind, so it makes no correction for one.

On iOS each `book` and `remove` transfer also carries a random `transfer_id`, which the native link
adds and the watch ignores ([The watch in Downloads](#the-watch-in-downloads)).

The watch keeps a `remove` on disk from its arrival until its turn (`held-books.json`), and those
a kill left behind are finished at launch once an account is signed in (`takeLeftoverRemoves`). It
handles each in its turn, behind any sign-in (`AppModel.receive`,
`HeldBooks.noteRemove`/`finishRemove`), and only for the account it is signed in to. It removes the
book by `downloads.remove`, the same path removing by hand takes, so `willRemove` stops a playing
book and its span closes. It also clears a held row. A refused `remove` changes nothing, so a held
book of that account still comes if it signs in. There is no reply; the phone reads the outcome
from `watch-state`. An old watch ignores the unknown type.

The ticket records the held row present when the `remove` arrived, so a Send that arrives after
it keeps its own row. Until the ticket is handled, the copy it names settles no held row
(`HeldBooks.settle`), so a book sent again right after a Remove stands. A Send for the same copy
still waiting for the index to save follows the waiting-Send rule in [Wear OS's Send again and Remove](wear-os.md#the-data-layer-contract)
(`RemoveTicket.takes(copyAddedAt:)`).

### Request age on both watches

Both watches ignore an incoming `book` or `remove` seven days old or more
(`PhoneMessages.staleRequest`, the `HeldBooks` week). A book counts from `asked_at`, else
`sent_at`. A removal counts from its latest `sent_at`, so one asked again gets a fresh week while
its first `asked_at` still spares a newer copy. A request with neither time, from an older phone,
still applies. The phone checks a Send's age again before handing it to the native link. The
Swift and Kotlin tests read the same `stale_requests` cases in
`watch-core/Tests/WatchCoreTests/Fixtures/phone-messages.json`.

### Order and pairs on the phone

**Apple Watch delivery.** The iPhone sends the current `pair` with `updateApplicationContext`.
The watch reads the retained context on activation, on context delivery and on return to the
foreground, so it can recover a pending setup after a restart. The iPhone replaces it with
`{v: 1, type: "no-pair"}` on a matching `received_pair_id`, cancellation or expiry, and at once
when a new pair's context could not be set over it. It rechecks the deadline on activation. Before
retrying a context pair, the watch checks that its ID is still current and that it has not
already finished that attempt.

The session can refuse the clear too. `PairContextCleanup` (`PairDelivery.swift`) remembers the
refused `pair_id`, and `WatchLink.maintainPairContext` tries the clear again in 30 seconds, or at
that pair's deadline if it comes first, for as long as the phone app runs. Each try reads
`WCSession.applicationContext` again and clears only while it still holds the refused attempt. A
newer pair set meanwhile ends the retries and keeps its own deadline. After a relaunch, activation
reads the held pair's deadline again and clears the pair once the watch has it or the deadline has passed.

Once the watch reports `received_pair_id` (even `""`), the context alone can carry the pair.
Until then the phone also sends an ordinary copy with `pair_in_context: true`. Older watches
accept the copy. Updated watches ignore the marked copy and read the context. If the phone
cannot set the context, it sends an unmarked pair that either watch can handle. The ordinary
route uses `sendMessage` when reachable, then `transferUserInfo` if unreachable, on error or
after ten seconds without a reply.

The context has no order against the books sent after it, so a book can arrive first. One for an
account still signing in is [held](#held-books). One for the account signed in, after a password
change, can be tried with the revoked token and fail as **Signed out**: `tokenReplaced` queues
every book failed that way again once the exchange replaces the token
(`RenditionPlan.resumesWithNewToken`). A Wear OS watch queues nothing again; its Try again does
it.

**Sends share a pair.** Two sends at once for one connection share one pair (`setUpWatch`), and a
book sent while a pair has over a minute left follows it rather than minting another.

**Which attempt finished.** Both watches report `received_pair_id` after a successful exchange,
a verified existing sign-in, a definitive failure, expiry or **Keep this account**. For all but
the first two they also report `rejected_pair_id`. The receipt names the attempt without including its token.
The phone clears the pending setup when either ID matches, even if the receipt arrives before
`sendPair` returns. An older ID leaves a newer attempt pending. When the watch omits
`received_pair_id`, the phone can still confirm sign-in from the account and its password stamp.

**A password change renews the watch's sign-in.** When the change ends pairing codes
([Password changes](you-and-settings.md#password-changes)), `forgetPair` invalidates the pending
pair, cancels its native delivery (`cancelPair`, below) and saves a random stamp per server and
user across phone restarts. On the next book, `sendBook` checks the watch's
account and stamp (`signedInCurrently`). A stale sign-in needs a fresh pair ahead of the book.
Later sends can follow the pair already on its way.

Both watches echo the stamp after sign-in. A verified existing sign-in keeps its saved stamp if
the phone omitted it. For an older watch that omits the stamp, `handedToOlderWatch` accepts a
fresh handoff to the same watch ID for that password change during this phone run. After a phone
restart the first Send can pair that watch again.

**Removing a connection cancels its setup.** It clears the connection's password stamp, and like
a password change it invalidates queued or in-flight setup work in `send.ts`, stopping a book
waiting behind the cancelled pair. Both then call the native link's `cancelPair` with the account.
Neither waits for its answer, because the link keeps the cancellation itself for up to 600 seconds,
the pairing token's life.

- On iOS, `WatchLink.cancelPair` cancels that account's undelivered pair transfers and any pending
  `sendMessage` fallback. It also clears the matching retained context. It checks again on session
  activation, including after a watch switch.
- On Android, `WearLink.cancelPair` [deletes the account's pair items](wear-os.md#cancelled-setups).

A pair the watch has already taken can't be recalled. Its unused token ends at its expiry. The
listener can start a fresh setup after re-adding the account.

**A book for another account waits for no pair.** While another account's pair has time left, a
book is refused with `Your watch is being set up for {user} on {server}` (`bookPairStep` answers
`busy`, `WatchBusyError`). When the phone no longer has that connection, or has no user name or
server name for it, the message says `another account` instead (`busyFor`). A pair still being
minted, in `inFlight` and not yet in `pairUntil`, counts too. The watch would sign in to that
account first and only hold the book.

**A book's sends and Removes go one at a time**, in the order asked (`send.ts`, `inTurn`).
Otherwise a Remove tapped while a send waits for its pair would overtake that `book`. When
the phone uses the ordinary pair route, it moves only the still-outstanding rows behind the pair,
in their original order. With a context-only pair the queued rows keep their places.

### Who sees what

`watch-model.ts` decides:

- **The card** shows for a paired watch and an account that can use one: not a kid's
  (403 `kid_account`) and not a demo's. Until the app is on the watch, the install line takes
  the place of its button.
- **The book action** needs the app installed and `watch` in the server's `renditions`. It never
  shows on an episode.
- **The Downloads section** needs the app installed and an account that can use one
  (`watchSectionVisible`). A row's Send again needs what the book action needs from the
  server, `watch` in its `renditions` (`serverServesWatch`). Without it the row offers
  only Remove, or Stop showing for a book that could not go.

The account card and the Send to watch toast call `openDownloads`. Its `watch` parameter
selects the account for the watch section, and `at` distinguishes repeat links to the same
account. The rest of Downloads still covers every server.

`useWatchDownloadLink` keeps the incoming account for this visit and clears both URL
parameters with `replaceParams({})`, including on a cold start. `WatchSection` scrolls
to the section once per link. Pushing **Go to your account** and going back keeps the selection.
Leaving the tab clears it, so an ordinary return uses the default account.

## The watch in Downloads

The watch only says what it holds now, and `transferUserInfo` answers nothing, so the phone keeps a
**ledger** (`src/watch/watch-ledger.ts`, `audiosilo.watchLedger` in AsyncStorage) by watch and then by
`<server_id>.<user_id>`, keyed `(library_id, path)`, never a DB id. The rules are pure, in
`src/watch/watch-rows.ts`, and `WatchSection` shows them.

- **The watch is named by `watch_id`**, a UUID in a file in `watchDirectoryURL`, which the system
  keeps for that watch and deletes with it (or with the app). So a row can't show for another watch
  or survive the app leaving this one. With no id there is no ledger, only what the watch lists.
- **`watch-state` wins over the ledger**, and is shown only for the account it names, since it has no
  account per book. Books the watch downloaded itself are listed too.
- **A sent or removed row reads the ledger first** (`hydrateLedger`). The stored document is written
  a whole watch at a time, so a write from the empty state before it loaded would replace the
  watch's rows. Another watch's rows go once every one of them is over 90 days old.
- **Delivered or not:** the native snapshot's `outstanding` holds the undelivered `book`s and
  `remove`s, never a `pair` (it holds a token). One the system reports failed stays listed (`failed`)
  for the run, and the ledger row keeps it (`send_failed`, `remove_failed`, cleared by the next send
  or Remove), so after a restart it doesn't read as delivered.
- **On iOS, an error for a transfer the link cancelled itself is no failure.** The link cancels a
  `book` or `remove` to send a copy of it behind a new `pair`. `RowTransfers.swift` knows the
  cancelled one by its `transfer_id`, since the system may report a different object from the one
  cancelled. It keeps those ids for the run only, so an error is no failure either while another
  transfer of the same row is outstanding.
- **A book that could not go** offers Send again and **Stop showing** (`rowActions`, `dismiss`), which
  drops the ledger row. It has no Remove, since the watch never got that copy. If the watch holds an
  earlier copy, the row then shows that one, with its own Remove.
- **A row is written when Send is tapped** (`handed_over: false`, so a kill mid-send can't read as
  delivered), put back if the send fails, and stops claiming progress after 7 days (`WATCH_HOLD_MS`,
  the watch's own hold limit), with Send again.
- **Download progress.** When the watch reports progress, `WatchSection` shows files ready
  while preparing and a percentage while downloading. With zero files ready, it explains that
  another book may be ahead. An explicit `waiting` reason takes priority on the second line.
  A Wear OS watch, or an Apple Watch before 2.7.0, sends no file counts or percentage, so the row
  shows only the phase (with Wear's Wi-Fi wait, `howFar`).
- **Once seen in `watch-state`, a book that leaves it is gone**, so the row goes: removed by hand on
  the watch, or the watch left that account.
- **A listed copy older than the row's last Send** shows where that Send stands, not "On your
  watch": a book sent again while it was being removed. Older means an `added_at` over a second
  before the Send (the round trip can lose a millisecond). A row the watch has listed since that
  Send never counts: its copy is the one sent. A copy with a `remove` still on its way reads the
  same. A Remove whose book was added after it was asked is over.
- **Remove** says removing until `watch-state` drops the book, and that survives a restart. It
  never claims the removal finished while the message is outstanding.
  - A `remove` delivered while the watch says it is signed out or on another account reads as
    refused (`remove_refused`). The row explains and can be dismissed. This heals itself if it
    was only a sign-in still running.
  - Once the `remove` is delivered, `rowActions` offers **Remove** again with confirmation.
    On iPhone the row initially asks the listener to open the watch app. If removal is still
    unconfirmed ten minutes after the latest request (`remove_at`, `REMOVE_RETRY_MS`), the
    message prompts a retry. An outstanding transfer keeps its delivery status. Retrying
    restarts the wait and the hold limit. The original `asked_at` protects a newer copy.
  - Over a copy listed with no `added_at` (a watch from before 2.7.0), the phone can't learn that
    a copy came back, so a Remove asked again carries the new tap's time (`removeAskedAt`), which
    takes the copy the watch lists.

## Held books

A book the watch can't take yet is **held, not dropped**. `transferUserInfo` delivers in the
background and the phone has already said "Sent", so a book arriving during a sign-in, after a
failed one, on a too-old server or for another account is a normal case.
`Core/HeldBooks.swift` keeps it in `held-books.json`, beside the `remove`s not handled yet. A file
from before 2.7.0, the books alone as an array, still reads.

- The watch saves the book on arrival, ahead of any sign-in still running. While the file
  is unreadable, arrivals wait in memory until the next successful read.
- It is queued through the Download button's path once its account is ready **and** its server
  has said it serves the watch. `checkServer` releases them: sign-in sets `.ready` before it has
  asked, and a too-old server's 404 would read as a failed download.
- A book becomes a failed row after 7 days of waiting. If more than 20 books are waiting,
  the oldest become failed rows first. The watch keeps up to 20 failed rows for up to 7 more days.
  Sending a book again starts a fresh wait.
- `HeldBooks.due` leaves the books it can queue for the ready account out of that 20-book count.
  Each released row stays on disk until the download index saves its record with a state other
  than `failed`.
- **Keep this account**, sign-out and a completed switch call `HeldBooks.forget` to clear the
  refused or departed account's waiting books, failed rows and pending Remove tickets. While
  `held-books.json` is unreadable, `forgottenUnread` keeps that account ID in memory, and the
  next successful read drops that account's saved rows and tickets instead of joining them.
  A blocked or failed sign-in keeps the rows available for another attempt.
- `watch-state` has no account per book, so a row goes there (`queued`, then `failed`) only under
  its own account. The watch's own screens show all of them (`HeldBookRows`).
- A change to held rows or tickets, including a reload that finds a change, calls
  `HeldBooks.onChange`. `AppModel.publishState` settles the rows before sending the state.
  Its guard prevents that update from starting a second publication.

## Before the first unlock

After a reboot, watchOS can wake the app (a background download, a phone message) before the
listener has unlocked the watch. Every file is
`completeFileProtectionUntilFirstUserAuthentication` and the token `AfterFirstUnlock`, so such a
launch reads nothing kept. `Keychain.hasToken()` answers nil then. It is read before any store, so
an unlock mid-launch never leaves the stores unread with the account read.

`JSONFile.load` tells a missing file, a value, an unreadable file and a corrupt one apart. The
download index and `held-books.json` follow the
[shared rules for a file not read yet](wear-os.md#storage-and-identity). Wear OS is not
direct-boot aware, so the rest of this section has no twin there. A launch that can't read
decides and reports nothing:

- no `watch-state` goes, and the open span is not recovered;
- a `pair` waits in memory. While the app has runtime, `waitForUnlock` checks for readable
  storage every five seconds or at expiry, whichever comes first, and requests a background
  refresh. A live process retries the waiting pair in its serial inbox once storage reads. A
  fresh pair already ahead of it replaces it, and an expired arrival leaves a valid waiting pair
  in place (`AccountRules.endsWait`). If the pair expires while storage is still locked, the
  watch skips the exchange and the phone's hold runs out on its own. Background runtime can come
  after the 600 s expiry, so the listener may need to open the watch app before then or send a fresh setup;
- new books and Remove tickets follow the [held-book rules](#held-books);
- `Files.deviceId` is not read. The outbox asks for it only to send, and an id there but unreadable
  is never written over. An ask gets a stand-in that is never cached or written
  (`Core/DeviceIdFile.swift`), so the first ask after the unlock reads the real id.

After unlock, opening the app or a connectivity, download, upload or refresh wake can run
`AppModel.catchUp`. It reloads the account, server, acknowledgements, places, Continue listening,
held books, outbox and download index. It recovers the listening span, releases held books and
publishes state.

**Files that finish before the index reads.** `DeferredDownloadEvents` keeps completions,
refusals and failures in memory in delivery order. Completed audio stays in staging. The watch
ignores interim progress. When `DownloadManager.reload` reads the index, it replays the events
only for records recovered from that index, before resuming foreground work or sweeping staging.
A missing, cleared or corrupt index leaves no owner for the staged audio, so the watch discards
it. A newly queued copy of the same book must fetch its own files. If the process ends before
replay, the next launch may need to download the file again.

**When the watch leaves an account**, `DownloadManager.removeAll` cancels every background
download, including transfers the unread index might still name. It attempts to delete the unread
index and its folders immediately. If deletion has to wait, `clearOnRead` tells `DownloadIndexJoin`
to discard the old records and files when they become readable.

**Orphan audio folders.** Once the watch can read the index or move a corrupt one aside,
`reload` checks for a set-aside index (`downloads-unread-*.json`). While one exists,
`DownloadIndexJoin.removeOrphans` removes only unreferenced UUID directories directly under
the downloads folder, never staging or a symlink. An unreadable index or a failed move aside defers cleanup until a later read.

The outbox retries its pending writes at each save and can rejoin the copy it set aside during
the locked launch (`Outbox.reload`).

## One delegate on each side

`WCSession.default` has one delegate, and setting a second silently takes the first one's
messages away. So each side has exactly one, and **nothing else may set
`WCSession.default.delegate`**:

- **The watch:** `Phone/PhoneLink.swift`, activated at launch before anything else. Messages that
  arrive before `onMessage` is set wait for it. `PhoneInbox` (`Core/PhoneInbox.swift`) keeps them
  in order: the delegate counts each delivery (`deliver`) on the session's queue, before decoding
  or the hop to the main queue, and `AppModel` handles each message in an inbox turn (`enqueue`),
  one after another, so a newer sign-in already queued can supersede an older one.
  A `.backgroundTask(.watchConnectivity)` wake has one 20-second deadline
  (`PhoneLink.WAKE_LIMIT`) for all of it. `AppModel.preparePhoneBooks` waits
  (`PhoneInbox.wait(until:)`) while the session still holds content (`PhoneLink.contentPending`),
  a delivery or turn is outstanding, or the current pair's server check runs. It then makes the
  rendition requests of queued books (`PhoneBookWake`) in the time left. At the deadline the wake
  ends: the work under way goes on while the process lives, and a `book` or `remove` is on disk
  from its arrival ([held books](#held-books)), so nothing is lost. Expiry cancels an outstanding
  rendition request. A background sign-in's capability check runs beside the turns
  (`PhoneInbox.checkServer`), so a slow server holds no later message, and it can still release a
  held book in the same wake. While a replace signs in to another account, held books stay held;
  a replace that fails releases them. Other wakes (the download and upload URL sessions, refresh)
  wait for the inbox's turns up to the same 20 s from the wake's start (`finishWake(until:)`,
  `PhoneLink.wakeDeadline()`); for either URL-session wake that start is before its session
  delivers its events. A sign-in or server check that runs longer keeps its turn and goes on in the next run.
- **The phone:** `modules/audiosilo-watch/ios/WatchLink.swift`, activated by
  `AudiosiloWatchAppDelegateSubscriber` (`appDelegateSubscribers` in `expo-module.config.json`), not
  by editing the AppDelegate text. So `withCarPlay` stays untouched, and a CarPlay-first or
  background launch activates it too. Every session property means something only once activated,
  so reads and sends wait for it (`whenActivated`, 5 s at most, then "no watch").

The phone's cold-start copy of `watch-state` lives in `watchDirectoryURL`, the folder the system
keeps for this very watch, never in `UserDefaults`. In `UserDefaults`, a watch paired while the app
wasn't running would read the last one's sign-in.

JS reaches the module only through `src/watch/link.native.ts`. `watchLink.supported` is read once at
load, so `useSendToWatch` and the card cost a platform without a watch nothing. On Android the same `WatchLink`
reaches a Wear OS watch over the Data Layer ([Wear OS](wear-os.md#the-data-layer-contract)).

## The release check

**Before submitting the first production IPA that holds the watch app, check that the watch's
`CFBundleVersion` matches the phone's** (apple-targets #147). The plugin sets the watch's
`CURRENT_PROJECT_VERSION` from `ios.buildNumber || 1`, and EAS ignores `ios.buildNumber` under
remote versioning, so don't commit a hard-coded `ios.buildNumber` to work around it. `app.json` does
commit `ios.appleTeamId`.

```sh
unzip -q AudioSilo.ipa -d /tmp/ipa
plutil -extract CFBundleVersion raw /tmp/ipa/Payload/AudioSilo.app/Info.plist
plutil -extract CFBundleVersion raw /tmp/ipa/Payload/AudioSilo.app/Watch/AudioSiloWatch.app/Info.plist
```

The two must print the same number. See [Releasing](../contributing/releasing.md#the-app-store-track-ios--android).
