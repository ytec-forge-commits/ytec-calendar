import { locale, translate as t, useLanguage } from "./lib/localization";
import { useEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from "react";
import { formatEventPeriod, fromDateKey, getHolidayMap, longDateLabel } from "./lib/calendar";
import { getWeekDays, MINUTES_PER_DAY, weekClock, weekEventKey, type WeekOverflow } from "./lib/week";
import type { CalendarEvent, WeekStart } from "./types";

const hours = Array.from({ length: 24 }, (_, hour) => hour);
interface WeekCalendarProps {
  title: string;
  events: CalendarEvent[];
  selectedDate: string;
  weekStart: WeekStart;
  today: string;
  onDay: (date: string, events: CalendarEvent[]) => void;
  onOverflow: (date: string, overflow: WeekOverflow, trigger: HTMLButtonElement) => void;
  onDayMenu: (mouse: MouseEvent, date: string) => void;
  onEvent: (event: CalendarEvent, date: string) => void;
  onEventMenu: (mouse: MouseEvent, event: CalendarEvent) => void;
}

export function WeekCalendar({ title, events, selectedDate, weekStart, today, onDay, onOverflow, onDayMenu, onEvent, onEventMenu }: WeekCalendarProps) {
  const language = useLanguage();
  const weekday = new Intl.DateTimeFormat(locale(), { weekday: "short" });
  const dayLabel = new Intl.DateTimeFormat(locale(), { month: "numeric", day: "numeric" });
  const scroll = useRef<HTMLDivElement>(null);
  const days = useMemo(() => getWeekDays(events, selectedDate, weekStart), [events, selectedDate, weekStart]);
  const firstDate = days[0].date;
  const lastDate = days[6].date;
  const holidays = useMemo(() => getHolidayMap(fromDateKey(firstDate), fromDateKey(lastDate), language), [firstDate, lastDate, language]);
  const dayTracks = days.map((day) => day.overflow.length ? { width: 161, flex: 1.45 } : { width: 79, flex: 1 });
  const dayColumns = dayTracks.map(({ width, flex }) => `minmax(${width}px, ${flex}fr)`).join(" ");
  const minDaysWidth = dayTracks.reduce((sum, { width }) => sum + width, 0);

  useEffect(() => {
    const region = scroll.current;
    const dayStart = region?.querySelector<HTMLElement>('[data-hour="0"]');
    const workStart = region?.querySelector<HTMLElement>('[data-hour="8"]');
    if (region && dayStart && workStart) region.scrollTop = workStart.offsetTop - dayStart.offsetTop;
  }, [firstDate]);

  useEffect(() => {
    const region = scroll.current;
    const column = region?.querySelector<HTMLElement>(".week-day-header[data-selected]");
    const axis = region?.querySelector<HTMLElement>(".week-axis-heading");
    if (!region || !column || !axis) return;
    const left = column.getBoundingClientRect().left - axis.getBoundingClientRect().right;
    const remaining = region.getBoundingClientRect().right - column.getBoundingClientRect().right;
    if (left < 0) region.scrollLeft += left;
    else if (remaining < 0) region.scrollLeft -= remaining;
  }, [dayColumns, selectedDate]);

  return (
    <section className="calendar-panel week-panel" aria-label={t("{0}の週間カレンダー", [title])}>
      <div className="week-scroll" ref={scroll} role="region" aria-label={t("週間の時間割")} tabIndex={0}>
        <div className="week-grid" style={{ "--week-day-columns": dayColumns, "--week-days-min-width": `${minDaysWidth}px` } as CSSProperties}>
          <div className="week-header">
            <div className="week-axis-heading"><span>{t("時刻")}</span><span>{t("終日")}</span></div>
            {days.map((day) => {
              const date = fromDateKey(day.date);
              const holiday = holidays.get(day.date);
              const dayType = holiday || date.getDay() === 0 ? " holiday" : date.getDay() === 6 ? " saturday-day" : "";
              return (
                <div key={day.date} className={`week-day-header${dayType}`} data-selected={day.date === selectedDate || undefined}>
                  <button
                    className="week-day-button"
                    onClick={() => onDay(day.date, day.events)}
                    onContextMenu={(event) => onDayMenu(event, day.date)}
                    aria-current={day.date === today ? "date" : undefined}
                    aria-label={t("{0}の予定", [longDateLabel(date)])}
                    title={holiday || undefined}
                  >
                    <span>{weekday.format(date)}</span><strong>{dayLabel.format(date)}</strong>
                    {holiday && <small>{holiday}</small>}
                  </button>
                  <div className="week-all-day">
                    {day.allDay.slice(0, 2).map((event) => (
                      <button key={weekEventKey(event)} className="week-event week-all-day-event" style={{ "--event-color": event.style.color } as CSSProperties}
                        title={`${event.title} · ${formatEventPeriod(event)}`}
                        onClick={() => onEvent(event, day.date)} onContextMenu={(mouse) => onEventMenu(mouse, event)}>
                        {event.title}
                      </button>
                    ))}
                    {day.allDay.length > 2 && <button className="more-events" onClick={() => onDay(day.date, day.events)}>{t("ほか{0}件", [day.allDay.length - 2])}</button>}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="week-timeline">
            <div className="week-hours" aria-hidden="true">
              {hours.map((hour) => <div key={hour} data-hour={hour}>{weekClock(hour * 60)}</div>)}
            </div>
            {days.map((day) => (
              <div key={day.date} className="week-day-timeline" data-today={day.date === today || undefined} role="group" aria-label={longDateLabel(fromDateKey(day.date))}>
                <div className={day.overflow.length ? "week-day-events week-day-events-condensed" : "week-day-events"}>
                  {day.timed.map(({ event, start, end, visualEnd, lane, lanes }) => {
                    const time = `${weekClock(start)}–${weekClock(end)}`;
                    const style = {
                      "--event-color": event.style.color,
                      top: `${start / MINUTES_PER_DAY * 100}%`,
                      height: `${(visualEnd - start) / MINUTES_PER_DAY * 100}%`,
                      left: `calc(${lane / lanes * 100}% + 1px)`,
                      width: `calc(${100 / lanes}% - 2px)`,
                    } as CSSProperties;
                    return (
                      <button key={weekEventKey(event)} className={`week-event week-timed-event${visualEnd - start <= 30 ? " week-event-short" : ""}`} style={style}
                        onClick={() => onEvent(event, day.date)} onContextMenu={(mouse) => onEventMenu(mouse, event)}
                        aria-label={`${event.title} ${time}`} title={`${event.title} · ${formatEventPeriod(event)}`}>
                        <span>{time}</span><strong>{event.title}</strong>
                      </button>
                    );
                  })}
                </div>
                {day.overflow.map((group) => {
                  const label = t("{0}〜{1} ほか{2}件", [weekClock(group.start), weekClock(group.end), group.events.length]);
                  return (
                    <button key={group.start} className="week-overflow-button"
                      style={{ top: `${group.markerStart / MINUTES_PER_DAY * 100}%` }}
                      aria-label={label} title={label} aria-haspopup="dialog" onClick={(event) => onOverflow(day.date, group, event.currentTarget)}>{t("ほか{0}件", [group.events.length])}</button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
