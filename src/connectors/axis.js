import { GMAIL_FIELDS, gmailSteps, PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "axis", name: "Axis Bank", tagline: "Axis savings / current account", color: "#97144D", prefix: "AXS_", upiHint: "yourname@axisbank",
  methods: {
    email: { need: "Your Gmail + app password", fields: GMAIL_FIELDS, steps: gmailSteps("Axis Bank"), domains: ["axisbank.com", "axis.bank.in"] },
    phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("Axis Bank"), packages: ["com.axis.mobile"], senders: ["AXISBK"] },
  },
};
