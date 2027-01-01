// Plan reminders and the daily summary email. Only sent when SMTP is set, and only to people who left them on.
import { all, get, run, now, readSetting, writeSetting } from "./db.js";
import { mailOn, sendMail } from "./mailer.js";
import { dailyAlert } from "./alerts.js";
import { BASE_URL } from "./config.js";
import { plans, site } from "./site.js";
import { istDay, istDayStart, rupees } from "./util.js";

export async function sendReminders() {
  dailyAlert();
  if (!mailOn()) return;
  const t = now(), hour = new Date(t + 5.5 * 3600_000).getUTCHours();
  for (const u of all("SELECT * FROM users WHERE plan<>'free' AND blocked=0 AND plan_reminded=0 AND plan_until BETWEEN ? AND ?", t, t + 3 * 86400_000)) {
    run("UPDATE users SET plan_reminded=1 WHERE id=?", u.id);
    if (JSON.parse(u.prefs).plan === false) continue;
    await sendMail(u.email, `Your ${plans()[u.plan]?.name} plan ends on ${istDay(u.plan_until)}`, [`Hi ${u.name}, your plan ends soon. Renew now and the days that are left are kept.`, `${BASE_URL}/?v=plan`]).catch((e) => console.error("mail", e.message));
  }
  const day = istDay(t);
  if (hour < 9 || readSetting("summary_day") === day) return;
  writeSetting("summary_day", day);
  const end = istDayStart(t), start = end - 86400_000;
  for (const u of all("SELECT * FROM users WHERE blocked=0 AND prefs LIKE '%\"daily\":true%'")) {
    const r = get("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM orders WHERE user_id=? AND mode='live' AND status='PAID' AND paid_at>=? AND paid_at<?", u.id, start, end);
    if (r.n) await sendMail(u.email, `Yesterday on ${site().name}: ₹${rupees(r.s)}`, [`${r.n} payment${r.n > 1 ? "s" : ""} were confirmed yesterday, total ₹${rupees(r.s)}.`, `${BASE_URL}/?v=dashboard`]).catch((e) => console.error("mail", e.message));
  }
}
