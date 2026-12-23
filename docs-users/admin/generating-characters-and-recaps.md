---
title: Generate characters and recaps
description: "Have your Bridge write character sheets, chapter recaps and a description for a book the community database hasn't covered, or find its chapters."
---

The community database gives many books
[characters and recaps](../listening/recaps-and-characters.md), but not every
book. For one it hasn't covered, your [Bridge](bridge.md) can write them. Press
**Generate characters and recaps** on the book's page, and some hours later the
book's **Characters** and **Recaps** tabs appear in the player. You need to be
an admin and have a Bridge.

The Bridge transcribes the book (or reads its ebook) and has an AI agent write
them. Then it checks them for mistakes and spoilers and saves them with the
book. The run also writes a short, spoiler-free
[description](#a-description-for-the-book).

## What you need {/* #who-can-and-what-it-needs */}

- **An admin account.** Only admins see the button, in the console and in the
  player.
- **A Bridge that is paired and online**, with its agent set up (see
  [Add a Bridge](../getting-started/running-a-bridge.md#7-the-agents-credential)).
  While a setup step is missing, the console says which in place of the button.
- **Community metadata** switched on under **Server > Settings > Community
  metadata** (see [Server settings](server.md#community-metadata)).
- **A library the Bridge can write to**, shown as **Ready** in
  [Server > Settings > Bridge](bridge.md#libraries).

The book doesn't need to be matched with community metadata.

## Generate for a book {/* #where-to-start-it */}

1. Open the book's page in the console. Its **Community metadata** card has
   **Generate characters and recaps**. The button reads **Regenerate** once the
   book shows characters or recaps your Bridge wrote.
2. Press the button. A [confirmation](#the-confirmation) shows what the run will
   take.
3. Press **Generate**.

The Bridge picks the job up within a few seconds, and the book's page shows its
progress.

You can also start it from:

- **A whole series.** On **Library > Series**, a series card has **Generate for
  the series**. It queues the books without recaps, in reading order. A book's own
  confirmation can also queue its series (see [Books of a series](#books-of-a-series)).
- **The player.** On a book's page, an admin sees **Generate characters, recaps
  and a description** after the other buttons. Once generated ones show, the
  book's **⋯** menu offers **Regenerate characters, recaps and the description**
  instead.

### Which books offer it

The button shows while the community database lacks characters, chapter recaps
or both for the book. Your generated ones only ever fill what the community
database is missing. When it already has both, there is no button, and a line
says so instead.

The button is also hidden while the book's job runs, while the Bridge is offline,
and while the book's chapters are being found or its results shared.

### The confirmation

![The Generate characters and recaps dialog](/img/screenshots/admin/generate-dialog.png)

- **Reads**: **The audio**, or **The ebook beside it**. When the book's folder
  holds one `.epub` file, the Bridge reads that instead of transcribing the
  audio.
- **Transcription**: about how long transcribing takes. A
  [worker on a faster computer](../getting-started/running-a-worker.md)
  shortens it.
- **Agent cost**: what the agent is expected to cost, once the Bridge has done a
  book (see [Costs](#costs-and-the-monthly-cap)).

When the book already has generated characters or recaps, or a `recaps.json`
holding only a summary, the dialog says the run replaces them.

Offline, the player's confirmation shows an estimate only if it loaded one a
few minutes before, and **Generate** waits until you reconnect.

### Books of a series

For a book in a numbered series, the confirmation lists the series around it,
with each book's state, such as **Done**, **Queued** or **Not yet**. Only books
at **Not yet** are queued.

Under **What to generate**, choose:

- **Up to here** (the default): the earlier books still missing, then this one.
- **The whole series**: every listed book still missing, in reading order.
- **Just this book**.

The choices show only when another book is missing. The Bridge runs the books
in reading order, and a later book waits for the one before it. A sentence under
the list says what this book builds on.

A book also builds on an earlier book whose recaps come only from the community
database, even one your library doesn't have. If the Bridge can't reach the
community database when the run starts, it builds only on books it generated
itself.

In the console, **Also write the missing description for N books** queues a
[description](#a-description-for-the-book) for the listed books your Bridge
generated that still have none.

## Keeping them local, or contributing them

The characters and recaps stay **on this server only** unless you contribute them.

In the console, while the [Contributions module](server.md#modules) is on and the
Bridge is [signed in to GitHub](../getting-started/bridge-accounts.md#github), the
dialog offers **Also contribute to the community**, on by default. The Bridge then
also sends them to the community database for review. They are saved on your
server either way.

Switch it off to keep them here. You can still
[share them later](bridge.md#share-with-the-community). The player never
contributes. See
[Contributing from your server](../community/contributing-from-your-server.md).

## While it runs

Transcribing a long book can take hours. You can close the page, and the Bridge
carries on.

The book's page shows the job's step, progress, time left and cost so far, with
**Cancel**. The job is also under **Jobs** in
[Server > Settings > Bridge](bridge.md#jobs). In the player, the same status
sits under the book's buttons.

To hear when a job is done or needs you, turn on **A Bridge job finished** and
**A Bridge job failed or needs attention** in
[Notifications](notifications.md#what-to-send).

### When a job pauses

Some problems pause a job. It shows **Needs attention** with the reason. **Open
in the Bridge** takes you to the job on the Bridge's page, where **Retry** sends
it on once you've fixed the cause.

| Reason | What to do |
|---|---|
| The agent isn't available | Check the agent container is running and has a credential. The job carries on by itself. |
| The agent reached its usage limit | Nothing. It carries on once the limit resets. |
| Waiting for the server to confirm sharing | The Bridge checks again by itself. It keeps your files while it waits. |
| Waiting for an ASR worker | Start the [worker](../getting-started/running-a-worker.md#when-the-worker-is-off). The job carries on once it connects. |
| The agent's credential was refused | Replace it (see [Add a Bridge](../getting-started/running-a-bridge.md#7-the-agents-credential)). |
| The job reached its spending limit | Raise the cap (see [Costs](#costs-and-the-monthly-cap)), or wait for next month. |
| The Bridge can't write to this book's folder | Give the Bridge's user write access. It checks again every minute. |
| The Bridge can't share with the community | Sign the Bridge in to GitHub (see [Bridge accounts](../getting-started/bridge-accounts.md#github)). If it is signed in and GitHub couldn't be reached, do nothing: the job carries on once GitHub answers. |
| The community database has no entry for this book yet | Cancel and generate again kept local. Your copy is already saved. |
| The ebook couldn't be read | Cancel, then generate again. It then reads the audio. |
| The chapters couldn't be found in the narration | See [When no chapters are found](chapter-detection.md#when-no-chapters-are-found). |

![A paused sharing job with the reason and when the Bridge tries again](/img/screenshots/admin/generate-waiting-sharing.png)

**Failed** means it couldn't go on, with the reason. **Cancel** stops a job at
any point.

## Where the results appear

The book gets its **Characters** and **Recaps** tabs in the player, and the
[companion](../listening/companion.md) fills in. Spoiler protection works as for
the community database's. A **Generated on this server** mark heads each tab
your Bridge wrote.

**The community database always comes first.** Once it has both characters and
recaps for a book, your generated ones are no longer shown.

The files are saved in a hidden **`.audiosilo`** folder in the book's folder. They
move with the folder. **Regenerate** replaces them.

A finished job can warn that some chapters' text was missing
([what to do](bridge.md#when-a-job-warns-about-missing-chapter-text)).

## A description for the book

Every run also writes a short **description** of the book, where a publisher's
blurb would go.

- **Spoiler-free.** It is written from the book's opening chapters only.
- **In its own words.** It never copies the book's text.
- **Kept on your server.** It is never sent to the community database.

The player shows it in the book's [About card](../listening/book-page.md#about-this-book)
**only when nothing else describes the book**, with a **Generated on this server**
mark.

![The Community metadata card's Description part with a generated description](/img/screenshots/admin/book-description.png)

## Books without chapters

Recaps go by chapter. For a book that is **one audio file with no chapter
markers**, the run first finds the chapters **in the narration** and saves them
straight away, so listeners get them hours before the recaps.

To find a book's chapters on their own, with no agent cost, see
[Detect chapters](chapter-detection.md).

## Costs and the monthly cap

Transcription costs nothing but time. The AI agent is the cost. On a
subscription it uses your limits instead of sending a bill. On an API key it is
billed per use.

By default the Bridge caps the agent at **$100** a month and **$75** a book. A
job that reaches the monthly cap pauses until the 1st of next month. To change
the caps, see
[Costs and limits](../getting-started/running-a-bridge.md#costs-and-limits) in
Add a Bridge. **Server > Settings > Bridge** shows this month's cost against the
cap.

## Good to know

- **A description for an older book.** For a book generated before descriptions
  existed, the **Description** part of the **Community metadata** card offers
  **Write a description**. It needs the characters or recaps to have been
  generated by this Bridge. It uses the notes the Bridge kept, so nothing is
  transcribed again and it costs less than generating.
- **Transcripts.** The Bridge keeps a book's transcripts for **30 days** after
  its last job ends
  ([you can change this](../getting-started/running-a-bridge.md#costs-and-limits)),
  then deletes them. They never go into your library and are never shared. A
  [read-along](making-read-along.md) or **Regenerate** reuses them while the
  audio, transcription model and language are the same.
