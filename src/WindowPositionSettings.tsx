import { displayMessage, translate as t } from "./lib/localization";
import { useEffect, useState } from "react";
import { getWindowDisplays, placeCalendarWindow, type WindowAnchor, type WindowDisplays } from "./lib/store";

const positions: { anchor: WindowAnchor; label: string }[] = [
  { anchor: "top-left", label: "左上" },
  { anchor: "top-center", label: "上中央" },
  { anchor: "top-right", label: "右上" },
  { anchor: "middle-left", label: "左中央" },
  { anchor: "center", label: "中央" },
  { anchor: "middle-right", label: "右中央" },
  { anchor: "bottom-left", label: "左下" },
  { anchor: "bottom-center", label: "下中央" },
  { anchor: "bottom-right", label: "右下" },
];

export function WindowPositionSettings({ sidebarCollapsed }: { sidebarCollapsed: boolean }) {
  const [options, setOptions] = useState<WindowDisplays | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const displays = options?.displays ?? [];
  const selected = displays.find((display) => display.id === selectedId)
    ?? displays.find((display) => display.current)
    ?? displays.find((display) => display.primary)
    ?? displays[0];

  useEffect(() => {
    let active = true;
    getWindowDisplays().then((next) => {
      if (active) setOptions(next);
    }, (reason: unknown) => {
      if (active) setError(displayMessage(reason));
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (reason) {
      setError(displayMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  function move({ anchor, label }: (typeof positions)[number]) {
    if (!options || !selected) return;
    void run(async () => {
      await placeCalendarWindow(options.layoutId, selected.id, anchor, sidebarCollapsed);
      setOptions({ ...options, displays: displays.map((display) => ({ ...display, current: display.id === selected.id })) });
      setStatus(t("{0}の{1}に移動しました。", [displayMessage(selected.label), t(label)]));
    });
  }

  return (
    <section className="settings-section">
      <div className="settings-heading"><div><h3>{t("ディスプレイ内の配置")}</h3><p>{t("ディスプレイを選び、配置する位置を押します。")}</p></div></div>
      <div className="window-placement-target">
        <label className="field">
          <span>{t("配置先のディスプレイ")}</span>
          <select value={selected?.id ?? ""} disabled={busy || !selected} onChange={(event) => setSelectedId(event.currentTarget.value)}>
            {!selected && <option value="">{busy ? t("確認中…") : t("ディスプレイを取得できません")}</option>}
            {displays.map((display) => (
              <option key={display.id} value={display.id}>
                {t("{0}（{1}×{2}）", [displayMessage(display.label), display.width, display.height])}{display.primary ? t("・メイン") : ""}{display.current ? t("・現在") : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="secondary-button" type="button" disabled={busy} onClick={() => void run(async () => setOptions(await getWindowDisplays()))}>{t("一覧を更新")}</button>
      </div>
      <div className="window-placement-positions" role="group" aria-label={t("画面内の位置")}>
        {positions.map((position) => (
          <button key={position.anchor} className="secondary-button" type="button" disabled={busy || !selected} onClick={() => move(position)}>{t(position.label)}</button>
        ))}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {status && <p className="settings-status" role="status">{status}</p>}
    </section>
  );
}
