import { translate as t } from "./lib/localization";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatEventPeriod, isRecurringEvent } from "./lib/calendar";
import { searchEvents } from "./lib/eventTools";
import type { CalendarEvent } from "./types";

interface EventSearchProps {
  events: CalendarEvent[];
  upcoming: { events: CalendarEvent[] }[];
  onClose: () => void;
  onSelect: (event: CalendarEvent) => void;
}

export function EventSearch({ events, upcoming, onClose, onSelect }: EventSearchProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchEvents(events, query), [events, query]);
  const nextOccurrences = useMemo(() => {
    const occurrences = new Map<string, CalendarEvent>();
    for (const day of upcoming) {
      for (const event of day.events) {
        if (event.occurrence && !occurrences.has(event.id)) occurrences.set(event.id, event);
      }
    }
    return occurrences;
  }, [upcoming]);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    input.current?.focus();
    return () => node?.close();
  }, []);

  return (
    <dialog
      className="dialog search-dialog"
      ref={dialog}
      aria-labelledby="search-dialog-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          // Chromium may clear a search field before dispatching the dialog's cancel event.
          event.preventDefault();
          onClose();
        }
      }}
    >
      <header className="dialog-header">
        <h2 id="search-dialog-title">{t("予定を検索")}</h2>
        <button type="button" className="close-button" onClick={onClose} aria-label={t("検索を閉じる")}>×</button>
      </header>
      <div className="search-body">
        <label className="field">
          <span>{t("予定名・場所・メモ")}</span>
          <input ref={input} type="search" placeholder={t("キーワードを入力")} value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {query.trim() && <p className="search-status" role="status">{results.length ? t("{0}件の予定", [results.length]) : t("一致する予定はありません")}</p>}
        {results.length > 0 && (
          <ul className="search-results">
            {results.map((event) => {
              const target = nextOccurrences.get(event.id) ?? event;
              return (
                <li key={event.id}>
                  <button type="button" className="search-result" onClick={() => onSelect(target)}>
                    <strong>{event.title}</strong>
                    <span>{target.date.replaceAll("-", "/")} · {formatEventPeriod(target)}{isRecurringEvent(event) && (target.occurrence ? t(" · 繰り返し") : t(" · シリーズ開始"))}</span>
                    {(event.location || event.notes) && <small>{[event.location, event.notes].filter(Boolean).join(" · ")}</small>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </dialog>
  );
}
