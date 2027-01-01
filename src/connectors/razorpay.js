import * as provider from "../verify/razorpay.js";
export default {
  id: "razorpay", name: "Razorpay", tagline: "Razorpay UPI QR", color: "#0C2451", prefix: "RZP_",
  methods: {
    api: {
      need: "Razorpay key + secret, QR feature on", noUpi: true, provider,
      fields: [
        { id: "key_id", label: "Key ID", placeholder: "rzp_live_...", type: "text" },
        { id: "key_secret", label: "Key secret", placeholder: "From Razorpay API keys", type: "password", secret: true },
      ],
      steps: ["Open your own Razorpay dashboard, then Account & Settings, then API keys.", "Generate a live key and copy the secret (Razorpay shows it once).", "Ask Razorpay support to switch on UPI QR codes for your account."],
    },
  },
};
