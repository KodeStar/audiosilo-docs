---
title: "Set up podcasts"
description: "Add a podcast library, turn on the Podcasts module, and control how the Bridge downloads and keeps episodes."
---

<a id="what-is-available-now"></a>

A **podcast library** lets your listeners follow shows and play their episodes in
the player. Your [Bridge](bridge.md) reads the feeds and downloads the
episodes; the server serves them. Listeners add and follow shows themselves in the
player. See [Listen to podcasts](../listening/podcasts.md).

Podcasts need an admin to set them up, a Bridge, and the **Podcasts** module.

## Set up a podcast library

1. [Add a Bridge](../getting-started/running-a-bridge.md) and pair it.
2. In **Library > Libraries**, press **Add library**.
3. Under **Kind**, choose **Podcasts**. Give it a name and a folder of its own. The
   folder must be empty, or hold only podcasts a Bridge saved.
4. Leave **Give everyone access** ticked so every listener can follow shows, then
   add it.
5. Mount the same folder read-write in the Bridge, and check that the library
   shows **Ready** on **Server > Settings > Bridge**.
6. Turn on **Podcasts** in **Server > Settings > Modules**. It starts off.

![Adding a podcast library](/img/screenshots/admin/library-add-podcasts.png)

The console refuses a folder with other audio in it, and one inside or around another
library's folder. The same rules apply when you change the folder later. You can't turn a books library into a podcast library later.

You can rename a show’s folder. Keep its contents together. At the next scan, followers, settings and saved places follow the show. Downloaded episodes appear then. The others return after the next feed check. If you keep both folders, the original keeps the show.

A feed on your own network is blocked until you
[allow its address range](../getting-started/running-a-bridge.md#feeds-on-your-local-network)
on the Bridge.

## Downloads and retention

Each show has a **retention policy**: which episodes the Bridge downloads, and
when it deletes old ones. Everyone following a show shares its policy and its
files.

The default is **Keep 3**: the newest three episodes. An older download is
deleted **seven days after every follower has finished it**.

| Policy | Downloads | Deletes |
|---|---|---|
| **Keep N** | The newest N episodes in the feed | Older ones, after everyone finishes and the grace period ends |
| **On demand** | An episode when someone plays it, plus the next one in their queue | After everyone finishes and the grace period ends |
| **Archive** | Every episode in the feed, oldest first. Episodes with no date go first, as **Oldest first** lists them | Never |

Retention can't be set in the console or the apps yet. For the API, see the
[developer reference](/developers/server/api/reference#podcast-storage-admin).

Downloads by policy stop while nobody follows a show. An episode is never deleted
while someone has it as a favourite, in their queue, or is playing it. Deleting
keeps the episode's listing, progress and bookmarks; only the audio goes.

A listener can also [download an episode](../listening/podcasts.md#download-an-episode)
to their own device. Retention still deletes the server's file as usual, and the
listener's copy stays on their device.

### Playing an episode that isn't downloaded

When someone plays an episode that isn't downloaded, the Bridge fetches it first.
The player shows **Getting this episode** until it is ready. These fetches go ahead
of other downloads. A listener downloading such an episode to their device gets it
fetched the same way first.

A saved episode still plays while the Bridge is offline.

### Space and availability

Give the podcast folder room for downloads. Archive keeps every episode, so plan
for the whole back catalogue.

The Bridge caps each episode at **1024 MiB**. To change it, set this in the
Bridge's environment (1 to 4096) and restart it:

```yaml
AUDIOSILO_BRIDGE_PODCASTS_MAX_EPISODE_MB: "2048"
```

## Following and feed checks

Listeners follow a show from its page, or add a new one by search, feed address or
OPML file in the player. A show already in the library is followed at once; a new
feed waits for the Bridge to check it. Each person can have five follow requests
waiting at once. If the Bridge stays offline for a few minutes, the waiting
requests end, and the listener follows the feed again once it is back. Kids
accounts and the demo account can't follow shows.

The server has the Bridge check each followed show's feed for new episodes. It
checks recently active shows more often than quiet ones. The console's Bridge job list
leaves these routine checks out.

When a feed check can't connect, the Bridge tests its internet connection. It
connects to its community metadata server and to archive.org without sending
any data. If neither answers, the server pauses routine feed checks and episode
downloads. A check that can't connect then doesn't count against its feed. A
listener's **Check for new episodes** and an episode someone plays still go to
the Bridge.

While the Bridge can't reach the internet, the server still tries one feed
check after 5 minutes, then one every 15 minutes. It tries feeds whose last
check couldn't connect after the others. Routine checks resume when one of these
reaches its feed, or when the Bridge reaches the internet again.

If a routine check then can't connect while the Bridge still can't reach the
internet, the checks pause again. The server starts over with one check after 5
minutes.

You can get a [notification](notifications.md#podcasts) when a followed show has
new episodes, or when its feed keeps failing. A listener's **Check for new
episodes** doesn't count toward a failing feed.

Turning the Podcasts module off stops following, feed checks and downloads, and
the players stop listing the podcast library. Shows and episodes stay on the
server, and come back when you turn the module on again.

## Finding shows and moving subscriptions

Listeners search for shows and move subscriptions from the player's **Add shows**
page (see [Adding shows](../listening/podcasts.md#adding-shows)). The console has no
screen for this.

### Searching podcast directories

Search works once the Podcasts module is on. It searches **Apple Podcasts**. The
directory sees the search text and your server's address, never who searched.

To add **Podcast Index**, set both of these in the server's environment and
restart:

```bash
AUDIOSILO_PODCAST_INDEX_KEY=...
AUDIOSILO_PODCAST_INDEX_SECRET=...
```

To turn search off, set `AUDIOSILO_PODCAST_DISCOVERY_ENABLED=false` and restart.

### Importing and exporting OPML

OPML is the file podcast apps use to move a list of subscriptions. Importing
follows each feed in the file for the person importing. New feeds are followed
five at a time; the player carries on with the rest by itself while its import page
is open.

Exporting writes every public show a person follows into an OPML file. **Private
feeds are never exported.**

## Private feeds

A private feed address is a credential, like a password. AudioSilo recognises
common private-feed addresses by itself, and listeners can mark a feed private with
the player's **Private feed** switch.

Only people who follow a private show see it, admins included. Someone else needs
the same address to follow it. The Bridge keeps the address encrypted, so keep the
Bridge's data folder in your backups.

The downloaded audio is an ordinary file. Anyone who can read the library folder
can read it.

## Replace an episode's wrong audio

If an episode plays another episode's audio, the Bridge can download it again while the
feed still lists it. The console has no button for this, so you need access to the
podcast folder.

1. On the show's page in the player, choose **Check for new episodes** and wait for it to
   finish, so the next steps see the feed as it is now. The button shows only if you
   follow the show.
2. Open `feed.json` in the show's folder and find the episode's title. The `path` in the
   same entry names its audio file. Don't go by the date in the file name, which can be
   an older episode's.
3. Check `removed_at` in the same entry. If it holds a date, the feed no longer lists the
   episode, so stop here and keep the file.
4. Delete that audio file, and nothing else.
5. If you downloaded the episode to your own device, remove that download. Otherwise the
   player plays your old copy and the Bridge downloads nothing.
6. Play the episode. The Bridge downloads it again, which can take a minute or two. If the
   player stops with an error meanwhile, wait and press **Retry**.

Everyone keeps their place, which may be a different spot in the new audio, and an episode
marked as finished stays finished. A copy on someone else's device stays wrong until they
remove it and download it again.

## Good to know

- Podcasts stay out of book search, author and series lists, and the console's
  book tools.
- An episode removed from the publisher's feed isn't downloaded again, but a saved
  copy still plays.
- After a failed download, the episode isn't tried again for a while (30 minutes at
  first).
- The Bridge finds an episode's chapters when it downloads the episode
  ([where chapters come from](../listening/podcasts.md#good-to-know)). It doesn't
  add them later. An episode downloaded before you updated the Bridge has only the
  chapter markers in its MP3 file.
