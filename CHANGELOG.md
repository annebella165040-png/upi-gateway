# Changelog

The website has its own Changelog page for customers (**Admin > Updates**). This file is for the people who work on the code.

## 1.1.0 (1 January 2027)

### Added
- How-to videos in Hindi and English on the home page, the dashboard and Connect Apps, with captions, steps and full screen.
- **Admin > Videos**: our own video, a YouTube video or none for each place, and one YouTube video for each app.
- The website can be installed on a phone or computer, with its own icon and a page for when there is no internet.
- New admin pages: Not matched, Plan sales, Coupons, Referrals, Connected apps, Webhooks, Notices, Videos, Email, Telegram alerts, Server, Admins and Activity log. Payments and People have filters and Excel files.
- Coupons for plans, notices on the website, maintenance mode, and a switch for new sign-ups.
- Telegram alerts for the owner, with a daily summary.
- A button to make a copy of the database at any time.

### Changed
- The website moved to its own domain, colombusapi.online. `deploy/push.sh` takes a new address with `GW_HOST`, remembers it, and keeps the earlier ones working.
- New colours, made from the blue of the logo.
- The admin page opens with a menu of its own and works on phones.
- The video window has round corners and red, yellow and green dots, and so do the code windows inside the videos.

## 1.0.0 (1 January 2027)

- First version: 12 apps and banks plus any UPI ID, API with `create-qr` and `verify`, signed webhooks, hosted checkout, payment links, sandbox, plans, wallet, referrals, docs, Google login, admin page.
