// Reads "money received" alerts from banks and UPI apps.
// It is strict on purpose: when a text is not clearly one incoming payment, it returns null and nothing is confirmed.

const AMOUNT = /(?:₹|\brs\.?|\binr\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?![0-9])/gi;
const FAILED = /\b(?:failed|declined|unsuccessful|reversed|refund(?:ed)?|request(?:ed|ing)?\s+(?:money|payment|₹|rs|inr)|has\s+requested|collect\s+request|payment\s+request|pending)\b/i;
const NOT_A_PAYMENT = /\b(?:bal(?:ance)?|avl|avail(?:able)?|limit|closing|ledger|outstanding|due|charges?|fees?|cashback|reward|worth|upto|up\s+to|win|loan|offer)\b[^₹0-9]{0,22}$/i;
const CREDIT_AFTER = /^\W{0,4}(?:\/-\s*)?(?:has\s+been\s+|have\s+been\s+|is\s+|was\s+|successfully\s+|been\s+)*(?:credited|received|added|deposited)\b/i;
const CREDIT_BEFORE = /(?:\b(?:credited(?:\s+(?:with|by|for|to\s+(?:your|a\/c|account|ac)[^₹]{0,60}?(?:with|by|for|of)))?|received|paid\s+you|sent\s+you|you\s+got|credit\s+of|deposit\s+of|credit\s+alert)\b)\W*(?:(?:a|an|upi|the|payment|amount|sum|money|transfer|of|for|by|with|amt)\W*){0,6}$/i;
const SOFT_BEFORE = /\b(?:payment|amount|sum|transfer|transaction|txn|amt)\W*(?:of|for|amount|value)?\W*(?:is|was)?\W*$/i;
const CREDIT_TEXT = /\b(?:credited\s+to\s+(?:your|a\/c|ac|account)|credited\s+in(?:to)?\s+your|payment\s+received|money\s+received|you(?:'ve|\s+have)?\s+received|received\s+(?:a\s+)?(?:upi\s+)?payment|received\s+(?:successfully\s+)?from|paid\s+you|sent\s+you|added\s+to\s+your)\b/i;
const DEBIT_AFTER = /^\W{0,4}(?:\/-\s*)?(?:has\s+been\s+|is\s+|was\s+|successfully\s+)*(?:debited|sent\b(?!\s+(?:to\s+)?you)|paid\s+(?:to|at|via)\b(?!\s+you)|deducted|withdrawn|spent|transferred\s+(?:to|from\s+your))/i;
const DEBIT_BEFORE = /\b(?:debited(?:\s+(?:with|by|for|from[^₹]{0,40}?(?:by|for|with)))?|you\s+(?:have\s+)?(?:paid|sent)|sent|withdrawn|spent|deducted|paid(?!\s+you))\W*(?:(?:of|for|by|with)\W*)?$/i;

export function toPlainText(html) {
  return String(html || "")
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ")
    .replace(/&#(?:8377|x20b9);/gi, "₹").replace(/&nbsp;|&#160;|&zwnj;|&#8204;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();
}

export function readCredit(text) {
  const t = String(text || "").replace(/[\u200b-\u200f\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 20_000) return null;
  const found = new Set();
  for (const m of t.matchAll(AMOUNT)) {
    const before = t.slice(Math.max(0, m.index - 110), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 60);
    if (NOT_A_PAYMENT.test(before)) continue;
    if (DEBIT_AFTER.test(after) || (DEBIT_BEFORE.test(before) && !/\b(?:paid|sent)\s+you\W*$/i.test(before))) return null;
    const sure = CREDIT_AFTER.test(after) || CREDIT_BEFORE.test(before);
    if (!sure && !(SOFT_BEFORE.test(before) && CREDIT_TEXT.test(t))) continue;
    const paise = Math.round(Number(m[1].replace(/,/g, "")) * 100);
    if (paise > 0 && paise <= 1_000_000_00) found.add(paise);
  }
  // Two different amounts in one message: unclear, so a person has to look at it.
  if (found.size !== 1) return null;
  const head = t.slice(0, 600);
  if (FAILED.test(head)) return null;
  return { amount: [...found][0], utr: readUtr(t), payer: readPayer(t) };
}

export function readUtr(t) {
  const named = t.match(/(?:\bUTR|\bRRN|\bUPI\s*(?:ref(?:erence)?|txn|transaction|id)?|\bref(?:erence)?|\btxn|\btransaction)\s*(?:no|num(?:ber)?|id|ref(?:erence)?)?\.?\s*(?:no|number|id)?\.?\s*(?:is|:|-|#|\/)?\s*:?\s*([0-9]{12})(?![0-9])/i);
  if (named) return named[1];
  const slash = t.match(/\bUPI\/(?:[A-Z]+\/)?([0-9]{12})(?![0-9])/i);
  return slash ? slash[1] : "";
}
export function readPayer(t) {
  const vpa = t.match(/(?:from|by|vpa)\s+(?:(?:vpa|a\/c\s+linked\s+to\s+vpa|upi\s+id)\s*:?\s*)?([a-z0-9][a-z0-9._-]{1,60}@[a-z][a-z0-9]{1,30})(?![a-z0-9.@-])/i);
  if (vpa) return vpa[1].toLowerCase();
  const from = t.match(/\bfrom\s+([A-Z][^.,;:|()₹*#/0-9]{1,60})/)?.[1].split(/\s+(?:on|at|in|to|via|for|has|is|upi|utr|ref\w*|rrn|sent|paid|credited|transaction)\b/i)[0].trim();
  if (from && /^[A-Za-z][A-Za-z ']{1,40}$/.test(from)) return from;
  return (t.match(/(?:^|[.:]\s)([A-Z][A-Za-z ']{1,40}?)\s+(?:paid|sent)\s+you\b/)?.[1] || "").trim();
}
