import { translate as t } from "./localization";
import type { CalendarEvent, EventContent } from "../types";
import { addDays, daysBetween, isValidEventRange, toDateKey, upcomingEvents } from "./calendar";

const TEMPLATE_KEY = "koyomado-event-templates-v1";

const searchText = (value: string) => value.normalize("NFKC").toLocaleLowerCase("ja");

export function searchEvents(events: CalendarEvent[], query: string): CalendarEvent[] {
  const terms = searchText(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return events.filter((event) => {
    const text = searchText([event.title, event.location, event.notes].join("\n"));
    return terms.every((term) => text.includes(term));
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export function groupUpcomingEvents(events: CalendarEvent[], today: Date) {
  const todayKey = toDateKey(today);
  const days = new Map<string, CalendarEvent[]>();
  for (const event of upcomingEvents(events, today, 7)) {
    const date = event.date < todayKey ? todayKey : event.date;
    const day = days.get(date);
    if (day) day.push(event);
    else days.set(date, [event]);
  }
  return Array.from(days, ([date, events]) => ({ date, events }));
}

type TemplateContent = Omit<EventContent, "annual" | "recurrence">;
export interface EventTemplate {
  id: string;
  content: TemplateContent;
}

export function createEventTemplate(id: string, event: CalendarEvent): EventTemplate {
  return {
    id,
    content: {
      title: event.title.trim(),
      durationDays: daysBetween(event.date, event.endDate),
      allDay: event.allDay,
      startTime: event.startTime,
      endTime: event.endTime,
      location: event.location.trim(),
      notes: event.notes.trim(),
      reminders: structuredClone(event.reminders),
      style: { ...event.style },
    },
  };
}

export function applyEventTemplate(draft: CalendarEvent, { content }: EventTemplate): CalendarEvent {
  return {
    ...draft,
    title: content.title,
    endDate: addDays(draft.date, content.durationDays),
    annual: false,
    recurrence: null,
    allDay: content.allDay,
    startTime: content.startTime,
    endTime: content.endTime,
    location: content.location,
    notes: content.notes,
    reminders: structuredClone(content.reminders),
    style: { color: content.style.color },
  };
}

function isTemplate(value: unknown): value is EventTemplate {
  if (typeof value !== "object" || value === null) return false;
  const { id, content } = value as Partial<EventTemplate>;
  const minutes = (items: unknown): boolean =>
    Array.isArray(items) && items.every((item) => Number.isSafeInteger(item) && item >= 0);
  return typeof id === "string" && id.length > 0 && Boolean(content
    && typeof content.title === "string" && content.title.trim()
    && Number.isSafeInteger(content.durationDays) && content.durationDays >= 0
    && typeof content.allDay === "boolean"
    && typeof content.startTime === "string" && typeof content.endTime === "string"
    && typeof content.location === "string" && typeof content.notes === "string"
    && typeof content.style?.color === "string"
    && typeof content.reminders?.useGoogleDefault === "boolean"
    && minutes(content.reminders.popupMinutes) && minutes(content.reminders.emailMinutes));
}

export function readEventTemplates(stored: string | null): EventTemplate[] {
  if (stored === null) return [];
  const parsed = JSON.parse(stored) as { version: number; templates: unknown[] } | null;
  if (parsed?.version !== 1 || !Array.isArray(parsed.templates) || !parsed.templates.every(isTemplate)) {
    throw new Error(t("予定のひな型を読み込めませんでした。この端末の保存内容は保持しています。"));
  }
  return parsed.templates;
}

export function loadEventTemplates(): EventTemplate[] {
  return readEventTemplates(localStorage.getItem(TEMPLATE_KEY));
}

function writeEventTemplates(templates: EventTemplate[]): EventTemplate[] {
  localStorage.setItem(TEMPLATE_KEY, JSON.stringify({ version: 1, templates }));
  return templates;
}

export function saveEventTemplate(event: CalendarEvent): EventTemplate[] {
  if (!event.title.trim() || !isValidEventRange(event)) {
    throw new Error(t("ひな型に保存する予定名、日付、時刻を確認してください。"));
  }
  const current = loadEventTemplates();
  const template = createEventTemplate(crypto.randomUUID(), event);
  const content = JSON.stringify(template.content);
  if (current.some((item) => JSON.stringify(item.content) === content)) return current;
  return writeEventTemplates([...current, template]);
}

export function removeEventTemplate(id: string): EventTemplate[] {
  return writeEventTemplates(loadEventTemplates().filter((item) => item.id !== id));
}
