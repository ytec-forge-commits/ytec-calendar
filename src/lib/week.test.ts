import { describe, expect, it } from "vitest";
import { createEmptyEvent, DEFAULT_SIMPLE_RECURRENCE } from "../types";
import { getWeekDays, weekTitle } from "./week";

const date = "2026-12-02";
const event = (id: string, startTime: string, endTime: string) => ({
  ...createEmptyEvent(id, date, "2026-12-02T00:00:00Z"), startTime, endTime,
});

describe("週間表示", () => {
  it("日曜から土曜まで、月をまたいでも同じ週として表示する", () => {
    expect(getWeekDays([], date).map((day) => day.date)).toEqual([
      "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05",
    ]);
  });

  it("月曜始まりでは年をまたぐ週の最終日を日曜にする", () => {
    const days = getWeekDays([], "2027-01-03", "monday");
    expect(days.map((day) => day.date)).toEqual([
      "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03",
    ]);
    expect(weekTitle("2027-01-03", "monday")).toBe("2026年 12/28〜2027年 1/3");
  });

  it("終日は時間軸から分け、繰り返しはカレンダーと同じ日付に展開する", () => {
    const events = [
      { ...event("holiday", "", ""), allDay: true, endDate: "2026-12-03" },
      { ...event("3-days", "08:00", "09:00"), recurrence: { ...DEFAULT_SIMPLE_RECURRENCE, frequency: "daily" as const, interval: 3 } },
    ];
    const days = getWeekDays(events, date);
    expect(days[3].allDay.map((item) => item.id)).toEqual(["holiday"]);
    expect(days[4].allDay.map((item) => item.id)).toEqual(["holiday"]);
    expect(days[3].timed.map((item) => item.event.id)).toEqual(["3-days"]);
    expect(days[5].timed).toEqual([]);
    expect(days[6].timed[0].event.occurrence?.originalDate).toBe("2026-12-05");
  });

  it("日をまたぐ時刻付き予定を日付ごとの区間に分け、午前0時で終わる日は除く", () => {
    const night = { ...event("night", "22:30", "01:15"), endDate: "2026-12-03" };
    const untilMidnight = { ...night, id: "until-midnight", endTime: "00:00" };
    const days = getWeekDays([night, untilMidnight], date);
    expect(days[3].timed.map(({ start, end }) => [start, end])).toEqual([[1350, 1440], [1350, 1440]]);
    expect(days[4].timed.map(({ event: item, start, end }) => [item.id, start, end])).toEqual([["night", 0, 75]]);
  });

  it("重なる予定を横に並べ、独立した予定は列の幅全体を使う", () => {
    const events = [event("first", "09:00", "10:30"), event("overlap", "10:00", "11:00"), event("after", "11:00", "12:00")];
    expect(getWeekDays(events, date)[3].timed.map(
      ({ event: item, lane, lanes }) => [item.id, lane, lanes],
    )).toEqual([["first", 0, 2], ["overlap", 1, 2], ["after", 0, 1]]);
  });

  it("同じ時間の5件を3列と残り2件に振り分ける", () => {
    const events = ["A", "B", "C", "D", "E"].map((id) => ({ ...event(id, "09:00", "10:00"), title: id }));
    const day = getWeekDays(events, date)[3];
    expect(day.timed.map(({ event: item, lane, lanes }) => [item.id, lane, lanes]))
      .toEqual([["A", 0, 3], ["B", 1, 3], ["C", 2, 3]]);
    expect(day.overflow.map(({ start, end, events: hidden }) => [start, end, hidden.map((item) => item.id)]))
      .toEqual([[540, 600, ["D", "E"]]]);
  });

  it("開始が後の予定は空いた列に入り、離れた時間帯の『ほか』は別々に数える", () => {
    const events = [
      event("morning-a", "09:00", "10:00"), event("morning-b", "09:00", "10:30"), event("morning-c", "09:00", "11:30"),
      event("morning-extra", "09:30", "09:45"), event("use-vacant-lane", "10:00", "11:00"),
      event("afternoon-a", "14:00", "15:00"), event("afternoon-b", "14:00", "15:00"), event("afternoon-c", "14:00", "15:00"),
      event("afternoon-extra", "14:30", "14:45"),
    ];
    const day = getWeekDays(events, date)[3];
    expect(day.timed.map(({ event: item }) => item.id)).toContain("use-vacant-lane");
    expect(day.overflow.map(({ events: hidden }) => hidden.map((item) => item.id)))
      .toEqual([["morning-extra"], ["afternoon-extra"]]);
  });

  it("連続する短い予定は『ほか』にまとめず、同じ列に置く", () => {
    const events = [event("a", "09:00", "09:05"), event("b", "09:05", "09:10"),
      event("c", "09:10", "09:15"), event("d", "09:15", "09:20")];
    const day = getWeekDays(events, date)[3];
    expect(day.overflow).toEqual([]);
    expect(day.timed.map(({ lane, lanes }) => [lane, lanes])).toEqual([[0, 1], [0, 1], [0, 1], [0, 1]]);
    expect(day.timed[0].visualEnd).toBe(545);
  });

  it("深夜に下端へ寄せたボタン同士が重なる場合は一つにまとめる", () => {
    const events = [
      ...["a", "b", "c"].map((id) => ({ ...event(id, "22:00", "00:00"), endDate: "2026-12-03" })),
      event("early", "23:29", "23:35"),
      { ...event("last", "23:59", "00:00"), endDate: "2026-12-03" },
    ];
    expect(getWeekDays(events, date)[3].overflow.map(({ events: hidden }) => hidden.map((item) => item.id)))
      .toEqual([["early", "last"]]);
  });
});
