"""Kimlik doğrulama (HS256 JWT), kara liste şifreleme, PIN karşılaştırma. Sadece stdlib + cryptography."""
import base64
import hashlib
import hmac
import json
import os
import time

from cryptography.fernet import Fernet

# Development defaults keep the hackathon demo usable. Production MUST be configured.
# The gate is intentionally at import time so a weak deployment cannot start.
IS_PRODUCTION = os.getenv("VARDIM_ENV", "development").strip().lower() == "production"
_DEV_JWT = "dev-only-secret-change-me"
_DEV_MASTER = "dev-only-master-key"

def _secret(name: str, dev_value: str) -> bytes:
    value = os.getenv(name, dev_value)
    if IS_PRODUCTION and (
        value == dev_value or len(value.encode("utf-8")) < 32
        or len(set(value)) < 12
    ):
        raise RuntimeError(f"{name} must be set to a strong, unique secret in production")
    return value.encode("utf-8")

JWT_SECRET = _secret("VARDIM_JWT_SECRET", _DEV_JWT)
MASTER_KEY = _secret("VARDIM_MASTER_KEY", _DEV_MASTER)

if IS_PRODUCTION and os.getenv("VARDIM_DEV_AUTH", "0") != "0":
    raise RuntimeError("VARDIM_DEV_AUTH must be 0 in production")


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def make_jwt(user_id: str, ttl_s: int = 86400) -> str:
    head = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = _b64(json.dumps({"sub": user_id, "exp": int(time.time()) + ttl_s}).encode())
    sig = _b64(hmac.new(JWT_SECRET, f"{head}.{body}".encode(), hashlib.sha256).digest())
    return f"{head}.{body}.{sig}"


def verify_jwt(token: str) -> str | None:
    try:
        head, body, sig = token.split(".")
        good = _b64(hmac.new(JWT_SECRET, f"{head}.{body}".encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, good):
            return None
        data = json.loads(_unb64(body))
        return data["sub"] if data["exp"] > time.time() else None
    except Exception:
        return None


def user_fernet(user_id: str) -> Fernet:
    """Kullanıcı başına türetilmiş anahtar."""
    key = hashlib.pbkdf2_hmac("sha256", MASTER_KEY, user_id.encode(), 10_000)
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt_for(user_id: str, obj: dict) -> bytes:
    return user_fernet(user_id).encrypt(json.dumps(obj).encode())


def decrypt_for(user_id: str, blob: bytes) -> dict:
    return json.loads(user_fernet(user_id).decrypt(blob))


def hash_pin(client_pin_hash: str) -> str:
    """İstemcinin gönderdiği pin_hash'i sunucuda scrypt ile tekrar hashleyip saklarız."""
    salt = os.urandom(16)
    h = hashlib.scrypt(client_pin_hash.encode(), salt=salt, n=2**14, r=8, p=1)
    return salt.hex() + "$" + h.hex()


def pin_matches(candidate: str | None, stored: str | None) -> bool:
    if not candidate or not stored:
        return False
    salt_hex, h_hex = stored.split("$")
    h = hashlib.scrypt(candidate.encode(), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1)
    return hmac.compare_digest(h.hex(), h_hex)
