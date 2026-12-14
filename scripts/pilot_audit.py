"""Audit unverified fictional pilot locations. Never certify safety."""
import argparse
import csv
import json
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ["candidate_id", "demo_name", "status", "verified_real_name",
          "verified_address", "verified_type", "source_url", "checked_at",
          "checked_by", "opening_hours_evidence", "notes"]
TYPES = {"petrol", "market", "eczane", "karakol"}

def candidates():
    return json.loads((ROOT / "data/sample/safe_points.json").read_text(encoding="utf-8"))

def init(path):
    if path.exists():
        raise FileExistsError("Existing ledger cannot be overwritten")
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writeheader()
        for point in candidates():
            writer.writerow({"candidate_id": point["id"], "demo_name": point["name"], "status": "UNVERIFIED"})
    return len(candidates())

def audit(path):
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != FIELDS:
            raise ValueError("Ledger columns mismatch")
        rows = list(reader)
    ids = [point["id"] for point in candidates()]
    if sorted(row["candidate_id"] for row in rows) != sorted(ids):
        raise ValueError("Every fictional candidate must occur exactly once")
    errors = []
    for row in rows:
        pid, status = row["candidate_id"], row["status"]
        if status not in ("UNVERIFIED", "REVIEWING", "VERIFIED", "REJECTED"):
            errors.append(f"{pid}: invalid status")
        if status == "VERIFIED":
            for field in FIELDS[3:10]:
                if not row[field].strip():
                    errors.append(f"{pid}: missing {field}")
            if row["verified_type"] not in TYPES:
                errors.append(f"{pid}: invalid API point type")
            if not row["source_url"].startswith("https://"):
                errors.append(f"{pid}: source must be HTTPS")
            try:
                timestamp = datetime.fromisoformat(row["checked_at"])
                if timestamp.utcoffset() is None:
                    raise ValueError("Timezone required")
            except ValueError:
                errors.append(f"{pid}: checked_at needs timezone-aware ISO 8601")
    return {
        "total": len(rows), "unverified": sum(row["status"] == "UNVERIFIED" for row in rows),
        "verified": sum(row["status"] == "VERIFIED" for row in rows),
        "errors": errors, "approved_for_real_safety_navigation": False
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--init", action="store_true")
    parser.add_argument("--ledger", type=Path, default=ROOT / "data/sample/pilot_verification.csv")
    args = parser.parse_args()
    if args.init:
        print(f"Initialized {init(args.ledger)} UNVERIFIED records")
    else:
        result = audit(args.ledger)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        if result["errors"]:
            raise SystemExit(1)

if __name__ == "__main__":
    main()
