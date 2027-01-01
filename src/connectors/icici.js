import { GMAIL_FIELDS, gmailSteps, PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "icici", name: "ICICI Bank", tagline: "ICICI savings / current account", color: "#F06321", prefix: "ICI_", upiHint: "yourname@icici",
  methods: {
    email: { need: "Your Gmail + app password", fields: GMAIL_FIELDS, steps: gmailSteps("ICICI Bank"), domains: ["icicibank.com", "icici.bank.in"] },
    phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("ICICI Bank"), packages: ["com.csam.icici.bank.imobile"], senders: ["ICICIT", "ICICIB", "ICICIO"] },
  },
};
