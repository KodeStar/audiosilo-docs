---
title: KOReader and e-readers
description: "Connect KOReader on a Kobo, Kindle or other e-reader to your server: your reading place syncs with AudioSilo's reader, and the OPDS catalog downloads your ebooks."
---

[KOReader](https://koreader.rocks) is a free reading app for e-readers such as Kobo, PocketBook and jailbroken Kindles, and for Android. Connect it to your server and it keeps your reading place in step with AudioSilo's [reader](reading-the-ebook.md). It can also download ebooks from your server's catalog.

You connect each e-reader once, from your [account page](account.md#opening-it). It needs your server on version 2.8.0 or later and, on a phone or tablet, the app on 2.8.0 or later.

## Connect an e-reader

1. Open your [account page](account.md#opening-it) for the server and find **E-readers**.
2. Select **Connect an e-reader**.
3. Type a name for the e-reader, such as *Kobo Clara*, and select **Connect**.

The player shows what to enter in KOReader: a **Username**, a **Token**, the **Sync server** address and the **OPDS catalog** address, each with **Copy**.

![Connect Kindle Paperwhite: the username, token, sync server and OPDS catalog, each with Copy, the three KOReader steps and Shown once](/img/screenshots/web-player/account-ereader-made.png)

:::warning[The token is shown once]
Keep the window open until KOReader is set up. Type the token exactly, all lower case. If you lose it, end that e-reader and connect it again.
:::

The addresses use your server's [away address](account.md#at-home-and-away) when it has one, so the e-reader reaches the server outside your home too.

## Set up KOReader sync

To sync your place, open any book in KOReader, then:

1. Open the top menu, choose the **Tools** tab (the wrench and screwdriver), then **Progress sync**.
2. Choose **Custom sync server** and enter the **Sync server** address, such as `https://books.example.com/kosync`, then **OK**. A slash at the end makes no difference.
3. Choose **Register / Login**, enter the **Username** and the **Token** (KOReader calls it the password), then choose **Login**.
4. Turn on **Automatically keep documents in sync**. KOReader leaves it off at first.

![KOReader's Custom progress sync server address dialog with the server's /kosync address](/img/screenshots/koreader/custom-sync-server.png)

![KOReader's Register/login dialog with the username and the token](/img/screenshots/koreader/login.png)

KOReader says *Logged in to KOReader server*. Your account page then shows when the e-reader last synced.

![KOReader's Progress sync menu, logged in, with Automatically keep documents in sync](/img/screenshots/koreader/progress-sync-menu.png)

With automatic sync on, KOReader sends your place when you close a book or the e-reader sleeps, and fetches the latest place when you open a book. If you read further on another device, KOReader asks whether to go there. **Push progress from this device now** and **Pull progress from other devices now** sync at once.

The place KOReader sends becomes your reading place for the book. The AudioSilo reader [offers it](reading-the-ebook.md#your-place-on-every-device) the next time you read, named after the e-reader.

For a book with a read-along, when the e-reader is further on than your listening, the book's page offers to play from there. See [Listen from where you read](reading-the-ebook.md#listen-from-where-you-read).

Leave **Document matching method** on **Binary**, KOReader's default. The server recognizes a book by its file, not by its name.

If your server uses its own HTTPS certificate, KOReader accepts it as it is.

## Open your books

KOReader syncs a book only when it has the same EPUB file your server has. Get it one of two ways:

- **From the catalog.** Download it from your server's [OPDS catalog](#browse-your-books-in-koreader). This is the easier way.
- **As a file.** Copy the `.epub` from the book's folder onto the e-reader, then open it from KOReader's file browser.

### When a book's ebook is replaced {/* #when-a-books-ebook-is-replaced */}

An admin can put a newer ebook in the book's folder, or have the Bridge make one again [from the narration](reading-the-ebook.md#an-ebook-written-from-the-narration). The copy on your e-reader is then out of date, and KOReader stops fetching your place from other devices for it. To get the new one:

1. In KOReader's file browser, delete the old copy **with its book settings**. KOReader recognizes a book by those settings, so it would treat the new file as the old one.
2. Download the book again from the catalog, or copy the new file over.

KOReader then fetches your place again when you open the book.

## Browse your books in KOReader {/* #browse-your-books-in-koreader */}

Your server has an **OPDS catalog** of every book with an ebook that you can open.

1. In KOReader's file browser, open the top menu, choose the **Search** tab (the magnifying glass), then **OPDS catalog**.
2. Add a catalog. Give it a name, enter the **OPDS catalog** address, the **Username**, and the **Token** as the password.
3. Open the catalog. It lists **Recently added**, **All ebooks**, **Authors** and **Series**, and you can search it.
4. Choose a book and download it. KOReader can open it straight away.

![KOReader's All ebooks list from the server's catalog: four books, each with its author](/img/screenshots/koreader/opds-catalog.png)

The catalog lists the same books you can read in AudioSilo, including an [ebook written from the narration](reading-the-ebook.md#an-ebook-written-from-the-narration), marked **From the narration**. When you can reach ebooks in more than one library, each of those libraries has its own entry too.

Other e-reader apps that read OPDS catalogs can use the same address and sign-in.

## End an e-reader

On your account page, under **E-readers**, select **End** beside the e-reader and confirm. That e-reader stops syncing at once and can't open the catalog any more. To use it again, connect it again.

![The E-readers card: Kindle Paperwhite not used yet, Kobo Clara last synced now, each with End](/img/screenshots/web-player/account-ereaders.png)

You can connect up to 10 e-readers. To connect another, end one first.

### A household member's e-readers {/* #a-household-members-e-readers */}

If you manage a [household](household.md), a member's card on the Household page lists their e-readers under **E-readers**, once they have one. Select **End** beside one and confirm to stop it. This works for kids and grown-ups.

![A kid's member card with an E-readers row under Their devices: Pip's Kobo, last synced now, with End](/img/screenshots/web-player/household-member-ereaders.png)

You can't connect an e-reader from a member's card. A grown-up member connects their own from their account page.

## Kids {/* #kids */}

A kid's account can have e-readers too. The e-reader then reaches only the kid's books, in sync and in the catalog. To connect one on a device the kid is signed in on:

1. As yourself (hold **Grown-ups** first if the kid is listening), open the [Household page](household.md). Under the kid's name in **On this device**, turn **Kids mode** off.
2. On [Who's listening?](profiles.md#whos-listening), choose the kid.
3. Open their account page, connect the e-reader, and set up KOReader with what it shows.
4. Switch back to yourself and turn **Kids mode** on again.

The e-reader then shows on the kid's card on your Household page, where you can end it.

An e-reader connected on a device where you signed the kid in goes with that sign-in. It stops syncing if you sign that device out with the kid, or change your password on another device. Connect it again then.

## Good to know

- **Your listening place never moves by itself.** Reading on the e-reader moves only your reading place in the ebook, never where you are in the audiobook.
- **Use Login, not Register.** KOReader's **Register** button doesn't make an account on AudioSilo. Make the token on your account page instead.
- **Open books from KOReader itself.** On Android, open a book from KOReader's file browser or its history, not with another app's **Open with**. Some KOReader versions then sync the book as the one opened before it.
- **Too many tries.** Connecting and ending e-readers share a limit with other account changes, such as your password and API keys: 10 from one network in 15 minutes. After that, wait up to 15 minutes and try again.
- **Your password and the admin.** Changing your password keeps your e-readers working. The admin can end them all at once from the [admin console](../admin/users-and-invites.md#devices).
- **Demo accounts** can't connect an e-reader.
