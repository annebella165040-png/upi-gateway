import { GMAIL_FIELDS, gmailSteps, PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "kotak", name: "Kotak Bank", tagline: "Kotak / 811 savings account", color: "#E31837", prefix: "KTK_", upiHint: "yourname@kotak",
  methods: {
    email: { need: "Your Gmail + app password", fields: GMAIL_FIELDS, steps: gmailSteps("Kotak Bank"), domains: ["kotak.com", "kotak.bank.in", "kotak811.bank.in"] },
    phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("Kotak Bank"), packages: ["com.msf.kbank.mobile", "com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge"], senders: ["KOTAKB", "KOTAKD"] },
  },
};
