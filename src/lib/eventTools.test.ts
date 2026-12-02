import { describe, expect, it, vi } from "vitest";
import { createEmptyEvent, DEFAULT_SIMPLE_RECURRENCE } from "../types";
import { applyEventTemplate, createEventTemplate, groupUpcomingEvents, loadEventTemplates, readEventTemplates, saveEventTemplate, searchEvents } from "./eventTools";

const date = "2026-12-05";
const now = "2026-12-02T00:00:00Z";
const event = (id: string, day = date) => createEmptyEvent(id, day, now);

describe("予定の検索", () => {
  it("予定名・場所・メモから全角と半角、大文字と小文字の違いを吸収して検索する", () => {
    const events = [
      { ...event("title"), title: "ＡＢＣの定例" },
      { ...event("location"), location: "ABC会議室" },
      { ...event("notes"), notes: "議題は abc 案" },
      { ...event("other"), title: "読書" },
    ];
    expect(searchEvents(events, " abc ").map((result) => result.id)).toEqual(["title", "location", "notes"]);
    expect(searchEvents(events, "　")).toEqual([]);
  });

  it("空白区切りの語が複数の項目に分かれていても検索する", () => {
    const events = [
      { ...event("both"), title: "定例", location: "会議室" },
      { ...event("one"), title: "定例", location: "オンライン" },
    ];
    expect(searchEvents(events, "定例 会議室").map((result) => result.id)).toEqual(["both"]);
  });
});

describe("これから7日間", () => {
  it("今日まで続いている予定を今日にまとめ、期間内に一度だけ表示する", () => {
    const events = [
      { ...event("ongoing", "2026-12-03"), endDate: "2026-12-07" },
      event("today"),
      event("tomorrow", "2026-12-06"),
      event("later", "2026-12-13"),
    ];
    expect(groupUpcomingEvents(events, new Date(2026, 11, 5)).map(
      (group) => [group.date, group.events.map((item) => item.id)],
    )).toEqual([
      ["2026-12-05", ["ongoing", "today"]],
      ["2026-12-06", ["tomorrow"]],
    ]);
  });
});

describe("予定のひな型", () => {
  it("既存の予定を同じ端末に2回保存しても1件だけを保持する", () => {
    const rows = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => rows.get(key) ?? null, setItem: (key: string, value: string) => rows.set(key, value) });
    try {
      const source = { ...event("saved"), title: "制作定例" };
      saveEventTemplate(source);
      saveEventTemplate(source);
      expect(loadEventTemplates().map(({ content }) => content.title)).toEqual(["制作定例"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("作成先の日付で日数・時刻・色・通知を復元し、元予定とGoogleの紐づけを引き継がない", () => {
    const source = {
      ...event("source"),
      title: "  定例  ",
      endDate: "2026-12-07",
      recurrence: DEFAULT_SIMPLE_RECURRENCE,
      annual: true,
      location: "  会議室  ",
      notes: " 議題を持参 ",
      reminders: { useGoogleDefault: false, popupMinutes: [15], emailMinutes: [] },
      style: { color: "#83a9c2" },
      origin: { kind: "google" as const, accountId: "remote" },
      syncTargets: ["remote"],
    };
    const target = createEmptyEvent("new", "2027-01-31", now, ["default"]);
    const template = createEventTemplate("template", source);
    const applied = applyEventTemplate(target, template);
    expect(applied).toMatchObject({
      id: "new", title: "定例", date: "2027-01-31", endDate: "2027-02-02", startTime: "09:00", endTime: "10:00",
      location: "会議室", notes: "議題を持参", style: { color: "#83a9c2" }, reminders: { popupMinutes: [15] },
      annual: false, recurrence: null, recurrenceException: null,
      origin: { kind: "local" }, googleLinks: [], syncTargets: ["default"],
    });
    applied.reminders.popupMinutes.push(30);
    expect(template.content.reminders.popupMinutes).toEqual([15]);
  });

  it("保存内容を読み戻せる。未対応形式を空リストとして上書き可能にしない", () => {
    const template = createEventTemplate("t", { ...event("e"), title: "定例" });
    expect(readEventTemplates(JSON.stringify({ version: 1, templates: [template] }))).toEqual([template]);
    expect(readEventTemplates(null)).toEqual([]);
    expect(() => readEventTemplates('{"version":2,"templates":[]}')).toThrow();
    expect(() => readEventTemplates('{"version":1,"templates":[{"id":"bad","content":{"title":"bad"}}]}')).toThrow();
  });
});
