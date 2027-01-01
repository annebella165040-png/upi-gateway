<div align="center">

<img src="public/img/app/icon-192.png" alt="Colombus logo" width="104" height="104" />

# Colombus UPI Gateway

### Show a QR. Get it confirmed in seconds.

A self-hosted **UPI payment gateway**. A shop connects its own UPI app or bank, gets an API key, shows a QR,
and its website or bot is told when the money has arrived. Customer money goes **straight to the shop's own UPI ID**
and never passes through this site.
One **Express** server, one **SQLite** file, plain JavaScript. No build step and no framework.

🌐 **Live:** [colombus.64.247.190.40.sslip.io](https://colombus.64.247.190.40.sslip.io) · 📘 **API docs:** [/?v=docs](https://colombus.64.247.190.40.sslip.io/?v=docs) · 💬 **Telegram:** [@AbtColombus](https://t.me/AbtColombus)

![Node](https://img.shields.io/badge/Node-%E2%89%A522.13-3C873A?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![Tests](https://img.shields.io/badge/tests-101-15803d)
![PWA](https://img.shields.io/badge/PWA-installable-1B49C9?logo=pwa&logoColor=white)
![No build step](https://img.shields.io/badge/build-none-brightgreen)
![License](https://img.shields.io/badge/license-Proprietary-lightgrey)

</div>

![Home page](docs/images/home.webp)

---

## Contents

- [What is inside](#what-is-inside)
- [How-to videos](#how-to-videos)
- [Screenshots](#screenshots)
- [How a payment is confirmed](#how-a-payment-is-confirmed)
- [Which apps work](#which-apps-work)
- [API in one minute](#api-in-one-minute)
- [Stack](#stack)
- [Project layout](#project-layout)
- [Running locally](#running-locally)
- [Environment](#environment-env)
- [Deploy](#deploy)
- [Admin page](#admin-page)
- [Security](#security)
- [What it does not do](#what-it-does-not-do)
- [More documents](#more-documents)

---

## What is inside

**For shops and developers**

- 🔌 **Connect Apps:** 12 UPI apps and banks, and any other UPI ID by hand. Each app says plainly how its payments are checked.
- 🔑 **Two API calls:** `create-qr` makes a QR, `verify` tells if it is paid. One key for each connected app.
- 🪝 **Signed webhooks** with retries, so a server is told the moment money arrives.
- 🧾 **Hosted checkout:** a ready payment page with QR, UPI app buttons and a timer. It opens as a page or as a popup.
- 🔗 **Payment links** without any code, to send on WhatsApp or Telegram.
- 🎨 **Own look:** shop name, logo in the QR, page colour and support contacts (by plan).
- 🧪 **Sandbox** with a test key, so nobody needs real money to try the code.
- 📦 **Downloads:** PHP, Node.js and Python clients, a Telegram bot and a WooCommerce plugin.
- 🎬 **How-to videos** in Hindi and English, drawn live in HTML with a recorded voice-over and captions.
- 📱 **Installable** on a phone or computer like an app. Light and dark mode.

**For the owner**

- 📊 **22 admin pages:** money, people, connected apps, webhooks, coupons, payouts, referrals, notices, videos, plans, email, server and more.
- 🔔 **Telegram alerts** for sales, requests, stopped apps and a daily summary.
- 🏷️ **Plans and coupons**, sold by UPI through the gateway itself or paid from a wallet.
- 🗄️ **Nightly copies** of the database for 14 days, and a button to make one now.
- 📝 **Activity log:** who did what, and when.

---

## How-to videos

Two short videos on the website show the whole job. Here they move a little faster and without sound;
click one to open the site, where it plays with a **Hindi or English voice**, captions, steps and full screen.

### Connect an app and get the API key

[![Connect Apps video: pick the app, allow email alerts, fill the form, copy the API key, test with one rupee](docs/images/howto-connect.webp)](https://colombus.64.247.190.40.sslip.io/?v=apps)

### Take the first payment

[![First payment video: make a link, send it, the customer pays, it confirms itself, or do it from code](docs/images/howto-first-payment.webp)](https://colombus.64.247.190.40.sslip.io)

Both are drawn live in HTML, not recorded: [`public/js/video-scenes.js`](public/js/video-scenes.js) holds the steps and
[`public/js/video-player.js`](public/js/video-player.js) the player. The owner can put another video in their place from **Admin > Videos**.

---

## Screenshots

Every name and number is made-up sample data from `npm run demo`.

### Website and dashboard

| | |
| --- | --- |
| ![Dashboard](docs/images/dashboard.webp) | ![Connect Apps with the how-to video](docs/images/connect-apps.webp) |
| ![Transactions](docs/images/transactions.webp) | ![Developer docs](docs/images/api-docs.webp) |

### Admin page

| | |
| --- | --- |
| ![Overview](docs/images/admin-overview.webp) | ![Connected apps](docs/images/admin-connections.webp) |
| ![Plan sales](docs/images/admin-sales.webp) | ![Server](docs/images/admin-server.webp) |

### Phone

<p>
<img src="docs/images/phone-home.webp" alt="Home on a phone" width="200" />
<img src="docs/images/phone-dashboard.webp" alt="Dashboard on a phone" width="200" />
<img src="docs/images/phone-checkout.webp" alt="Checkout on a phone, in test mode" width="200" />
<img src="docs/images/phone-admin.webp" alt="Admin page on a phone" width="200" />
</p>

---

## How a payment is confirmed

```mermaid
sequenceDiagram
    autonumber
    participant S as Shop's server
    participant G as Gateway
    participant C as Customer
    participant B as Shop's bank or UPI app
    S->>G: create-qr (amount 499)
    G-->>S: order_id, QR, exact amount 499.37
    S->>C: Shows the QR
    C->>B: Pays 499.37 by UPI, straight to the shop
    B-->>G: Payment alert (email, phone or official API)
    G->>G: Exact amount matches one open order
    G-->>S: Signed webhook, or PAID on verify
```

1. `create-qr` makes an order. The amount gets 1 to 99 extra paise that no other open order of that app has.
2. The customer pays. The shop is told by its bank or app: by email, by a phone notification or SMS, or through Paytm's or Razorpay's official API.
3. The gateway reads that message and marks the order **PAID** only when the exact amount matches one open order. One UTR counts once. One payment confirms one order.
4. A QR is valid for 5 minutes. One more check runs before it expires, and an alert that lands up to 30 minutes late still confirms its own order.
5. The shop's server asks `verify`, or gets a signed webhook.

An app shows **Connected** only after a real alert was read, or after the official API accepted the keys. Before that it says it is waiting for the first alert.
Nothing in the browser can mark an order as paid.

---

## Which apps work

**Nothing here has been tried with real money yet.** "Code tested" means sample alerts, or a pretend Paytm or Razorpay server.

| App | How it is checked | What the shop needs | State |
| --- | --- | --- | --- |
| **Paytm** | Official API, or phone alerts | Paytm for Business merchant ID and key with Dynamic QR active | Code tested. Needs real keys to prove |
| **Razorpay** | Official API | Live keys, and UPI QR switched on by Razorpay support | Code tested. Needs real keys to prove |
| **HDFC, Kotak, Slice, SBI, ICICI, Axis** | Gmail alerts or phone alerts | Bank email alerts in the shop's Gmail with an app password, or an Android phone that stays on | Code tested. Each bank needs one real alert to prove |
| **FamPay** | Gmail alerts or phone alerts | The same | The same |
| **BharatPe, PhonePe, Google Pay** | Phone alerts only | An Android phone that stays on, with a forwarder such as MacroDroid | No public API for this. Each needs one real alert to prove |
| **Any other UPI ID** | By hand (UTR), Gmail or phone alerts | Nothing extra for "by hand" | "By hand" works, but it is not automatic |

Not offered, because it is not reliable: logging in to BharatPe, PhonePe or Google Pay with copied app tokens. It can break without warning.

Phone alerts stop when the phone is off. Banks may stop SMS for small payments, so app notifications or Gmail are safer than SMS.
**Admin > App list** shows which apps are proven on the running site.

---

## API in one minute

```bash
BASE=https://colombus.64.247.190.40.sslip.io

# 1. Make a QR. Show the returned "amount" to the customer, with its paise.
curl -X POST $BASE/api/v1/create-qr -H "X-API-Key: YOUR_API_KEY" -d amount=499

# 2. Ask until the status is PAID or EXPIRED.
curl "$BASE/api/v1/verify?order_id=ORDER_ID" -H "X-API-Key: YOUR_API_KEY"
```

Try it without money: use the `test_` key from the Sandbox page and add `-d test_result=paid`.

Errors, webhooks with signature checks, and full examples are on the docs page. The same text is in [`views/docs.md`](views/docs.md).
Call the API from a server only: anyone who has a key can create orders in that shop's name.

---

## Stack

| Part | What is used |
| --- | --- |
| Server | Node.js 22.13 or newer, Express 4, ES modules |
| Database | SQLite, built into Node (`node:sqlite`), WAL mode. Money is kept in paise, as whole numbers |
| Website | Plain HTML, CSS and JavaScript modules. Each page's code loads only when it is opened |
| Email | `imapflow` and `mailparser` read alerts, `nodemailer` sends codes and reminders |
| QR | `qrcode` and `sharp` |
| Login | Email and password, Google (optional) |
| Live server | Docker (`node:22-alpine`, read-only container, no root), nginx, Let's Encrypt |

---

## Project layout

```text
server.js              starts everything: routes, security headers, background jobs
src/
  orders.js            the part that decides that an order is PAID
  connectors/          one file for each app or bank
  verify/              reads alert emails, phone alerts, Paytm and Razorpay
  webhooks.js          signed webhooks with retries
  routes/              public API, checkout, website and admin
  crypto.js            encryption of saved keys, password hashing
  db.js                tables and queries
views/                 pages; docs.md is the API documentation
public/                CSS, JavaScript, fonts, pictures, voice files, service worker
sdk-src/               PHP, Node, Python, Telegram bot and WooCommerce files that shops download
scripts/               demo site, make an admin, new secret, nightly copy, video voice
test/                  automatic tests
deploy/                push.sh runs on your PC, server.sh runs on the server
docs/                  more documents and the pictures of this page
```

---

## Running locally

```bash
npm install
npm test          # 101 tests, no internet or real money needed
npm run demo      # http://localhost:3601 with made-up data; the login is written to LOGIN.txt
```

Your own empty copy:

```bash
cp .env.example .env
npm run new-secret          # prints a key; put it in .env as SECRET_KEY
npm start                   # http://localhost:3600
npm run make-admin -- you@example.com     # after you signed up with that address
```

---

## Environment (`.env`)

| Name | Needed | What it is |
| --- | --- | --- |
| `SECRET_KEY` | Yes | Encrypts saved Gmail passwords and merchant keys. If it is lost, every app must be connected again |
| `BASE_URL` | Yes | Public address of the site, without a slash at the end |
| `PORT` | No | Default 3600 |
| `DATA_DIR` | No | Folder of the database. Default `./data` |
| `BACKUP_DIR` | No | Folder of the nightly copies. On the server it is `/backup` |
| `TRUST_PROXY` | No | `1` when the site runs behind nginx or Caddy on the same server |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | No | The mailbox that sends codes and reminders. It can also be set in Admin > Email |

Never commit `.env`. Names, prices, contacts, the Google client ID, the mailbox and the Telegram bot are set in the admin page, not here.

---

## Deploy

```bash
bash deploy/push.sh                              # the current address
GW_HOST=pay.example.com bash deploy/push.sh      # another address; point its DNS to the server first
```

It runs the tests here, sends the code, runs the tests again on the server, and only then switches.
If the new version does not start, the old one comes back. The server keeps its own `.env` and data.

Step by step, with the move to a real domain and how to restore a copy: [docs/DEPLOY.md](docs/DEPLOY.md).

---

## Admin page

Log in with an admin account and open **Admin** in the menu. What each page does: [docs/ADMIN.md](docs/ADMIN.md).

The mailbox, the Telegram bot, the admin list, file downloads and password reset links work only when the admin's own password has 8 or more characters and is not easy to guess.

---

## Security

- Gmail app passwords, merchant keys, webhook secrets and bot keys are stored with **AES-256-GCM** and are never shown again.
- Passwords are hashed with **scrypt**. API keys are found by a keyed hash.
- Every change on the website needs our own header and origin, and the pages have a strict Content Security Policy.
- Webhooks go only to public `https` addresses, checked again at the moment of connecting.
- Gmail is opened read-only. The gateway never sends or deletes a shop's email.

How to report a problem, and what to do when a key leaks: [SECURITY.md](SECURITY.md).

---

## What it does not do

- It **never holds customers' money**. Collecting money for shops needs a payment aggregator licence from the RBI. The wallet here only holds plan money and referral rewards.
- It does not log in to UPI apps with copied tokens.
- It does not mark an order as paid because a customer typed a UTR. A shop can check its bank and approve by hand, and the payment then says "Approved by hand".

---

## More documents

| File | What |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts work together, and the rules that must not break |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Server, domain, copies, restore |
| [docs/ADMIN.md](docs/ADMIN.md) | Every admin page, and the first things to set up |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to change the code safely |
| [CHANGELOG.md](CHANGELOG.md) | What changed |
| [SECURITY.md](SECURITY.md) | Reporting problems, leaked keys |
| [THIRD-PARTY.md](THIRD-PARTY.md) | Packages, fonts and trademarks |

---

## License

Private project, all rights reserved. See [LICENSE](LICENSE). App and bank names and logos belong to their owners; this project is not connected to them.

<div align="center">

<img src="public/img/app/icon-192.png" alt="" width="40" height="40" />

**Colombus UPI Gateway** · Telegram [@AbtColombus](https://t.me/AbtColombus)

</div>
