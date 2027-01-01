# How the parts work together

One Node process, one SQLite file. There is no queue server, no cache server and no build step.

```mermaid
flowchart LR
    subgraph Outside
        M[Shop's Gmail]
        P[Shop's Android phone]
        A[Paytm or Razorpay API]
        W[Shop's server]
    end
    subgraph Gateway
        V[src/verify<br/>reads alerts]
        O[src/orders.js<br/>matches payments]
        D[(SQLite)]
        H[src/webhooks.js]
        R[src/routes<br/>API, checkout, website, admin]
    end
    M --> V
    P --> V
    A --> V
    V -- takePayment --> O
    O <--> D
    O --> H --> W
    R <--> O
    W -- create-qr, verify --> R
```

## The life of an order

| Step | Where | What happens |
| --- | --- | --- |
| Created | `createOrder` in `src/orders.js` | The amount gets 1 to 99 extra paise. That exact amount is kept free of other orders of the same connected app |
| Waiting | `src/verify/` | Gmail, the phone address and the official APIs are watched only while there is a reason to |
| Paid | `takePayment`, then `settle` | The exact amount and the time must fit one open order, and the UTR must be new |
| Ended | `sweep`, every 2 seconds | After 5 minutes, and after one last look at the mailbox or API |
| Late | `takePayment` | An alert up to 30 minutes late still confirms its own order, marked `late` |

Money that fits no open order is kept as "not matched". Only the shop can link it to an order, because only the shop can see its bank.

## Rules that must not break

1. An order becomes PAID only in `src/orders.js`, inside one database transaction, together with its webhook.
2. One UTR counts once. One payment confirms one order.
3. PAID is final.
4. An app says "Connected" only after a real alert was read or the official API accepted the keys.
5. A test order (`mode: "test"`) never touches totals, limits or plans.

`test/orders.test.js` and `test/parse.test.js` hold these rules.

## Background jobs

They start in `server.js`. **Admin > Server** shows when each one last worked.

| Job | How often | What |
| --- | --- | --- |
| `sweep` | 2 seconds | Ends old orders after a last check |
| `mail` | 2 seconds | Reads alert mailboxes that have open orders |
| `mail-heal` | 1 minute | Repairs stopped mail connections |
| `api` | 2.5 seconds | Asks Paytm and Razorpay about open orders |
| webhooks | 1 second | Sends what is waiting, and tries again after a failure |
| `reminders` | 15 minutes | Plan reminders and daily emails |
| `clean` | 1 hour | Deletes old test orders, sessions and codes |

## The website

`views/index.html` is the frame. `public/js/app.js` opens the right view and loads its file only when it is needed.
Pages are strings of HTML, and every text from a person goes through `esc()`.
The colours, the name and the menu data are put into the page by `src/page.js`.

The checkout (`views/pay.html`, `public/js/pay.js`) is a separate small page. It only shows what the server says.
`public/checkout.js` opens it as a popup on a shop's own website.

## Login and admin

- Sessions are random values in an `HttpOnly` cookie.
- Changes need the header `X-App` and the right origin.
- `needAdmin` answers "not found" to people who are not admins.
- Dangerous actions are wrapped in `strong()`: they need an admin password that is not easy to guess.
