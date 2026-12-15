---
title: Make a read-along
description: "Have your Bridge line a book's ebook up with its narration, sentence by sentence, so listeners can follow along in the text."
---

A **read-along** lines a book's ebook up with its narration, sentence by sentence.
Listeners can then follow the text as it is read, in the companion's
[Text tab](../listening/companion.md#text) or with **Follow narration** in the
[reader](../listening/reading-the-ebook.md#follow-the-narration).

Your [Bridge](bridge.md) makes it from the book's audio and its ebook, with **no AI
agent and no cost**. Open the book in the console and press **Make read-along**.
It needs an admin and a Bridge.

## What it needs

- **An admin**, in the console or [the player](#from-the-player).
- **A book with an ebook**: a DRM-free EPUB beside the audio (the book shows an
  **Ebook** chip). It must be the same book as the narration, ideally the same
  edition. A book with no ebook can still have one
  [made from its narration](#read-along-without-an-ebook).
- **A Bridge that is paired and online.** It needs Bridge 0.5.0 or later.
- **A library the Bridge can write to**, shown as **Ready** in
  [Server > Settings > Bridge](bridge.md#libraries).

## The Read-along card

Open the book in **Library > Books**. A book with an ebook has a **Read-along**
card under **Chapters**. So does a book without one, in a library with
[Read-along from the narration](#read-along-without-an-ebook) turned on and a
Bridge 0.8.0 or later.

![A book's Read-along card: Ready, how much of the text lines up, with Make again](/img/screenshots/admin/book-readalong.png)

It says **No read-along yet**, **Ready** with how much of the text lines up, or
**Out of date** when the ebook or the audio files changed since it was made.
Listeners don't get a read-along that is out of date. When the Bridge is missing,
offline or too old, the card says so.

## Making one

1. Press **Make read-along** (or **Make again**).
2. Check the confirmation: the ebook, how long transcription can take, and that
   there is no agent cost.
3. Press **Make read-along**.

![The Make a read-along confirmation](/img/screenshots/admin/readalong-dialog.png)

The card shows progress and lets you **Cancel**. If the server cancels the job,
the card says why. You can also follow the job in [Server > Settings > Bridge > Jobs](bridge.md#jobs).

When another book is using speech recognition, your book waits its turn. The
**Jobs** tab on the Bridge's own page says **Waiting for a turn to use speech
recognition**. In the console, the book's card and its row in **Jobs** show the
step it is waiting to start instead. None of them shows a count or time
estimate while your book waits.

Once transcription starts, the row shows progress and an estimate of the time
left when available. When the read-along is ready, the book's card says how much
of the text lined up.

A finished job can warn that some chapters' text was missing
([what to do](bridge.md#when-a-job-warns-about-missing-chapter-text)).

### From the player {/* #from-the-player */}

As an admin, play the book and open the companion's
[Text tab](../listening/companion.md#text). When there is no read-along yet,
tap **Make read-along** for the estimate. When it is out of date, the button
reads **Make the read-along again**. Once you confirm, the tab shows the job's
progress, then the text.

A book with no ebook has a Text tab for you too, when the Bridge can
[write its ebook from the narration](#read-along-without-an-ebook) (see
[A book with no ebook](../listening/companion.md#a-book-with-no-ebook)).

Offline, the confirmation shows an estimate only if it loaded one a few
minutes before, and **Make read-along** waits until you reconnect.

## How long it takes

Most of the time goes on transcribing the book, which takes as long as when
[generating characters and recaps](generating-characters-and-recaps.md#the-confirmation).
A [worker](../getting-started/running-a-worker.md) on a faster computer shortens
it.

The Bridge keeps a book's transcripts for 30 days after its last job
([you can change this](../getting-started/running-a-bridge.md#costs-and-limits)).
If it transcribed the book in that time, making the read-along takes minutes,
not hours.

If the Bridge is detecting chapters or generating characters and recaps for the
same book, let that job finish first.

## How much lines up

The percentage is the share of the ebook's text, from the first sentence read to
the last, that was found in the narration. With the right edition it is usually
well over 90%.

**At least half must line up.** Below 50%, the job fails and the book keeps any
read-along it already had. Check that the EPUB beside the audio is the same book
and edition. If it isn't, put the right one there and make it again. The Bridge
reuses the transcript.

When chapters near the start or end are missing from the transcript, the
percentage also counts the ebook's text there, so a ready book can show under 50%.
Missing chapters can also make a job fail when the EPUB is right. The failed job
lists them ([what to do](bridge.md#when-a-job-warns-about-missing-chapter-text)).

A job also fails when the ebook is DRM-protected, isn't a readable EPUB, or is
over 256 MiB, or when the folder has two EPUBs.

## When a read-along goes out of date

A read-along belongs to one ebook and one set of audio files. Replace or edit the
EPUB, or change the audio files, and the card says **Out of date**. Press **Make
again**. When only the ebook changed, it takes minutes. Moving or renaming the
book's folder is fine.

The server spots a changed EPUB by its size, date and name. A replacement that
keeps all three, such as a copy that preserves the date, isn't noticed until one
of them changes.

## Read along without an ebook {/* #read-along-without-an-ebook */}

A book with no ebook can still have a read-along. The Bridge writes an ebook from
the book's transcript, then lines it up with the narration. It needs server 2.8.0
and Bridge 0.8.0 or later, and you turn it on per library.

To turn it on:

1. Open **Library > Libraries** and click **⋯ > Edit library...** on a books
   library.
2. Turn on **Read-along from the narration**.
3. Click **Save changes**.

With it on, the Read-along card of a book with no ebook
offers **Make read-along**, and so does the player's
[Text tab](../listening/companion.md#a-book-with-no-ebook) for an admin.

![The Read-along card of a book with no ebook: no ebook and no read-along yet, with Make read-along](/img/screenshots/admin/book-readalong-narration.png)

The confirmation says whether the Bridge still keeps
the book's transcript, and until when. If not, it says the Bridge must transcribe the book again, and
how many hours that can take.

The Bridge also makes the read-along when it finishes **Generate** or
[Detect chapters](chapter-detection.md) for a book with no ebook. It reuses the transcript
that job made.

Turning the switch off stops new ones. Read-alongs already made stay, and
listeners keep them.

### What listeners get

The written ebook has one section per chapter, named after the book's chapters.
Paragraphs break where the narrator pauses. The text is the transcript, so it can
have the mistakes of speech recognition, such as misspelled names. Where the
Bridge couldn't clean up a stretch of the transcript, that chapter isn't
highlighted.

Listeners read it and follow the narration as with any ebook. The player shows
it from version 2.8.0, on the web and in the apps, and says where it came from:
the button reads **Read · From the narration**, the book's About card has an
**Ebook** row that says **Written from the narration**, and the reader's top bar
starts with **From the narration** (see
[An ebook written from the narration](../listening/reading-the-ebook.md#an-ebook-written-from-the-narration)).
Older apps don't show it at all.

The console labels it **Ebook · From the narration** on the book's page.

![The top of a book's page in the console with the Ebook · From the narration chip](/img/screenshots/admin/book-hero-narration.png)

The ebook and its read-along stay on your server. The Bridge never shares them
with the community.

### When a real ebook arrives

Put an EPUB beside the audio and rescan the book. The EPUB becomes the book's
ebook at once, and the read-along is **Out of date**. Listeners don't get a
read-along until you press **Make again**. The Bridge then lines up the real
ebook and deletes the one it wrote.

### Transcripts

The written ebook and its read-along stay when the Bridge deletes its
transcripts. Making them again after that transcribes the book again.

With transcripts kept for `0` days, the Bridge still holds them after **Generate**
or **Detect chapters** until the read-along that follows ends. If that read-along
hasn't started within an hour, the Bridge deletes them anyway.

## Where it is saved

The Bridge saves it in the book's hidden `.audiosilo` folder, as `readalong.json` (or
`<file name>.readalong.json` for a single-file book). An ebook it wrote from the
narration sits beside it as `readalong.epub` (or `<file name>.readalong.epub`).
Delete them to remove the read-along.
