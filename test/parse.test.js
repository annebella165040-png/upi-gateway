import test from "node:test";
import assert from "node:assert/strict";
import { readCredit, toPlainText } from "../src/verify/parse.js";

const good = [
  ["Dear Customer, Rs.499.37 is successfully credited to your account **1234 by VPA rahul@okaxis RAHUL KUMAR on 01-01-27. Your UPI transaction reference number is 701512345678.", 49937, "701512345678", "rahul@okaxis"],
  ["Dear Customer, Your account XX4321 has been credited with INR 1,050.05 on 01-Jan-27. UPI Ref no 701512345679. Available balance: INR 9,999.00", 105005, "701512345679", ""],
  ["Received Rs.250.12 in your Kotak Bank AC X1234 from priya@ybl on 01-01-27.UPI Ref:701512345680.", 25012, "701512345680", "priya@ybl"],
  ["You received ₹10.08 in your FamX account from Aman Verma. Transaction ID 701512345681", 1008, "701512345681", "Aman Verma"],
  ["PhonePe Business. Received ₹120.44 from RAVI SHARMA", 12044, "", "RAVI SHARMA"],
  ["Neha Singh paid you ₹75.60", 7560, "", "Neha Singh"],
  ["BharatPe. Payment of ₹30.09 received from Amit", 3009, "", "Amit"],
  ["Dear UPI user A/C X1234 credited by Rs 88.17 on date 01Jan27 trf from SURESH Refno 701512345682 -SBI", 8817, "701512345682", "SURESH"],
  ["ICICI Bank Account XX123 credited:Rs. 60.33 on 01-Jan-27. Info UPI-701512345683-Rohit.", 6033, null, null],
  ["₹15.02 credited to your slice account from rohan@okicici", 1502, "", "rohan@okicici"],
];
for (const [t, a, utr, payer] of good) test("reads: " + t.slice(0, 48), () => {
  const r = readCredit(t); assert.ok(r, "no credit found"); assert.equal(r.amount, a);
  if (utr !== null) assert.equal(r.utr, utr); if (payer !== null) assert.equal(r.payer, payer);
});
const bad = [
  "Rs.499.37 has been debited from account **1234 to VPA shop@okaxis on 01-01-27. UPI Ref 701512345678",
  "Sent Rs.250.12 from Kotak Bank AC X1234 to priya@ybl on 01-01-27.UPI Ref 701512345680.",
  "You paid ₹120.44 to RAVI SHARMA",
  "Rahul has requested ₹499.37 from you. Payment request on PhonePe",
  "Payment of ₹499.37 failed. If money was debited it will be refunded",
  "Your available balance is INR 499.37",
  "Win cashback upto ₹499.37 on your next recharge",
  "Get a loan of Rs. 50000 credited in 10 minutes",
  "Received ₹10.00 from A and received ₹20.00 from B",
  "Your OTP is 499370. Do not share it.",
  "", "credited",
];
for (const t of bad) test("refuses: " + (t.slice(0, 48) || "(empty)"), () => assert.equal(readCredit(t), null));
test("html mail becomes plain text", () => assert.equal(toPlainText("<style>x{}</style><p>Rs.&nbsp;1.05 <b>credited</b> to your a/c</p>"), "Rs. 1.05 credited to your a/c"));
