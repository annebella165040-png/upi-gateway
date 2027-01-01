import { PHONE_FIELDS, phoneSteps } from "./_shared.js";
// BharatPe has no public API for checking a payment, so its panel token is not used here. The merchant's own alert is.
export default {
  id: "bharatpe", name: "BharatPe", tagline: "BharatPe for Business QR", color: "#00B5C8", prefix: "BHP_", upiHint: "bharatpe...@...",
  methods: { phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("BharatPe for Business"), packages: ["com.bharatpe.app"], senders: ["BHRTPE", "BHARPE", "BHARTP"] } },
};
