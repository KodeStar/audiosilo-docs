---
title: Use the book page
description: See where you are in a book, start it, and find its chapters, bookmarks, history and details.
---

Tap a book anywhere in AudioSilo to open its page. It shows where you are in the book, starts it, and keeps everything else about it one tab away.

![A book's page on a computer: the place and Resume at the top, the Chapters tab, and About on the right](/img/screenshots/web-player/book-detail.png)

## At the top

The top of the page takes on the colours of the book's cover. It shows:

- **The series and book number.** Tap it to open the [series page](browsing.md#series-pages).
- **The title**, then the author and narrator. Tap a name to open that person's page.
- **The facts**: length, number of chapters, audio format and size, the year, and where the book lives on your server.
- **Where you are**, for a book you've started, with the [time left](full-player.md#time-left) at your speed.

A slim line above the title shows the book's folders on your server. Tap one to open it.

![A book's page on a phone: the cover over the title, Resume and the buttons under it](/img/screenshots/web-player/phone-book-detail.png)

## Listening and the buttons

Tap **Start listening** to begin a book or **Resume** to carry on where you left off. While the book plays, the button changes to **Pause**.

On a phone it opens the [full player](full-player.md). On a tablet or computer the book plays under the [player bar](playback.md#the-mini-player-and-the-player-bar).

Beside it:

- **Download for offline** keeps the book on this device. See [Listen offline](offline-downloads.md#downloading-a-book).
- **Read the ebook**, for a book with an EPUB. It reads **Read · From the narration** for an ebook a Bridge [wrote from the narration](reading-the-ebook.md#an-ebook-written-from-the-narration). Once you've started reading, it also shows how far you are, such as **42%**. See [Read the ebook](reading-the-ebook.md).
- **Up next**: **Play next** or **Add to the end of Up next**. See [Choose what plays next](up-next.md).
- **The heart** makes it a [favourite](browsing.md#favourites).
- **Add to collection**. On a phone it's in the **More** menu.
- **More** (**...**): **Send to watch**, **Mark as finished** or **Mark as not finished**, and **More in this series**. For an Apple Watch, see [Watch copy or original quality](apple-watch.md#watch-copy-or-original-quality).

If another device has a different place, a line under the buttons can show its chapter and time. Tap **Play from there** to listen from that place. See [Listening on more than one device](playback.md#listening-on-more-than-one-device).

![A book's page offering another device's place, with Play from there](/img/screenshots/web-player/book-place-offer.png)

For a book with a read-along, if you read further in the ebook than you listened, the line offers **Listen from there** instead. See [Listen from where you read](reading-the-ebook.md#listen-from-where-you-read).

If you're an admin and your server has a [Bridge](../admin/bridge.md), a book the community database doesn't cover may also show **Generate characters, recaps and a description**. See [Generating characters and recaps](../admin/generating-characters-and-recaps.md#which-books-offer-it).

## A book you've finished

![A finished book's page: the Finished badge with its date, the stars and Listen again](/img/screenshots/web-player/book-finished.png)

A finished book shows **Finished** with the date. Tap **Listen again** to clear the finished mark and play from the beginning.

If your server keeps ratings, tap a star to rate the book. It's the same rating as on the [end credits](end-of-book.md#the-end-credits).

## About this book {/* #about-this-book */}

The **About** card describes the book. The description comes from the community database, [AudioSilo Meta](../community/meta-site.md), when your server has that switched on and the book is matched. A book is matched by its ASIN or ISBN, by an admin in the console, or automatically when your server matches new books as they are added (see [Match new books when they are added](../admin/server.md#match-new-books-when-they-are-added)). Otherwise it's the one your server holds. A description the community wrote has a credit line under it: tap the credit to open the book's page on AudioSilo Meta, or tap the licence to read its terms.

If neither has one, your server's [Bridge](../admin/generating-characters-and-recaps.md#a-description-for-the-book) may have written a spoiler-free one, marked **Generated on this server**.

![An About card with a description generated on the server](/img/screenshots/web-player/book-about-generated.png)

Under the description you'll find the publisher, release date, language and whether it's abridged, when known. Dates follow your region's format, such as *26 Jun 2012*. A book first published on another date also shows **First published**. A book whose ebook a Bridge [wrote from the narration](reading-the-ebook.md#an-ebook-written-from-the-narration) has an **Ebook** row that says **Written from the narration**. Then come the book's **Genres** and **Tags**. Tap one to open the [Library](browsing.md#books) filtered to it.

When the community database matches the book to a free LibriVox recording, the card ends with **Also free on LibriVox**. It opens that recording's page on librivox.org or archive.org. The link never goes to any other site.

Below the About card:

- **Other versions** lists copies of the same book in your other libraries or servers.
- **Other recordings in your library** lists the other recordings of this book that you can open. See [More than one recording of a book](#more-than-one-recording-of-a-book).
- **Your listening** shows how long you've listened, your speed, and when you started and finished. On Android it also shows what [Smart speed](full-player.md#smart-speed-and-voice-boost) has saved.
- **In the house** shows who else on your server is on this book, when you both [share your listening](in-the-house.md).

## More than one recording of a book {/* #more-than-one-recording-of-a-book */}

Your server may hold one book in more than one recording, such as two narrators of *The Hobbit*, or an abridged and an unabridged one. AudioSilo keeps them together when it knows they are the same book. It learns that from the community database: each recording is matched by its ASIN or ISBN, or by an admin in the console (see [Recordings of the same book](../admin/books.md#recordings-of-the-same-book)).

- **On the book's page**, the **Other recordings in your library** card lists the others. Tap one to open its page.
- **On a series page**, the recordings share one spine. A **2 recordings** chip beside the book opens a list of them, each with its narrator, length and your progress. See [Series pages](browsing.md#series-pages).
- **When a book ends**, the next book in the series comes in the recording read by the same narrator as the one you just finished, when there is one. See [What plays next](end-of-book.md#what-plays-next) for the full order.

![The Other recordings in your library card, with a second recording read by Peter Yearsley](/img/screenshots/web-player/book-other-recordings.png)

Each recording keeps its own place, bookmarks and notes. Only recordings you can open are listed, so someone who can see one recording never hears about the other.

The **Other recordings in your library** card needs community metadata switched on and a recent server. With it off, a series page still keeps together the recordings your server has already matched.

## The tabs

Everything else sits in a row of tabs:

- **Chapters** (or **Parts** or **Files**) - the default, below.
- **Recaps** and **Characters** - catch-ups and character cards from the community database, which never show more than you've heard. See [See recaps and characters](recaps-and-characters.md).
- **Bookmarks** and **Notes** - see [Add bookmarks and notes](bookmarks-and-notes.md).
- **History** - your listening sessions, below.
- **Series** - the other books in the series, in the [reading order you pick](recaps-and-characters.md#series-with-more-than-one-reading-order).
- **Details** - how the book plays here and what its files are, below.

Recaps, Characters and Series only appear when the community database has that material for the book.

### Chapters

At the top, **The whole book** timeline shows each chapter, the part you've heard, and pins for your bookmarks and notes. Tap or drag it to jump. Like the [player's seek bar](full-player.md#the-seek-bar-and-the-timeline), it stops short of the very end.

Below it, every chapter is listed in order, with its length or a tick once you've heard it. Tap a chapter to listen from there.

Some books get their chapters from the community database, or from your server's [Bridge](../admin/chapter-detection.md), which finds them in the narration. On others, an admin [edited the chapters](../admin/books.md#edit-chapter-times-and-titles) on your server. A line at the end of the list says where they came from.

A book with no chapter marks lists its files. One long file is split into 30-minute **Parts**. Change their length under **Chapter length** in [Settings](settings.md#playback).

### History

Your listening sessions for the book, newest first: when, where in the book, and for how long. Listening this device hasn't synced yet shows as **Waiting to sync**. **Jump** takes you back to where a session ended.

The [Journal's Diary](journal.md#the-diary) has every book's sessions, day by day.

### Details

![The Details tab: Plays from this device, then the files with codec, bitrate and length](/img/screenshots/web-player/book-details.png)

The tab first says how the book plays on this device:

- **Direct play** - the original file streams as it is.
- **Plays from this device** - it's downloaded.
- **Converted for this browser** - your server converts it as you listen. See [Books a browser can't play directly](playback.md#books-a-browser-cant-play-directly).

Then it lists the book's files with their codec, bitrate and length. On a phone, or with [large text](settings.md#text-size), these details sit below each filename.

The book's path on your server appears below the files. Your progress, bookmarks and notes are tied to that path, so they survive re-tagging and rescans.
