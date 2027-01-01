// Fields and steps that several apps share.
export const GMAIL_FIELDS = [
  { id: "gmail", label: "Gmail that gets the payment emails", placeholder: "you@gmail.com", type: "email" },
  { id: "app_password", label: "Google app password", placeholder: "16 letters from Google", type: "password", secret: true },
];
export const gmailSteps = (name) => [
  `In your ${name} app or net banking, switch on email alerts for money received, to your Gmail.`,
  "In your Google account, turn on 2-Step Verification, then open App passwords and create one.",
  "Paste the Gmail and the 16-letter app password here. We only read payment emails. We never send or delete anything.",
];
export const PHONE_FIELDS = [
  { id: "extra_sender", label: "Extra SMS sender or app id", placeholder: "Only if our team asks for it", type: "text", optional: true },
];
export const phoneSteps = (name) => [
  `Use the Android phone where ${name} payment alerts arrive.`,
  "Install a notification forwarder such as MacroDroid and add a rule: when this app notifies, send a web request.",
  "Paste the private link we show after you connect. The phone must stay on with internet.",
];
