# Security

## Report a problem

Write to [@AbtColombus](https://t.me/AbtColombus) on Telegram. Say what you did and what happened. Please do not open a public issue and do not test on other people's accounts.

## When something leaks

| What | What to do at once |
| --- | --- |
| A shop's API key | The shop opens **Account** and makes a new key. The old one stops immediately |
| A webhook secret | **Webhook** page, make a new secret, then change it on the shop's server |
| A Gmail app password | Delete it in the Google account, make a new one, connect the app again |
| An admin's password | Change it in **Account**, and log out the other devices there |
| The mailbox or Telegram bot key | Make a new one at the provider, then save it in **Admin > Email** or **Admin > Telegram alerts** |
| `SECRET_KEY` from `.env` | Make a new one with `npm run new-secret`. Saved keys can then no longer be read, so every shop must connect its apps again |

## What the code does

- Saved credentials: AES-256-GCM. Each value is tied to its own row, so it cannot be moved to another account.
- Passwords: scrypt (N 32768, r 8, p 1). Login tries are limited.
- Sessions: `HttpOnly`, `SameSite=Lax`, and `Secure` on https.
- Changes on the website need our own header and the right origin.
- Pages: Content Security Policy, no framing except the checkout popup, `nosniff`, HSTS on https.
- Webhooks: public `https` addresses only. Private networks and the server itself are refused, also when a domain changes its address later.
- Admin addresses answer "not found" to everyone else. Every admin change is written to the activity log.
- The live container runs without root, read-only, with limits on memory and processes.

## Never commit

`.env`, `data/`, `LOGIN*.txt`, database copies, customer data, keys of any kind. `.gitignore` covers them, but look at `git status` before every commit.
