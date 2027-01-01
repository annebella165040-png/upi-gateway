import { GMAIL_FIELDS, gmailSteps, PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "hdfc", name: "HDFC Bank", tagline: "HDFC savings / current account", color: "#004C8F", prefix: "HDF_", upiHint: "yourname@okhdfcbank",
  methods: {
    email: { need: "Your Gmail + app password", fields: GMAIL_FIELDS, steps: gmailSteps("HDFC Bank"), domains: ["hdfcbank.net", "hdfcbank.com", "hdfcbank.bank.in", "hdfc.bank.in"] },
    phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("HDFC Bank"), packages: ["com.snapwork.hdfc"], senders: ["HDFCBK", "HDFCBN"] },
  },
};
