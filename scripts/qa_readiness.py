"""Evidence-gated manual QA status for Vardım; not an automatic mobile test."""
import argparse
import json
from pathlib import Path

IDS = [f"QA-{n:02}" for n in range(1, 11)]
CRITICAL = {"QA-02", "QA-03", "QA-04", "QA-06", "QA-07", "QA-09", "QA-10"}
FIELDS = ("build_id", "tester", "device_os", "observed", "evidence_reference")
GATES = ("sandbox_notifications_only", "synthetic_data_labeled", "audio_offline_playback_observed", "pilot_data_verified", "timed_demo_under_240_seconds")

def template():
    return {"schema_version": 1, "demo_only": True, "checks": [
        {"id": id_, "status": "NOT_RUN", **{field: "" for field in FIELDS}} for id_ in IDS
    ], "manual_gates": {name: False for name in GATES}}

def evaluate(log):
    errors, blockers = [], []
    rows = log.get("checks", [])
    if log.get("schema_version") != 1 or log.get("demo_only") is not True:
        errors.append("Invalid schema or unsafe mode")
    if not isinstance(rows, list) or [r.get("id") for r in rows] != IDS:
        errors.append("Expected QA-01..QA-10 in order")
        rows = []
    for row in rows:
        status = row.get("status")
        if status not in ("NOT_RUN", "BLOCKED", "PASS", "FAIL"):
            errors.append(f"{row['id']}: invalid status")
        if status == "PASS":
            missing = [name for name in FIELDS if not isinstance(row.get(name), str) or not row[name].strip()]
            if missing:
                errors.append(f"{row['id']}: PASS requires evidence {', '.join(missing)}")
        if row["id"] in CRITICAL and status != "PASS":
            blockers.append(f"{row['id']}: {status}")
    gates = log.get("manual_gates", {})
    if not isinstance(gates, dict) or set(gates) != set(GATES):
        errors.append("Wrong manual gates")
        gates = {}
    blockers += [f"{name}: not observed" for name in GATES if gates.get(name) is not True]
    if errors:
        blockers.append("Invalid evidence")
    return {"ready": not blockers, "blockers": blockers, "errors": errors,
            "passed": sum(row.get("status") == "PASS" for row in rows)}

def main():
    parser = argparse.ArgumentParser()
    flags = parser.add_mutually_exclusive_group(required=True)
    flags.add_argument("--init", action="store_true")
    flags.add_argument("--check", action="store_true")
    parser.add_argument("--file", type=Path, required=True)
    args = parser.parse_args()
    if args.init:
        if args.file.exists():
            parser.error("Will not overwrite an existing QA log")
        args.file.parent.mkdir(parents=True, exist_ok=True)
        args.file.write_text(json.dumps(template(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(args.file)
    else:
        report = evaluate(json.loads(args.file.read_text(encoding="utf-8")))
        print(json.dumps(report, ensure_ascii=False, indent=2))
        if not report["ready"]:
            raise SystemExit(1)

if __name__ == "__main__":
    main()
