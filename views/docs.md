@@ quick-start | Getting started | Quick start
Accept UPI payments with a QR code and confirm them using the **order_id**. No UTR from the customer is needed.

::steps
Connect an app | Open **Connect Apps**, connect your own UPI app or bank, and copy its API key.
Create a QR | Call `create-qr` with the amount. Show the QR and the exact amount to the customer.
Verify | Call `verify` with the `order_id` until the status is **PAID** or **EXPIRED**.
::

::ai::

::explore
create-qr | Create QR | Make a UPI QR for any amount
verify | Verify payment | Check PAID, PENDING or EXPIRED
webhooks | Webhooks | Get notified instantly
payment-page | Payment page | Ready checkout, no QR screen to build
sdks | SDKs & plugins | PHP, Node, Python, WooCommerce, Telegram
sandbox | Sandbox | Test without real money
::

@@ authentication | Getting started | Authentication
Every connected app has its own API key. The key decides which UPI account gets the money.

### Send the key
Use the `X-API-Key` header. It keeps the key out of server logs.

```bash
curl -X POST {{BASE}}/api/v1/create-qr \
  -H "X-API-Key: YOUR_API_KEY" \
  -d amount=499
```

`Authorization: Bearer YOUR_API_KEY` works too. For quick tests you can also send `api_key` as a normal parameter.

### Types of keys
| Key | Starts with | What it does |
|---|---|---|
| App key | `FAM_`, `PAY_`, `HDF_` and so on | Real payments into that app |
| Test key | `test_` | Sandbox only. No real money |

!! Call the API from your server only. Anyone who has your key can create orders in your name. If a key leaks, open **Account** and make a new one: the old key stops at once.

@@ sandbox | Getting started | Sandbox / test mode
Use your `test_` key to try the full flow without paying. You find it on the **Sandbox** page.

- The same two addresses work: `create-qr` and `verify`.
- Every answer has `"mode": "test"`, so your code can tell test and real orders apart.
- Test orders are deleted after 7 days and never count in your totals or limits.

### Choose the result
Add `test_result` when you create the QR. The order changes by itself after 5 seconds.

| test_result | What happens |
|---|---|
| `paid` | The order becomes PAID |
| `expired` | The order becomes EXPIRED |
| *(empty)* | It waits. Use the buttons on the test payment page |

```bash
curl -X POST {{BASE}}/api/v1/create-qr \
  -H "X-API-Key: test_YOUR_KEY" \
  -d amount=10 -d test_result=paid
```

!! Before you deliver anything, check that `mode` is `live`. A test order is not a payment.

@@ create-qr | Core API | Create QR | POST
Makes a UPI QR for one order. It is valid for 5 minutes.

::endpoint POST /api/v1/create-qr

### Parameters
| Name | Needed | About |
|---|---|---|
| `amount` | Yes | Rupees, from 1 to 100000. Up to 2 decimals |
| `customer_name` | No | Shown in Transactions |
| `customer_phone` | No | Shown in Transactions |
| `note` | No | Your own text or order number, up to 120 letters |
| `test_result` | No | Only with a `test_` key: `paid` or `expired` |

### Answer
```json
{
  "status": "success",
  "mode": "live",
  "data": {
    "order_id": "CLB7KQ2MX9RTA4P",
    "amount": "499.37",
    "requested_amount": "499.00",
    "gateway": "hdfc",
    "upi_id": "yourshop@okhdfcbank",
    "status": "PENDING",
    "qr_url": "{{BASE}}/qr/TOKEN.png",
    "payment_url": "{{BASE}}/pay/TOKEN",
    "intent": { "upi": "upi://pay?...", "phonepe": "phonepe://pay?...", "paytm": "paytmmp://pay?...", "gpay": "tez://upi/pay?..." },
    "created_at": "2027-01-15 14:30:05",
    "expires_at": "2027-01-15 14:35:05",
    "valid_seconds": 300
  }
}
```

### Why the amount has extra paise
`amount` can be up to 99 paise more than `requested_amount`. Each open order gets its own exact amount, and that is how the right payment is matched to the right order. **Always show `amount` to the customer.** The QR already has it filled in. Apps with an official API (Paytm API, Razorpay) match by order ID, so their amount never changes.

@@ verify | Core API | Verify payment | GET
Tells you if an order is paid. Send the same API key that made the order.

::endpoint GET /api/v1/verify

### Parameters
| Name | Needed | About |
|---|---|---|
| `order_id` | Yes | From `create-qr` |

### When it is paid
```json
{
  "status": true,
  "mode": "live",
  "message": "Payment received",
  "data": {
    "order_id": "CLB7KQ2MX9RTA4P",
    "status": "PAID",
    "amount": "499.37",
    "requested_amount": "499.00",
    "gateway": "hdfc",
    "created_at": "2027-01-15 14:30:05",
    "expires_at": "2027-01-15 14:35:05",
    "utr": "701512345678",
    "payer": "customer@okaxis",
    "payment_time": "2027-01-15 14:31:12",
    "late": false
  }
}
```

### When it is not paid yet
```json
{ "status": false, "mode": "live", "message": "Waiting for the payment", "data": { "order_id": "CLB7KQ2MX9RTA4P", "status": "PENDING", "seconds_left": 214 } }
```

Ask every 3 seconds while the customer is paying, and stop on `PAID` or `EXPIRED`. For a busy shop use [webhooks](#webhooks) instead.

@@ errors | Core API | Status & errors
### Order status
| Status | Meaning | What to do |
|---|---|---|
| `PENDING` | No payment seen yet | Keep waiting |
| `PAID` | A real payment was matched | Deliver once |
| `EXPIRED` | No payment in 5 minutes | Let the customer try again with a new order |

An `EXPIRED` order can still become `PAID` for 30 minutes, when a bank sends its alert late. It then has `"late": true`. PAID is final and never changes back.

### Errors
Errors use a normal HTTP code and this shape:
```json
{ "status": "error", "code": "INVALID_KEY", "message": "Invalid api_key" }
```

| HTTP | code | Reason |
|---|---|---|
| 400 | `INVALID_AMOUNT` | The amount is missing or not a number |
| 401 | `INVALID_KEY` | The key is missing, wrong or was replaced |
| 402 | `LIMIT_REACHED` | This month's requests are used up. Open orders still verify |
| 403 | `IP_NOT_ALLOWED` | Your server's IP is not on your allowed list |
| 404 | `ORDER_NOT_FOUND` | No such order for this key |
| 409 | `APP_OFF`, `APP_ERROR` | The connected app is off or needs attention |
| 429 | `RATE_LIMIT`, `AMOUNT_BUSY` | Too many at once. Wait a minute |
| 502 | `PROVIDER_ERROR` | Paytm or Razorpay did not make the QR |

@@ payment-page | Accept payments | Payment page
Do not want to build a QR screen? Send the customer to `payment_url`. It shows the QR, a timer and app buttons on phones, and changes to "Payment received" by itself.

### Open it as a popup
```html
<script src="{{BASE}}/checkout.js"></script>
<script>
  ColombusPay.open({
    payment_url: "PAYMENT_URL_FROM_YOUR_SERVER",
    onSuccess: function (order) { location.href = "/thank-you?order=" + order.order_id; },
    onExpired: function () { alert("Time is over. Please try again."); },
    onClose: function () {}
  });
</script>
```

!! The popup message is only for your screen. A visitor can fake it. Before you deliver, your **server** must see `PAID` from `verify` or a signed webhook.

### Your own look
Open **Payment Page** to set your name, logo, colour, contact buttons and thank-you text.

@@ payment-links | Accept payments | Payment links
Take payments without any code. Open **Payment Page**, then **Payment links**, and make one link for a product or service.

- **Fixed amount**: the customer only pays.
- **Open amount**: the customer types the amount. You set the smallest amount.
- Ask for the customer's name or phone when you need it.
- Every visitor gets a new order, so one link works for many customers.

### Use a link in the popup
```html
<button onclick="ColombusPay.open({ link: 'YOUR_LINK' })">Pay now</button>
<script src="{{BASE}}/checkout.js"></script>
```

@@ webhooks | Accept payments | Webhooks
We call your server the moment something happens, so you do not have to ask again and again. Webhooks are in the Starter and Pro plans.

### Events
| Event | When |
|---|---|
| `payment.success` | An order is PAID |
| `payment.expired` | An order ended without payment |
| `test` | You pressed **Send test** |

### What we send
```json
{
  "id": "evt_9f2c41d07a5be8c3d1f0a6b7",
  "event": "payment.success",
  "created_at": "2027-01-15 14:31:13",
  "data": { "order_id": "CLB7KQ2MX9RTA4P", "status": "PAID", "mode": "live", "gateway": "hdfc", "amount": "499.37", "requested_amount": "499.00", "utr": "701512345678", "payer": "customer@okaxis", "note": "INV-204", "late": false }
}
```

| Header | About |
|---|---|
| `X-Colombus-Event` | The event name |
| `X-Colombus-Delivery` | The same on every retry. Use it to skip repeats |
| `X-Colombus-Timestamp` | Unix time in seconds |
| `X-Colombus-Signature` | `sha256=` and the HMAC-SHA256 of `timestamp.body` with your signing secret |

### Check the signature
```php
<?php
$body = file_get_contents('php://input');
$time = $_SERVER['HTTP_X_COLOMBUS_TIMESTAMP'] ?? '';
$good = 'sha256=' . hash_hmac('sha256', $time . '.' . $body, getenv('COLOMBUS_WEBHOOK_SECRET'));
if (!hash_equals($good, $_SERVER['HTTP_X_COLOMBUS_SIGNATURE'] ?? '') || abs(time() - (int) $time) > 300) {
    http_response_code(401); exit;
}
$event = json_decode($body, true);
if ($event['event'] === 'payment.success' && $event['data']['mode'] === 'live') {
    // Mark the order as paid in your database, only if it is not paid yet.
}
http_response_code(200);
```

```node
import express from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
const app = express();
app.post("/webhook", express.raw({ type: "application/json" }), (req, res) => {
  const time = req.get("X-Colombus-Timestamp") || "";
  const good = "sha256=" + createHmac("sha256", process.env.COLOMBUS_WEBHOOK_SECRET).update(`${time}.${req.body}`).digest("hex");
  const got = req.get("X-Colombus-Signature") || "";
  if (got.length !== good.length || !timingSafeEqual(Buffer.from(got), Buffer.from(good)) || Math.abs(Date.now() / 1000 - time) > 300) return res.sendStatus(401);
  const event = JSON.parse(req.body);
  if (event.event === "payment.success" && event.data.mode === "live") {
    // Mark the order as paid in your database, only if it is not paid yet.
  }
  res.sendStatus(200);
});
app.listen(3000);
```

```python
import hmac, hashlib, os, time
from flask import Flask, request
app = Flask(__name__)

@app.post("/webhook")
def webhook():
    stamp = request.headers.get("X-Colombus-Timestamp", "0")
    good = "sha256=" + hmac.new(os.environ["COLOMBUS_WEBHOOK_SECRET"].encode(), stamp.encode() + b"." + request.get_data(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(good, request.headers.get("X-Colombus-Signature", "")) or abs(time.time() - int(stamp)) > 300:
        return "", 401
    event = request.get_json()
    if event["event"] == "payment.success" and event["data"]["mode"] == "live":
        pass  # Mark the order as paid in your database, only if it is not paid yet.
    return "", 200
```

### Retries
Answer with any 2xx code within 8 seconds. If you do not, we try again after 10 s, 20 s, 30 s, 1 min, 1.5 min, 1.5 min, 10 min and 1 hour. `payment.expired` is tried again 3 times. You can also press **Resend** on the Webhook page.

@@ code-examples | Code & tools | Code examples
Create a QR, show it, then check until it is paid.

```curl
curl -X POST {{BASE}}/api/v1/create-qr -H "X-API-Key: YOUR_API_KEY" -d amount=499

curl "{{BASE}}/api/v1/verify?order_id=ORDER_ID" -H "X-API-Key: YOUR_API_KEY"
```

```php
<?php
function colombus($path, $data = null) {
    $ch = curl_init('{{BASE}}/api/v1/' . $path);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_HTTPHEADER => ['X-API-Key: ' . getenv('COLOMBUS_KEY')],
    ]);
    if ($data) curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($data));
    $out = json_decode(curl_exec($ch), true);
    curl_close($ch);
    return $out;
}

$order = colombus('create-qr', ['amount' => 499, 'note' => 'INV-204']);
if ($order['status'] !== 'success') exit($order['message']);
echo '<img src="' . htmlspecialchars($order['data']['qr_url']) . '" width="240">';
echo '<p>Pay exactly Rs. ' . $order['data']['amount'] . '</p>';

// Later, with the saved order_id:
$check = colombus('verify?order_id=' . urlencode($order['data']['order_id']));
if ($check['status'] === true) { /* deliver once */ }
```

```node
const KEY = process.env.COLOMBUS_KEY;
const call = async (path, body) => {
  const r = await fetch("{{BASE}}/api/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: { "X-API-Key": KEY, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  return r.json();
};

const order = await call("create-qr", { amount: 499, note: "INV-204" });
console.log(order.data.qr_url, "Pay exactly", order.data.amount);

let check;
do {
  await new Promise((r) => setTimeout(r, 3000));
  check = await call("verify?order_id=" + order.data.order_id);
} while (check.data.status === "PENDING");
console.log(check.data.status);
```

```python
import os, time, requests
API = "{{BASE}}/api/v1/"
HEAD = {"X-API-Key": os.environ["COLOMBUS_KEY"]}

order = requests.post(API + "create-qr", headers=HEAD, data={"amount": 499, "note": "INV-204"}, timeout=20).json()["data"]
print(order["qr_url"], "Pay exactly", order["amount"])

while True:
    time.sleep(3)
    check = requests.get(API + "verify", headers=HEAD, params={"order_id": order["order_id"]}, timeout=20).json()
    if check["data"]["status"] != "PENDING":
        break
print(check["data"]["status"])
```

@@ sdks | Code & tools | SDKs & plugins
Small files you can read in a minute. Put your key in an environment variable, never in the file.

::downloads
PHP | One class, needs only cURL | /sdk/colombus.php
Node.js | Node 18 or newer, no packages | /sdk/colombus.mjs
Python | Python 3.8 or newer, no packages | /sdk/colombus.py
Telegram bot | A ready bot that sells one item | /sdk/telegram_bot.py
WooCommerce | Plugin for WordPress shops | /sdk/colombus-woocommerce.zip
::

### WooCommerce in 3 steps
1. Download the zip. In WordPress open **Plugins**, **Add new**, **Upload plugin**.
2. Open **WooCommerce**, **Settings**, **Payments**, and switch on Colombus UPI.
3. Paste your API key and webhook secret. Copy the address it shows into the **Webhook** page here.

@@ try-it | Code & tools | Try it live
Send a real request from this page with your **test key**. Nothing is charged.

::tryit::

@@ best-practices | Guides | Best practices
- **Check on your server.** Never trust a message from the browser.
- **Deliver once.** Save the `order_id` and mark it used in the same step as the delivery.
- **Check the amount.** Compare `requested_amount` with the price in your own database.
- **Check the mode.** Deliver only when `mode` is `live`.
- **Show the exact amount.** If a customer changes the amount, the payment cannot be matched by itself. You will see it under **Not matched** in Transactions and can link it by hand.
- **One order, one customer.** Make a new QR for every try. Do not print or reuse an order QR.
- **Ask every 3 seconds, or use webhooks.** Faster does not help, banks need a few seconds.

@@ key-security | Guides | Key security
- Keep keys in environment variables, not in code, screenshots or Git.
- Add your server's IP in **Account**, under **Allowed IPs**. Then a stolen key does not work anywhere else.
- Use a different app, and so a different key, for every website.
- Made a mistake? **Account**, **New key**. The old one stops at once.

### How we keep your details
Gmail app passwords and merchant keys are encrypted before they are saved and are never shown again. Mailboxes are opened read only, and only messages from your bank's own address are read.

@@ how-verified | Guides | How payments are confirmed
An order becomes PAID only when we have proof from **your own** account. There are four ways, and you choose one when you connect an app.

| Way | Proof | You need |
|---|---|---|
| Official API | Paytm or Razorpay says this order is paid | Your merchant keys |
| Gmail alerts | Your bank's signed email to your own Gmail | Gmail and a Google app password |
| Phone alerts | The payment notification or bank SMS on your phone | An Android phone that stays on |
| Manual | You check your bank and enter the UTR | Nothing |

We also check that one payment confirms one order only, that a UTR is never used twice, that an email was really signed by the bank, and that it was written to your mailbox.
