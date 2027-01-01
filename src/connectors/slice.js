import { GMAIL_FIELDS, gmailSteps, PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "slice", name: "Slice Bank", tagline: "slice savings account", color: "#A516D1", prefix: "SLC_", upiHint: "yourname@slc",
  methods: {
    email: { need: "Your Gmail + app password", fields: GMAIL_FIELDS, steps: gmailSteps("Slice Bank"), domains: ["sliceit.com", "slice.bank.in"] },
    phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("Slice Bank"), packages: ["indwin.c3.shareapp"], senders: ["SLICEIT", "SLICEB", "SLCEIT"] },
  },
};
