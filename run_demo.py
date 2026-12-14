"""Vardım canlı rota prototipini tek komutla başlatır (Windows / macOS / Linux).

    python run_demo.py            # kurulum + sunucu, tarayıcıda http://127.0.0.1:4173
    python run_demo.py --osm      # önce pilot verisini OpenStreetMap'ten (osmnx) yenile

İlk çalıştırmada .venv oluşturur ve bağımlılıkları kurar (Qiskit dahil, birkaç dakika sürebilir).
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import threading
import time
import venv
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
PY = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def sh(*args, cwd=ROOT):
    print("→", " ".join(map(str, args)))
    subprocess.check_call([str(a) for a in args], cwd=cwd)


def env_port(default: int = 4173) -> int:
    """PORT değerini ortamdan ya da kökteki .env dosyasından okur."""
    if os.environ.get("PORT"):
        return int(os.environ["PORT"])
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if line.strip().startswith("PORT=") and line.split("=", 1)[1].strip():
                return int(line.split("=", 1)[1].strip())
    return default


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--osm", action="store_true", help="pilot verisini osmnx ile yeniden indir")
    ap.add_argument("--port", type=int, default=env_port())
    ap.add_argument("--lan", action="store_true", help="telefondan erişim için 0.0.0.0 üzerinde dinle (aynı Wi-Fi)")
    a = ap.parse_args()
    if not PY.exists():
        venv.create(VENV, with_pip=True)
    stamp = VENV / ".deps-ok"
    if not stamp.exists():
        sh(PY, "-m", "pip", "install", "-q", "-r", "backend/requirements.txt")
        stamp.write_text("ok")
    if a.osm:
        sh(PY, "-m", "pip", "install", "-q", "osmnx")
        sh(PY, "scripts/fetch_osm.py", cwd=ROOT / "quantum-routing")
    sh(PY, "scripts/export_web_data.py", cwd=ROOT / "quantum-routing")
    url = f"http://127.0.0.1:{a.port}/"  # Google anahtarı bu adrese kısıtlı
    threading.Thread(target=lambda: (time.sleep(3), webbrowser.open(url)), daemon=True).start()
    print(f"\nVardım hazır: {url}  (durdurmak için Ctrl+C)\n")
    sh(PY, "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0" if a.lan else "127.0.0.1", "--port", a.port, cwd=ROOT / "backend")


if __name__ == "__main__":
    main()
