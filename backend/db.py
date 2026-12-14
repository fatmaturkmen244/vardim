"""SQLite kalıcı depolama katmanı (stdlib sqlite3).
Kara liste öğeleri şifreli BLOB olarak saklanır; PIN'ler yalnızca scrypt hash'idir."""
import json
import os
import sqlite3

import security
from datetime import datetime
from pathlib import Path
from typing import Optional

DEFAULT_DB = Path(__file__).resolve().parent / "vardim.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    pin TEXT,
    duress_pin TEXT
);
CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS blacklists (
    uid TEXT NOT NULL,
    bid TEXT NOT NULL,
    blob BLOB NOT NULL,
    PRIMARY KEY (uid, bid)
);
CREATE TABLE IF NOT EXISTS events (
    eid TEXT PRIMARY KEY,
    uid TEXT NOT NULL,
    status TEXT NOT NULL,
    token TEXT NOT NULL,
    token_exp REAL NOT NULL,
    loc_json TEXT,
    address_text TEXT,
    battery INTEGER,
    target_id TEXT,
    target_name TEXT,
    expected_by TEXT NOT NULL,
    escalated INTEGER NOT NULL DEFAULT 0,
    live_url TEXT NOT NULL,
    bad_pins INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS idempotency (
    uid TEXT NOT NULL,
    ikey TEXT NOT NULL,
    resp_json TEXT NOT NULL,
    PRIMARY KEY (uid, ikey)
);
CREATE TABLE IF NOT EXISTS route_targets (
    req_id TEXT PRIMARY KEY,
    target_name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sent_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL
);
"""


class Store:
    def __init__(self, path: Optional[str] = None):
        self.path = path or os.getenv("VARDIM_DB_PATH") or str(DEFAULT_DB)
        self._conn: Optional[sqlite3.Connection] = None
        self.init()

    def conn(self) -> sqlite3.Connection:
        if self._conn is None:
            self._conn = sqlite3.connect(self.path, check_same_thread=False)
            self._conn.row_factory = sqlite3.Row
        return self._conn

    def init(self) -> None:
        c = self.conn()
        c.executescript(SCHEMA)
        c.commit()

    def reopen(self, path: str) -> None:
        if self._conn is not None:
            self._conn.close()
            self._conn = None
        self.path = path
        self.init()

    def clear_all(self) -> None:
        c = self.conn()
        for tbl in ("users", "contacts", "blacklists", "events", "idempotency", "route_targets", "sent_log"):
            c.execute(f"DELETE FROM {tbl}")
        c.commit()

    def has_active_emergency(self, uid: str) -> bool:
        """Prevent accidental deletion while live tracking or escalation is ongoing."""
        row = self.conn().execute(
            "SELECT 1 FROM events WHERE uid = ? AND status IN "
            "('active', 'escalated_duress', 'escalated_bad_pin') LIMIT 1", (uid,)
        ).fetchone()
        return row is not None

    def delete_user_data(self, uid: str) -> None:
        """Erase this account's records in one transaction.

        Does not claim to erase external SMS/push deliveries or prior backups.
        Caller must confirm no active emergency first.
        """
        if self.has_active_emergency(uid):
            raise ValueError("Cannot erase while an emergency is active")
        c = self.conn()
        with c:
            c.execute("DELETE FROM sent_log WHERE event_id IN "
                      "(SELECT eid FROM events WHERE uid = ?)", (uid,))
            for table in ("events", "contacts", "blacklists", "idempotency", "users"):
                c.execute(f"DELETE FROM {table} WHERE uid = ?", (uid,))

    def prune_closed_events(self, cutoff: datetime) -> int:
        """Remove closed/cancelled emergency events older than a configured threshold.

        Active/duress escalations are never removed by automatic retention.
        Also removes associated notification metadata and replay cache entries.
        """
        cutoff_iso = cutoff.isoformat(timespec="seconds")
        c = self.conn()
        rows = c.execute(
            "SELECT eid FROM events WHERE status IN ('closed_safe','cancelled') "
            "AND expected_by < ?", (cutoff_iso,)
        ).fetchall()
        event_ids = {r["eid"] for r in rows}
        if not event_ids:
            return 0
        with c:
            for uid, ikey, encrypted in c.execute("SELECT uid, ikey, resp_json FROM idempotency").fetchall():
                try:
                    resp = json.loads(self._decrypt(uid, encrypted))
                except (ValueError, TypeError, json.JSONDecodeError):
                    # Do not delete undecipherable records without a migration review.
                    continue
                if resp.get("event_id") in event_ids:
                    c.execute("DELETE FROM idempotency WHERE uid = ? AND ikey = ?", (uid, ikey))
            for event_id in event_ids:
                c.execute("DELETE FROM sent_log WHERE event_id = ?", (event_id,))
                c.execute("DELETE FROM events WHERE eid = ?", (event_id,))
        return len(event_ids)

    # --- users & contacts ---
    @staticmethod
    def _encrypt(uid: str, value: str | None) -> str | None:
        if value is None:
            return None
        return "enc:v1:" + security.user_fernet(uid).encrypt(value.encode("utf-8")).decode("ascii")

    @staticmethod
    def _decrypt(uid: str, value: str | None) -> str | None:
        if value is None:
            return None
        if value.startswith("enc:v1:"):
            return security.user_fernet(uid).decrypt(value[7:].encode("ascii")).decode("utf-8")
        # Legacy demo records must not silently bypass encryption in production.
        if security.IS_PRODUCTION:
            raise ValueError("Legacy plaintext personal data found; migrate it offline first")
        return value

    def ensure_user(self, uid: str, default_phone: Optional[str] = None) -> None:
        c = self.conn()
        cur = c.execute("SELECT 1 FROM users WHERE uid = ?", (uid,))
        if cur.fetchone() is None:
            c.execute("INSERT INTO users (uid, pin, duress_pin) VALUES (?, NULL, NULL)", (uid,))
            if default_phone:
                c.execute("INSERT INTO contacts (uid, name, phone) VALUES (?, ?, ?)", (uid, self._encrypt(uid, "Demo kişi"), self._encrypt(uid, default_phone)))
            c.commit()

    def get_user(self, uid: str) -> dict:
        c = self.conn()
        row = c.execute("SELECT pin, duress_pin FROM users WHERE uid = ?", (uid,)).fetchone()
        contacts = [{"name": self._decrypt(uid, r["name"]), "phone": self._decrypt(uid, r["phone"])} for r in c.execute("SELECT name, phone FROM contacts WHERE uid = ? ORDER BY id", (uid,))]
        return {"pin": row["pin"] if row else None,
                "duress_pin": row["duress_pin"] if row else None,
                "contacts": contacts}

    def add_contact(self, uid: str, name: str, phone: str) -> None:
        c = self.conn()
        c.execute("INSERT INTO contacts (uid, name, phone) VALUES (?, ?, ?)", (uid, self._encrypt(uid, name), self._encrypt(uid, phone)))
        c.commit()

    def set_pins(self, uid: str, pin_hash: str, duress_hash: str) -> None:
        c = self.conn()
        c.execute("UPDATE users SET pin = ?, duress_pin = ? WHERE uid = ?", (pin_hash, duress_hash, uid))
        c.commit()

    # --- blacklists (encrypted BLOBs) ---
    def bl_add(self, uid: str, bid: str, blob: bytes) -> None:
        c = self.conn()
        c.execute("INSERT OR REPLACE INTO blacklists (uid, bid, blob) VALUES (?, ?, ?)", (uid, bid, blob))
        c.commit()

    def bl_list(self, uid: str) -> list[tuple[str, bytes]]:
        c = self.conn()
        return [(r["bid"], bytes(r["blob"])) for r in c.execute("SELECT bid, blob FROM blacklists WHERE uid = ?", (uid,))]

    def bl_delete(self, uid: str, bid: str) -> bool:
        c = self.conn()
        cur = c.execute("DELETE FROM blacklists WHERE uid = ? AND bid = ?", (uid, bid))
        c.commit()
        return cur.rowcount > 0

    # --- route_targets & idempotency ---
    def save_route_target(self, req_id: str, name: str) -> None:
        c = self.conn()
        c.execute("INSERT OR REPLACE INTO route_targets (req_id, target_name) VALUES (?, ?)", (req_id, name))
        c.commit()

    def get_route_target(self, req_id: str) -> Optional[str]:
        row = self.conn().execute("SELECT target_name FROM route_targets WHERE req_id = ?", (req_id,)).fetchone()
        return row["target_name"] if row else None

    def get_idem(self, uid: str, ikey: str) -> Optional[dict]:
        row = self.conn().execute("SELECT resp_json FROM idempotency WHERE uid = ? AND ikey = ?", (uid, ikey)).fetchone()
        return json.loads(self._decrypt(uid, row["resp_json"])) if row else None

    def save_idem(self, uid: str, ikey: str, resp: dict) -> None:
        c = self.conn()
        c.execute("INSERT OR REPLACE INTO idempotency (uid, ikey, resp_json) VALUES (?, ?, ?)",
                  (uid, ikey, self._encrypt(uid, json.dumps(resp))))
        c.commit()

    # --- events ---
    def _row_to_event(self, r: sqlite3.Row) -> dict:
        return {"id": r["eid"], "user": r["uid"], "status": r["status"], "token": self._decrypt(r["uid"], r["token"]),
                "token_exp": r["token_exp"], "loc": json.loads(self._decrypt(r["uid"], r["loc_json"])) if r["loc_json"] else None,
                "address_text": self._decrypt(r["uid"], r["address_text"]), "battery": r["battery"], "target_id": r["target_id"],
                "target_name": r["target_name"], "expected_by": datetime.fromisoformat(r["expected_by"]),
                "escalated": bool(r["escalated"]), "live_url": self._decrypt(r["uid"], r["live_url"]), "bad_pins": r["bad_pins"]}

    def save_event(self, ev: dict) -> None:
        c = self.conn()
        c.execute("""INSERT OR REPLACE INTO events
            (eid, uid, status, token, token_exp, loc_json, address_text, battery,
             target_id, target_name, expected_by, escalated, live_url, bad_pins)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (ev["id"], ev["user"], ev["status"], self._encrypt(ev["user"], ev["token"]), ev["token_exp"],
             self._encrypt(ev["user"], json.dumps(ev["loc"]) if ev["loc"] is not None else None),
             self._encrypt(ev["user"], ev["address_text"]), ev["battery"], ev["target_id"], ev["target_name"],
             ev["expected_by"].isoformat(timespec="seconds"), int(ev["escalated"]),
             self._encrypt(ev["user"], ev["live_url"]), ev["bad_pins"]))
        c.commit()

    def get_event(self, eid: str) -> Optional[dict]:
        row = self.conn().execute("SELECT * FROM events WHERE eid = ?", (eid,)).fetchone()
        return self._row_to_event(row) if row else None

    def active_unescalated_events(self) -> list[dict]:
        rows = self.conn().execute("SELECT * FROM events WHERE status = 'active' AND escalated = 0").fetchall()
        return [self._row_to_event(r) for r in rows]

    # --- sent_log ---
    def add_sent_log(self, event_id: str, subject: str, status: str) -> None:
        c = self.conn()
        c.execute("INSERT INTO sent_log (event_id, subject, status) VALUES (?, ?, ?)", (event_id, subject, status))
        c.commit()

    def list_sent_log(self) -> list[dict]:
        return [dict(r) for r in self.conn().execute("SELECT event_id, subject, status FROM sent_log ORDER BY id")]
