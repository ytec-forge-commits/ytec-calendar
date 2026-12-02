import { useState } from "react";
import { displayMessage, setLanguage, translate as t, useLanguage, type Language } from "./lib/localization";
import { isTauriRuntime, setNativeLanguage } from "./lib/store";

export function LanguageSettings() {
  const language = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function changeLanguage(next: Language) {
    setError("");
    setBusy(true);
    try {
      if (isTauriRuntime()) await setNativeLanguage(next);
      if (!setLanguage(next)) setError(t("このPCに表示言語を保存できませんでした。"));
    } catch (reason) {
      setError(displayMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-section">
      <label className="field week-start-field">
        <span>{t("表示言語 / Language")}</span>
        <select value={language} disabled={busy} onChange={(event) => void changeLanguage(event.currentTarget.value === "en" ? "en" : "ja")}>
          <option value="ja" lang="ja">日本語</option>
          <option value="en" lang="en">English</option>
        </select>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
