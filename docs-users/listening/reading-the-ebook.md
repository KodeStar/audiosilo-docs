---
title: Read the ebook
description: Read a book's EPUB in the web player or the iOS and Android apps, follow the narration with read-along, and keep your place on every device.
---

When a book's folder on your server also holds its ebook, tap **Read the ebook** on the book's page to read it. The reader remembers your page on every device, and works offline for a downloaded book.

This is also where **read-along** lives. For a book with a read-along, **Follow narration** highlights each sentence as it's read and turns the pages for you. An admin makes a book's read-along once, with a [Bridge](../admin/making-read-along.md).

The reader needs your server on version 2.5.0 or later and, on a phone or tablet, the app on 2.5.0 or later. If you don't see **Read the ebook**, update the app from the App Store, Google Play or [the APK on GitHub](mobile-apps.md#android-without-google-play).

![The reader in the web player: the title, the chapter and progress at the top, and a page of text](/img/screenshots/web-player/reader.png)

## Which books have it

**Read the ebook** appears when the book has exactly one ebook beside its audio:

- **A book that is a folder**: one `.epub` file in the book's folder, with the audio. If there are two or more, AudioSilo can't tell which is the book and uses none of them.
- **A book that is a single audio file**: an `.epub` with the same name beside it, such as `Project Hail Mary.m4b` and `Project Hail Mary.epub`.

```text
Terry Pratchett/
└── Discworld/
    └── 01 - The Colour of Magic/
        ├── The Colour of Magic.m4b
        └── The Colour of Magic.epub     ← Read the ebook
```

The ebook must be an **EPUB without DRM**. A locked EPUB still shows the button, but the reader can't open it.

A book with no ebook of its own can also have one that an admin's Bridge
wrote from the narration (see [An ebook written from the narration](#an-ebook-written-from-the-narration)).

Your server notices a new ebook at its next library scan. An admin can press **Rescan** on the library in the [admin console](../admin/libraries.md) rather than wait.

### An ebook written from the narration {/* #an-ebook-written-from-the-narration */}

For a book with no ebook, an admin's Bridge can write one from the audio, with its
read-along (see [Read along without an ebook](../admin/making-read-along.md#read-along-without-an-ebook)).
It reads, downloads and follows the narration like any other ebook. The player says where it came from:

- The button on the book's page reads **Read · From the narration**.
- The book's [About](book-page.md#about-this-book) card has an **Ebook** row that says **Written from the narration**.
- In the reader's top bar, the line under the title starts with **From the narration**, before the chapter and how far you are.

![A book's page with Read · From the narration beside the download button](/img/screenshots/web-player/book-read-narration.png)

![The reader on an ebook written from the narration, the line under the title in its top bar starting with From the narration](/img/screenshots/web-player/reader-narration.png)

The text is what the Bridge heard, so it can have mistakes, such as misspelled names.

It needs your server on version 2.8.0 or later and, on a phone or tablet, the app on 2.8.0 or later. An older app doesn't show this ebook at all, so the book has no **Read** button there.

## Reading

![A book's page with Read the ebook beside the download button](/img/screenshots/web-player/book-read.png)

1. Open the book's page and tap **Read the ebook**.
2. The reader opens where you left off, on any device. The first time, it opens at the start.
3. Turn pages by tapping the right or left **edge** of the page, swiping, or pressing **→** and **←**.
4. Close the reader with the **×** at the left of the [top bar](#show-the-top-bar), or **Esc** in the web player.

Once you've started the ebook, the button on the book's page shows how far you've read, such as **Read the ebook · 42%**.

A book written right to left turns the other way.

In the top bar, **Contents** lists the chapters. The **−** and **+** buttons change the text size, which is remembered on this device.

![The reader's Contents, with the chapter being read marked](/img/screenshots/web-player/reader-contents.png)

## Show the top bar

The top bar hides while you read, so only the page is on screen. It hides 4 seconds after it shows or after you last tap one of its buttons, and when you turn the page. In the apps, the status bar hides with it.

![The reader with its top bar hidden: only the page of the book](/img/screenshots/web-player/reader-immersive.png)

- **Tap the middle of the page** to show the top bar. Tap the middle again to hide it.
- **On a keyboard**, press **Tab**, or **Shift+Tab** once you've clicked into the text. The bar stays while the keyboard is on one of the reader's buttons.

The bar stays on screen while **Contents** or **Reading settings** is open, and while VoiceOver or TalkBack is on.

## Reading settings

Tap **Reading settings**, the sun or moon at the right of the top bar. Its settings are remembered on this device.

- **Page colours**: **Like the app**, **Light**, **Dark** or **Black**. The companion's [Text tab](companion.md#text) uses them too.
- **Hide while reading**: on at first. Turn it off to keep the top bar on screen.

![The Reading settings menu open in the reader, with Page colours and Hide while reading](/img/screenshots/web-player/reader-settings.png)

## Follow the narration {/* #follow-the-narration */}

For a book with a read-along, the reader can follow the audio. It needs your server on version 2.6.0 or later and, on a phone or tablet, the app on 2.6.0 or later.

![The reader following the narration of The Call of the Wild, with the sentence being read highlighted](/img/screenshots/web-player/reader-readalong.png)

1. Start the book playing, or load it in the player and pause.
2. Tap **Read the ebook**.
3. Tap **Follow narration** at the foot of the page. The reader highlights the sentence being read and turns the pages as the narration goes on.

While it follows:

- **Tap a sentence** to move the audiobook to it.
- **Play** and **Pause** in the reader's top bar control the book.
- **Turn the page yourself** to look back or ahead. The button then reads **Back to narration**.

While the reader follows the narration, it doesn't save your reading place.

**Follow narration** only appears while the book is in the player, and only when its read-along still matches the ebook and the audio. A downloaded book keeps its own read-along (see [Text](companion.md#text)).

## Your place, on every device

The reader saves your place a couple of seconds after you stop on a page, and when you close it. Your server keeps it, so another browser or your phone opens the book at the same page.

Your reading place is separate from your listening place. Reading doesn't move where you are in the audiobook, and listening doesn't move where you are in the ebook.

If another device read further, a message offers that place, such as *"On Pixel 8 you were at 60%. Jump there?"* **Jump** goes there. **Stay** keeps your page.

KOReader on an e-reader can share this place too. See [KOReader and e-readers](koreader.md). A place from an e-reader is offered by its name, such as *"On your e-reader (Kobo Clara) you were at 62%. Jump there?"*

## Listen from where you read {/* #listen-from-where-you-read */}

When you've read further in the ebook than you've listened, the book's page offers to play the audiobook from where you stopped reading. A line under the buttons shows the chapter and time, such as *"Your e-reader (Kobo Clara) is further: Chapter 3, 26:26"*. Tap **Listen from there** to play from that sentence.

![A book's page with Read the ebook · 33%, and the line Your e-reader (Kobo Clara) is further: Chapter 3, 26:26 and Listen from there under the buttons](/img/screenshots/web-player/book-listen-from-reading.png)

The line names where you read:

- **An e-reader** with KOReader: *"Your e-reader (Kobo Clara) is further"*.
- **The AudioSilo reader** on another device: *"You read further on Pixel 8"*.
- **The device you're using now**: *"You read further here"*.

The line shows when all of these are true:

- The book has a [read-along](#follow-the-narration), which matches each sentence of the ebook to its time in the narration.
- You read after you last listened, and your reading place is more than half a minute further on in the narration.
- The book isn't playing, and you haven't finished it.

Your listening place never moves by itself. Reading moves only your reading place until you tap **Listen from there**. If another device has a different listening place, the page offers that place instead (see [Listening on more than one device](playback.md#listening-on-more-than-one-device)).

In a browser, it needs your server on version 2.8.0 or later. On a phone or tablet, it needs the app on 2.8.0 or later and your server on 2.6.0 or later, or 2.8.0 for an e-reader's place.

## Reading offline

[Download the book](offline-downloads.md) to read it with no connection. The download saves the ebook beside the audio, and the reader opens it from the device.

- A download made by an older app, or one where the ebook couldn't be saved, has no ebook. To read it offline, remove the download and download the book again.
- Once a book is open, you can keep reading if the connection drops, downloaded or not.
- Your place is saved on the device and sent to the server once you're back online.

The first time you open a downloaded book offline on a device, the reader opens at the start. When the server answers again, **Jump** appears if you read further elsewhere. If the server is busy, your saved place stays on this device until it can be sent.

## When an ebook won't open

The reader says what went wrong, and offers **Try again** where that can help. Your place is kept either way.

- **Couldn't load the ebook**: the server didn't answer. Check the connection and try again.
- **Sign in again**: your sign-in ended. Tap **Reconnect**.
- **This ebook is locked**: it has DRM. Put a DRM-free EPUB in the book's folder.
- **This ebook can't be opened**: the file is damaged or not a readable EPUB.
- **This ebook is too large** or **Not enough space for the ebook**: in the apps, see [Troubleshooting](../troubleshooting.md#the-app-says-an-ebook-is-too-large-or-theres-not-enough-space).
- **The reader didn't start**: see [Troubleshooting](../troubleshooting.md#the-ebook-reader-doesnt-start).

## Good to know

In the apps, a book you read without downloading it is kept on the device so it opens faster next time. These copies take up to 512 MB in all. When they're full, the app removes the ones you opened longest ago first.

In the apps, each time the app starts, a page turn shows the top bar for 4 seconds rather than hiding it, until you first tap the middle of the page.

The reader opens EPUB files only, not MOBI, AZW3 or PDF. It can't search the text or keep highlights. Your [bookmarks and notes](bookmarks-and-notes.md) stay with the audiobook.
