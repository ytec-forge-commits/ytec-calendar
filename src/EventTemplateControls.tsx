import { translate as t } from "./lib/localization";
import { useState } from "react";
import { isValidEventRange } from "./lib/calendar";
import { applyEventTemplate, loadEventTemplates, removeEventTemplate, saveEventTemplate, type EventTemplate } from "./lib/eventTools";
import type { CalendarEvent } from "./types";

function loadTemplates() {
  try {
    return { templates: loadEventTemplates(), error: "" };
  } catch {
    return { templates: [], error: t("この端末のひな型を読み込めませんでした。保存済みの内容は保持しています。") };
  }
}

interface EventTemplateControlsProps {
  draft: CalendarEvent;
  isNew: boolean;
  onApply: (draft: CalendarEvent) => void;
}

export function EventTemplateControls({ draft, isNew, onApply }: EventTemplateControlsProps) {
  const [{ templates, error: loadError }, setCollection] = useState(loadTemplates);
  const [selectedId, setSelectedId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const selected = templates.find((template) => template.id === selectedId);

  const updateTemplates = (update: () => EventTemplate[], success: string): boolean => {
    setError("");
    setMessage("");
    try {
      setCollection({ templates: update(), error: "" });
      setMessage(success);
      return true;
    } catch {
      setError(t("ひな型を保存できませんでした。予定の入力内容は保持しています。"));
      return false;
    }
  };

  const saveTemplate = () => {
    setMessage("");
    if (!draft.title.trim()) return setError(t("ひな型に保存する予定名を入力してください。"));
    if (!isValidEventRange(draft)) return setError(t("ひな型に保存する予定の日付と時刻を確認してください。"));
    if (updateTemplates(() => saveEventTemplate(draft), t("ひな型をこの端末に保存しました。"))) {
      setSelectedId("");
    }
  };

  return (
    <details className="event-template-controls">
      <summary>{t("予定のひな型")}</summary>
      <div className="template-body">
        {isNew && (
          <div className="template-picker">
            <label className="field">
              <span>{t("ひな型から作成")}</span>
              <select value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setError(""); setMessage(""); }} disabled={!templates.length}>
                <option value="">{templates.length ? t("ひな型を選択") : t("保存されたひな型はありません")}</option>
                {templates.map(({ id, content }) => <option key={id} value={id}>{content.title} · {content.allDay ? t("終日") : content.startTime}{content.location ? ` · ${content.location}` : ""}</option>)}
              </select>
            </label>
            <div className="template-actions">
              <button type="button" className="secondary-button" disabled={!selected} onClick={() => {
                if (!selected) return;
                if (!draft.date) {
                  setError(t("ひな型を使う前に開始日を選択してください。"));
                  return;
                }
                onApply(applyEventTemplate(draft, selected));
                setError("");
                setMessage(t("ひな型を反映しました。日付と内容を確認してから予定を追加してください。"));
              }}>{t("ひな型を使う")}</button>
              <button type="button" className="text-button" disabled={!selected} onClick={() => {
                if (selected && window.confirm(t("ひな型「{0}」をこの端末から削除しますか？", [selected.content.title]))
                  && updateTemplates(() => removeEventTemplate(selected.id), t("ひな型を削除しました。"))) setSelectedId("");
              }}>{t("ひな型を削除")}</button>
            </div>
          </div>
        )}
        <button type="button" className="secondary-button" disabled={Boolean(loadError)} onClick={saveTemplate}>{t("この内容をひな型に保存")}</button>
        <small>{t("ひな型はこの端末に保存されます。日付、繰り返し、元のGoogleカレンダーとの紐づけは引き継ぎません。")}</small>
        {(error || loadError) && <p className="form-error" role="alert">{error || loadError}</p>}
        {message && <p className="template-status" role="status">{message}</p>}
      </div>
    </details>
  );
}
