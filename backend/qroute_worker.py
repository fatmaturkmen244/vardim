"""qroute'u AYRI SÜREÇTE çalıştırır (stdin: JSON istek, stdout: JSON sonuç).
Neden: Qiskit Aer yerel (C++) kod çalıştırır; bazı ortamlarda erişim ihlaliyle süreci çökertebilir.
Ayrı süreç sayesinde çökme/zaman aşımı API sunucusunu düşürmez, köprü yedeğe geçer."""
import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import routing_bridge as rb  # noqa: E402


def main() -> None:
    req = json.loads(sys.stdin.read())
    when = datetime.fromisoformat(req["when"])
    try:
        res = rb._qroute_optimize(req["loc"], req["rules"], req["extra_ids"], req["prefs"], when)
        out = {"status": "ok", "result": rb._plain(res)} if res is not None else {"status": "unavailable"}
    except ValueError as e:
        out = {"status": "no_target", "message": str(e)}
    sys.stdout.write("\n@@RESULT@@" + json.dumps(out))


if __name__ == "__main__":
    main()
