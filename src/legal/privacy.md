# Privacy Policy

Last updated: 31 December 2026

This policy covers Octomerge (octomerge.dev), its iPhone app, its sign-in service, auth.octomerge.dev, and our community on Discord. It says what personal data they collect, how they use, store and share it, how long they keep it, and what you can ask of us. "Octomerge", "we" and "us" mean the operator of both, who is the controller of this data. Octomerge was called r5d.dev until 19 November 2026; the service, your account and this policy carried over unchanged. Questions and requests go to [contact@octomerge.dev](mailto:contact@octomerge.dev).

## What we collect

- **Your account:** what your sign-in gives us (below), the handle you choose, how and when you signed up, and how you heard about Octomerge, if you tell us when you choose your handle.
- **What you put into Octomerge:** projects, your chats with agents and the messages you send in them, files, instructions, secrets and variables, connections to model providers and other services, the workers and browsers you connect, and the computers you connect with Octomerge Connect (below, Your own agents). For each file a chat's messages link, attach or save, and each file of its artifacts that its agent uploads to a website, we record its path, size and checksum, and we keep a copy of it (below, Retention).
- **Technical data:** your IP address, which our servers and network provider use to deliver pages and protect the service; where you're signed in, and in which browser; and logs, metrics and error reports on how the service runs.
- **How the site and Octomerge are used:** how often the public pages are opened and each file of the desktop app is downloaded, with the referring site, the link on our site that led there, campaign tags, country and type of device, and how often the film on the home page is played, with where on the page it was started, counted without identifying you, and that a message was sent through the contact form, with its topic; each sign-in's steps and whether it worked; and, once you have an account, which setup steps you took and when, which plan you have, whether you subscribed, when you reached one of your plan's limits, and how much you use Octomerge (for example agent runs a day). We record this on our servers from the requests your browser sends, without cookies, scripts or storing anything in your browser (below, How Octomerge is used).
- **What you send us through the contact form:** your name, work email address, company, team size, the topic you choose and your message (below, The contact form).
- **What you post in our community on Discord:** your name there and what you post in the server (below, Our community on Discord).
<!-- if billing -->
- **Billing:** your plan and its subscription (the plan, interval, status, dates, price, any discount code on it, and its free trial: when it started and ends, and when its first payment was made), Polar's IDs for you and your subscription, the checkouts you start, and your entry on the waitlist for a seat. For a team's Team plan: the team's subscription (its interval, status, dates, price and number of seats), Polar's IDs for the team and its subscription, and the checkouts its admins start. We never see your card or bank details.
<!-- end if -->

## Signing in with GitHub, Google or Apple

You sign in to Octomerge through auth.octomerge.dev, with GitHub, Google or Apple. We never see your password at those providers.

- **GitHub** gives us your GitHub account ID, username, name, primary verified email address and avatar. We ask only to read your profile and email addresses (`read:user` and `user:email`). Access to your repositories is a separate grant, made only if you choose Connect GitHub: Octomerge then stores GitHub's access token, encrypted, and uses it for your repositories until you disconnect it or delete your account.
- **Google** gives us your Google account ID, email address, name and profile picture (`openid`, `email` and `profile`).
- **Apple** gives us your Apple account ID and an email address. If you choose Hide My Email, the address is a relay address from Apple, and mail we send to it reaches you through Apple's relay. Apple sends your name only at your first sign-in with Apple, and auth.octomerge.dev keeps it.

**auth.octomerge.dev** keeps, for each sign-in method you use: the provider's account ID, the profile above, which person it belongs to, and when it was added, first used and last used. For Sign in with Apple it also keeps a token from Apple, encrypted, only to revoke Octomerge's access when you delete your account. You can link several methods to the same person; nothing is ever matched by email address. It keeps you signed in for 7 days, and its log records sign-in events without email addresses or identities. It also records the steps of each sign-in Octomerge starts (for example that a Google sign-in was started and completed), without your identity or email address, for 2 days, so that Octomerge can see where sign-ins fail.

**Octomerge** keeps your identity at auth.octomerge.dev; your email address, name and picture, from the method you signed up with and updated when you sign in with it; your handle; the method you signed up with; and where you're signed in. Such a sign-in ends 30 days after you last use it and is deleted 30 days later, or at once when you sign out. For a passkey you add, it keeps the public key, a name, whether it is synced between your devices, and when it was added and last used, until you remove it or delete your account; the passkey itself stays on your devices or in your password manager.<!-- if no billing --> While you wait for admission, it keeps your waitlist entry.<!-- end if -->

**How we use it:** to sign you in and recognize you; to confirm that it's you, with your passkey or a code sent to your email address, before someone or something gets lasting access to your account; to show your name and picture in Octomerge; <!-- if no billing -->to let Octomerge's administrators admit you from the waitlist, and <!-- end if -->to find team invitations sent to your email address; to set the Git author name and email on your workers; and to email you about your account and the notifications you ask for.

**Google user data:** we access only what Google gives us when you sign in with Google (above). We use it only for the purposes above, store it in auth.octomerge.dev and Octomerge as described here, keep it as described under Retention, and share it only as described under Who receives data. We don't sell it or use it for advertising.

**Open LLM Router:** auth.octomerge.dev also signs people in to Open LLM Router (open-llm-router.com), a separate service with its own accounts. When you sign in there, auth.octomerge.dev gives it the same identity it gives Octomerge. Open LLM Router's own terms cover what it does. Deleting your Octomerge account doesn't delete your account there. If you connected Open LLM Router to Octomerge, Octomerge's access to it ends when your Octomerge account is deleted.
<!-- if billing -->

## Paying for a plan

Polar Software Inc. ("Polar") is our reseller and merchant of record: when you subscribe, the checkout and the customer portal (Settings → Billing) are Polar's pages, on polar.sh. To start a checkout we give Polar your account's ID, email address and name, and your IP address so that Polar can show the right currency and tax. For a team's plan we make the team a customer at Polar under the team's name, and give Polar the account ID, email address and name of the team's admins who manage its billing there: the admin who starts its checkout (with their IP address, as above), each admin who opens its billing, and, when one of them stops being an admin, the admin who takes over from them; someone who stops being an admin is removed there. We tell Polar how many members the team has, which is what it bills. Polar, with its payment processor Stripe, collects your payment and billing details under [Polar's privacy policy](https://polar.sh/legal/privacy-policy); Polar tells us your plan's status, dates, price and any discount on it. A free trial works the same way: Polar takes your payment method at its checkout and charges it when the trial ends, and, to give each person one free trial, Polar checks a new trial against the trials it recorded before, by your email address (ignoring the part after a "+"), your card's fingerprint and your customer record, and emails you before the trial ends. We use that to give your account its plan, to show it in Settings → Billing, and to email you when a seat opens for you on the waitlist.
<!-- end if -->

## Your own agents

Octomerge Connect is open-source software you run on your own computer to use the coding agents signed in there, such as Claude Code and Codex, in your chats. When you connect a computer with it, Octomerge keeps the computer's name (its host name, unless you choose another), its system, Octomerge Connect's version, and the agents installed there, with their versions, the models they offer and whether each is signed in. It never receives the agents' sign-ins: they stay on your computer, and Octomerge Connect doesn't read or send them.

For each turn of a chat that uses one of these agents, Octomerge sends your computer what the agent needs, such as your messages, the chat so far, instructions, files and tool results, and receives what the agent answers, thinks and asks Octomerge's tools to do, which becomes the chat's history like any agent's. The agent sends what it is given to its maker, for example Anthropic for Claude Code or OpenAI for Codex, from your computer and under your own account with them; their terms and privacy policies apply to it. Octomerge keeps each turn's exchange with Octomerge Connect for 24 hours after the turn ends, to retry or recover the turn, then deletes it.

## The iPhone app

The iPhone app shows Octomerge and signs in as you. For its notifications, Octomerge keeps the phone's name, the app's version, whether the phone allows notifications and which you chose, and the token Apple gives the app. To notify you, Octomerge sends Apple's push notification service the chat's name, its project's name and the start of the question, reply or message, up to 400 characters, and keeps each notification for 7 days. Signing out of the app, or removing the phone in Settings → Notifications, deletes the phone's record. Before the app is used, it asks you to allow your chats to go to AI providers (Who receives data).

## How Octomerge is used

We record how the public pages, sign-in and Octomerge are used (under What we collect) to see where people get stuck signing up and setting up, and to improve Octomerge.

- **Before you sign in,** nothing names you: page visits, downloads of the desktop app and plays of the home page's film are counted per hour. A message sent through the contact form is recorded with its topic and the link on our site that led to the form, at the hour it was sent, and nothing else about it. A sign-in you start in a browser is recorded with when it happened, how you signed in, the steps it took and how it ended, and the categories it came with: the link you clicked, the site that referred you, its campaign tags, your country and type of device and browser. We record no IP address, browser fingerprint or identifier of yours for this, and set no cookie. A sign-in is linked to your account once it signs you in, while Help improve Octomerge is on (below).
- **Sign-ins are kept 30 days** as they were recorded. After that, a sign-in that didn't create an account is only counted, per day: by how you signed in, the campaign tag or referring site, your type of device, how far it got and how it ended, and by country only where at least five sign-ins share all of that. The record of the sign-in that created your account is kept 25 months.
- **Once you have an account,** the records of your setup and use name your account, never your email address or name. We may look your account up to email you if you seem stuck during setup.
- **Help improve Octomerge** in Settings → Privacy is on by default. Turning it off deletes the records of your account's setup and use and stops new ones. The record of the sign-in that created your account stays, without your account: when it happened, how you signed in, the steps it took and how it ended, where it came from (the link, the referring site and campaign tags), and your country and type of device and browser. Your later sign-ins are still recorded, without your account.

## The contact form

When you write to us through the contact form (octomerge.dev/contact), we keep what you send: your name, work email address, company, team size, the topic you choose and your message, and when you sent it. We keep nothing about your browser or network with it. We use it only to answer you and to talk with you about what you asked, for example about running Octomerge Enterprise on your own servers.

Each message is emailed to our own mailbox, [contact@octomerge.dev](mailto:contact@octomerge.dev), with your address as the one replies go to, and Octomerge's administrators read it in Octomerge. The form itself sends nothing to the address you enter: we answer you by email ourselves. We don't add you to a mailing list, and we share what you send with no one but the service providers that host Octomerge and deliver its email, and the AI model providers of the agents we use (below). To have your message deleted sooner than our retention does, ask us at [contact@octomerge.dev](mailto:contact@octomerge.dev).

## Our community on Discord

Octomerge's community (octomerge.dev/discord) is a server on Discord, a separate service: its terms and privacy policy cover your Discord account and what you post. Anyone can join the server, so what you post there is public: anyone and anything can read it, including us and the AI agents we use. We read it to answer you, moderate the server and learn what people need.

## Who receives data

- **Service providers** that run Octomerge and auth.octomerge.dev for us: hosting (servers, databases, storage and backups), network and email delivery, and monitoring and error reports. They process data only to provide their service to us.
- **GitHub, Google and Apple**, when you sign in with them or connect GitHub. Apple also delivers the iPhone app's notifications (above).
<!-- if billing -->
- **Polar**, our merchant of record, when you subscribe (above).
<!-- end if -->
- **Open LLM Router**, when you sign in there (above).
- **Model providers and other services you connect**, for example with your own API keys. Octomerge sends them what your agents need, such as your messages, the chat so far, files and tool results. They act under their own terms and privacy policies.
- **The AI model providers of the agents we use**, for example Anthropic, OpenAI or Google, directly or through a model router. We run Octomerge with the help of AI agents, which may see your data when they work for us. For example, they pass on to us short summaries of new sign-ups (your handle, how you signed in, how you heard about Octomerge and your country, never your email address), contact-form messages, email to our addresses and posts in our community on Discord, and they may look into a payment or a problem with your account.
- **Your own machines:** the workers and browsers you connect receive the work you run on them, and the computers you connect with Octomerge Connect receive what their agents need for your chats, which those agents send on to their makers under your own accounts (above, Your own agents).
- **People you share with:** members of a team you share work with, and the team's integrations, can see what you share. For a shared chat, that includes the files its messages link, attach, save or upload, when they are its own files (its artifacts, its checkout's synchronized files, plans and its memory notes), each exactly as it was when it was linked, read from your worker through Octomerge or from the copy we keep (below, Retention).
- **Authorities,** where the law requires it.

We don't sell personal data or use it for advertising.

## Retention

- Your account and everything in it is kept until you delete it, or ask us to. Inactive accounts aren't deleted.
- When you delete your account in Settings, or after a verified deletion request, we delete your account and everything in it (projects, chats, files, connections, secrets, and worker, browser and agent host records) within 30 days, and remove you from auth.octomerge.dev at the same time. Delete account in Settings deletes the account, its projects and its chats at once, and your connected workers delete the files Octomerge keeps on them.
- When you change or delete a secret, Octomerge keeps a fingerprint of the old value until you delete your account, so that the secret stays hidden in what others read of your agents' commands. The value can't be read back from the fingerprint.
- When an agent, an API key or a program on one of your computers asks for lasting access to your account, such as a new API key or another computer's sign-in, Octomerge keeps what was asked, by whom, after which message, and what you decided. The record is deleted 90 days after the request ended, and at once when you delete the chat whose agent asked, or your account.
- A first sign-in to Octomerge that doesn't end in an account is removed from auth.octomerge.dev again. That is the case when you leave without choosing a handle, when you choose to sign in to an account you already have, or when another account already has the email address. The removal happens at once, or within about half an hour for a sign-up you leave, unless you signed in to another service with it meanwhile.
- If you use auth.octomerge.dev only to sign in to another service, such as Open LLM Router, we keep your sign-in methods and profile (above) until you ask us at [contact@octomerge.dev](mailto:contact@octomerge.dev) to remove you.
- When we take a chat that you published off the web, we email you why. We keep the reason, the rule or law it breaks, the date and whether someone reported it. We delete this when we let you publish the chat again, and with the chat or your account.
- When you delete a chat, or the branch or project it belongs to, we erase its messages, tool results, files and images from our servers within minutes; the same happens to an account's chats when the account is deleted. When you delete a message, an answer or a tool call from a chat, we erase it from our servers at once, with the images and file copies that only it used. Anything deleted, an account included, can remain in our backups until they're replaced.
- A computer you connect with Octomerge Connect is kept until you forget it in Settings → Your agents or delete your account; one you sign out with Octomerge Connect is deleted within a day. Each turn's exchange with Octomerge Connect is deleted 24 hours after the turn ends, or at once with its chat.
- A deleted chat doesn't take back what already left our servers. Notifications sent to a team's integrations (a shared chat's name and status) stay in our delivery records for up to 30 days. What was sent to your model providers, or by the agents you run with Octomerge Connect to their makers, is kept as their own retention says. On your own machines, the folder a chat keeps its files in (uploads, screenshots, downloads and what its agents saved there for you) is deleted with it: at once on a connected worker, otherwise when the worker next connects, or once a worker of an earlier version is updated. It stays on a machine you removed without deleting its files, on one that never connects again, and on one that isn't connected when you delete your account. Files your agents saved anywhere else on your machines stay there until you delete them.
- So that you, and the people you share with, can open a chat's files while the worker that holds them is offline or gone, Octomerge keeps a copy of each file of up to 25 MB that the chat's messages link, attach or save, or that its agent uploads to a website. It does this for all your chats, shared or not, and only for files of your chats: their artifacts, their checkouts' synchronized files, plans and memory notes. Files elsewhere on your machines, and files in a checkout that Git ignores, are never copied. A copy is kept as long as the chat, even when the file on your machine is changed or deleted. It is deleted with the chat, or when you delete the file in Octomerge. When your copies pass 5 GB, the ones nobody has opened for the longest are deleted first. A larger file, of up to 1 GB, is copied once a teammate opens it, and that copy is deleted after 30 days without being opened, or earlier to make room. The copies don't count toward your storage. Like anything deleted, a deleted copy can remain in our backups until they're replaced.
- Logs, metrics and traces are kept for 14 days, and error reports for up to 90 days.
- What you send through the contact form is kept in Octomerge for 12 months after you send it, then deleted automatically; we may delete it sooner. The email it sends to our mailbox, and the emails we exchange with you about it, are kept as long as we need them to answer you and follow up.
- The summaries our agents pass on to us (of sign-ups, messages, email and posts in our community on Discord) are kept with the notifications that bring them to us. What you post on Discord stays there until you or the server's moderators delete it.
- Records of how Octomerge is used (above) are kept for 25 months, except: a sign-in is kept as recorded for 30 days, then only counted per day unless it created an account; the records of your account's setup and use are deleted with your account, or when you turn off Help improve Octomerge, while the record of the sign-in that created your account stays either way, without your account, for its 25 months. auth.octomerge.dev keeps a sign-in's steps for 2 days.
<!-- if billing -->
- Your billing records are kept while your account exists: your subscriptions, the checkouts you start and your entry on the waitlist for a seat (it stays, marked as subscribed, once you subscribe, and is deleted once a team's Team plan covers you). Polar's notifications about them are kept for 30 days. When your account is deleted, its checkouts and waitlist entry are deleted with it; each subscription's record (Polar's IDs for you and for it, its plan, price and discount, status and dates) is kept as the record of a sale, without the link to your account. A team's checkouts are deleted with the team or with the admin who started them; when the team is deleted, its subscription's record is kept as the record of a sale, without the link to the team. Polar keeps invoices and payment records for as long as the law requires it to.
<!-- end if -->
<!-- if no billing -->
- A waitlist entry is kept until you're admitted or removed.
<!-- end if -->

## Where data is processed

Some service providers, the AI model providers of the agents we use, and GitHub, Google<!-- if billing -->, Apple and Polar<!-- end if --><!-- if no billing --> and Apple<!-- end if -->, process data outside the EU and EEA, for example in the United States. These transfers rely on the safeguards the GDPR provides, such as adequacy decisions or standard contractual clauses.

## Security

Connections use HTTPS, and the secrets, API keys and access tokens you store are encrypted. Access to our servers is restricted. No service is perfectly secure: tell us at [contact@octomerge.dev](mailto:contact@octomerge.dev) if you suspect someone has used your account.

## Legal basis

We process your data to provide the service you signed up for (contract), to answer what you ask us through the contact form (steps you ask for before any contract, and our legitimate interest in answering you), to keep it secure and working, to understand and improve how people sign up for and use Octomerge, and to answer and moderate our community on Discord (our legitimate interests), and where the law requires it (legal obligation).

## Your rights

You can ask us for a copy of your data, to correct it, to delete it, to restrict or object to how we use it, or to receive it in a portable format. You can object to the records of your account's setup and use at any time: turn off **Help improve Octomerge** in Settings → Privacy, or email us. To delete your account, use **Delete account** in Settings, or email [contact@octomerge.dev](mailto:contact@octomerge.dev) with your handle; we check that the request comes from you before acting on it. You can also complain to the data protection authority where you live or work.

## Changes

When this policy changes, we update this page and its date, and announce significant changes in Octomerge or by email.

## Contact

[contact@octomerge.dev](mailto:contact@octomerge.dev)
