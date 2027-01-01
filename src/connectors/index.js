// The list of apps a merchant can connect. Each app is its own file, and each says plainly how a payment is confirmed.
import fampay from "./fampay.js";
import paytm from "./paytm.js";
import bharatpe from "./bharatpe.js";
import kotak from "./kotak.js";
import slice from "./slice.js";
import hdfc from "./hdfc.js";
import phonepe from "./phonepe.js";
import gpay from "./gpay.js";
import sbi from "./sbi.js";
import icici from "./icici.js";
import axis from "./axis.js";
import razorpay from "./razorpay.js";
import anyupi from "./anyupi.js";

export const APPS = [fampay, paytm, bharatpe, kotak, slice, hdfc, phonepe, gpay, sbi, icici, axis, razorpay, anyupi];
export const appById = Object.fromEntries(APPS.map((a) => [a.id, a]));
export const GRID = APPS.filter((a) => a.id !== "anyupi");

export const METHOD_INFO = {
  email: { name: "Gmail alerts", how: "Reads the payment emails your bank sends to your own Gmail. Read only, with a Google app password." },
  phone: { name: "Phone alerts", how: "Your own Android phone forwards the payment notification or bank SMS. The phone must stay on with internet." },
  api: { name: "Official API", how: "Checks each order with the company's own API, using your merchant keys." },
  manual: { name: "Manual approval", how: "Nothing is automatic. You check your bank app and press Mark as paid." },
};

// What the browser may know about an app. Nothing secret lives in the connector files.
export const publicApp = (a) => ({
  id: a.id, name: a.name, tagline: a.tagline, color: a.color, prefix: a.prefix, upiHint: a.upiHint || "yourname@bank",
  methods: Object.entries(a.methods).map(([id, m]) => ({ id, ...METHOD_INFO[id], need: m.need, fields: m.fields || [], steps: m.steps || [] })),
});
