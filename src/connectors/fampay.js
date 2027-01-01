import { GMAIL_FIELDS, gmailSteps, PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "fampay", name: "FamPay", tagline: "Fast & secure UPI payments", color: "#F59E0B", prefix: "FAM_", upiHint: "yourname@fam",
  methods: {
    email: { need: "Your Gmail + app password", fields: GMAIL_FIELDS, steps: gmailSteps("FamApp"), domains: ["famapp.in", "fampay.in"] },
    phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("FamApp"), packages: ["com.fampay.in"], senders: ["FAMPAY", "FAMAPP"] },
  },
};
