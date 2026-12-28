---
title: Change app settings
description: "Every player setting in one place: playback, the sleep timer, up next and downloads, appearance and high contrast, language and your servers. Also how the player works with large text and screen readers."
---

**Settings** holds every preference the player has. On a tablet or computer, tap the **gear** at the right of the top bar. On a phone, open the **Me** tab and choose **Settings**.

Settings are **kept per device**, so your phone and your computer can differ. Only your servers are shared.

![Settings on a computer: the groups down the left, and the Playback section beside them](/img/screenshots/web-player/settings.png)

![Settings on a phone, in the Me tab](/img/screenshots/web-player/phone-settings.png)

## Playback

| Setting | What it does | Range |
|---|---|---|
| **Skip back** | How far the back button jumps | 5-120 s (default 15 s) |
| **Skip forward** | How far the forward button jumps | 5-120 s (default 30 s) |
| **Default speed** | Starting speed for new books. Each book then remembers its own | 0.5x-2x |
| **Auto-rewind on resume** | How far playback backs up after a pause | Off-30 s (default 5 s) |
| **Chapter length (unchaptered)** | Chapter size for long books with no chapters | 5-60 min (default 30 min) |
| **Headphone next / previous** | What [next and previous on your headphones](playback.md#headphone-next-and-previous) do. **Skip** uses the skip lengths above. **Chapter** changes chapter | Skip or Chapter (default Skip) |
| **Smart speed** | Shortens silences ([where it works](full-player.md#smart-speed-and-voice-boost)) | Off by default |
| **Voice boost** | Evens out quiet and loud voices | Off by default |

## Sleep

Have AudioSilo start a [sleep timer](sleep-timer.md) for you at night.

| Setting | What it does | Default |
|---|---|---|
| **Auto sleep timer** | Start a timer for playback that begins between **From** and **Until** | Off |
| **From** / **Until** | The nightly window | 10:00 PM to 6:00 AM |
| **Timer type** | End of chapter, or 15, 30, 45 or 60 minutes | End of chapter |
| **Shake to extend** | Shake the phone to keep a timer going ([how](sleep-timer.md#shake-to-extend)). Apps only | On |
| **Shake sensitivity** | How hard the shake must be | Medium |

See [Starting a timer automatically at night](sleep-timer.md#starting-a-timer-automatically-at-night).

## Up next and downloads {/* #up-next-and-downloads */}

What happens when a book ends (see [The end of a book](end-of-book.md)), and what AudioSilo downloads for you. The download settings also appear on the Downloads page.

| Setting | What it does | Default |
|---|---|---|
| **Automatically play next book** | When a book finishes, start [what plays next](end-of-book.md#what-plays-next) | Off |
| **Automatic downloads** | Download the book you start, so it's ready offline. **Never**, **On Wi-Fi** or **Always** | On Wi-Fi in the apps, Never in the web player |
| **Download podcast episodes when you start them** | Download the [episode](podcasts.md#download-an-episode) you start too, under the same network rule as books (so only while **Automatic downloads** isn't **Never**) | Off |
| **Keep the latest episodes** | Keep the newest 1, 3 or 5 episodes of each show you follow on this device, once your server has them. See [Keep the latest episodes](offline-downloads.md#keep-the-latest-episodes) | Off |
| **Keep the next books ready** | Download the next 1, 2 or 3 books from Up next and the series. See [Keep the next books ready](offline-downloads.md#keep-the-next-books-ready) | Off |
| **Remove a download when you finish the book** | Free up space when a book is marked finished | On |

![Up next and downloads in Settings: On Wi-Fi is chosen for automatic downloads, and Keep the latest episodes is set to 3](/img/screenshots/web-player/settings-downloads-dark.png#gh-dark-mode-only)
![The same Up next and downloads settings in the light theme](/img/screenshots/web-player/settings-downloads-light.png#gh-light-mode-only)

A browser can't tell Wi-Fi from mobile data, so in the web player **On Wi-Fi** downloads on any connection. You can always download a book by hand. See [Listen offline](offline-downloads.md).

## Appearance

Choose **Light**, **Dark**, or **System** to follow your device. On a tablet or computer, the profile menu also has a quick light/dark switch.

**High contrast** has three choices: **System**, **On** and **Off**. See [High contrast](#high-contrast).

![Settings on a computer with Appearance open: Light, Dark and System, High contrast (System, On or Off) with System selected, and Portraits (Painted, Engraved, Flat or Initials) with Painted selected](/img/screenshots/web-player/settings-appearance.png)

### Portraits {/* #portraits */}

**Portraits** sets how authors and narrators are pictured. Choose **Painted**, **Engraved** or **Flat** for an illustration, or **Initials** for just their initials. Painted is the default.

A person has an illustration only when an admin has turned on [community metadata](../admin/server.md#community-metadata) and your server has found that person. If your style is missing for someone, the app shows another style, then their initials.

## Language

Choose English, Español, Français, Deutsch, Português or Italiano, or **System** to follow your device. Português is European Portuguese.

Dates and numbers follow your device's region for that language. English on a British phone reads **12 Nov 2026**, and on an American one **Nov 12, 2026**. A language that isn't your device's keeps its own style: German chosen on an English phone shows German dates.

Times such as **3 hours ago** follow the same rule. If you change your device's region, the app uses it when you next come back to the app.

## Household

**Household** opens the [Household page](household.md): the people on this device, the people you've added, and Listening in the house.

## Accounts and devices

The servers you're signed in to on this device. Tap one to open your [account on that server](account.md).

![Accounts and devices on a computer: a server marked Server reset, with Reconnect and the bin button beside it](/img/screenshots/web-player/settings-accounts.png)

- **Add a server** connects another. Home and search then combine them. The web player can't do this. See [Connect the app to your server](connecting.md).
- A server that signed this device out shows **Signed out**, with **Reconnect** beside it. A server that was rebuilt from scratch shows **Server reset** instead. Tap **Reconnect** to sign in again.
- The bin button removes a server from this device.

:::warning
Removing a server **deletes the books you downloaded from it on this device**, and any progress that hasn't synced yet. The app asks first. Nothing on the server is touched.
:::

## Support AudioSilo

On the web and Android, **Support AudioSilo** links to GitHub Sponsors.

## Accessibility {/* #accessibility */}

The player follows your device's text size and screen reader, and by default its contrast setting. The only accessibility setting in the app is **High contrast**, under Appearance.

### Text size

- On **iPhone and iPad**, open **Settings > Accessibility > Display & Text Size > Larger Text**.
- On **Android**, change the font size in your display or accessibility settings.
- In the **web player**, change your browser's font size. The player adjusts while it's open.

With large text, a setting's control moves below its name. Large headings, such as the title on a book's page, grow up to twice their usual size.

Most text wraps onto more lines instead of being cut off. A word too long for its space breaks onto the next line, so every letter still shows.

In the Library, titles and authors' names can wrap under their covers. Long folder names wrap too, and you can scroll the folder trail sideways. On a book's [Details](book-page.md#details) tab, each filename appears above its codec, bitrate and length.

In [Up next](up-next.md), the book that's playing shows its cover and play button above its title.

The play, skip and chapter buttons grow up to one and a half times their usual size. In the full player, the buttons and seek bar fit the width of your screen. On a tablet or computer, the [player bar](playback.md#the-mini-player-and-the-player-bar) can move them and the chapter scrubber below the book, so the scrubber stays wide enough to drag.

![Book details with large text. Each filename has its details underneath, and the play and skip buttons sit below the book with the chapter scrubber.](/img/screenshots/web-player/book-details-large-text.png)

- On **Android**, a long tab name can end in three dots. With large text, only the selected tab shows its name, sized to fit. TalkBack still reads every name in full.
- In a **phone browser**, all five tabs keep their names. With large text, a long name can wrap onto another line.
- On a **tablet or computer**, the top bar grows taller to fit the larger text. On a computer, Home, Library, Downloads and You show as icons when their names don't fit. A screen reader still reads each name. On a tablet or a computer, when even the icons don't fit, the bar hides the name AudioSilo and your server's name beside the logo.
- On a **phone** with large text, a message that pops up in the full player shows near the top, clear of the play button. It shows at the bottom while a sheet such as speed or chapters is open, or once you scroll the play button into the upper half of the screen.
- Some choices shown side by side share their row, such as **Invite code** and **Username and password** when you sign in. A long one wraps onto another line rather than ending in three dots. With large text they sit one above the other.
- On **iPhone**, text in the tab bar's player can grow by up to 30% so both lines fit. The back button shows the name of the page you came from, and a long name can wrap beside the page title.
- The squares in your [listening calendar](you.md#the-charts) grow with the weekday labels.

In the ebook reader, the reader's **−** and **+** buttons also change the text size (see [Read the ebook](reading-the-ebook.md)).

### High contrast {/* #high-contrast */}

High contrast makes text and status colours stronger and makes cards stand out more from the background, in Light and in Dark. To choose it, open **Settings > Appearance** and set **High contrast**:

- **System**: on while your device asks for more contrast. This is the default, and the setting tells you when the device turns it on.
- **On**: always on in AudioSilo.
- **Off**: the normal colours, even when your device asks for more contrast.

Your device asks for more contrast with these settings:

- **iPhone and iPad**: Settings > Accessibility > Display & Text Size > Increase Contrast.
- **Android**: **High contrast text** in Android's accessibility settings (**Outline text** on Android 16).
- **Web player**: your browser's more-contrast preference. On a Mac, browsers follow **Increase contrast** in System Settings > Accessibility > Display.

With high contrast on:

- Text gets darker in Light and lighter in Dark. Grey secondary text changes the most.
- Pink text and status colours, such as warnings and errors, get stronger.
- Cards, menus and grey panels stand out more from the background. In Light the page behind the white cards gets darker. In Dark the cards get lighter.
- The empty part of progress bars and sliders stands out more, so their full length shows. In **Downloads**, a line marks where used storage ends.

The layout stays the same, and so does your choice of Light, Dark or System.

### Screen readers

The player works with VoiceOver on iPhone and iPad, TalkBack on Android, and screen readers in a browser.

- Buttons have spoken names, including the ones that show only an icon.
- Page and section titles are read as headings.
- The scrubbers in the full player and on the player bar are sliders. Adjust one (swipe up or down with VoiceOver, or press the arrow keys on the web) to skip forward or back by your **Skip forward** and **Skip back** lengths.
- While a sheet is open, such as speed, sleep timer or chapters, the screen reader stays inside it. Close it with VoiceOver's escape gesture (a two-finger scrub), the back gesture on Android, or **Escape** on the web.
- On the web, a dialog takes the keyboard focus when it opens. A dialog that asks you to confirm starts on **Cancel**. **Tab** stays inside the dialog, and when it closes, the focus goes back to what opened it.
- In the Library's list view, a screen reader reads each book's progress with its title, such as "Finished" or "40% listened".
- With VoiceOver or TalkBack on, a message that pops up stays three times as long, and one with a button stays until you close it. On the web, a message stays while you point at it or move focus to it. Messages show at the bottom of the screen, except in the full player on a phone with [large text](#text-size).

## The app's version

Settings shows the app's version, such as *AudioSilo v2.6.0*. Mention it if you report a problem (see [Troubleshooting](../troubleshooting.md)). A server's version is on your [account page](account.md).
