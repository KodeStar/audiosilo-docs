---
title: Use the player's companion
description: See who's who, the story so far, the ebook text and your bookmarks beside the book you're listening to.
---

The companion is a set of tabs about the book you're playing, inside the [full player](full-player.md):

- **Who's who** - the people you've met so far.
- **Story so far** - what's happened up to where you are.
- **Text** - the ebook following the narration, for a book with a read-along.
- **Chapters**, **Bookmarks**, **Notes** and **History**.

![The full player on a computer, with the companion column on the right](/img/screenshots/web-player/player.png)

On a computer it's a column beside the player. On a tablet it's under the controls. On a phone, the chips under the controls open it as a sheet. It opens on the first tab with something to show, such as **Chapters** for a book with no characters or recaps. Once you pick a tab, it reopens on that one.

## Who's who and Story so far

These come from the community database, [AudioSilo Meta](../community/meta-site.md), so your server needs community metadata switched on. Your server's Bridge can also write them, marked **Generated on this server** (see [Generate characters and recaps](../admin/generating-characters-and-recaps.md)).

Both tabs only show what you've heard. They follow [where you are as you listen](recaps-and-characters.md#nothing-gets-spoiled-before-you-reach-it), moving on chapter by chapter. **Show anyway** reveals what's held back.

- **Who's who** lists the people you've met, most recent first. Tap a card to read about the character. Descriptions stay closed because they can give away later events.
- **Story so far** shows the recaps up to where you are. A whole-book summary stays behind a **Spoiler** row until you finish.

When the book reaches someone new, a message tells you, such as *"New in Who's who: Teft, Rock"*. Tap **Show** to open Who's who.

A line under both tabs credits the people who wrote them. Tap it to open the book's page on AudioSilo Meta, or tap the licence to read its terms.

## Text {/* #text */}

For a book with a **read-along**, the **Text** tab shows the ebook following what you hear. It highlights the sentence being read and turns the pages by itself. An admin makes a book's read-along with a Bridge (see [Make a read-along](../admin/making-read-along.md)).

![The companion on its Text tab, following the narration](/img/screenshots/web-player/player-text.png)

- **Tap a sentence** to move the audiobook to it.
- **Turn the page** yourself to look back or ahead. **Back to narration** takes you back to the sentence being read.
- Pausing, skipping and changing the speed move the highlight too.

The Text tab uses the page colours and text size you chose in the reader (see [Reading settings](reading-the-ebook.md#reading-settings)).

On a phone, the **Text** chip under the player's actions opens it.

![The player on a phone with a Text chip](/img/screenshots/web-player/phone-player-text-chip.png)

![The companion sheet on a phone, on its Text tab](/img/screenshots/web-player/phone-player-text.png)

The Text tab doesn't save a reading place. For that, use the [ebook reader](reading-the-ebook.md#follow-the-narration), which can follow the narration too.

Text needs your server on version 2.6.0 or later and, on a phone or tablet, the app on 2.6.0 or later. A book without a read-along has no Text tab. Neither does one whose ebook or audio changed since its read-along was made.

A [downloaded](offline-downloads.md) book keeps its read-along, so Text works offline. It keeps working online too, even once the server's read-along is out of date, as long as it matches the downloaded ebook.

If you're an admin with a [Bridge](../admin/bridge.md) that makes read-alongs, the Text tab offers to make one. See [Making a read-along from the player](../admin/making-read-along.md#from-the-player).

### A book with no ebook {/* #a-book-with-no-ebook */}

As an admin, you can make a read-along for a book that has no ebook, when its library has
[Read-along from the narration](../admin/making-read-along.md#read-along-without-an-ebook) turned on.
The Bridge writes the ebook from the narration, then lines it up. Play the book and open **Text**.
It says the book has no ebook and offers **Make read-along**.

![The Make read-along confirmation over the Text tab, for a book with no ebook](/img/screenshots/web-player/readalong-narration-dialog.png)

The confirmation says the Bridge writes the ebook from the audio. Under **Transcription**, it says whether the Bridge kept the book's transcript, and until when. If it didn't, it says how long transcribing can take.

The tab shows only once the server says the book can have one. It needs your server on
version 2.8.0 or later, Bridge 0.8.0 or later and, on a phone or tablet, the app on 2.8.0
or later. Listeners never see it.

## Chapters

Every chapter, with how long until each one starts at your speed. Tap a chapter to jump to it.

## Bookmarks, notes and history

The same lists as on the [book's page](book-page.md#the-tabs), for the book that's playing:

- **Bookmark** and **Note** buttons mark where you are.
- Tap a bookmark's or note's time to jump there.
- **History** lists your listening sessions. **Jump** goes back to where one ended.

To edit, label or delete them, see [Add bookmarks and notes](bookmarks-and-notes.md). **See all in your journal** opens the [Journal](journal.md). A jump from these lists can be [undone](full-player.md#undo-a-jump).

## Good to know

- While the player's [seek controls are locked](full-player.md#lock-the-seek-controls), tapping a sentence or a chapter doesn't move the audiobook.
- If the text can't load, the Text tab says why, usually with **Try again** or **Reconnect**.
- **The read-along is for a different edition of the ebook** means the read-along on the server was made from another ebook than the one you downloaded. Remove the download and download the book again.
- A book that isn't downloaded has no Text tab while you're offline.
- Bookmarks, notes and history need the book's server. If it isn't connected, the lists say so until it is.
