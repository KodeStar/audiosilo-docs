---
title: "Use the community metadata site"
description: "Search the community database of audiobooks, follow series for new releases, check your library and contribute."
---

**AudioSilo Meta** at [meta.audiosilo.app](https://meta.audiosilo.app) is the
site of the community database, a free, community-built database of audiobooks:
books, their recordings, authors, narrators and series. It supplies the
[About this book](../listening/book-page.md#about-this-book) extras in the
player. Anyone can browse it, with no account.

One book can hold several recordings (say, a Stephen Fry reading and a Jim Dale
reading), each with its own narrators, length, publisher and chapters. AudioSilo
servers can use those chapter lists too (see
[Community chapters](../admin/books.md#community-chapters)).

![The AudioSilo Meta home page](/img/screenshots/meta/home.png)

## Browsing the database

The search box on the home page finds **books, people and series** at once.
Paste an ASIN or ISBN to jump straight to that recording. You don't need exact
punctuation: "enders game" finds *Ender's Game*.

![Search results for a series query](/img/screenshots/meta/search.png)

**Browse** in the header (also linked from the home page and the footer) opens
directories of audiobooks, series, authors and narrators, character guides and
recap guides. Each directory has its own **Search this directory** box and
**All**, **A-Z**, **0-9** and **Other** links, and the two work together; **Clear
filters** returns to the full directory. Entries are sorted by title or name as
written. A-Z groups English letters, 0-9 groups numbers, and Other holds
punctuation and other scripts.

Pages hold up to 50 entries. Use the numbered links, **First** and **Last**, or
enter a number in **Go to page**. Page links keep your search and letter;
changing either starts again at page one.

![The series directory filtered to M, with search, letter filters and page navigation](/img/screenshots/meta/browse.png)

- A **book page** lists every recording of the book, with narrators, length,
  release date, publisher, ASINs and ISBNs, and chapters.
- A **series page** lists the books in reading order.
- A **person page** lists everything an author or narrator is credited on, below
  a [short description](#a-persons-description) of them if someone has written
  one. Each list, and each group of narrated recordings, is in alphabetical order
  by title.

![A book page with its recordings](/img/screenshots/meta/work.png)

![A series page in reading order](/img/screenshots/meta/series.png)

**Compare recordings** on a book page sets narrator, language, abridgement,
runtime, release date, publisher and chapter count side by side, and each
recording links to its detailed card. **Unknown** means the catalogue doesn't say,
so a recording without an abridgement isn't necessarily unabridged. **None
catalogued** means nobody has added its chapters yet, not that it has none. Store
links are a place to check; they don't mean the recording is on sale there.

![Comparing the catalogued recordings of a book](/img/screenshots/meta/work-comparison.png)

For a recording with chapters, **Browse chapter titles, starts and durations**
opens its chapter list, up to 100 chapters a page, with a link back to the
recording's card.

![A recording's chapter titles, start times and durations](/img/screenshots/meta/chapters.png)

## Planning a series and following a narrator

A series page's **Listening guide** follows its reading order and shows up to
five catalogued recordings per book; when there are more, **Compare every
recording** opens the book page. **No recording catalogued** means the catalogue
holds no recording of that book yet.

The guide picks and orders those recordings by narrator first: a recording whose
narrator reads the most other books across the whole series comes first. Among
recordings level on that, the earliest released comes first, and one with no
release date comes after the dated ones.

Pick a recording for each book and the **Listening time planner** adds up their
runtimes. The subtotal covers only the current page. The plan stays partial
unless the whole series fits on that one page and every book on it has a pick
with a known runtime, a position the planner can read, and no omnibus that
overlaps another pick. Picks are forgotten when you leave the page. The
**Narrator continuity** section also looks only at this page, so it doesn't
promise one narrator for the whole series.

![A series listening guide with recording choices](/img/screenshots/meta/series-listening-guide.png)

On a person page, **Narrated recordings** lists each recording they narrated, so
two readings of one book are two entries, each linking to that recording. A page
shows 50, grouped by series and language; a group covers only that page.

Later pages show only these recordings. The books the person wrote or translated
stay on the first page, and a later page links back to it.

![A narrator's recording credits grouped by series and language](/img/screenshots/meta/person-recordings.png)

## Choosing languages

The site shows books in every language by default. To see only some, open
**Languages** in the header (in the menu on a phone) and tick up to eight.
**All languages** clears the choice. It is kept in this browser only.

![The Languages selector open in the site header](/img/screenshots/meta/languages.png)

The choice narrows search and the latest additions. It never hides a book,
series or person page, or an ASIN or ISBN lookup. While a choice is active,
**Search all languages** sets it aside for one search.

If your browser prefers another language, the site may ask once whether to show
only that language.

![The one-line language suggestion under the header](/img/screenshots/meta/language-prompt.png)

![Search results with German chosen](/img/screenshots/meta/language-search.png)

More detail is on the site's [languages page](https://meta.audiosilo.app/docs/languages).

## Characters and story-so-far recaps

Where the community has written them, a book page has two extra tabs, the same
ones the player shows (see [Recaps and characters in the player](../listening/recaps-and-characters.md)):

- **Characters** - a card for each character. Its name, role and
  first-appearance chapter are visible; the description and aliases stay hidden
  until you open the card.
- **Story so far** - recaps, each labelled with the chapter it is safe to read
  after. Each stays closed until you open it, so nothing ahead is spoiled.

![Characters and story-so-far recaps](/img/screenshots/meta/characters.png)

## Check your own library

The [import page](https://meta.audiosilo.app/import) shows which of your
audiobooks are already in the community database and which are new. Drop in an export
from **OpenAudible**, **Libation** or **Audiobookshelf**, or a scan of a folder
of audiobooks. The page explains how to make each one.

Your browser reads the file and never uploads it. The page sends only book
identifiers (ASINs and ISBNs), and author names for books that don't match.

![Checking a library export against the community database](/img/screenshots/meta/import.png)

## Watching a series

Follow a series to see its new and upcoming books:

1. Open the series page and press **Watch this series**.
2. Tick **I have this** on each book you own, or press **Not interested** on a
   book you don't plan to read. **Mark this page as owned** ticks the books on
   the current page; **Clear ownership for this series** clears the series'
   marks on every page.
3. Open the [Watching page](https://meta.audiosilo.app/watching) (**Watching**
   in the header).

The Watching page lists, for each series, the books you don't have yet:
**Available** ones, and **Preorder** ones with a future release date. A **New**
badge marks what you haven't seen before. **Hide** takes a series off the page
but keeps it; **Unwatch** forgets it. Books out on the same day are listed series
by series, in reading order, even when two of your series share a name.

A book marked **Not interested** isn't counted as owned. The Watching page folds
it into a **skipped** list at the foot of its series, and **Show again** brings
it back. It still appears in your [feed](#getting-notified). On a phone, both
buttons sit on their own line under the book's title.

![A series page with the watch toggle and ownership marks](/img/screenshots/meta/series-watching.png)

![The Watching page listing available and preorder entries](/img/screenshots/meta/watching.png)

Your watchlist is kept **in this browser only**. The site sends nothing to the
community database, and there is no account. Clearing the site's data clears your list, so
[back it up](#backing-up-your-watchlist).

## Importing your library

Instead of watching series one at a time, drop a library export into **Import
from your library** on the Watching page. It takes the same files as the
[import page](#check-your-own-library), and an
[AudioSilo server library export](../admin/libraries.md#exporting-a-library).

You get a checklist of each series you own something in. Tick the ones to
follow and press **Watch**. The site marks the books you own. For a series
you're not collecting, tick **Never suggest again**.

Like the import page, your browser reads the file and never uploads it.

## Backing up your watchlist

The **Backup** block at the foot of the Watching page:

- **Download watchlist (.json)** saves everything: what you follow, own and
  have hidden.
- **Import a backup** reads one back in. It merges with what you have, so it
  never un-ticks a book.

To copy your list to another device, download it on one and import it on the
other.

## Getting notified

Once you watch a series, the Watching page shows a **Get notified** feed URL.
Paste it into any RSS reader to hear about new releases, newly added books and
preorders in your series. **Atom feed** and **JSON Feed** versions are beside
it.

To get them as Discord messages, use the **AudioSilo Discord bot**:

1. Join the [AudioSilo Discord](https://discord.gg/nFFqRbkRn6).
2. Allow direct messages from the server (server menu > **Privacy Settings** >
   **Direct Messages**).
3. Send the AudioSilo bot a direct message with your **Atom feed** URL.

New books then arrive as DMs, a few hours after they first appear in your feed.
The wait gives the book's page time to fill in. Send `help` for the commands.
`stop` deletes everything the bot keeps about you.

Two things to know:

- **The URL is the subscription.** It holds your list of series. When you watch
  or stop watching a series, copy the URL again (and send the new one to the
  bot).
- **Keep it private.** Anyone with the URL can see which series you follow.

## Contributing

Everything in AudioSilo Meta is added by its users. You don't need to be a
programmer. Guided forms open a prefilled entry on GitHub, and a bot checks and
files it. You need a free GitHub account.

There are forms to add a book or a recording (narration), write characters or recaps, send
corrections, and submit a whole library (export files up to 25 MB). The import
page turns each new book it finds into an "add this book" link. A server with a
Bridge can file characters, recaps and corrections for you. See
[Contribute from your server](contributing-from-your-server.md).

The [contribute page](https://meta.audiosilo.app/contribute) shows where help is
most needed. Its **guided builder** walks you through writing characters and
recaps for a book you know well. When the previous book in the series already
has characters, the builder offers **Start from that cast**: each character is
copied with its description cleared and its reveal reset, ready to check for
this book. An omnibus that includes this book doesn't count as the previous book,
because its characters describe later books.

![The contribute coverage browser](/img/screenshots/meta/contribute.png)

### Adding a missing book

The database has gaps. A book it doesn't have still plays in AudioSilo, with the
details from its tags and folders. To add it:

1. Open [Add a book](https://meta.audiosilo.app/add).
2. Look the book up by its Audible ASIN or its title, in a public copy of
   Audible's catalogue.
3. Pick the exact narration and check the details the page would record.
4. The last step opens a prefilled entry on GitHub for the bot to file.

In the admin console, **Add it** opens this page with the book filled in: the
search you submitted in the [match dialog](../admin/books.md#matching-with-community-metadata),
else the book's ASIN, then its ISBN, then its title and author. An Audible ASIN
starting with **B0** opens its record. Anything else starts a search.

Good to know:

- Many entries came from a public Audible catalogue and haven't been checked by
  anyone. If you add a book that is already there and include its **ASIN**, your
  details replace the imported ones. A maintainer checks big differences first.
- If a correction can't be applied as written, the bot tells you why.

### Correct or add a person's description {/* #a-persons-description */}

The description you see on an author's or narrator's page in AudioSilo comes from
their person page here. To report a wrong one, or to send one that is missing:

1. Search [AudioSilo Meta](https://meta.audiosilo.app) for the person and open
   their page.
2. Select **Report a problem with this person**. A form opens on GitHub.
3. Under **Field**, enter `description`.
4. Under **Corrected value**, write one to three sentences in English, in your own
   words, with no links. It must be 30 to 350 characters long. The [guide to descriptions](https://github.com/KodeStar/audiosilo-meta/blob/main/PEOPLE-DESCRIPTIONS.md)
   says what to include.
5. Under **Evidence / source**, paste the address of the web page your facts come
   from.
6. Tick the public domain box and submit the form. The bot files it for review.

Once the change is accepted, your server can take about a week to show it.

### How the data stays honest

- **Facts only, in your own words.** The community database never copies a publisher's
  blurb or text from another site.
- **Two open licences.** Book details are public domain (CC0). Characters and
  recaps are shared under CC BY-SA.

## Works with Audiobookshelf

AudioSilo Meta can be a **custom metadata provider** for Audiobookshelf, so your
Audiobookshelf library can pull narrators, series order and covers from it. The
[Audiobookshelf page](https://meta.audiosilo.app/audiobookshelf) has the setup
steps.

If your library is mostly in one language, add its code to the provider URL.
Matches in that language then come first. For German:

```
https://meta.audiosilo.app/abs/de
```
