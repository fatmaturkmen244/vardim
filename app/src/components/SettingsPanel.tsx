import { useEffect, useState } from "react";
import { addContact, checkBackendHealth, getApiConfig, listContacts, setApiConfig, type ApiMode, type TrustedContacts } from "../api/client";
import { getGoogleMapsKey, setGoogleMapsKey } from "../lib/googleMaps";
import { DEFAULT_DURESS_PIN, DEFAULT_NORMAL_PIN, useAppStore } from "../store/useAppStore";
import { TriggerControls } from "./TriggerControls";

/**
 * Kullanıcı Ayarları:
 * - Hesap Makinesi Kamuflajı (isteğe bağlı, varsayılan olarak KAPALI).
 * - Sunucu Bağlantısı & Canlı Mod (APK'yı yeniden derlemeden Backend URL değiştirme + SMS kişisi ekleme).
 */
export function SettingsPanel() {
  const stealthEnabled = useAppStore((s) => s.stealthEnabled);
  const setStealthEnabled = useAppStore((s) => s.setStealthEnabled);
  const unlockPin = useAppStore((s) => s.unlockPin);
  const setUnlockPin = useAppStore((s) => s.setUnlockPin);
  const hideToCalculator = useAppStore((s) => s.hideToCalculator);
  const initApp = useAppStore((s) => s.initApp);

  const [pinInput, setPinInput] = useState(unlockPin);
  const [savedNotice, setSavedNotice] = useState(false);

  const initialApi = getApiConfig();
  const [mode, setMode] = useState<ApiMode>(initialApi.mode);
  const [baseUrl, setBaseUrl] = useState(initialApi.baseUrl);
  const [activeBase, setActiveBase] = useState(initialApi.baseUrl);
  const [connStatus, setConnStatus] = useState<{ ok: boolean; detail: string } | null>(null);
  const [testingConn, setTestingConn] = useState(false);

  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const [contacts, setContacts] = useState<TrustedContacts | null>(null);
  const [savingContact, setSavingContact] = useState(false);

  useEffect(() => {
    let current = true;
    setContacts(null);
    setContactMsg(null);
    if (mode === "http") {
      void listContacts().then((items) => {
        if (current) setContacts(items);
      }).catch(() => {
        if (current) setContactMsg("Güvenilir kişiler yüklenemedi.");
      });
    }
    return () => { current = false; };
  }, [mode, activeBase]);

  const [gmapsInput, setGmapsInput] = useState(() => getGoogleMapsKey());
  const [gmapsMsg, setGmapsMsg] = useState<string | null>(null);

  const handleSaveGmapsKey = () => {
    const saved = setGoogleMapsKey(gmapsInput);
    setGmapsInput(saved);
    setGmapsMsg(saved ? "Google Maps anahtarı kaydedildi. Harita sekmesinde etkin." : "Anahtar temizlendi · Yerel harita aktif.");
  };

  const handleSavePin = () => {
    setUnlockPin(pinInput);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleSaveBackend = async (nextMode: ApiMode) => {
    const cfg = setApiConfig(nextMode, baseUrl);
    setMode(cfg.mode);
    setBaseUrl(cfg.baseUrl);
    setActiveBase(cfg.baseUrl);
    if (cfg.mode === "http") {
      setTestingConn(true);
      const health = await checkBackendHealth(cfg.baseUrl);
      setConnStatus(health);
      setTestingConn(false);
      if (health.ok) {
        await initApp();
      }
    } else {
      setConnStatus({ ok: true, detail: "Çevrimdışı Mock moda geçildi" });
      await initApp();
    }
  };

  const handleTestHealth = async () => {
    setTestingConn(true);
    setConnStatus(await checkBackendHealth(baseUrl));
    setTestingConn(false);
  };

  const handleAddContact = async () => {
    if (savingContact) return;
    setContactMsg(null);
    if (!contactName.trim() || !contactPhone.trim()) {
      setContactMsg("Ad ve telefon (+905...) gerekli.");
      return;
    }
    setSavingContact(true);
    const server = getApiConfig().baseUrl;
    try {
      await addContact(contactName.trim(), contactPhone.trim().replace(/[\s()-]/g, ""));
      if (getApiConfig().mode !== "http" || getApiConfig().baseUrl !== server) return;
      setContactName("");
      setContactPhone("");
      setContactMsg("Güvenilir kişi eklendi.");
      const refreshed = await listContacts();
      if (getApiConfig().mode === "http" && getApiConfig().baseUrl === server) setContacts(refreshed);
    } catch (e) {
      if (getApiConfig().mode === "http" && getApiConfig().baseUrl === server) {
        setContactMsg(e instanceof Error ? e.message : "Güvenilir kişiler güncellenemedi.");
      }
    } finally {
      setSavingContact(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sunucu Bağlantısı & Canlı SMS Modu */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Sunucu Bağlantısı</h2>
            <p className="text-[11px] text-slate-400">
              APK&apos;yı yeniden derlemeden bilgisayardaki backend&apos;e bağlanın.
            </p>
          </div>
          <span
            className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
              mode === "http"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-slate-800 text-slate-300 border-slate-700"
            }`}
          >
            {mode === "http" ? "CANLI (HTTP)" : "MOCK"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleSaveBackend("mock")}
            className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              mode === "mock"
                ? "bg-slate-800 border-slate-500 text-white"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            Mock (Çevrimdışı)
          </button>
          <button
            type="button"
            onClick={() => void handleSaveBackend("http")}
            className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              mode === "http"
                ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            Canlı Backend (HTTP)
          </button>
        </div>

        <div className="space-y-2">
          <label htmlFor="backend-url-input" className="block text-xs font-semibold text-slate-300">
            Backend Adresi
          </label>
          <input
            id="backend-url-input"
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="http://192.168.1.50:8000/api"
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white font-mono"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleSaveBackend("http")}
              disabled={testingConn}
              className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            >
              Kaydet &amp; Bağlan
            </button>
            <button
              type="button"
              onClick={() => void handleTestHealth()}
              disabled={testingConn}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              {testingConn ? "Deneniyor..." : "Test Et"}
            </button>
          </div>
        </div>

        {connStatus && (
          <div
            className={`rounded-xl px-3 py-2 text-xs border ${
              connStatus.ok
                ? "bg-emerald-950/60 border-emerald-700 text-emerald-200"
                : "bg-red-950/60 border-red-800 text-red-200"
            }`}
          >
            {connStatus.detail}
          </div>
        )}

        {mode === "http" && (
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <h2 className="text-sm font-bold text-white">Güvenilir Kişiler</h2>
            {contacts?.items.length ? (
              <ul className="space-y-1 text-xs text-slate-200">
                {contacts.items.map(({ name, phone }, index) => (
                  <li key={`${phone}-${index}`} className="flex justify-between gap-2 rounded-lg bg-slate-950 px-3 py-2">
                    <span>{name}</span><span className="font-mono text-slate-400">{phone}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                aria-label="Güvenilir kişinin adı"
                maxLength={100}
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Ad (ör. Anne)"
                className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
              />
              <input
                type="tel"
                aria-label="Güvenilir kişinin telefon numarası"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+905551112233"
                className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white font-mono"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleAddContact()}
              disabled={savingContact}
              className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
            >
              {savingContact ? "Kaydediliyor…" : "Güvenilir Kişi Ekle"}
            </button>
            {contacts?.subscription_url && (
              <div className="space-y-1 rounded-lg bg-slate-950 p-3 text-xs">
                <p className="text-slate-300">Bildirimleri alabilmeleri için bu abonelik bağlantısını güvenilir kişilerinizle özel olarak paylaşın.</p>
                <input aria-label="ntfy abonelik bağlantısı" className="w-full bg-transparent font-mono text-sky-300"
                  value={contacts.subscription_url} readOnly onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className="text-sky-300 underline"
                  onClick={() => void navigator.clipboard.writeText(contacts.subscription_url!).then(
                    () => setContactMsg("Abonelik bağlantısı kopyalandı."),
                    () => setContactMsg("Kopyalama başarısız. Bağlantıyı seçip kopyalayın."),
                  )}>Bağlantıyı kopyala</button>
              </div>
            )}
            {contactMsg && <div role="status" className="text-[11px] text-sky-300">{contactMsg}</div>}
          </div>
        )}
      </div>

      {/* Harita Motoru: Google Maps API Anahtarı */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Harita Motoru (Google Maps API)</h2>
            <p className="text-[11px] text-slate-400">
              Anahtar girildiğinde ve internet varken Google Maps açılır; yoksa çevrimdışı Yerel Harita (Leaflet)
              otomatik devreye girer.
            </p>
          </div>
          <span
            className={`text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 ${
              gmapsInput
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-slate-800 text-slate-300 border-slate-700"
            }`}
          >
            {gmapsInput ? "GOOGLE MAPS" : "YEREL"}
          </span>
        </div>

        <div className="flex gap-2">
          <input
            type="password"
            value={gmapsInput}
            onChange={(e) => setGmapsInput(e.target.value)}
            placeholder="AIza... (Maps JavaScript API anahtarı)"
            autoComplete="off"
            spellCheck={false}
            className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white font-mono"
          />
          <button
            type="button"
            onClick={handleSaveGmapsKey}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
          >
            Kaydet
          </button>
        </div>

        {gmapsInput && (
          <button
            type="button"
            onClick={() => {
              setGmapsInput("");
              setGoogleMapsKey("");
              setGmapsMsg("Anahtar temizlendi · Yerel harita aktif.");
            }}
            className="text-[11px] text-slate-400 hover:text-red-300 underline cursor-pointer"
          >
            Anahtarı kaldır (Yerel haritaya dön)
          </button>
        )}

        {gmapsMsg && <div className="text-[11px] text-sky-300">{gmapsMsg}</div>}
      </div>

      {/* Hesap Makinesi Kamuflajı Kartı */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-white">Hesap Makinesi Kamuflajı</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Varsayılan olarak uygulama doğrudan <span className="text-slate-200 font-medium">Vardım</span> olarak
              açılır. İsterseniz bu özelliği açarak uygulamanın girişini çalışan bir Hesap Makinesi gibi
              gizleyebilirsiniz.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={stealthEnabled}
            aria-label="Hesap Makinesi Kamuflajını Aç veya Kapat"
            onClick={() => setStealthEnabled(!stealthEnabled)}
            className={`relative shrink-0 w-12 h-7 rounded-full transition cursor-pointer ${
              stealthEnabled ? "bg-amber-500" : "bg-slate-700"
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow transform transition ${
                stealthEnabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div
          className={`rounded-xl px-3 py-2 text-xs border ${
            stealthEnabled
              ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
              : "bg-slate-950 border-slate-800 text-slate-400"
          }`}
        >
          Durum:{" "}
          <span className="font-semibold text-white">
            {stealthEnabled ? "Açık (Uygulama Hesap Makinesi olarak açılır)" : "Kapalı (Uygulama doğrudan Vardım açılır)"}
          </span>
        </div>

        {stealthEnabled && (
          <div className="space-y-3 pt-1 border-t border-slate-800">
            <div className="space-y-1.5">
              <label htmlFor="stealth-pin-input" className="block text-xs font-semibold text-slate-300">
                Gizli Açılış PIN&apos;i (Hesap Makinesinde <span className="font-mono text-amber-300">{unlockPin}=</span>)
              </label>
              <div className="flex gap-2">
                <input
                  id="stealth-pin-input"
                  type="text"
                  inputMode="numeric"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))}
                  placeholder="Örn. 112"
                  className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  onClick={handleSavePin}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                >
                  {savedNotice ? "Kaydedildi" : "PIN Kaydet"}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Alternatif giriş: Hesap Makinesinde <span className="font-mono text-slate-300">=</span> tuşuna 3 saniye
                basılı tutun.
              </p>
            </div>

            <button
              type="button"
              onClick={hideToCalculator}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold shadow cursor-pointer transition"
            >
              Şimdi Hesap Makinesine Gizle
            </button>
          </div>
        )}
      </div>

      {/* Sesli Anahtar Kelime & Güç Tuşu Tetikleyicileri */}
      <TriggerControls />

      {/* Varış & Baskı PIN Bilgisi */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Güvenlik PIN Bilgisi</h3>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
            <div className="text-[10px] text-slate-400">Normal Varış PIN</div>
            <div className="text-sm font-mono font-bold text-emerald-300 mt-0.5">{DEFAULT_NORMAL_PIN}</div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-red-900/60 p-2.5">
            <div className="text-[10px] text-red-300">Baskı (Duress) PIN</div>
            <div className="text-sm font-mono font-bold text-red-400 mt-0.5">{DEFAULT_DURESS_PIN}</div>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Baskı altında onay vermeniz gerekirse Duress PIN&apos;i girin; ekranda normal &quot;Güvendesiniz&quot; mesajı
          görünürken alarm arka planda sessizce yükseltilir.
        </p>
      </div>
    </div>
  );
}
