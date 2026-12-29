---
title: The end of a book
description: "Finishing a book: finishBook, startBookEndWatch and the end credits, advanceTo and dropFromQueue, the up-next resolver (the queue, then the server's next book, then the folder), sibling resolution, and the automatic download of the book you start."
---

## Ending a book

When the last track finishes, the engine reports `ended`. The store
**deliberately keeps `nowPlaying` populated** rather than tearing down: the
`ended` snapshot is a signal that a UI-layer listener acts on. `selectIsEnded`
(`snapshot.state === 'ended'`) exposes it. The final `haltAndPersist` on that
transition records `finished: true`, because the engine ended and whatever the
place reads (see [A place at the end](#a-place-at-the-end)).

The exception is the end of a download that lacks the book's last file, played with
no server to stream it from: that `ended` is a pause, never a finish, and the end
credits' Play never finishes it (`queueEndsBook`). See
[A download that ends early](offline.md#a-download-that-ends-early).

Five pieces then take over:

| Piece | Role |
|---|---|
| [`finishBook()`](#finishbook) (`store.ts`) | The one "this book is done" action. |
| [`startBookEndWatch`](#startbookendwatch) | Notices the end, finishes the book, and either opens the credits or starts the next book. |
| [`end-of-book.ts`](#moving-on-end-of-bookts) | Moving on: `advanceTo`, `mayPlayOn`, `dropFromQueue` and `useAutoPlayHold`. |
| [`/finished`](#the-end-credits-finished) | The end-credits screen, with its countdown and Play now. |
| [`resolveUpNext`](#what-plays-next-up-next-resolverts) | Decides which book plays next. |

### A place at the end

A save, another tab's claim and the credits' Play now also ask whether a **place**
is the book's end, with no `ended` from the engine. `queueEndsBook`
(`book-queue.ts`) answers from the place's file and its whole-book seconds. It is
the end only when:

- the place is within `FINISHED_TOLERANCE` (5 s) of the book's total;
- the queue holds the whole book, not part of a download; and
- the server lists a length for every file from the place's own to the last
  (`bookEndReachable`).

The last rule is for a file the server could not measure, which it lists at 0 s.
Such a file adds nothing to the total, so when it is the last one the total is that
file's **start**, or a chapter end inside it. A pause a few seconds into it would
read as the end. A file's length here is the one the server lists, never the total
minus the file's offset (`timelineLength`). The Apple Watch and Wear OS share the
rule ([The tie rule](playback.md#the-tie-rule)).

A book with such a file still finishes, at the engine's own end:

- `notePlayedOut` records where the engine ended the book (`playedOut`). Every save
  at that place says finished (`atPlayedEnd`), whatever the engine's state. That
  lasts until the place moves back, the book plays again or it is loaded again.
- When the listener moved back and the engine ended before that move landed, the
  saves don't say finished.
- A finished save is dated at least 1 ms after the save just before it, such as the
  last file's pause (`stampOfFinish`). The web player can make both in the same
  millisecond, and the server keeps the first of two saves with the same stamp.

### Podcast episodes

A podcast episode (`FinishedBook.episode`) never opens the end credits.
`startBookEndWatch`'s `endEpisode` drops it from Up next. Then, with auto-play on
and the sleep timer not running (nor a pause just as it ended), it starts Up next's head only
(`resolveUpNext(..., {queueOnly: true})`). Otherwise playback stops, and a full
player left open on the episode closes once the app is active, unless
[another start](#another-start-on-its-way) is on its way. See
[Podcasts](podcasts.md#what-episodes-never-do).

### `finishBook()`

`finishBook()` in `store.ts` handles the natural end and the full player's
**Mark as Finished** menu item.

1. It captures the book's connection, library, path, title, author and cover
   in a `FinishedBook` record.
2. It clears playback intent and stops the save loop.
3. It calls `sendFinish` to close the last span and queue the finish when the
   connection uses listening sync.
4. It starts `persist({ forceFinished: true })` with the book's length as both
   position and duration, so it reads 100%. See [how a partial download gets
   its length](offline.md#a-download-that-ends-early).
5. It clears `nowPlaying`, which hides the mini player, and resets the snapshot.

When the save completes, `refreshLocalPlaces` updates the local progress
readers. The server queries refresh [on finish delivery](offline.md#finish-delivery).

Then, best-effort and async, it tears the engine down. **Only if
`autoDeleteFinished` is on and the book's download `status === 'downloaded'`**,
it also removes the local files through the downloads store.

### `startBookEndWatch`

`startBookEndWatch` (`src/components/player/book-ended-listener.tsx`) is a
framework-free controller, so the end of a book runs with no React tree mounted.
It is a shared start (`sharedStart`, see
[Overview](overview.md#controllers-a-car-only-session-needs)): the root layout
starts it (`root-services-impl.tsx`), and so does the car's stack, so a book
played only from CarPlay or Android Auto is finished too. The root's
`BookEndedRoute` renders nothing. It only tells the controller which route is on
screen and gives it the root layout's router, and clears both when it unmounts.

The controller subscribes to the player store and acts on the **edge** from not ended
to ended (`selectIsEnded`), once per ended book and only with `nowPlaying` set.
It runs the flow a microtask later, after the engine's own `ended` handling has
read `nowPlaying`. It also takes a book that had already ended before it started.
On Android the activity, and the root layout with it, can close while the service
plays the book to its end. The book is then finished when the app opens again.

On the edge it records whether a sleep timer was running for the book, or the
listener paused since the last play (`pausedSincePlay`, a pause that landed just as the
last file ended) (`useAutoPlayHold`, see [Moving on](#moving-on-end-of-bookts)), then calls
`finishBook()`. What it does next depends on the route and the app state:

- **The credits are already open** (`/finished`, opened early from the menu).
  The controller only drops the finished book from Up next. The credits' own
  countdown and Play now take over, in the background too.
- **In the foreground with a route**, unless
  [another start](#another-start-on-its-way) is on its way, the controller navigates to
  `finishedHref(…, true)` (`/finished?…&auto=1`). It uses `router.replace` when
  the app is on `/player`, so the credits take the player's place, and
  `router.push` otherwise.
- **In the background, or with no root layout mounted** (a car-only session), it
  never navigates. `/player` and `/finished` are root `fullScreenModal`s, and iOS
  cannot present one from the background; a book that ended while the phone was
  locked came back to a black screen. Instead the controller drops the finished book
  from Up next at once. Then:
  - with `autoPlayNext` on and no sleep-timer hold, it resolves the next book
    (`resolveUpNext`) and starts it **in place** (`advanceTo`), so the mini
    player, the dock or the car shows it. It starts nothing if the listener pressed
    something during that lookup (`mayPlayOn`);
  - otherwise the credits open once the app is active (`whenActive`,
    `src/lib/when-active.ts`) and a root layout reports its route (`whenRouted`),
    unless another book is loaded by then or
    [on its way](#another-start-on-its-way).

  Each end while away takes the waiting place (`waitingCredits`), even one that
  plays on in place and so leaves no credits waiting, and an earlier book's credits
  then never open. So a car session that plays several books to their end opens one
  credits screen at most, for the latest.

#### Another start on its way

The listener can start a book just as this one ends. While that start is on its way
(`startUnderWay`), the next book doesn't start by itself and the credits stay closed. The
controller drops the finished book from Up next itself. An episode's end leaves the full
player open (`unlessStarted`). A start counts from its press, whether `startBookInPlace` or
the [player route](playback.md#a-start-the-player-route-makes) makes it, and the wait for
it has a limit.

If the start comes to nothing, the credits open or the player closes after all. Neither
happens if the listener pressed something else since, or if the start handed an episode to
its fetch.

### Moving on (`end-of-book.ts`)

`end-of-book.ts` holds the moving-on logic. It is framework-free, because the
end of a book can run with no screen mounted. It has four parts.

**`advanceTo(next, press)`** starts the next book through `startBookInPlace`, then takes
the book's queue entry off Up next. `press` is the listener's
[press](playback.md#last-press-wins), or `noPress()` for a book that starts by itself.

- `startBookInPlace` (`start-book.ts`) loads the item and chapters through the
  query cache, then calls `playBook`. For a downloaded book it asks the server
  first, for up to `FRESH_SOURCE_WAIT_MS` (3 s), and otherwise uses the
  download's own copy. So the book starts offline and from the car. With nothing
  to ask it uses that copy at once. Nothing to ask is no network on the device or
  one still unknown after a short wait
  ([Starting a downloaded book](state-and-data.md#starting-a-downloaded-book)),
  or its server marked unreachable (`isReachable`).
- `startBookInPlace` is the one way a book starts outside the player route. The
  `/player` route only *shows* a book started that way.
- An episode its server still has to fetch is the exception to the queue drop.
  `advanceTo` hands it to the fetch (`useEpisodeFetch`'s `pending`), and it stays
  at the head of Up next until the fetch's own start drops it. A failed or
  cancelled fetch leaves it there.

**`mayPlayOn(finished, began)`** says whether the next book may still start by itself.
The credits ask it when their countdown runs out. The controller asks it once it has
looked up a next book that starts with no credits shown, which is also how Up next goes on
after an episode. `began` is the `noPress()` taken as the countdown or the lookup began.
Nothing starts in these cases:

- The listener started, played or paused a book since then
  ([The last press wins](playback.md#last-press-wins)).
- [Another start](#another-start-on-its-way) is still on its way.
- A book other than the finished one is loaded. This covers a book that Android's service
  started by itself, which counts as no press.

**`dropFromQueue(connectionId, books)`** removes books from one connection's
queue (see [Leaving the queue](#leaving-the-queue)).

**`useAutoPlayHold`** holds the `contentKey` of a book that ended while a sleep
timer was running for it, or after a pause that landed as its last file ended
(fe#681). The listener asked to stop there. So the background start is skipped, and
the credits hold their countdown. Play now still plays. A pause and resume earlier in
the book does not hold it, and a play from the car or a cast receiver clears an
earlier pause.

### The end credits (`/finished`)

`/finished` (`src/app/finished.tsx`) is a root modal, a sibling of the player
modal. It sits outside any route scope, so it carries `connection`, `libraryId`
and `path` params. It renders `EndCredits`.

**Ended or still playing.** `auto=1` (the natural end, or *Mark as Finished*)
becomes `ended`: the book is finished. Whether the book is **still playing**
(the credits opened early from the menu) comes from the live player store, not
the URL. The book counts as still playing when it is loaded and not in `ended`.
That covers a paused or errored book too, so a lock-screen pause can't read as
"over" and auto-advance mid-listen.

**Play now and the countdown** take the same steps. Only Play now counts as a
[press](playback.md#last-press-wins). When the countdown runs out it starts nothing if
`mayPlayOn` says no ([Moving on](#moving-on-end-of-bookts)). The credits stay open, and Play
now still plays.

1. A book that has really ended is finished first, and leaves Up next. It has
   really ended when the credits opened with `ended`, when it is in the `ended`
   state, or when its place is the end (`queueEndsBook`,
   [A place at the end](#a-place-at-the-end)).
2. A book still mid-way is only `stop()`ped. Its place is saved, and it stays
   unfinished, in Up next, with its download.
3. Then `advanceTo(next, press)` starts the next book.
   - On success, the player replaces the credits once the app is active
     (`navigateWhenActive`). It does not navigate at all if the credits were
     closed meanwhile.
   - On failure, the countdown stops and a toast says "Couldn't start
     Oathbringer. Try again." (`playFailedToast`, see
     [the player store](playback.md#the-player-store-storets)). If a later press
     ended the start, the countdown stops with no toast.

Play now shows busy while the book starts. The countdown counts only the time
its ticks saw, so a suspended app doesn't wake to a countdown that already ran
out. The still-playing countdown runs at the playing speed. View details opens
the book in the shell underneath (`pushInShell`).

**`end-credits-logic.ts`** is the pure part:

- `endCreditsDecision`: with `autoPlayNext` on and a next book resolved, it
  counts down `GRACE_SECONDS` (15) after a real end, or the remaining audio while
  the book still plays. It reports `fireNext` only after a genuine end.
- `listeningSummary`: wall-clock time listened and local days, from
  `client.history(…, HISTORY_LIMIT)`. The limit is 500, the most the server
  returns, and the summary is `partial` when that many came back.
- `yearShelf`: this year's other finished books from `/me/stats?range=year`,
  and which book of the year this one is. The stats may not count it yet.
- `nextAvailability`: downloaded, downloading or stream.
- `upNextReason`: the card's eyebrow.
- `spinesThatFit`.

**`end-credits.tsx` and `end-credits-parts.tsx`** render the credits:

- the year shelf, or else the cover;
- the title and byline;
- the stat tiles;
- a `RatingStars` radio group (capability `ratings`). Its PUT carries the saved
  note, so rating doesn't clear the note;
- the `UpNextCard`: Play now, Not now and the countdown ring;
- `EndOfSeries`: an unplaced community work as a `GhostCover`, never played;
- the `CreditsDialog`. Its Publisher and Released rows use the book page's rules
  (`bookPublisher`, `bookReleased`, the date printed by `formatReleaseDate`), so they
  match the About card. The community credit is the server's and is never composed
  here. `/meta` is fetched only once the dialog opens.

Every hook runs against the book's own server (`ConnectionScope`).

## What plays next (`up-next-resolver.ts`)

`resolveUpNext(sources, finished)` is the **one** answer to "what plays after this
book". The credits' Play now and countdown use it, and so does the background
auto-play in `startBookEndWatch`.

It is framework-free and must not import the playback store. The server reads are
injected as `UpNextSources`. `up-next-sources.ts` builds the real ones over the
shared query cache, and reads the queue fresh, since another device may have
changed it. So every rule is tested without a server.

It tries these in order:

1. **The head of the finished book's server's Up next queue** (capability
   `queue`). `pickQueueHead` skips:
   - the finished book itself (`entryHolds`: an entry may be the book folder
     above a part path);
   - entries the server could not index (no `book`);
   - books already finished (from `allProgress`).
2. **Else the server's answer**, `GET /libraries/{id}/next` (capability
   `next_book`). The server follows community order, then series, then folder,
   across every series the book is in (its main series first, then its other
   series). Its "nothing follows" stands. A community work it could not place
   (`work` without `local`) is never played. The resolver only reports it as
   `unplaced`, so the credits can show it as a ghost.
3. **Else the folder's next sibling** (`resolveNextBook`, see
   [Sibling resolution](#sibling-resolution-next-bookts)). This applies on a
   server without `next_book`, or when asking it failed.

It never rejects: a source that fails is skipped. It resolves an `UpNextAnswer`,
`{ next, unplaced? }`:

- `next` is an `UpNextBook`, or `null` when nothing follows. It carries its
  `source` (`queue | series | folder`) and its own `libraryId`, because a
  community answer can be in another library. For a queue head it also carries
  the `queueEntry` by its stored path.
- `unplaced` is the community work the server could not place.

**Keep-ahead plans in nearly the same order**: the queue, then the `next_book`
chain, else the folder. So the book kept ready is usually the book that plays.
Keep-ahead differs in two ways: it skips finished series books too, and it plans
nothing when `/next` fails (see
[Offline](offline.md#keep-the-next-books-ready-keep-aheadts--keep-ahead-controllerts)).

### Leaving the queue

**`dropFromQueue(connectionId, books)`** (`queue-drop.ts`, framework-free) takes
books off Up next. It acts only on a server the cache knows has `queue`.

- It looks the books up in that connection's queue and removes each by the
  stored entry's own path.
- It takes a removed entry out of the cached queue at once. So a second call for
  the same book sends nothing. That happens, for example, when the credits open
  on return after the end of the book already dropped it.
- It sends one remove even when two callers drop the same entry at once, such as
  a start in place and the end of a book.
- It is quiet. Housekeeping never toasts and never reaches the reachability
  tracker.
- A queue read within the last `QUEUE_DROP_FRESH_MS` (five minutes) answers as it
  is, and is kept that long even with Up next closed. So starts in a row read
  `/queue` at most once a window. An older read is read again, so a book queued
  on another device meanwhile still leaves.
- In the app with no network once the read is done (a fresh read, answered from the
  cache), it sends no removes, since the app's client refuses a request with no
  network. A read that is not fresh waits for the network, so its removes go once
  the network is back. On the web it always sends them, since a web write waits for
  the network
  ([the online flag](state-and-data.md#the-online-flag-srclibdevice-onlinets)).

**The finished book always leaves Up next where it is finished**, whether or not
the next one starts. That is when the credits open with `ended`, on a Play now
[at the end](#a-place-at-the-end), and in `startBookEndWatch` in the background or with
the credits already open. The queue entry that plays leaves inside `advanceTo`,
only once it has started.

**Any start leaves Up next too.** `startBookInPlace` (a book's page, a browse
row, the car), the `/player` route's auto-start and Up next's Play now all call
`dropStartedBook` (`drop-started.ts`).

- It drops the book only once it is the book loaded and not in error. So a start
  that failed, or that another start took over, keeps its place in the queue.
- It also drops the path the start was asked for when that differs from the
  loaded book's `rel_path`. That is a queue entry the server now resolves to the
  book folder above it. So the entry doesn't stay queued after it started.

### Fail-fast reads

The resolver's reads go through `fetchFailFast` (`api/hooks.ts`): the
capability read, the queue, the finished set and `/next` (all in
`up-next-sources.ts`). TanStack holds a default fetch while
[the online flag](state-and-data.md#the-online-flag-srclibdevice-onlinets) says the
device has no network, and waits to retry until a hidden tab is focused. So a
background tab's end-of-book chain used to wait silently.

The start reads the same way: `startBookInPlace`'s item and chapters come through
`fetchBookSource` (`src/playback/book-source.ts`). Only `dropFromQueue`'s queue
read is still an ordinary `fetchQuery`.

`fetchFailFast` asks with `networkMode: 'always'` and never retries. It first
cancels a paused fetch that a mounted hook holds for the same key.
`fetchCapabilities` reads the `/server` flags the same way, with the cached flags
as the fallback.

## Sibling resolution (`next-book.ts`)

Sibling resolution is the folder fallback. `resolveNextBook` browses the parent
folder through `client.browse`, paging to exhaustion (`PAGE_LIMIT` 200).
`findNextSibling` takes the books and folders whose names sort strictly after the
current leaf (with `naturalCompare`), and returns the first **book** among them.
A book is either:

- one the index holds (`is_book`); or
- a folder no scan has reached that the server would read as a book
  (`pending_book`). The book screen and the player read it on demand.

Any other bare folder (`is_dir: true, is_book: false`) is offered only when
nothing in the folder, the current book included, is a book either way.
Otherwise the answer is `null`. Loose files that are not books are never offered.

```ts
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}
```

The sort is **client-side and numeric-aware**, so `Book 2` precedes `Book 10`. An
older server lists `/fs` by lowercased name, character by character; a newer one
lists in natural order already. The sort never throws, and any failure resolves
to `null`.

The server's
[`GET /libraries/{id}/next`](../server/api/reference.md#get-apiv1librariesidnext)
ends in the same rule. `library.NextSibling` is a port of `findNextSibling` that
compares names as this `localeCompare` does. So a book placed by neither the community
order nor its series numbering (its title's number included) gets the same folder answer
with or without `next_book`.

## Auto-download on play

`maybeAutoDownloadCurrent(connectionId, libraryId, book, chapterData?)` in
`store.ts` downloads **the book the user just started listening to**. `playBook`
fires it at the end of its start path, after `svc.play()`, and never awaits it.
So it can neither delay nor break starting the book.

The store [switches playback to the local files](offline.md#downloaded-while-streaming)
when a download completes (`switchCurrentBookSource`). So downloading on start
also covers a series: the next book downloads as soon as it starts.

### The guards

The guards run in this order:

1. A podcast episode skips unless `autoDownloadEpisodes` is on ("Download podcast
   episodes when you start them", default off). An episode its server doesn't have
   yet waits for the server to fetch it
   ([Offline](offline.md#an-episode-not-on-its-server-yet)).
2. `autoDownloadNext === 'never'` skips.
3. An existing download entry whose `status` isn't `error` skips: the book is
   already downloaded, queued or downloading. There are two exceptions. An errored
   entry is retried, and a `keep-ahead` book still waiting its turn is asked for again,
   which moves it to the front of the queue ([Queue](offline.md#queue)).
4. The network policy `canAutoDownload(mode)` must allow it. A next book refused here can be
   asked for again later ([Offline](offline.md#the-controller)).
5. Then it asks `download(..., 'auto')`.

The automatic rules it must agree on with
[keep-ahead](offline.md#keep-the-next-books-ready-keep-aheadts--keep-ahead-controllerts)
live in **one choke point**, the downloads store's `download()`. It applies them
to the `auto`, `keep-ahead` and `episodes` origins and resolves a `DownloadOutcome` (see
[Offline](offline.md)). The rules are:

- skip a book the listener cancelled or removed this session (`isDeclined`);
- never eat into the reserve (`roomLeft`).

Asking as `auto` matters. The default `listener` origin would lift the declined
mark, as if the listener had asked. `download()` also refuses an engine that
can't store offline and a book that streams transcoded on the web, so no extra
guard is needed here.

### The network policy

The policy gate is `canAutoDownload(mode)` in `src/lib/network.ts`, backed by
**`expo-network`**:

- `never` returns false;
- `always` returns true;
- `wifi` allows the web (the browser can't report the connection type) and
  native `WIFI` or `ETHERNET`. It **fails open** on an `UNKNOWN` or undefined
  type or a probe error, so it skips only a connection positively known to be
  metered.

### The settings

The three settings live in `src/stores/settings.ts`:

| Setting | Default |
|---|---|
| `autoPlayNext` | `false` |
| `autoDownloadNext` | `defaultAutoDownload()` |
| `autoDeleteFinished` | `true` |

The persisted `autoDownloadNext` key name predates the download-on-start
behaviour and is kept for hydration compatibility.

`defaultAutoDownload()` is `'wifi'` on native and `'never'` on the web. The
browser can't report the connection type, so `wifi` there behaved like `always`
and downloaded every book started in a browser. A web document saved before that
change (settings version 0) whose `autoDownloadNext` is `'wifi'` is read as
`'never'`, unless its `keepAhead` is above 0. A `keepAhead` above 0 is an opt-in
to automatic downloads that `'never'` would silently stop. See
[Settings](state-and-data.md#settings-srcstoressettingsts) for the version and
`migrateSettings`.
