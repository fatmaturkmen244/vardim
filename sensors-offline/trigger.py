"""Tetikleyici: anahtar kelime + 5 sn iptal sayacı + güç tuşu 3x basış.
Zaman, enjekte edilebilir saat (clock) ile yönetilir -> test edilebilir."""
import time
import unicodedata
from typing import Callable, Iterable, Optional

DEFAULT_KEYWORDS = ("imdat", "yardım et", "beni kurtarın", "tehlikedeyim")


def normalize(text: str) -> str:
    text = text.replace("İ", "i").replace("I", "ı").lower()
    text = unicodedata.normalize("NFKD", text)
    return " ".join("".join(c for c in text if not unicodedata.combining(c)).split())


class KeywordDetector:
    """On-device: tarayıcı SpeechRecognition'dan gelen metin üzerinde çalışır (ses gönderilmez)."""

    def __init__(self, keywords: Iterable[str] = DEFAULT_KEYWORDS):
        self.keywords = [normalize(k) for k in keywords]

    def detect(self, transcript: str) -> bool:
        t = normalize(transcript)
        return any(k in t for k in self.keywords)


class Trigger:
    """İdle -> PENDING (5 sn iptal penceresi) -> FIRED | CANCELLED."""

    def __init__(self, on_fire: Callable[[str], None], cancel_window_s: float = 5.0,
                 press_count: int = 3, press_gap_s: float = 1.0,
                 clock: Callable[[], float] = time.monotonic):
        self.on_fire, self.cancel_window_s = on_fire, cancel_window_s
        self.press_count, self.press_gap_s, self.clock = press_count, press_gap_s, clock
        self.state = "IDLE"
        self.reason: Optional[str] = None
        self._deadline = 0.0
        self._presses: list[float] = []

    def start(self, reason: str) -> bool:
        if self.state == "PENDING":
            return False
        self.state, self.reason = "PENDING", reason
        self._deadline = self.clock() + self.cancel_window_s
        return True

    def cancel(self) -> bool:
        if self.state != "PENDING" or self.clock() >= self._deadline:
            return False  # süre dolduysa iptal edilemez
        self.state = "CANCELLED"
        return True

    def tick(self) -> str:
        if self.state == "PENDING" and self.clock() >= self._deadline:
            self.state = "FIRED"
            self.on_fire(self.reason or "unknown")
        return self.state

    def on_keyword(self, transcript: str, detector: Optional[KeywordDetector] = None) -> bool:
        return (detector or KeywordDetector()).detect(transcript) and self.start("keyword")

    def on_power_press(self) -> bool:
        now = self.clock()
        self._presses = [t for t in self._presses if now - t <= self.press_gap_s * (self.press_count - 1)]
        self._presses.append(now)
        if len(self._presses) >= self.press_count:
            self._presses.clear()
            return self.start("power_button")
        return False

    def reset(self) -> None:
        self.state, self.reason, self._presses = "IDLE", None, []
