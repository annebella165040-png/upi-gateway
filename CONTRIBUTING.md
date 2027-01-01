# Changing the code

1. `npm install`, then `npm run demo` and open http://localhost:3601. It has made-up shops, payments and people.
2. Make a branch and keep the change small.
3. `npm test`. All tests must pass. Add a test when you change money, login or matching.
4. Look at the page on a computer and on a phone (375 px wide), in light and dark mode.
5. Open a pull request and say what changed for the person who uses the page.

## Rules of this code

- **Money** is in paise, as whole numbers. Never use decimals for money.
- **Time** is in milliseconds. Days and months are counted in Indian time.
- **PAID** is set in one place only, `src/orders.js`. A page, a webhook or a customer can never set it.
- **Keys** go through `src/crypto.js`. Never log them, never send them back to a page.
- Text from people is always escaped with `esc()` before it goes into HTML.
- No inline scripts: the Content Security Policy blocks them.
- No build step. CSS and JavaScript get a new version number by themselves when the file changes.
- Be honest on the page. An app is "Connected" only after a real alert or an accepted key.

## Add an app or bank

1. Copy a file in `src/connectors/`, for example `hdfc.js`, and change its texts and key prefix.
2. Add it to `src/connectors/index.js`.
3. Put its logo in `public/img/apps/<id>.svg`.
4. Add its alert texts to `test/`, both for money received and for messages that must be refused (sent money, failed payments, offers).
5. Prove it with a real ₹1 payment before you promise it to customers.

## The how-to videos

The pictures are drawn by `public/js/video-scenes.js`. The words are in `scripts/video-voice.json`.
After changing the words, `python scripts/video-voice.py` records them again and writes the new timing. It needs Python with `edge-tts` and `numpy`, and `ffmpeg`.

## Style

Short sentences and simple English. Colours come from the variables at the top of `public/css/app.css`. Green only means paid, amber means waiting, red is only for errors and deleting.
