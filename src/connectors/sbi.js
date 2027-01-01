import { GMAIL_FIELDS, gmailSteps, PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "sbi", name: "State Bank", tagline: "SBI savings / current account", color: "#22409A", prefix: "SBI_", upiHint: "yourname@sbi",
  methods: {
    email: { need: "Your Gmail + app password", fields: GMAIL_FIELDS, steps: gmailSteps("State Bank"), domains: ["sbi.co.in", "sbi.bank.in"] },
    phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("State Bank"), packages: ["com.sbi.lotusintouch", "com.sbi.upi"], senders: ["SBIUPI", "SBIINB", "SBIPSG", "CBSSBI", "ATMSBI", "SBYONO"] },
  },
};
