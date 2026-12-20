---
title: "Invite people"
description: "Give people access to your server with an invite, manage each person's access, devices and sign-in, and sign out or remove accounts."
---

There are two ways to give someone access to your server:

- **Invite them** as their own account. You make the invite in the admin
  console and choose what they can listen to. Use this for anyone you want to
  manage yourself: friends, family in another home, other adults.
- **Add them as a household member.** Anyone with an account can add the kids
  and grown-ups they live with from the player, with no invite from you. The
  person who adds them manages them. See [Add your household](../listening/household.md).

People can also sign in with your identity provider, such as Authentik or
Keycloak. See [Sign in with single sign-on](single-sign-on.md).

Several people sharing one phone or tablet? Each signs in with their own
account and switches between [profiles](../listening/profiles.md). To give
someone only some of your books, see [Limit what someone can see](sharing.md).

Everything below is in **People** in the [admin console](console-tour.md), and
needs an admin.

## Inviting someone

1. Click **Invite someone** (on the People or Invites page).
2. Enter **Their name**.
3. Optionally, enter a **Password (optional)** of at least 8 characters. It
   lets them sign in with their name and password too, in the web player or the
   app. Leave it empty and they pair their devices with the link only.
4. Choose **What can they listen to?**: **All libraries**, one library, one of
   your [shares](sharing.md), or **Decide later**.
5. Choose how many **Devices it can pair** (5 by default) and when it
   **Expires after** (7 days by default).
6. Click **Create invite**.

![A freshly created invite: the QR code card, Share, and the notice that only this computer can open a localhost link](/img/screenshots/admin/invite.png)

The invite shows a **QR code**, an **Invite link** and the **Code** on its own.

- **Share** opens your device's share sheet with a short message and the link.
  Where the browser has no share sheet, it copies them instead.
- They can use the same link on each of their devices until it runs out.
  Each device holds one sign-in from the invite at a time. Once a device signs
  out, it can use the invite again while uses are left. A phone that signed out
  while it couldn't reach the server still counts as signed in: sign it out on
  [the Devices page](#the-devices-page) first.
- To scan the QR code, they open the AudioSilo app and tap **Scan a QR code**.
  The phone's camera app opens the invite page in the browser instead, which
  doesn't sign the app in.

See [Connect the app to your server](../listening/connecting.md#if-someone-invited-you)
for what they see, on a computer and on a phone.

The code is shown only this once. To send a fresh one later,
[rotate](#rotating-and-revoking) the invite.

The new account isn't an admin.

**All libraries** gives them each library you have now. Give them any library
you add later from their page.

### When the link only works nearby

The invite link uses **Public address** when you set it. Otherwise it uses the
host name the server sees. If you use a reverse proxy, see how to
[make invite links use your public HTTPS address](../getting-started/remote-access.md#behind-a-reverse-proxy).
A notice under **Share** says when the address limits who can open it:

- **Only this computer can open this link**: the link points at `localhost`.
  Set a public address in [Server > Settings > General](server.md#general), or
  open the console at the server's network address, then make a new invite.
- **Works on your home network only**: to invite someone elsewhere, set a
  public address.
- **Their browser will warn about the certificate**: the server uses its own
  self-signed certificate (an HTTPS public address hides this one), or the link
  is `https://` at an IP address, such as `https://192.168.1.20`, which rarely
  has a certificate browsers trust. The notice says which. They can continue
  past the warning, or you can set a public address with a real certificate.

![The certificate notice for a server with a self-signed certificate](/img/screenshots/admin/invite-certificate-selfsigned.png)

A link that is `https://` at a home-network IP address shows both notices:

![The home network notice and the certificate notice for a link at https://192.168.1.20](/img/screenshots/admin/invite-certificate-address.png)

## The People page

![The People page: person cards, with one household grouped into a block](/img/screenshots/admin/people.png)

**People > People** shows everyone as a card. It shows whether they are
listening now or when they were last active, the book they are in the middle
of, and their devices. It also says how they sign in: **Password and paired
devices**, **Paired devices only**, or, for someone with no password who uses
[single sign-on](single-sign-on.md), **Signs in with** and your provider's name.
A household is grouped into one block. Click a card to open that person's page.

## A person's page

A person's page has six tabs: **Listening**, **Access**, **Devices**,
**Invites**, **Sign-in** and **Account**.

**Pair a device** in the header makes a new invite for this person, for a new
phone or a lost link. It replaces any invite they already have. Your own page's
**Pair a device** is where you find a QR code for your own phone.

### Listening

![A person's Listening tab](/img/screenshots/admin/person-listening.png)

Their listening this year, the books in progress and finished, and their recent
sessions. Each book has a **...** menu to
[edit their progress](#editing-someones-progress). If you
[imported](import.md) their history, an **Imported history** card lists each
import with **Undo**.

### Access

![A person's Access tab](/img/screenshots/admin/person.png)

The **Access** tab lists this person's whole libraries and shares. A
whole-library entry also lists any extra folders an older grant gives, and an
entry such as **Folder share (Fiction)** is an older grant explained in
[Shares](sharing.md#good-to-know).

- **Give access** adds a library or share.
- **Remove** takes that library or share away from this person. To remove just
  an extra folder and keep whole-library access, open [People > Shares](sharing.md#good-to-know).

They see the change the next time their app refreshes. Someone with no access
can sign in but sees no books. Admins always see everything.

For a household member, a card above says what they get through the person who
added them. Anything you give them here comes on top.

![A kid household member's Access tab](/img/screenshots/admin/person-member.png)

### Devices

This tab shows whether the person has a calendar link and, when they have any, how many e-reader tokens they hold (the tokens KOReader and other e-reader apps use to sync their reading place and to browse and download the server's ebooks). The **End** button stops all of them at once: their API keys, e-reader tokens and calendar link. Its name says what the person has, such as **End API keys and calendar link** or **End e-reader tokens**. They can keep listening on their signed-in devices. See [KOReader and e-readers](../listening/koreader.md).

![Theo's Devices tab with his API key, active calendar link and the button to end both](/img/screenshots/admin/person-devices.png)

Under **Calendar link**, you can see when the person made the link.

Their signed-in devices, each with **Sign out**, and their personal API keys,
each with **Revoke**.

**Sign out everywhere** signs them out of every phone, tablet and browser at
once. Household members signed in on those devices are signed out too. Their
password and API keys don't change. To get back in, they sign in
with their password, or you send them a new invite.

### Invites

Their invites, with **Rotate** and **Revoke**, as on the
[Invites page](#the-invites-page).

### Sign-in

- **Set a password** (or **Change password**) - at least 8 characters. A
  password lets them sign in to the web player by username. Changing a password
  signs them out everywhere. Kids have no password.
- **Revoke recovery code** - only shown if they saved one from an older app.
- **Signed in with** your provider's name - shown when they sign in with
  [single sign-on](single-sign-on.md#see-or-remove-someones-single-sign-on),
  with **Unlink**.
- **Email** - their email address. A single sign-on with the same verified
  email links to this account by itself, unless it is an admin's. Not shown
  for a household member.

### Account

- **Role** - **Listener** or **Admin**. An admin sees every library and can use
  the console. Making someone an admin asks for a password if they don't have
  one, unless they sign in with your
  [single sign-on](single-sign-on.md#see-or-remove-someones-single-sign-on).
  Their page then says **No password (signs in with Authentik)**, with your
  provider's name. A household member never counts as signing in this way.
  Changing the role of someone with household members asks first, because
  their members' access follows theirs.
- **Household** - see [Household members](#household-members).
- **Danger zone** - [disable or delete](#disabling-vs-deleting) the account.

**Last active** is the last time any of their devices talked to the server.

## Household members

People add the kids and grown-ups they live with from the player's
[Household page](../listening/household.md), with no invite from you. Each
**household member** is a real account with its own progress, managed by the
person who added them (the **owner**). The owner chooses what they can listen
to, and manages their devices.

You control this in two places:

- **Server > Settings > Household** turns it on or off for the whole server and
  sets how many members each person can add. See [Household](server.md#household).
- **Can add household members**, on a person's **Account** tab, turns it off
  for just that person.

On a member's **Account** tab you can also:

- **Make independent** - take them out of the household, as an ordinary account
  you manage. They keep their progress.
- **Assign to someone** - move them to another person's household. This also
  works for an ordinary account, such as one you made for a child earlier.

Deleting an owner deletes the members listed in the delete dialog, unless you
untick them. A member you untick, or one added after you opened the page, stays
as an independent account. After deletion, **People** confirms how many household
members it deleted and how many it kept independent, including anyone added in the meantime.

## Editing someone's progress

The **...** menu beside each book on a person's [Listening](#listening) tab
(or beside each listener on a [book's page](books.md#listeners-and-who-can-see-the-book))
offers:

- **Mark as finished** (with **Undo**) or **Mark as not finished**.
- **Edit dates...** - when they started and finished the book.
- **See listening sessions** - opens [Activity > Sessions](activity.md#sessions).

A device that is still playing the book saves its own position again within
moments.

## The Devices page

![The Devices page](/img/screenshots/admin/devices.png)

**People > Devices** lists every signed-in device and API key on the server:
its name, app, owner and when it was last seen. For an app from another
developer, the row also says when it can show podcasts or ebooks made from the
narration.

**Sign out** (or **Revoke** for an API key) stops that one device at once. The
person's other devices stay signed in. To sign out all of someone's devices, use
[Sign out everywhere](#devices) on their page.

A browser you sign out here is announced as a
[new sign-in](notifications.md#what-to-send) if it signs in again.

Signing a device out here also lets it use its invite again
([how invites count devices](#inviting-someone)).

## The Invites page

![The Invites page](/img/screenshots/admin/invites.png)

**People > Invites** lists every invite, with who it is for, how many devices it
has paired and when it expires. An invite is **Active**, **Used up** or
**Expired**.

### One active invite per user

Each person has at most one active invite. Making a new one, or rotating an old
one, stops their other invites working.

### Rotating and revoking

- **Rotate** gives the invite a new code, with a fresh expiry. The old link and
  QR code stop working at once. The new code starts afresh: every device that
  signs in with it takes one of its uses, including devices that used the old one.
- **Revoke** removes the invite. The person's account stays. To remove it too,
  [delete the account](#disabling-vs-deleting).

Either way, devices already paired stay signed in. To stop someone's devices
working, [disable the account](#disabling-vs-deleting).

## Disabling vs deleting

- **Disable account** - their devices stop working, but nothing is lost.
  **Enable** brings everything back.
- **Delete account** - permanent. It removes their devices, invites, progress,
  bookmarks, notes and history. Their [Audible accounts](audible.md), and those
  of household members deleted with them, go too, and any check, sync or backup
  waiting for those accounts is cancelled. Your audio files are not touched.

When in doubt, disable.

## Good to know

- There is always at least one admin. The last admin can't be demoted, disabled
  or deleted.
- You can't delete, disable or change the role of your own account. Ask another
  admin.
- A household member can't be an admin. Make them independent first.
