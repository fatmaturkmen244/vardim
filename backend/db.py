"""SQLite kalıcı depolama katmanı (stdlib sqlite3).
Kara liste öğeleri şifreli BLOB olarak saklanır; PIN'ler yalnızca scrypt hash'idir."""
import json
import os
import secrets
import sqlite3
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
CREATE TABLE IF NOT EXISTS notification_channels (
    uid TEXT PRIMARY KEY,
    topic TEXT NOT NULL UNIQUE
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
CREATE TABLE IF NOT EXISTS arrival_notifications (
    event_id TEXT NOT NULL REFERENCES events(eid),
    kind TEXT NOT NULL,
    due REAL,
    attempts INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (event_id, kind)
);
CREATE TRIGGER IF NOT EXISTS queue_arrival_notification
AFTER UPDATE OF status ON events
WHEN OLD.status = 'active' AND NEW.status IN
    ('closed_safe', 'cancelled', 'escalated_duress', 'escalated_bad_pin')
BEGIN
    INSERT INTO arrival_notifications (event_id, kind, due)
    VALUES (NEW.eid, NEW.status, unixepoch());
END;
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
        for tbl in ("users", "contacts", "notification_channels", "blacklists", "arrival_notifications", "events",
                    "idempotency", "route_targets", "sent_log"):
            c.execute(f"DELETE FROM {tbl}")
        c.commit()

    # --- users & contacts ---
    def ensure_user(self, uid: str, default_phone: Optional[str] = None) -> None:
        c = self.conn()
        cur = c.execute("SELECT 1 FROM users WHERE uid = ?", (uid,))
        if cur.fetchone() is None:
            added = c.execute("INSERT OR IGNORE INTO users (uid, pin, duress_pin) VALUES (?, NULL, NULL)", (uid,)).rowcount
            if default_phone and added:
                c.execute("INSERT INTO contacts (uid, name, phone) VALUES (?, ?, ?)", (uid, "Demo kişi", default_phone))
            c.commit()

    def get_user(self, uid: str) -> dict:
        c = self.conn()
        row = c.execute("SELECT pin, duress_pin FROM users WHERE uid = ?", (uid,)).fetchone()
        contacts = [dict(r) for r in c.execute("SELECT name, phone FROM contacts WHERE uid = ? ORDER BY id", (uid,))]
        return {"pin": row["pin"] if row else None,
                "duress_pin": row["duress_pin"] if row else None,
                "contacts": contacts}

    def add_contact(self, uid: str, name: str, phone: str) -> bool:
        c = self.conn()
        result = c.execute(
            """INSERT INTO contacts (uid, name, phone)
               SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM contacts WHERE uid=? AND phone=?)""",
            (uid, name, phone, uid, phone),
        ).rowcount
        c.commit()
        return result == 1

    def get_topic(self, uid: str) -> Optional[str]:
        row = self.conn().execute("SELECT topic FROM notification_channels WHERE uid=?", (uid,)).fetchone()
        return row["topic"] if row else None

    def ensure_topic(self, uid: str) -> str:
        c = self.conn()
        c.execute("INSERT OR IGNORE INTO notification_channels (uid, topic) VALUES (?, ?)",
                  (uid, "vardim-" + secrets.token_hex(18)))
        c.commit()
        return self.get_topic(uid)

    def set_pins(self, uid: str, pin_hash: str, duress_hash: str, initialize_only: bool = False) -> None:
        c = self.conn()
        c.execute(
            """UPDATE users SET pin = ?, duress_pin = ?
               WHERE uid = ? AND (NOT ? OR (pin IS NULL AND duress_pin IS NULL))""",
            (pin_hash, duress_hash, uid, initialize_only),
        )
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
        return json.loads(row["resp_json"]) if row else None

    def save_idem(self, uid: str, ikey: str, resp: dict) -> None:
        c = self.conn()
        c.execute("INSERT OR REPLACE INTO idempotency (uid, ikey, resp_json) VALUES (?, ?, ?)",
                  (uid, ikey, json.dumps(resp)))
        c.commit()

    # --- events ---
    @staticmethod
    def _row_to_event(r: sqlite3.Row) -> dict:
        return {"id": r["eid"], "user": r["uid"], "status": r["status"], "token": r["token"],
                "token_exp": r["token_exp"], "loc": json.loads(r["loc_json"]) if r["loc_json"] else None,
                "address_text": r["address_text"], "battery": r["battery"], "target_id": r["target_id"],
                "target_name": r["target_name"], "expected_by": datetime.fromisoformat(r["expected_by"]),
                "escalated": bool(r["escalated"]), "live_url": r["live_url"], "bad_pins": r["bad_pins"]}

    def save_event(self, ev: dict) -> None:
        c = self.conn()
        c.execute("""INSERT OR REPLACE INTO events
            (eid, uid, status, token, token_exp, loc_json, address_text, battery,
             target_id, target_name, expected_by, escalated, live_url, bad_pins)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (ev["id"], ev["user"], ev["status"], ev["token"], ev["token_exp"],
             json.dumps(ev["loc"]) if ev["loc"] is not None else None,
             ev["address_text"], ev["battery"], ev["target_id"], ev["target_name"],
             ev["expected_by"].isoformat(timespec="seconds"), int(ev["escalated"]),
             ev["live_url"], ev["bad_pins"]))
        c.commit()

    def get_event(self, eid: str) -> Optional[dict]:
        row = self.conn().execute("SELECT * FROM events WHERE eid = ?", (eid,)).fetchone()
        return self._row_to_event(row) if row else None

    def record_arrival(self, eid: str, status: str, bad_pins: int, previous_bad_pins: int) -> bool:
        c = self.conn()
        updated = c.execute(
            """UPDATE events SET status = ?, bad_pins = ?
               WHERE eid = ? AND status = 'active' AND bad_pins = ?""",
            (status, bad_pins, eid, previous_bad_pins),
        ).rowcount
        c.commit()
        return updated == 1

    def update_event_location(self, eid: str, loc: dict, battery: Optional[int], now: float) -> bool:
        c = self.conn()
        updated = c.execute(
            """UPDATE events SET loc_json = ?, battery = COALESCE(?, battery)
               WHERE eid = ? AND token_exp > ?
               AND status IN ('active', 'escalated_duress', 'escalated_bad_pin')""",
            (json.dumps(loc), battery, eid, now),
        ).rowcount
        c.commit()
        return updated == 1

    def mark_escalated(self, eid: str) -> bool:
        c = self.conn()
        updated = c.execute(
            "UPDATE events SET escalated = 1 WHERE eid = ? AND status = 'active' AND escalated = 0",
            (eid,),
        ).rowcount
        c.commit()
        return updated == 1

    def claim_arrival_notification(self, now: float) -> Optional[dict]:
        c = self.conn()
        row = c.execute(
            """UPDATE arrival_notifications SET due = ?
               WHERE (event_id, kind) = (
                   SELECT event_id, kind FROM arrival_notifications WHERE due <= ?
                   ORDER BY due, event_id LIMIT 1
               ) RETURNING event_id, kind, attempts""",
            (now + 120, now),
        ).fetchone()
        c.commit()
        return dict(row) if row else None

    def finish_arrival_notification(self, job: dict, retry_at: Optional[float]) -> None:
        c = self.conn()
        c.execute(
            """UPDATE arrival_notifications SET due = ?, attempts = attempts + 1
               WHERE event_id = ? AND kind = ?""",
            (retry_at, job["event_id"], job["kind"]),
        )
        c.commit()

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
