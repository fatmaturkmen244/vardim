"""Acil durum bildirimi. Sağlayıcı SMS_PROVIDER ortam değişkeniyle seçilir:
  console : gerçek gönderim yapmaz, mesajı kaydeder (varsayılan, demo/test)
  ntfy    : %100 ücretsiz anlık telefon/web push bildirimi (https://ntfy.sh, NTFY_TOPIC gerekir)
  textbee : Android telefon üzerinden ücretsiz gerçek GSM SMS (TEXTBEE_API_KEY, TEXTBEE_DEVICE_ID)
  twilio  : Twilio SMS (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM)
"""
import os
import re
import time
from email.utils import parsedate_to_datetime
from urllib.parse import quote

import httpx

_TR = str.maketrans("çğıöşüÇĞİÖŞÜ", "cgiosuCGIOSU")
_PHONE = re.compile(r"^\+[1-9]\d{7,14}$")   # E.164


def valid_phone(p: str) -> bool:
    return bool(_PHONE.match(p))


def build_sms(subject: str, link: str, battery: int | None, safe_point: str | None,
              address: str | None, name: str = "Vardim kullanicisi") -> str:
    """Tek SMS'e (GSM-7, 160 karakter) sığması için Türkçe karakterler sadeleştirilir."""
    parts = [f"VARDIM ACIL: {name} - {subject}", f"Konum: {link}",
             f"Pil %{battery}" if battery is not None else None,
             f"Hedef: {safe_point}" if safe_point else None,
             f"Adres: {address}" if address else None]
    return " | ".join(p for p in parts if p).translate(_TR)[:480]   # en fazla 3 parça


sent_messages: list[dict] = []   # console sağlayıcısı için (test/demo)


def ntfy_base_url() -> str:
    return (os.getenv("NTFY_BASE_URL") or "https://ntfy.sh").rstrip("/")


def _retry_after(value: str) -> float:
    try:
        if value.isascii() and value.isdecimal():
            return float(value)
        return max(0, parsedate_to_datetime(value).timestamp() - time.time())
    except (ValueError, TypeError, OverflowError):
        return 0


async def _send_ntfy(topic: str, text: str, link: str = "", *, urgent: bool = True) -> dict:
    headers = {
        "Title": "VARDIM ACIL DURUM" if urgent else "Vardim - Varis onayi",
        "Priority": "urgent" if urgent else "default",
        "Tags": "rotating_light" if urgent else "house",
        "User-Agent": "vardim-api/0.1",
        "Content-Type": "text/plain; charset=utf-8",
    }
    token = os.getenv("NTFY_ACCESS_TOKEN")
    if token:
        if not ntfy_base_url().startswith("https://"):
            return {"status": "failed:insecure_ntfy_url"}
        headers["Authorization"] = f"Bearer {token}"
    if link:
        headers["Click"] = link
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.post(f"{ntfy_base_url()}/{quote(topic, safe='')}", content=text.encode("utf-8"), headers=headers)
    except httpx.TransportError as e:
        return {"status": f"failed:{type(e).__name__}", "retry_after_s": 0}
    except (httpx.HTTPError, httpx.InvalidURL):
        return {"status": "failed:ntfy_config"}
    if r.is_success:
        return {"status": "sent"}
    result = {"status": f"failed:{r.status_code}"}
    if r.status_code == 429 or r.status_code >= 500:
        result["retry_after_s"] = _retry_after(r.headers.get("Retry-After", ""))
    return result


async def _send_textbee(phone: str, text: str) -> str:
    key, dev = os.getenv("TEXTBEE_API_KEY"), os.getenv("TEXTBEE_DEVICE_ID")
    if not (key and dev):
        return "failed"
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.post(f"https://api.textbee.dev/api/v1/gateway/devices/{dev}/send-sms",
                             headers={"x-api-key": key}, json={"recipients": [phone], "message": text})
        return "sent" if r.is_success else "failed"
    except httpx.HTTPError:
        return "failed"


async def _send_twilio(phone: str, text: str) -> str:
    sid, tok, frm = (os.getenv(k) for k in ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"))
    if not (sid and tok and frm):
        return "failed"
    try:
        async with httpx.AsyncClient(timeout=8) as c:
            r = await c.post(f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                             auth=(sid, tok), data={"To": phone, "From": frm, "Body": text})
        return "sent" if r.is_success else "failed"
    except httpx.HTTPError:
        return "failed"


async def send_sms(phone: str, text: str, link: str = "", *, urgent: bool = True) -> dict:
    provider = os.getenv("SMS_PROVIDER", "console").lower()
    if provider == "ntfy":
        topic = os.getenv("NTFY_TOPIC")
        result = await _send_ntfy(topic, text, link, urgent=urgent) if topic else {"status": "failed:no_topic"}
        return {"phone": phone, "provider": "ntfy", **result}
    if provider == "textbee":
        return {"phone": phone, "status": await _send_textbee(phone, text), "provider": "textbee"}
    if provider == "twilio":
        return {"phone": phone, "status": await _send_twilio(phone, text), "provider": "twilio"}
    sent_messages.append({"phone": phone, "text": text})
    return {"phone": phone, "status": "console"}


async def notify_contacts(phones: list[str], text: str, link: str = "", *,
                          urgent: bool = True, topic: str | None = None) -> list[dict]:
    # Aynı konunun tüm aboneleri, kişi sayısından bağımsız olarak tek yayın alır.
    if os.getenv("SMS_PROVIDER", "console").lower() == "ntfy":
        if topic is None:
            return [await send_sms("ntfy", text, link, urgent=urgent)]
        if topic:
            return [{"phone": "ntfy", "provider": "ntfy", **await _send_ntfy(topic, text, link, urgent=urgent)}]
        return []
    return [await send_sms(p, text, link) for p in phones]
