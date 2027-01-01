import { PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "gpay", name: "Google Pay", tagline: "Google Pay for Business", color: "#4285F4", prefix: "GPY_", upiHint: "yourshop@okbizaxis",
  methods: { phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("Google Pay for Business"), packages: ["com.google.android.apps.nbu.paisa.merchant", "com.google.android.apps.nbu.paisa.user"], senders: [] } },
};
