/** ISO 8601, saat dilimi ofsetli: 2026-12-14T23:10:00+03:00 (sözleşme "Zaman" kuralı). */
export function isoLocal(d: Date = new Date()): string {
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(off / 60)}:${pad(off % 60)}`
  );
}

/** ISO dizgesindeki yerel saati (ofsete göre) döndürür; "23:10" → 23. */
export function hourOf(iso: string): number {
  const m = /T(\d{2}):/.exec(iso);
  return m ? Number(m[1]) : new Date(iso).getHours();
}

export function minutesOf(iso: string): number {
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

/** "18:00"-"08:00" gibi gece yarısını aşan aralıkları da destekler. */
export function inActiveHours(range: { from: string; to: string } | null | undefined, minuteOfDay: number): boolean {
  if (!range) return true;
  const toMin = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const from = toMin(range.from);
  const to = toMin(range.to);
  return from <= to ? minuteOfDay >= from && minuteOfDay < to : minuteOfDay >= from || minuteOfDay < to;
}

export function addMinutes(iso: string, min: number): string {
  return isoLocal(new Date(new Date(iso).getTime() + min * 60_000));
}

/** Sıralanabilir, ULID benzeri kimlik: evt_01J..., req_01J... */
export function ulidLike(prefix: string): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let t = Date.now();
  let time = "";
  for (let i = 0; i < 10; i++) {
    time = alphabet[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let rnd = "";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  for (const b of bytes) rnd += alphabet[b % 32];
  return `${prefix}_${time}${rnd}`;
}

export function uuid(): string {
  return crypto.randomUUID?.() ?? ulidLike("idem");
}
