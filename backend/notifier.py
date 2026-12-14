"""Acil durum bildirimi. Sağlayıcı SMS_PROVIDER ortam değişkeniyle seçilir:
  console : gerçek gönderim yapmaz, mesajı kaydeder (varsayılan, demo/test)
  ntfy    : %100 ücretsiz anlık telefon/web push bildirimi (https://ntfy.sh, NTFY_TOPIC gerekir)
  textbee : Android telefon üzerinden ücretsiz gerçek GSM SMS (TEXTBEE_API_KEY, TEXTBEE_DEVICE_ID)
  twilio  : Twilio SMS (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM)
"""
import os
import re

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


async def _send_ntfy(topic: str, text: str, link: str = "") -> str:
    base = os.getenv("NTFY_BASE_URL", "https://ntfy.sh").rstrip("/")
    headers = {
        "Title": "VARDIM ACIL DURUM",
        "Priority": "urgent",
        "Tags": "rotating_light",
        "User-Agent": "vardim-api/0.1",
    }
    if link:
        headers["Click"] = link
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.post(f"{base}/{topic}", content=text.encode("utf-8"), headers=headers)
        return "sent" if r.is_success else f"failed:{r.status_code}"
    except httpx.HTTPError as e:
        return f"failed:{type(e).__name__}"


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


async def send_sms(phone: str, text: str, link: str = "") -> dict:
    provider = os.getenv("SMS_PROVIDER", "console").lower()
    if provider == "ntfy":
        topic = os.getenv("NTFY_TOPIC")
        status = await _send_ntfy(topic, text, link) if topic else "failed"
        return {"phone": phone, "status": status, "provider": "ntfy"}
    if provider == "textbee":
        return {"phone": phone, "status": await _send_textbee(phone, text), "provider": "textbee"}
    if provider == "twilio":
        return {"phone": phone, "status": await _send_twilio(phone, text), "provider": "twilio"}
    sent_messages.append({"phone": phone, "text": text})
    return {"phone": phone, "status": "console"}


async def notify_contacts(phones: list[str], text: str, link: str = "") -> list[dict]:
    # ntfy konu tabanlıdır; kişi listesi boş olsa bile NTFY_TOPIC ayarlıysa tek bir push atılır.
    if os.getenv("SMS_PROVIDER", "console").lower() == "ntfy" and not phones:
        return [await send_sms("ntfy", text, link)]
    return [await send_sms(p, text, link) for p in phones]
