---
title: The Library and browse screens
description: "The Library tab's modes (src/components/library/): capability gating, the selected library, Books mode's whole-library load and on-device view, the book menu, the covers and shelves every browse screen is built from, how browse surfaces start a book, and the series and person pages."
---

The Library tab and every browse screen (Home's shelves, the series and person
pages, collections) are built from the pieces in `src/components/library/` and
`src/components/series/`. The routes that show them are in the
[route map](routes.md#route-map).

## The Library modes

`LibraryScreen` (`src/components/library/library-screen.tsx`) is the Library tab
root. Its sections are the modes of `library-modes.ts`: `books`, `authors`,
`series`, `narrators`, `collections` and `folders`. `parseLibraryMode` reads the
mode from `?mode=`, and an unknown or absent mode means `books`. The screen
writes the mode with `router.setParams`. The default carries no param, so the
plain link stays `/library`.

- **Capability-aware.** `authors`, `series` and `narrators` need
  `browse_people`, and `collections` needs `collections`. Both flags are read
  with `useCapability` for the selected library's connection.
  - `availableLibraryModes` offers only modes whose flag is known to be on. A
    mode waiting on its flag is left out, rather than shown and taken away.
  - `resolveLibraryMode` keeps a deep-linked mode while its flag is still
    unknown, and falls back to Books once the flag is known to be off.
  - The segment counts come from the gated `useAuthors`, `useNarrators`,
    `useSeriesList` and `useCollections`. Books and Folders have no count.
- **One selected library.** Every mode but Folders shows one library.
  `useSelectedLibrary()` reconciles the device-local `useLibrarySelection` pick
  with every connection's library list. It never puts another server's library
  in place of one whose server has not answered. The screen shows that server's
  state instead. The order of the pick, those states and the picker's labels are
  under
  [Library selection](state-and-data.md#library-selection-srcstoreslibrary-selectionts).
  - `LibraryPicker` (published with `SubNavActions`, order -100) chooses the
    library, grouped by server.
  - In Collections mode the picker is `by="server"`, because a collection belongs
    to a server.
  - Each mode body is keyed on `connection:library`, so switching remounts it
    cleanly.
- **Mode bodies** live in `src/components/library/modes/`:
  - `BooksMode` (see [Books mode](#books-mode));
  - `AuthorsMode` and `NarratorsMode`, on the shared `PeopleMode` in
    `src/components/series/people-mode.tsx`: portrait cards (see
    [Person portraits](#person-portraits)), letter heads, and the "no author
    listed" count;
  - `SeriesMode`: series cards with a mini shelf of owned spines and dashed gaps.
    The shelf shows a work held in several recordings as one spine
    ([one entry per work](#one-entry-per-work)), but the card's line counts
    recordings (see its Counts rule).
    A card fetches its books once it shows. On a `series_books` server, the cards
    that show together share one request (see
    [Series cards share one request](state-and-data.md#capability-gated-reads-player-redesign-phase-1a));
  - `CollectionsMode`: Favourites, own and shared collections, and New
    collection;
  - `FoldersMode`: the old libraries-then-folders flow and its Favourites row,
    unchanged.

### Books mode

**Books mode** is the one place that loads a whole library.
`useWholeLibrary(connectionId, libraryId)` uses `wholeLibraryQuery` and
`useAllBookPages` to read `GET /libraries/{id}/books` 200 at a time, newest
first, until `next_cursor` runs out. It has its own key under the `libraryBooks` prefix, so
its pages never mix with the 100-book pages of `useLibraryBooks`. There is one
cache entry per library whatever the screen's sort, because every sort happens
on the device. The pages loaded so far are usable at once. A failed page keeps
what loaded, and Retry carries on. While a page waits for the network
(`offline`), the books loaded stay and "Loading more" hides. With nothing loaded
the grid is the offline state, never a skeleton
(see [Offline states](state-and-data.md#offline-states-srcliboffline-statets)).

The view is `books-view.ts`, which is pure:

- `parseBooksView` and `booksViewParams` are the URL contract: `sort`, `status`,
  `dl=1`, `len`, `genre` and `tag`. Defaults are omitted.
- `filterBooks` filters on the device. It matches a genre or tag by `labelKey`:
  lowercased, with spacing collapsed.
- `statusCounts` gives each chip's count among the books the *other* filters
  keep.
- `labelOptions` gives the genre or tag choices, each counted the same way. The
  chosen one is kept even at 0.
- `sortBooks` sorts. Title order folds accents and skips a leading article. An
  untitled book sorts, and shows, by its folder name through `bookTitle`.
- `letterGrid` builds the title sort's letter heads and A-Z rail.
- `lengthBucket` places a book in one of the `len` chips. Home's Short listens
  shelf reuses it.

`books/label-filter.tsx` shows the genre and tag choices as a picker chip that
opens a dialog. It shows only when a loaded book has a label or the URL names
one, so an older server shows no new control. With any filter on, `BooksMode`
leads the chip row with Clear and then the chosen genre or tag chip, and the
unchosen pickers stay at the end. It re-keys the row by the chosen kinds, so the
row starts scrolled to its start.

The grid or list choice is `useBooksLayout` (`audiosilo.booksLayout`), which a
collection and Favourites use too.

### The book menu

The **book menu** is `useBookActions`, presented by `BookActionsMenu`
(`books/book-actions.tsx`). The list view's `BookActionsButton` opens it, and so
does every [`CoverTile`](#covertile). Its items:

- Play or Resume;
- Up next (`queue`);
- Add to collection (`collections`);
- download;
- Mark as finished. Undo is offered only with `progress_edit`. The mark is sent
  as a `finish` event where the server takes one, else as a progress edit with
  `progress_edit`, else as `useMarkFinished`'s save (see
  [State & data](state-and-data.md#react-query-srcapihooksts-srcapiprovidertsx));
- Mark as not finished (`progress_edit` only);
- More in this series.

A capability that is still unknown hides its item. Remove download asks first
through the shared `RemoveDownloadConfirm` (see
[Offline](offline.md#lifecycle)).

## Find on LibriVox (admin)

`src/components/librivox/` is the player's side of
[Add from LibriVox](../bridge/librivox.md): an admin searches the community
metadata's LibriVox works and adds a recording to a books library, which the
server's Bridge downloads. The console's Library > LibriVox is the same page, so
the two keep the same rules.

**The gate.** `librivoxAccess(user, server)` (`librivox-model.ts`) needs an admin
(`isBridgeAdmin`), the `bridge` flag with `librivox` in `bridge.features`, and
`metadata`. `mayAddLibrivox` is its `allowed`. Unlike the console, the player
offers nothing while the Bridge is offline (see
[The gate](../bridge/librivox.md#the-gate)). Without `allowed` the page shows only
a sentence (`notAdmin`, `unavailable`, `metadataOff`): the search and its hooks
never mount.

Once the page was `allowed` for a connection, it stays when a later `/server` read
finds the Bridge away (`unavailable`: its heartbeat lapsed, so `/server` dropped
its features). The search and the followed fetches are kept, a caption says so
(`librivox.access.away`), and Add and Cancel are held back (`bridgeAway`) until it
is back. While away, the page asks `/server` again every `BRIDGE_IDLE_POLL_MS`
with the app in the foreground, since nothing else reads it on an open page.
`notAdmin` and `metadataOff` still close the page. A `/server` read that failed
with nothing kept shows `librivox.access.readFailed` with Retry.

A link without `?connection=` is the default connection's (`useCid`, as Find
shows). A link whose `library` the server doesn't have shows
`library.detail.badLink`, once the library list has settled (not while it loads
or refetches).

**The way in.** `LibrivoxMenu` is a **...** menu in the Books mode's controls
(`books-controls.tsx`'s trailing slot: the sub-nav row on a tablet or desktop,
the count line on a phone) with one item, **Find on LibriVox**. It renders
nothing for anyone else. It opens `/find-librivox?connection=&library=`
(`findLibrivoxHref`, `openFindLibrivox`), the Library tab's own page like Add
shows. It is a browse page (`BROWSE_PATHS`), so opening it keeps the Library's
scroll memory.

**The wire** (`client.ts`, hand-mirrored from `handlers_librivox.go`):

| Method | Route |
|---|---|
| `librivoxSearch(q)` | `GET /admin/librivox/search` (the server's `lang` and `limit` are never sent) |
| `librivoxWork(id)` | `GET /admin/librivox/work` |
| `librivoxFetch(lib, id)` | `POST /admin/librivox/fetch`, `202 {job}` |
| `bridgeJob(id)` | `GET /admin/bridge/jobs/{id}` |

`addRefusalKey` and `readErrorKey` word the refusals: `in_library` (the work read
again shows where; the body's `library_id` and `path` are not read),
`not_book_library`, `kind_unavailable`, `library_not_writable`, `metadata_off`,
`not_found` and, for a read, `invalid`.

**The hooks** (`hooks.ts`):

- `useLibrivoxSearch` and `useLibrivoxWork` are `metadata` reads with
  `retry: false`.
- `useAddLibrivox` is a `metadata` write. It seeds the job's own read and asks the
  connection's works again whatever the answer.
- `useLibrivoxJob` is a `bridge` read, and Cancel is `useCancelBridgeJob`.
  `storeJob` puts a job about no book at its own read (`qk.bridgeJob`).

A `librivox.fetch` has no book path, so a row follows it by its id, not through
`useBridgeJobs` or `useBridgeJobSurface`, which are keyed on a book. It is polled
while the app is visible. A visible recording polls every five seconds, an off-page watch every 30
seconds, and a parked job every minute. Failed reads back off. A hidden browser tab pauses
polling.

**The page.** One scroller holds the search (asked on submit only), the works
found, and the opened work's recordings under it.

- Add goes to the library the page was opened from, or the one picked when the
  server has several books libraries. Podcast libraries are never offered.
- A found work's line names its authors and its language (`languageName`),
  with no date, and `rankByLanguage` lists the app's language first, as the
  [console's search](../server/web-ui.md#library--librivox) does.
- Add asks first (`ConfirmDialog`, with the recording's length and section
  count, as the console's does). Only its confirm queues the fetch.
- A row follows the last job it queued or saw open on the work
  (`useFollowedFetch`) and switches only when the work names a different job, so a
  failure still says why and an older answer never takes the row back from the
  job it just queued.
- `fetchView` words the job: its step (`manifest`, `download`, `cover`, `place`,
  `rescan`) or its code (`librivox.fetch.code.*`). The Bridge's English is never
  shown.
- A job's end is handled by the fetch watcher (below), whether the page is open
  or not.
- The status is `JobStatusLayout` (`src/components/bridge/job-status-layout.tsx`,
  shared with Generate's `JobStatus`), with Cancel under it where Add sits.
- A read with nothing to show and no network is `OfflineState`
  (`useUnreadQuery`). A search or a work read again that failed keeps what it
  shows.
- The recording's `cover_url` is never loaded: it is a third-party host, with no
  server proxy.

**The fetch watcher** (`fetch-watcher.tsx`) follows a fetch past the page. Every
open job a row follows, and an Add's job as it answers, goes to
`watchLibrivoxFetch(cid, id)`. The list persists under `audiosilo.librivoxWatches`. The root
`LibrivoxFetchWatcher` restores it at launch and polls while the app is in the foreground. A row
reads the same
query without polling. When a job ends, the watcher asks the works again, and for
a `done` one reads the library's lists and the connection's recently added again
(`invalidateLibraryLists`) and asks the works once more after `DONE_RECHECK_MS`
(the server records the book just after the job ends). It then drops the watch.
A missing job or a definite server refusal (400 or 403) ends the watch. A proxy refusal keeps it.
Signing out pauses reads. Signing back in with the same connection resumes them. A signed-out
watch expires seven days from its first watch. The Bridge capability gates reads while it is away.

Strings are under `librivox.*` in all six locales, and fixtures are in
`src/testing/librivox-fixtures.ts`.

## Browse building blocks

The covers and shelves every browse screen is made of (STYLEGUIDE section 8)
live in `src/components/library/`:

| Piece | What it is |
|---|---|
| `BookCover` | A book's art. See [BookCover](#bookcover). |
| `CoverTile` | A cover as one button, which owns the book menu. See [CoverTile](#covertile). |
| `GhostCover` | A book the listener doesn't have: hatched and dashed, with the real title and position from the community data and "Not in your library". When another connected server has it, the label is an `info`-tinted "On &lt;server&gt;" instead. Below 100 wide it draws the title's initials, with the full title kept in its accessible name. Inside a labelled button it takes [`decorative`](styling.md#large-text-targets-and-screen-readers). It never shows fake art, and it has no book menu. |
| `ShelfRow` | A horizontal, snap-scrolling row of tiles on a FlashList, standing on a decorative `Ledge`. It bleeds to the window edge past the page gutter. |
| `CoverGrid`, `CoverGridSkeleton`, `CoverListRow` | The page's grid on FlashList, its same-size skeleton, and the list variant of a book. The grid *is* the scroller. Full-width rows such as letter heads span every column through `overrideItemLayout`. A `CoverListRow` with columns also names its state in its accessible name (`state`), as a phone's subtitle already does. `BookListRow` passes "Finished" or "40% listened" from `listenedWords`. |
| `cover-layout.ts` | `pageGutter`, `shelfMetrics` (164 tiles, 132 on a phone) and `gridMetrics` (columns of at least 158, two on a phone; `cardGrid` for card grids). |
| `CoverWash` (`cover-wash{,.web}.tsx`) + `src/lib/cover-tint.ts` | The cover-colour wash behind the Now card and the series hero. `coverTint(book.cover_color)` returns null, and so no wash at all, when the server sent no colour. The wash is drawn at `WASH_STRENGTH` (the `--wash` token), as SVG radial gradients on native and CSS on the web. |
| `FilterChip` / `ChipRow` (`src/components/ui/filter-chip.tsx`) | The filter chips. |
| `useQueueActions` / `QueueButton` | "Queue it" for one connection's server. See [Queue actions](#queue-actions). |

### BookCover

`BookCover` picks its source from `coverCandidates`, best first:

1. the downloaded copy;
2. the smallest server thumbnail that covers the drawn pixels (`coverSizeFor`:
   160, 320 or 640), only when the server advertises `cover_sizes`;
3. the full art, which is also the fallback for a thumbnail that fails.

`cover_version` rides along as the cache buster: a progress, favourite or
household row's own, else the book's (see
[the API client](state-and-data.md#the-api-client-srcapiclientts)). While the server's flags are
unknown, the cover shows an empty frame rather than fetching the full art first.

A source that fails is remembered for the session by every `BookCover`
(`failedUris`), so another tile, row or hero of the book never asks for it
again. When the full art failed, the book has no cover on its server: its
covers show the downloaded copy, else the title, at once, and ask for no
thumbnail either. Only a failure while the device
and its server are online counts. The memo clears past 4,000 URIs and whenever a
server answers again (`onReconnect`), and a new cover changes `cover_version`,
so its URIs are asked afresh.

### CoverTile

`CoverTile` is a cover as one button. It shows a progress bar while the book is
in progress, flags for a friend's (non-default) server, downloaded and finished,
the title and one caption line. A small cover with no art shows a two-letter
monogram (`src/lib/monogram.ts`). On the web desktop the tile is also the Up next
drag source.

The tile owns the book menu (`TileActions`, `tile-actions.tsx`). These open
`BookActionsMenu`:

- a long-press;
- a right-click. On macOS and Linux the menu opens on the button's release, so
  the release can't pick an item;
- the Menu key or Shift+F10;
- the screen reader's *More actions*.

`useContextMenuRequest` in `src/lib/context-menu{,.web}.ts` handles the
right-click and the keys. The menu is a sheet on a phone, and a dropdown anchored
to the tile's corner on tablet and desktop. It uses the screen's `book` row when
the screen passes one, else one item fetch on first use.

### Queue actions

`useQueueActions` is "Queue it" for one connection's server. It offers
`isQueued`, `queue(lib, path, position?)` and `unqueue`, with Undo toasts. It is
hidden until `queue` is known to be on. It swallows a `CapabilityError`, and a
`409` says the queue is full. `QueueButton` ("Queue it" or "Queued") is the
series page's action for an unread owned book.

## Starting a book from a browse surface

Every surface outside the player starts a book, or jumps into one, through
**`usePlayBook`** (`src/components/player/use-play-book.ts`). That covers Home,
the Library, the series page, Up next, the book page, the bookmark, note and
history rows, and the Journal.

- A browse surface passes the book, with `viaBookPage` from a list or Home.
- A play or pause button passes `toggle`.
- A jump passes `at`.

Where each one goes is
[the one play path](book-page.md#the-primary-action-and-the-action-row).

## Series and person pages

`src/components/series/` holds the series and person pages:

- `series-model.ts`: the entries, gaps, reading orders, progress track, and the
  one action per entry. A ghost that is not released yet carries `outDate` from
  the rails' `release_date`, and reads "Out Nov 12, 2026" in English. What a title
  says of its series is read in `src/lib/series-title.ts`
  ([Titles on series pages](state-and-data.md#upcoming-releases)).
- `spine-fit.ts`: spine titles always fit. It tightens, then shrinks, then
  wraps, then ellipsizes.
- `bookcase.tsx` and `spine.tsx`, and `person-page.tsx`.
- `use-series-data.ts`: the page's reads beyond the shared `src/api` hooks
  `useAllLibraryBooks` and `useProgressLookup`. `useElsewhereBooks` runs one
  search per other server for copies of the series elsewhere. `usePlacedBooks`
  fetches an `/item` for each book a rail places in another library, its
  `local_others` included.
- `recordings-picker.tsx`: `RecordingsChip`, the "2 recordings" picker chip of a
  work held more than once, beside the caption's badge under the shelf and beside
  the list row's action. It opens its own dialog (a sheet on a phone) of every
  recording, each a `RecordingRow` (`src/components/library/recording-row.tsx`, shared
  with the book page's Other recordings card); a press opens that book.

### Person portraits

`Portrait` (`src/components/series/portrait.tsx`) is every author's and narrator's
picture, wherever one shows. It draws the
monogram, and over it, in the same shape (a circle for an author, a rounded square
with radius `0.28 * size` for a narrator), the person's illustrated portrait when the
server has one (capability `person_portraits`).

- `usePersonPortraits(cid)` reads `GET /people/portraits` once per connection (fresh
  for an hour, shared by every portrait on screen) and
  looks a person up by exact name **and** role (`portraitLookup`). A name linked only
  as a narrator draws an author's monogram: a wrong face is worse than a monogram.
- The style is the listener's `portraitStyle` (Settings > Appearance > Portraits).
  `portraitStyles` tries the chosen style first, then the others in the order
  painted, engraved, flat, keeping those the person has. An image that fails to load
  moves to the next, and after the last the monogram shows. Failed URLs are
  remembered until the next reconnect, in a `failedImages` set of their own
  (`failedPortraits`, as `BookCover` keeps one for covers).
- **Initials** mounts no illustrated portrait, so it makes no request at all.
- The image is `client.portraitUrl`, from the server only: the smallest of 160, 320
  or 640 that covers `size` times the pixel ratio (`portraitSizeFor`). A story card
  asks for its 1080-wide share image's size.
- It is decorative: hidden from screen readers (`aria-hidden` on the web), because
  the name is always written beside it.
- A listener's avatar (`kind="user"`) never shows a portrait.

### A person's description

`PersonPage` (`src/components/series/person-page.tsx`) shows what the community
metadata says of the author or narrator, in `PersonHeader`.

- `usePersonProfile(role, name, cid)` reads
  [`GET /people/profile`](../server/api/reference.md#get-apiv1peopleprofile) for that
  one name in that one role, fresh for an hour. It asks only when the server has
  `person_descriptions`. The server's own `404` is cached as `null`, like any other
  answer.
- `PersonPage` asks for the profile at the same time as the books. `PersonHeader`
  draws once the books have loaded, so the text is usually ready by then.
- The text runs under the name as reading text (`READING_CLASS`), at most 640 wide
  and never clamped. On a phone, and under large text, it runs below the portrait.
  It can be selected.
- With no description (an older server, a `404`, or a read that failed or is waiting
  for the network with nothing cached) the header leaves no gap and shows no
  placeholder.
- It doesn't depend on `portraitStyle`, so **Initials** keeps it. The page's portrait
  still comes from `/people/portraits`, not from the profile's `portraits`.

### One entry per work

A work the listener holds in several recordings (server#241) is ONE entry of the
series model, so one spine, one list row and one segment of the progress track:

- **Which books.** With a rail (`railEntries`), a rail work's `local` plus its
  `local_others`, and the series' own books with the same `Book.work_id`. Without
  one (`localEntries`, and a Library series card's `MiniShelf`), `groupByWork`
  gathers the series' own books by `work_id`, each group at its first book's place. A
  book without a `work_id` is a group of its own. In a group, a book with its own series
  number comes before one only its title numbers.
- **The entry** (`workEntry`). `copy`, the recording it shows, is `pickShown`'s:
  the one the listener is on (started, not finished; the latest played of several),
  else the latest finished one, else the first, which is the server's pick (`local`)
  or the first in series order. `recordings` lists every one with its own progress,
  and `RecordingsChip` reads it.
- **Counts.** The series page's `seriesStats` counts works ("4 of 4"). The
  Library card counts recordings (`recordingCounts`), in the unit of `/series`.
- **Older servers.** Without `work_id` and `local_others` (an older server, or
  community metadata off) every book is its own entry, as before. Home's Next keeps
  the server's [pick](../server/api/reference.md#the-pick-among-recordings) from
  `/next`, and `/series` counts are unchanged.

The series page reads community rails only on a `metadata` server, and shares
reading-order picks with the book page (`useSeriesOrderings`). Under its list,
`KeepAheadCard` (`keep-ahead-card.tsx`) binds the device-wide `keepAhead`
setting through the Downloads page's exports. It shows only once the downloads
store knows the device can download.

Search's series results reuse the Library's `SeriesCard`. Each card asks for its
series' books only once it shows, batched with the other cards on a
`series_books` server.
