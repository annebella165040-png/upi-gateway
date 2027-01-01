"""Small Python client for the UPI gateway. Python 3.8+, no packages.

    upi = Colombus(os.environ["COLOMBUS_KEY"])
    qr = upi.create_qr(499, note="INV-204")        # send the customer to qr["payment_url"]
    if upi.is_paid(qr["order_id"], 499): ...       # deliver once
"""
import hashlib
import hmac
import json
import time
import urllib.error
import urllib.parse
import urllib.request


class ColombusError(Exception):
    def __init__(self, message, code=""):
        super().__init__(message)
        self.code = code


class Colombus:
    def __init__(self, key, base="__BASE__"):
        if not key:
            raise ValueError("API key is empty")
        self._key, self._base = key, base.rstrip("/")

    def _call(self, path, data=None):
        body = json.dumps(data).encode() if data is not None else None
        req = urllib.request.Request(self._base + path, data=body, headers={"X-API-Key": self._key, "Content-Type": "application/json", "User-Agent": "colombus-python/1"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                answer = json.load(r)
        except urllib.error.HTTPError as e:
            try:
                answer = json.load(e)
            except ValueError:
                raise ColombusError(f"HTTP {e.code}") from None
        if answer.get("status") == "error":
            raise ColombusError(answer.get("message", "Error"), answer.get("code", ""))
        return answer

    def create_qr(self, amount, **more):
        """Makes an order. Returns order_id, amount, qr_url, payment_url and more."""
        return self._call("/api/v1/create-qr", {"amount": amount, **more})["data"]

    def verify(self, order_id):
        """The full answer. Look at ["data"]["status"]: PENDING, PAID or EXPIRED."""
        return self._call("/api/v1/verify?" + urllib.parse.urlencode({"order_id": order_id}))

    def is_paid(self, order_id, price):
        """True only for a real (live) payment of the price you expect."""
        r = self.verify(order_id)
        return r["mode"] == "live" and r["data"]["status"] == "PAID" and r["data"]["requested_amount"] == f"{float(price):.2f}"

    @staticmethod
    def webhook(secret, body, headers):
        """body: raw bytes of the request. Returns the event, or None when the signature is wrong or too old."""
        h = {k.lower(): v for k, v in dict(headers).items()}
        stamp = h.get("x-colombus-timestamp", "")
        good = "sha256=" + hmac.new(secret.encode(), stamp.encode() + b"." + body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(good, h.get("x-colombus-signature", "")) or not stamp.isdigit() or abs(time.time() - int(stamp)) > 300:
            return None
        return json.loads(body)
