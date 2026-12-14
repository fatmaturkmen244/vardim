import csv
import importlib.util
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[1]
def load(filename, name):
    spec = importlib.util.spec_from_file_location(name, ROOT / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

qa = load("scripts/qa_readiness.py", "qa_readiness")
pilot = load("scripts/pilot_audit.py", "pilot_audit")

def test_pilot_is_not_verified():
    result = pilot.audit(ROOT / "data/sample/pilot_verification.csv")
    assert result["total"] == result["unverified"] == 10
    assert not result["errors"]
    assert result["approved_for_real_safety_navigation"] is False

def test_missing_evidence_rejected(tmp_path):
    file = tmp_path / "pilot.csv"
    pilot.init(file)
    with file.open(newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    rows[0]["status"] = "VERIFIED"
    with file.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=pilot.FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    assert pilot.audit(file)["errors"]
    with pytest.raises(FileExistsError):
        pilot.init(file)

def test_qa_initially_blocked():
    result = qa.evaluate(qa.template())
    assert result["ready"] is False and result["passed"] == 0

def test_qa_cannot_pass_without_evidence():
    data = qa.template()
    data["checks"][1]["status"] = "PASS"
    assert qa.evaluate(data)["errors"]

def test_qa_requires_all_critical_and_manual_gates():
    data = qa.template()
    for check in data["checks"]:
        if check["id"] in qa.CRITICAL:
            check.update(status="PASS", **{field: "sandbox evidence" for field in qa.FIELDS})
    for gate in qa.GATES:
        data["manual_gates"][gate] = True
    assert qa.evaluate(data)["ready"]
    data["checks"][2]["status"] = "BLOCKED"
    assert qa.evaluate(data)["ready"] is False

def test_qa_malformed_logs_rejected():
    data = qa.template()
    data["checks"] = []
    assert qa.evaluate(data)["errors"]
