/* Checkout popup. Usage: ColombusPay.open({ payment_url, onSuccess, onExpired, onClose })
   The messages are for your screen only. Your server must see PAID from the verify API before you deliver. */
(function () {
  "use strict";
  var here = document.currentScript ? new URL(document.currentScript.src).origin : location.origin, box = null, last = null;
  function close() { if (!box) return; var o = box; box = null; removeEventListener("message", o.onmsg); document.documentElement.style.overflow = o.was; o.el.style.opacity = "0"; setTimeout(function () { o.el.remove(); }, 180); if (last && last.focus) last.focus(); if (o.opt.onClose) o.opt.onClose(); }
  function open(opt) {
    opt = opt || {}; var url; try { url = new URL(opt.payment_url || opt.link, here); } catch (e) { throw new Error("ColombusPay: payment_url is missing"); }
    if (url.origin !== here || !/^\/(pay|l)\//.test(url.pathname)) throw new Error("ColombusPay: use the payment_url from create-qr, or your payment link");
    if (box) close(); url.searchParams.set("embed", "1"); last = document.activeElement;
    var el = document.createElement("div"); el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Payment");
    el.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:rgba(13,24,52,.55);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);opacity:0;transition:opacity .18s ease-out";
    var f = document.createElement("iframe"); f.src = url.href; f.title = "Payment"; f.allow = "clipboard-write"; f.style.cssText = "width:100%;height:100%;border:0;background:transparent;color-scheme:light";
    el.appendChild(f); document.body.appendChild(el); requestAnimationFrame(function () { el.style.opacity = "1"; });
    function onmsg(e) {
      if (!box || e.source !== f.contentWindow || e.origin !== here || !e.data || !e.data.colombus) return;
      var d = { order_id: e.data.order_id, status: e.data.status, amount: e.data.amount };
      if (e.data.colombus === "success" && opt.onSuccess) opt.onSuccess(d); if (e.data.colombus === "expired" && opt.onExpired) opt.onExpired(d); if (e.data.colombus === "close") close();
    }
    box = { el: el, opt: opt, onmsg: onmsg, was: document.documentElement.style.overflow }; document.documentElement.style.overflow = "hidden"; addEventListener("message", onmsg); f.onload = function () { f.focus(); };
  }
  window.ColombusPay = { open: open, close: close };
})();
