import { PHONE_FIELDS, phoneSteps } from "./_shared.js";
import * as provider from "../verify/paytm.js";
export default {
  id: "paytm", name: "Paytm", tagline: "Paytm for Business", color: "#00B9F1", prefix: "PAY_", upiHint: "paytmqr...@paytm",
  methods: {
    api: {
      need: "Paytm Merchant ID + Merchant Key", noUpi: true, provider,
      fields: [
        { id: "mid", label: "Merchant ID (MID)", placeholder: "From the Paytm dashboard", type: "text" },
        { id: "merchant_key", label: "Merchant Key", placeholder: "Production key", type: "password", secret: true },
      ],
      steps: ["Open the Paytm Payments dashboard with your own business account.", "Go to Developer Settings, then API Keys, and generate the production key.", "Paste the MID and the key here. Dynamic QR must be active on your Paytm account."],
    },
    phone: { need: "An Android phone that stays on", fields: PHONE_FIELDS, steps: phoneSteps("Paytm for Business"), packages: ["com.paytm.business", "net.one97.paytm"], senders: ["PAYTMB", "IPAYTM", "PAYTM"] },
  },
};
