import { PHONE_FIELDS, phoneSteps } from "./_shared.js";
export default {
  id: "phonepe", name: "PhonePe", tagline: "PhonePe Business", color: "#5F259F", prefix: "PPE_", upiHint: "yourshop@ybl",
  methods: { phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("PhonePe Business"), packages: ["com.phonepe.app.business", "com.phonepe.app"], senders: ["PHONPE", "PHNEPE"] } },
};
