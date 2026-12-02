import { getLanguage, translate as t } from "./localization";
import type { CalendarEvent, WeekStart } from "../types";
import { addDays, eventsForDate, fromDateKey, weekdayOffset } from "./calendar";

export const MINUTES_PER_DAY = 24 * 60;
const MAX_TIMED_LANES = 3;
const OVERFLOW_BUTTON_MINUTES = 30;

interface TimedEvent {
  event: CalendarEvent;
  start: number;
  end: number;
  visualEnd: number;
  lane: number;
  lanes: number;
}

export interface WeekOverflow {
  start: number;
  end: number;
  markerStart: number;
  events: CalendarEvent[];
}

export function weekClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function weekEventKey(event: CalendarEvent): string {
  return `${event.id}:${event.occurrence?.originalDate ?? event.date}`;
}

export function startOfWeek(date: string, weekStart: WeekStart = "sunday"): string {
  return addDays(date, -weekdayOffset(fromDateKey(date), weekStart));
}

const weekDate = new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric" });

export function weekTitle(date: string, weekStart: WeekStart = "sunday", compact = false): string {
  const start = startOfWeek(date, weekStart);
  const first = fromDateKey(start);
  const last = fromDateKey(addDays(start, 6));
  if (getLanguage() === "en") {
    if (compact) {
      const numericDate = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric" });
      return `${numericDate.format(first)}–${numericDate.format(last)}`;
    }
    const withYear = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" });
    const withoutYear = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
    const formatFirst = first.getFullYear() === last.getFullYear() ? withoutYear : withYear;
    return `${formatFirst.format(first)} – ${withYear.format(last)}`;
  }
  if (compact) return `${weekDate.format(first)}〜${weekDate.format(last)}`;
  const endYear = last.getFullYear() !== first.getFullYear() ? t("{0}年 ", [last.getFullYear()]) : "";
  return t("{0}年 {1}〜{2}{3}", [first.getFullYear(), weekDate.format(first), endYear, weekDate.format(last)]);
}

function timeMinutes(time: string): number {
  const parts = /^(\d{2}):(\d{2})$/.exec(time);
  if (!parts) return NaN;
  const hour = Number(parts[1]);
  const minute = Number(parts[2]);
  if (hour > 24 || minute >= 60 || (hour === 24 && minute > 0)) return NaN;
  return hour * 60 + minute;
}

function layoutTimedEvents(events: CalendarEvent[], date: string): { timed: TimedEvent[]; overflow: WeekOverflow[] } {
  const items = events.flatMap((event): TimedEvent[] => {
    if (event.allDay) return [];
    const start = event.date === date ? timeMinutes(event.startTime) : 0;
    const end = event.endDate === date ? timeMinutes(event.endTime) : MINUTES_PER_DAY;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= MINUTES_PER_DAY || end < start
      || (start === 0 && end === 0 && event.date < date)) return [];
    return [{ event, start, end, visualEnd: Math.min(MINUTES_PER_DAY, Math.max(end, start + 20)), lane: 0, lanes: 1 }];
  }).sort((a, b) => a.start - b.start || b.end - a.end);

  const timed: TimedEvent[] = [];
  const overflow: WeekOverflow[] = [];
  let clusterStart = 0;
  let lanes: TimedEvent[] = [];
  const freeAt = (item: TimedEvent) => Math.max(item.end, item.start + 1);
  const finishCluster = (nextStart: number) => {
    for (const last of lanes) last.visualEnd = Math.min(last.visualEnd, nextStart);
    for (let index = clusterStart; index < timed.length; index++) timed[index].lanes = lanes.length;
  };

  for (const item of items) {
    if (lanes.every((previous) => freeAt(previous) <= item.start)) {
      finishCluster(item.start);
      clusterStart = timed.length;
      lanes = [];
    }
    const freeLane = lanes.findIndex((previous) => freeAt(previous) <= item.start);
    item.lane = freeLane < 0 ? lanes.length : freeLane;
    if (item.lane === MAX_TIMED_LANES) {
      const group = overflow.at(-1);
      const markerStart = Math.min(item.start, MINUTES_PER_DAY - OVERFLOW_BUTTON_MINUTES);
      // Nearby markers share a button so they cannot cover each other on the time axis.
      if (group && (item.start < group.end || markerStart < group.markerStart + OVERFLOW_BUTTON_MINUTES)) {
        group.end = Math.max(group.end, item.end);
        group.events.push(item.event);
      } else {
        overflow.push({ start: item.start, end: item.end, markerStart, events: [item.event] });
      }
      continue;
    }
    const previous = lanes[item.lane];
    if (previous) previous.visualEnd = Math.min(previous.visualEnd, item.start);
    lanes[item.lane] = item;
    timed.push(item);
  }
  finishCluster(MINUTES_PER_DAY);
  return { timed, overflow };
}

export function getWeekDays(events: CalendarEvent[], date: string, weekStart: WeekStart = "sunday") {
  const start = startOfWeek(date, weekStart);
  return Array.from({ length: 7 }, (_, offset) => {
    const date = addDays(start, offset);
    const eventsOnDay = eventsForDate(events, date);
    return { date, events: eventsOnDay, allDay: eventsOnDay.filter((event) => event.allDay), ...layoutTimedEvents(eventsOnDay, date) };
  });
}
