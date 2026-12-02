---
title: "Manage the Bridge"
description: "Pair a Bridge with your server, check its setup and libraries, follow its jobs and share its work with the community, from Server > Settings > Bridge."
---

The **Bridge** is an optional companion that writes to your library folders and
runs the heavy jobs, so the server can stay read-only. This page covers the
console side: **Server > Settings > Bridge**, which only admins see. To install
one, see [Add a Bridge](../getting-started/running-a-bridge.md).

![Server > Settings > Bridge before a Bridge is connected](/img/screenshots/admin/settings-bridge.png)

With no Bridge paired, the page shows a compose snippet for your server, with one
volume line for each of your libraries. Press **Copy snippet** to use it.

## Connecting a Bridge

Press **Connect a Bridge** for a pairing code, then paste it on the Bridge's own
page. The steps are in [Pair it with your server](../getting-started/running-a-bridge.md#4-pair-it-with-your-server).

![The Connect a Bridge dialog with a pairing code](/img/screenshots/admin/bridge-pair.png)

If the code runs out, press **Make a new code**.

You can pair **one Bridge per server**. **Pair a new Bridge** makes a code for a
replacement. The old Bridge stops once the new one pairs.

## Online, offline and its details

Once paired, the Bridge reports every 30 seconds. The top card says **Online**,
or **Offline** when it hasn't reported for two minutes. Anything you ask it to do
while it is offline waits for it.

A Bridge can be **Online** and still unable to reach the internet, for example
when its host's network or DNS is down. The notification **The Bridge cannot
reach the internet** links here. Meanwhile routine podcast feed checks pause
([Podcasts](podcasts.md#following-and-feed-checks)). Check the network of the
machine the Bridge runs on.

The card also shows its version, when it was paired and by whom, and its AI agent:

- **Agent**: the tool the agent runs (`claude` or `codex`) and whether it is
  **Ready**.
- **Paid by**: a **Subscription** or an **API key**.
- **This month**: what the agent has cost against the monthly cap.

**Open its page** opens the Bridge's own page.

If the Bridge was unpaired, replaced, or the admin who paired it is no longer an
admin, the Bridge stops and says why on its own page. Pair it again with a new
code.

![Server > Settings > Bridge with a Bridge connected](/img/screenshots/admin/settings-bridge-paired.png)

The paired Bridge shows which GitHub account it uses and which libraries it can write to.

## The setup card

The **Get set up** card shows the Bridge's setup checklist, the same as on its own
page. Each step shows a tick when done. A step still to do has **Fix on the
Bridge**, which opens the right tab of the Bridge's page. When speech recognition
waits for a [worker](../getting-started/running-a-worker.md) that isn't
connected, it opens the **Workers** tab.

![The Setup card shows a GitHub sign-in waiting to refresh and the credential hand-off kept to the Bridge's group](/img/screenshots/admin/bridge-setup.png)

Here two required steps are still to do. GitHub couldn't refresh the sign-in, so the Bridge keeps trying, and only the Bridge and the agent can read the agent's credential.

| Step | Done when |
|---|---|
| **Paired with this server** | the Bridge is paired |
| **Libraries mapped and writable** | the Bridge can find and write to every library |
| **Speech recognition ready** | the Bridge or a [worker](../getting-started/running-a-worker.md) can transcribe now |
| **Agent credential set** (Optional) | the agent is ready. Only characters, recaps and descriptions need it |
| **Monthly budget reviewed** | someone saved the monthly budget on the Bridge's page |
| **GitHub signed in** (Optional) | the Bridge can share with the community |
| **Audible signed in** (Optional) | at least one Audible account is signed in and working |

Under the steps, the card lists the Bridge's GitHub account, agent credential and
whether it is ready to contribute. You sign in to these on the Bridge's own page.
**Open Accounts on the Bridge** takes you there (see
[Sign the Bridge in to your accounts](../getting-started/bridge-accounts.md)).

When GitHub can't be reached, the GitHub account says the sign-in couldn't be
refreshed and that the Bridge keeps trying. You don't need to sign in again. If
GitHub refused the sign-in, it says to sign in again on the Bridge.

When you set the agent's credential on the Bridge, **Credential hand-off** says
how the Bridge passes it to the agent:

| Hand-off | Means |
|---|---|
| **Kept to the Bridge's group** | only the Bridge and the agent can read it |
| **Readable by every user...** | other containers using the agent's work folder could read it for a moment. Add the Bridge's group to the agent, or see the Bridge's log |
| **Held back** | the Bridge is set to [keep the credential to its group](../getting-started/bridge-accounts.md#the-agents-credential) and can't, so the agent waits. The Bridge's **Accounts** tab says why |
| **Failed** | the Bridge couldn't give the agent its credential. The agent step says why |

Once you fix the cause, the Bridge notices within about 5 minutes, with no
restart.

## Libraries

The **Libraries** card lists every library with what the Bridge found:

| Status | Means |
|---|---|
| **Ready** | the Bridge found the library and can write there |
| **Can't write** | the Bridge can only read it |
| **Not found** | the Bridge couldn't find it |
| **Not reported yet** | the Bridge hasn't checked it yet |

The Bridge compares a book's files with the sizes the server sees. For an empty
books library or a podcast library, it leaves a small hidden file,
`.audiosilo/library.json`, that the server must see too. Leave it in place.

The Bridge also checks that it can write a small test file. Once the library
shows **Ready**, the Bridge can save books there.

When a library isn't ready, the line under it says why. Usually:

- **The folder isn't mounted** in the Bridge's container, or is at another path.
  Mount it at the same path as the server, or set its folder on the Bridge's page.
- **It's a different copy.** The files don't match the server's.
- **Can't write.** Mount the folder read-write and set the Bridge's `PUID`/`PGID`
  to the owner of your library folders.

The Bridge checks its libraries every 10 minutes. **Check now** on its own page
checks them at once. On the Bridge's **Libraries** tab, **Checked** shows when the
displayed result was recorded. If a check got no answer from the folder or the
server, **Last check** explains whether writes are waiting.

## Audible accounts

While the [Audible module](server.md#modules) is on, an **Audible accounts** card
sits under Libraries. See
[Back up your Audible books](audible.md#the-audible-accounts-card).

## Verify

**Verify** on a books library asks the Bridge to check it end to end, as a job you
can follow. It compares a book's files with the server's and tries writing a test
file. **Nothing is changed.** Use it to check that a Bridge is set up
properly.

## Jobs

The **Jobs** card lists what the Bridge was asked to do, newest first: characters
and recaps, descriptions, chapters, read-alongs, community shares, corrections,
podcast downloads, Audible backups and books added from LibriVox. **Show jobs**
filters it by state, and **Kind of job** by kind.

Each job shows its book, its progress, who asked and when. A podcast job names
the show, or the feed's host while the show is new. Jobs the server queues
itself say **Scheduled by the server**. A job a listener is waiting for, such as
an episode they are about to play, goes first. **High priority** appears only
while the job is open. When a job is done, it says what it made.
A failed or cancelled job keeps its **Last step**, so you can see where it
stopped. A job that fails or pauses while being cancelled ends as **Cancelled**.
When the server cancelled it, the job says why, for example that its module was
turned off. The details of an Audible sync also show if it waited for Audible or
found sync switched off.

![Two cancelled jobs: a community share the server cancelled because its module was turned off, and a Verify job an admin cancelled with Comparing the files as its last step](/img/screenshots/admin/bridge-jobs-cancelled.png)

The server cancelled the share when the Contributions module was turned off. An
admin cancelled the Verify job while the Bridge was comparing the files.

A job that **Needs attention** says why, with **Open in the Bridge**. There,
**Retry** sends it on once you've fixed the cause. See
[When a job pauses](generating-characters-and-recaps.md#when-a-job-pauses).

**Cancel** stops a job. If the Bridge stops in the middle of a job, the server
queues it again after about two minutes. A job that keeps failing this way fails
after the third try.

### When a job warns about missing chapter text

A characters-and-recaps or read-along job can warn that it had only part of a
chapter's transcript, or none of it. This includes chapters from older jobs when the
saved files show that some text was missing. If a second transcription ends early,
the Bridge keeps the first one and names the chapter so you can check it.

To see the warning, choose **Open its page** on the Bridge card above, then
**Jobs**. The job's card lists the chapters. A read-along that fails because too
little text matched shows them below the error.

- When a characters-and-recaps job repairs a short passage, the Bridge keeps the
  existing text if the new passage ends early. The warning names the chapter for
  that run. If **Retry** restarts the checks on a paused job, the Bridge tries the
  passage again.
- The first **Generate** after a read-along fills in a chapter's missing text
  when the Bridge still has it. Otherwise the warning names the chapter.
  **Regenerate** transcribes the whole book again if the saved transcript is incomplete.
- For a **read-along**, **Make again** can fill in missing words if the Bridge
  still has the full transcription and the chapter has no repairs or corrections.
  Otherwise it lines up the words it has and names the chapter in the warning.
  Once the [saved transcripts expire](../getting-started/running-a-bridge.md#costs-and-limits),
  the Bridge transcribes the book again.

## Share with the community {/* #share-with-the-community */}

When characters and recaps were kept on this server, you can still send them to
the community database later. The book's **Community metadata** card
then offers **Share with the community**.

It needs the [Contributions module](server.md#modules) on, and the Bridge online
and [signed in to GitHub](../getting-started/bridge-accounts.md#github).

Press **Share with the community**. The Bridge sends what it wrote before. It
generates nothing again, so the agent costs nothing. Each part the community
database still lacks becomes a submission for review. Once done, the card links
to each one.

## Suggest corrections {/* #suggest-corrections */}

When you [edit a matched book's details](books.md#editing-details) and your values
differ from the community database, you can suggest them as corrections. The book's
**Community metadata** card then offers **Suggest corrections**.

It needs the Contributions module and community metadata on, the Bridge online
and signed in to GitHub, and the book matched with an ASIN or ISBN. Only your own
edits are sent, never values from the files or a match.

1. Save or discard unsaved edits on the page.
2. Press **Suggest corrections**. The dialog lists each field you changed, with
   the community database's value and then yours.
3. Untick any you don't want to send.
4. Under **Evidence**, say where the right values come from, such as a store or
   publisher page.
5. Press **Suggest N corrections** to send them.

The Bridge files them as one submission under its GitHub account, and the card
links to it. A bot on AudioSilo Meta writes the fields marked **Applied
automatically**, such as a changed title, into a proposed change. A maintainer
applies the fields marked **Reviewed by a maintainer**, such as authors,
narrators and series. Every change is reviewed before it is merged (see
[What happens next](../community/contributing-from-your-server.md#what-happens-next)).

If a share or a correction stops part way, its message says what to do. The Bridge
makes sure the same submission isn't filed twice. If you suggest again only the
corrections still left, it links to the original submission while that is still
open on GitHub.

## When the Contributions module is off

Sharing and corrections belong to the [Contributions module](server.md#modules),
which starts off. While it is off, the console offers no sharing or corrections.
Queued shares and corrections wait until you turn the module on again. A job that generates characters and recaps can still finish and keep them on this server. You can [share them later](#share-with-the-community).

A share or a correction the Bridge is already working on stops within about
half a minute, and its job says "Its module was turned off." The job list shows **Not shared** for a generation job that kept its results local.

## Workers

The **Workers** card lists the [workers](../getting-started/running-a-worker.md)
that transcribe for the Bridge, with their platform, version and when they were
last heard from. You add and remove workers on the Bridge's own page.

## Unpairing

**Unpair...**, at the foot of the page, disconnects the Bridge. It stops at its
next call. Its jobs stay, and queued ones wait for the next Bridge you pair.

Unpair here, in the console. Unpairing on the Bridge's own page makes it forget the server and stop work from that pairing. Pairing again starts a new connection.

If you unpair the Bridge on its own page while it adds a book from LibriVox or backs one up from Audible, it stops and removes what it downloaded for that book. The server puts the job back in the queue a few minutes later, and the next Bridge you pair starts that book again from the beginning.
