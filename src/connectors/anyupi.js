import { GMAIL_FIELDS, PHONE_FIELDS, phoneSteps } from "./_shared.js";
// For every bank and app that is not in the list.
export default {
  id: "anyupi", name: "Any UPI ID", tagline: "Any bank or UPI app", color: "#0A0A0A", prefix: "UPI_", upiHint: "yourname@bank",
  methods: {
    manual: { need: "Nothing else, you approve by hand", fields: [], steps: ["Enter the UPI ID where you want the money.", "When a customer pays, check your bank app.", "Open Transactions and press Mark as paid with the UTR."] },
    email: {
      need: "Gmail + your bank's email domain", domains: [],
      fields: [...GMAIL_FIELDS, { id: "sender_domain", label: "Your bank's email domain", placeholder: "example: alerts.mybank.com", type: "text" }],
      steps: ["Open a payment email from your bank and look at the sender address.", "Enter the part after @ as your bank's email domain.", "Add your Gmail and a Google app password."],
    },
    phone: { need: "An Android phone + the SMS sender name", fields: [{ ...PHONE_FIELDS[0], label: "SMS sender or app id", placeholder: "example: VM-MYBANK or com.mybank.app", optional: false }], steps: phoneSteps("your bank"), packages: [], senders: [] },
  },
};
