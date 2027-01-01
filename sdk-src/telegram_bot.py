"""A ready Telegram bot that sells one item by UPI. Python 3.8+, no packages.

Put colombus.py next to this file, set these environment variables, then run: python telegram_bot.py
  BOT_TOKEN      from @BotFather
  COLOMBUS_KEY   API key of your connected app (a test_ key works too, but then nothing is delivered)
  PRICE          for example 99
  ITEM_TEXT      what the customer gets after paying
"""
import json
import os
import threading
import time
import urllib.request

from colombus import Colombus, ColombusError

TOKEN, PRICE, ITEM = os.environ["BOT_TOKEN"], os.environ.get("PRICE", "99"), os.environ["ITEM_TEXT"]
upi = Colombus(os.environ["COLOMBUS_KEY"])
DB = "delivered.json"
lock = threading.Lock()


def tg(method, **data):
    req = urllib.request.Request(f"https://api.telegram.org/bot{TOKEN}/{method}", data=json.dumps(data).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)["result"]


def claim(order_id):
    """True the first time only, so one payment is never delivered twice."""
    with lock:
        done = json.load(open(DB, encoding="utf-8")) if os.path.exists(DB) else []
        if order_id in done:
            return False
        done.append(order_id)
        with open(DB + ".tmp", "w", encoding="utf-8") as f:
            json.dump(done, f)
        os.replace(DB + ".tmp", DB)
        return True


def sell(chat):
    try:
        qr = upi.create_qr(PRICE, note=f"tg {chat}")
    except ColombusError as e:
        print("create-qr:", e)
        tg("sendMessage", chat_id=chat, text="Payments are not available right now. Please try later.")
        return
    tg("sendMessage", chat_id=chat, text=f"Pay exactly ₹{qr['amount']} within 5 minutes.\nOrder {qr['order_id']}", reply_markup={"inline_keyboard": [[{"text": f"Pay ₹{qr['amount']}", "url": qr["payment_url"]}]]})
    end = time.time() + 420
    while time.time() < end:
        time.sleep(3)
        try:
            r = upi.verify(qr["order_id"])
        except Exception as e:  # a short network problem must not lose the sale
            print("verify:", e)
            continue
        status = r["data"]["status"]
        if status == "PAID":
            if r["mode"] != "live":
                tg("sendMessage", chat_id=chat, text="Test payment worked. Nothing is delivered in test mode.")
            elif claim(qr["order_id"]):
                tg("sendMessage", chat_id=chat, text=f"Payment received. Thank you!\n\n{ITEM}")
            return
        if status == "EXPIRED":
            tg("sendMessage", chat_id=chat, text="Time is over. Send /buy to try again. If you already paid, please contact support with your order number.")
            return


def main():
    offset = 0
    print("Bot is running")
    while True:
        try:
            for u in tg("getUpdates", offset=offset, timeout=30):
                offset = u["update_id"] + 1
                m = u.get("message") or {}
                text, chat = m.get("text", ""), m.get("chat", {}).get("id")
                if not chat:
                    continue
                if text.startswith("/buy"):
                    threading.Thread(target=sell, args=(chat,), daemon=True).start()
                elif text.startswith("/start"):
                    tg("sendMessage", chat_id=chat, text=f"Hello! The price is ₹{PRICE}. Send /buy to pay by UPI.")
        except Exception as e:
            print("telegram:", e)
            time.sleep(3)


if __name__ == "__main__":
    main()
