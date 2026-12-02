import { displayMessage, locale, setLanguage, translate as t, useLanguage } from "./lib/localization";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as ReactDragEvent, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import {
  addDays,
  copyEventContent,
  daysBetween,
  duplicateEventToDate,
  endTimeOneHourAfter,
  eventsForDate,
  fromDateKey,
  formatEventPeriod,
  formatEventTime,
  getHolidayMap,
  getMonthCells,
  getTodayView,
  isRecurringEvent,
  isValidEventRange,
  longDateLabel,
  monthTitle,
  moveEventToDate,
  pasteEventContent,
  recurrenceLabel,
  shiftMonth,
  toDateKey,
} from "./lib/calendar";
import { getAutoStartState, getNativeLanguage, isTauriRuntime, loadAppData, saveAppData, sameDataLocation, setAutoStartState, setCalendarMiniMode, setSidebarWindowMode, setWindowDisplayMode, syncGoogleCalendars } from "./lib/store";
import { saveCustomNotificationSound, showMainWindowForNotification } from "./lib/store";
import {
  BUILT_IN_NOTIFICATION_SOUNDS,
  collectDueNotifications,
  MAX_REMINDER_MINUTES,
  MAX_REMINDERS,
  maxReminderInputAmount,
  playNotificationSound,
  REMINDER_PRESETS,
  reminderInputParts,
  reminderLabel,
  reminderMinutesFromInput,
  scheduleNotificationPlaybackStop,
  togglePopupReminderPreset,
  withEditedPopupReminders,
  type DueNotification,
  type NotificationPlayback,
  type ReminderUnit,
} from "./lib/notifications";
import {
  createEmptyEvent,
  DEFAULT_SIMPLE_RECURRENCE,
  THEMES,
  type AppData,
  type CalendarEvent,
  type EventContent,
  type EventStyle,
  type GoogleAccount,
  type ThemeId,
  type WeekStart,
} from "./types";
import koyomadoLogo from "./assets/koyomado-logo.png";
import { GoogleSettings } from "./GoogleSettings";
import { sameData } from "./lib/dataSafety";
import { StorageSettings } from "./StorageSettings";
import { BackupSettings } from "./BackupSettings";
import { WindowPositionSettings } from "./WindowPositionSettings";
import { LanguageSettings } from "./LanguageSettings";
import { ManualHelp } from "./ManualHelp";
import { runDueBackup } from "./lib/store";
import { createStartupLoader } from "./lib/startupLoader";
import { groupUpcomingEvents, saveEventTemplate } from "./lib/eventTools";
import { startOfWeek, weekClock, weekEventKey, weekTitle } from "./lib/week";
import { WeekCalendar } from "./WeekCalendar";
import { EventSearch } from "./EventSearch";
import { EventTemplateControls } from "./EventTemplateControls";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const WEEK_START_KEY = "koyomado-week-start-v1";
const EVENT_COLORS = ["#78a88f", "#83a9c2", "#b49ac7", "#d2a36f", "#d7867f", "#92a86c"];
const CALENDAR_EVENT_DRAG_TYPE = "application/x-koyomado-event";
const FIRED_NOTIFICATIONS_KEY = "koyomado-fired-notifications-v1";


type CalendarContextMenu =
  | { kind: "event"; event: CalendarEvent; x: number; y: number }
  | { kind: "day"; date: string; x: number; y: number };

interface CalendarDragState {
  eventId: string;
  event: CalendarEvent;
  sourceDate: string;
  targetDate: string | null;
  copy: boolean;
}

type RecurrenceEditScope = "occurrence" | "series";

function styleForEvent(style: EventStyle): CSSProperties {
  return {
    "--event-color": style.color,
  } as CSSProperties;
}

function createDraft(date: string, event?: CalendarEvent, defaultSyncTargets: string[] = []): CalendarEvent {
  if (event) return structuredClone(event);
  const now = new Date().toISOString();
  return createEmptyEvent(crypto.randomUUID(), date, now, defaultSyncTargets);
}

function App() {
  const language = useLanguage();
  useEffect(() => {
    let active = true;
    void getNativeLanguage().then((saved) => {
      if (active && saved) setLanguage(saved);
    }).catch(() => { /* The local preference is available when native settings are inaccessible. */ });
    return () => { active = false; };
  }, []);
  const [today, setToday] = useState(() => new Date());
  const todayKey = toDateKey(today);
  const [data, setData] = useState<AppData | null>(null);
  const [displayMonth, setDisplayMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [calendarView, setCalendarView] = useState<"month" | "week">("month");
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [editing, setEditing] = useState<CalendarEvent | "new" | null>(null);
  const [copiedContent, setCopiedContent] = useState<EventContent | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [weekStart, setWeekStart] = useState<WeekStart>(() => {
    try {
      return localStorage.getItem(WEEK_START_KEY) === "monday" ? "monday" : "sunday";
    } catch {
      return "sunday";
    }
  });
  const [compactActionsOpen, setCompactActionsOpen] = useState(false);
  const topActionsRef = useRef<HTMLDivElement>(null);
  const compactActionsButtonRef = useRef<HTMLButtonElement>(null);
  const [miniMode, setMiniMode] = useState(false);
  const [miniBusy, setMiniBusy] = useState(false);
  const [contextMenu, setContextMenu] = useState<CalendarContextMenu | null>(null);
  const [agenda, setAgenda] = useState<{ date: string; overflow?: { keys: Set<string>; time: string; trigger: HTMLButtonElement } } | null>(null);
  const agendaDate = agenda?.date;
  const [dragState, setDragState] = useState<CalendarDragState | null>(null);
  const [toast, setToast] = useState("");
  const [loadError, setLoadError] = useState("");
  const [startupLoading, setStartupLoading] = useState(true);
  const [startupRetries, setStartupRetries] = useState(3);
  const startupLoaderRef = useRef<ReturnType<typeof createStartupLoader<AppData>> | null>(null);
  const [saveError, setSaveError] = useState("");
  const [storageBusy, setStorageBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [notificationQueue, setNotificationQueue] = useState<DueNotification[]>([]);
  const [uiScalePreview, setUiScalePreview] = useState<number | null>(null);
  const dataRef = useRef<AppData | null>(null);
  const interactionActiveRef = useRef(false);
  const syncBusyRef = useRef(false);
  const saveBusyRef = useRef(false);
  const storageBusyRef = useRef(false);
  const notificationPlaybackRef = useRef<NotificationPlayback | null>(null);

  useEffect(() => {
    const loader = createStartupLoader(loadAppData, {
      onLoading: () => setStartupLoading(true),
      onError: (error, remaining) => { setLoadError(displayMessage(error)); setStartupRetries(remaining); setStartupLoading(false); },
      onSuccess: (loaded) => { setData(loaded); setLoadError(""); setStartupLoading(false); },
    });
    startupLoaderRef.current = loader;
    loader.start();
    return () => { loader.dispose(); if (startupLoaderRef.current === loader) startupLoaderRef.current = null; };
  }, []);

  const startupReady = data !== null;
  useEffect(() => {
    if (!startupReady) return;
    let running = false; let disposed = false;
    const check = async () => {
      if (running || storageBusyRef.current || syncBusyRef.current || saveBusyRef.current) return;
      running = true;
      try { await runDueBackup(); }
      catch { if (!disposed) setToast(t("自動バックアップを完了できませんでした。設定のZIPバックアップ欄で保存先とエラーを確認してください。")); }
      finally { running = false; }
    };
    void check();
    const timer = window.setInterval(() => void check(), 60_000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, [startupReady]);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    interactionActiveRef.current = Boolean(editing || settingsOpen || contextMenu || agendaDate || dragState || searchOpen);
  }, [agendaDate, contextMenu, dragState, editing, searchOpen, settingsOpen]);

  const shortcutsAvailable = Boolean(data && !editing && !settingsOpen && !agendaDate && !notificationQueue.length && !contextMenu && !dragState);
  useEffect(() => {
    if (!shortcutsAvailable) return;
    const openSearch = (event: KeyboardEvent) => {
      if (event.ctrlKey && !event.altKey && !event.shiftKey && !event.isComposing && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", openSearch);
    return () => window.removeEventListener("keydown", openSearch);
  }, [shortcutsAvailable]);

  useEffect(() => {
    let disposed = false;
    let refreshing = false;
    const refresh = async () => {
      if (document.hidden || refreshing || interactionActiveRef.current || syncBusyRef.current || saveBusyRef.current || storageBusyRef.current) return;
      const before = dataRef.current;
      if (!before) return;
      refreshing = true;
      try {
        const latest = await loadAppData();
        // A read already in flight must not replace an edit or a newer save.
        if (disposed || interactionActiveRef.current || syncBusyRef.current || saveBusyRef.current || storageBusyRef.current || dataRef.current !== before) return;
        const locationChanged = !sameDataLocation(before, latest);
        if (locationChanged || !sameData(before, latest)) {
          dataRef.current = latest;
          setData(latest);
          setSaveError("");
          setToast(locationChanged ? t("ほかの画面で変更された予定データの保存先を読み込みました") : t("ほかの画面で変更された予定・設定を読み込みました"));
        }
      } catch {
        // Do not replace the displayed data with defaults on an unreadable file.
        if (!disposed) setSaveError(t("保存データの更新を確認できません。現在の表示と編集中の入力を保持しています。保存先や同期状態を確認してください。"));
      } finally { refreshing = false; }
    };
    const interval = window.setInterval(() => void refresh(), 2000);
    const onRefresh = () => { void refresh(); };
    window.addEventListener("focus", onRefresh);
    window.addEventListener("storage", onRefresh);
    document.addEventListener("visibilitychange", onRefresh);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("storage", onRefresh);
      document.removeEventListener("visibilitychange", onRefresh);
    };
  }, []);

  const runGoogleSync = useCallback(async (announce = false, allowActiveSettings = false) => {
    const current = dataRef.current;
    if (!current?.settings.google.enabled || !current.settings.google.client || !current.settings.google.accounts.some((account) => account.syncEnabled)) {
      if (announce) setToast(t("同期するGoogleアカウントがありません"));
      return false;
    }
    if (syncBusyRef.current || saveBusyRef.current || storageBusyRef.current) {
      if (announce) setToast(t("Googleカレンダーと同期中です"));
      return false;
    }
    if (interactionActiveRef.current && !(allowActiveSettings && settingsOpen)) {
      if (announce) setToast(t("予定の編集を閉じてから同期してください"));
      return false;
    }

    syncBusyRef.current = true;
    setSyncBusy(true);
    try {
      const result = await syncGoogleCalendars();
      dataRef.current = result.data;
      setData(result.data);
      const changed = result.summary.pulled + result.summary.pushed + result.summary.deleted;
      if (result.summary.conflicts > 0) {
        setToast(t("同期しました。{0}件の競合を2件に分けて残しました", [result.summary.conflicts]));
      } else if (result.summary.warnings.length > 0) {
        setToast(t("同期に注意事項があります: {0}", [displayMessage(result.summary.warnings[0])]));
      } else if (announce) {
        setToast(changed > 0 ? t("Googleカレンダーと同期しました（変更 {0}件）", [changed]) : t("Googleカレンダーは最新です"));
      }
      return true;
    } catch (error) {
      setToast(t("Googleカレンダーと同期できませんでした: {0}", [displayMessage(error)]));
      return false;
    } finally {
      syncBusyRef.current = false;
      setSyncBusy(false);
    }
  }, [settingsOpen]);

  useEffect(() => {
    let midnightTimer = 0;
    const refreshToday = () => {
      const current = getTodayView();
      setToday((previous) => toDateKey(previous) === current.dateKey ? previous : current.date);
    };
    const scheduleMidnightRefresh = () => {
      const now = new Date();
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      midnightTimer = window.setTimeout(() => {
        refreshToday();
        scheduleMidnightRefresh();
      }, Math.max(1000, nextDay.getTime() - now.getTime() + 250));
    };
    const refreshWhenVisible = () => {
      if (!document.hidden) refreshToday();
    };

    scheduleMidnightRefresh();
    window.addEventListener("focus", refreshToday);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener("focus", refreshToday);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    document.documentElement.dataset.theme = data.settings.theme;
  }, [data]);

  const uiScalePercent = uiScalePreview ?? data?.settings.uiScalePercent ?? 100;
  useEffect(() => {
    document.documentElement.style.setProperty("--ui-scale", String(uiScalePercent / 100));
  }, [uiScalePercent]);

  const sidebarCollapsed = data?.settings.sidebarCollapsed;
  useEffect(() => {
    if (sidebarCollapsed === undefined || miniMode) return;
    void setSidebarWindowMode(sidebarCollapsed).catch((error: unknown) => {
      setToast(t("ウィンドウ幅を調整できませんでした: {0}", [displayMessage(error)]));
    });
  }, [miniMode, sidebarCollapsed]);

  const windowDisplayMode = data?.settings.windowDisplayMode;
  useEffect(() => {
    if (!windowDisplayMode) return;
    void setWindowDisplayMode(windowDisplayMode).catch((error: unknown) => {
      setToast(t("表示先を変更できませんでした: {0}", [displayMessage(error)]));
    });
  }, [windowDisplayMode]);

  const googleSyncKey = data?.settings.google.enabled && data.settings.google.client
    ? data.settings.google.accounts.filter((account) => account.syncEnabled).map((account) => `${account.id}:${account.calendarId}`).join("|")
    : "";
  useEffect(() => {
    if (!googleSyncKey) return;
    const syncWhenAvailable = () => {
      if (!document.hidden) void runGoogleSync(false);
    };
    const initialTimer = window.setTimeout(syncWhenAvailable, 800);
    const interval = window.setInterval(syncWhenAvailable, 60_000);
    window.addEventListener("focus", syncWhenAvailable);
    document.addEventListener("visibilitychange", syncWhenAvailable);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      window.removeEventListener("focus", syncWhenAvailable);
      document.removeEventListener("visibilitychange", syncWhenAvailable);
    };
  }, [googleSyncKey, runGoogleSync]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!data) return;
    const checkNotifications = () => {
      const now = new Date();
      let fired: Record<string, number> = {};
      try {
        fired = JSON.parse(localStorage.getItem(FIRED_NOTIFICATIONS_KEY) ?? "{}") as Record<string, number>;
      } catch {
        fired = {};
      }
      const keepAfter = now.getTime() - 35 * 24 * 60 * 60_000;
      fired = Object.fromEntries(Object.entries(fired).filter(([, timestamp]) => Number(timestamp) >= keepAfter));
      const due = collectDueNotifications(dataRef.current?.events ?? [], now).filter((notification) => !fired[notification.key]);
      if (!due.length) {
        localStorage.setItem(FIRED_NOTIFICATIONS_KEY, JSON.stringify(fired));
        return;
      }
      due.forEach((notification) => { fired[notification.key] = now.getTime(); });
      localStorage.setItem(FIRED_NOTIFICATIONS_KEY, JSON.stringify(fired));
      setNotificationQueue((current) => {
        const existing = new Set(current.map((notification) => notification.key));
        return [...current, ...due.filter((notification) => !existing.has(notification.key))];
      });
      void showMainWindowForNotification().catch((error: unknown) => {
        setToast(t("通知画面を表示できませんでした: {0}", [displayMessage(error)]));
      });
    };
    checkNotifications();
    const timer = window.setInterval(checkNotifications, 15_000);
    window.addEventListener("focus", checkNotifications);
    document.addEventListener("visibilitychange", checkNotifications);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", checkNotifications);
      document.removeEventListener("visibilitychange", checkNotifications);
    };
  }, [data]);

  const currentNotification = notificationQueue[0] ?? null;
  useEffect(() => {
    notificationPlaybackRef.current?.stop();
    notificationPlaybackRef.current = null;
    if (!currentNotification || !data) return;
    let disposed = false;
    let cancelAutoStop: (() => void) | null = null;
    void playNotificationSound(data.settings.notifications).then((playback) => {
      if (disposed) playback.stop();
      else {
        notificationPlaybackRef.current = playback;
        cancelAutoStop = scheduleNotificationPlaybackStop(playback, () => {
          if (notificationPlaybackRef.current === playback) {
            notificationPlaybackRef.current = null;
          }
        }, data.settings.notifications.soundDurationSeconds * 1_000);
      }
    }).catch((error: unknown) => setToast(t("通知音を再生できませんでした: {0}", [displayMessage(error)])));
    return () => {
      disposed = true;
      cancelAutoStop?.();
      notificationPlaybackRef.current?.stop();
      notificationPlaybackRef.current = null;
    };
  }, [currentNotification, data]);

  const acknowledgeNotification = () => {
    notificationPlaybackRef.current?.stop();
    notificationPlaybackRef.current = null;
    setNotificationQueue((current) => current.slice(1));
  };

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    const closeOnEscape = (keyboardEvent: KeyboardEvent) => {
      if (keyboardEvent.key === "Escape") closeMenu();
    };
    window.addEventListener("click", closeMenu);
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeMenu);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeMenu);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!compactActionsOpen) return;
    const close = () => setCompactActionsOpen(false);
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !topActionsRef.current?.contains(event.target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      compactActionsButtonRef.current?.focus();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
    };
  }, [compactActionsOpen]);

  const persist = useCallback(async (next: AppData, message?: string) => {
    if (syncBusyRef.current || saveBusyRef.current || storageBusyRef.current || !data) {
      setToast(t("Googleカレンダーとの同期完了後にもう一度お試しください"));
      return false;
    }
    saveBusyRef.current = true;
    try {
      const saved = await saveAppData(next, data);
      dataRef.current = saved;
      setData(saved);
      setSaveError("");
      if (message) setToast(message);
      return true;
    } catch (error) {
      const notice = t("保存できませんでした: {0}", [displayMessage(error)]);
      setToast(notice);
      setSaveError(notice);
      return false;
    } finally { saveBusyRef.current = false; }
  }, [data]);

  const monthCells = useMemo(() => getMonthCells(displayMonth, today, weekStart), [displayMonth, today, weekStart]);
  const holidayMap = useMemo(
    () => getHolidayMap(monthCells[0].date, monthCells[monthCells.length - 1].date, language),
    [monthCells, language],
  );
  const todayEvents = useMemo(() => (data ? eventsForDate(data.events, todayKey) : []), [data, todayKey]);
  const upcoming = useMemo(() => (data ? groupUpcomingEvents(data.events, today) : []), [data, today]);
  const upcomingCount = upcoming.reduce((total, day) => total + day.events.length, 0);
  const tomorrowKey = addDays(todayKey, 1);
  const weekly = calendarView === "week";
  const calendarTitle = weekly ? weekTitle(selectedDate, weekStart) : monthTitle(displayMonth);
  const shortCalendarTitle = weekly
    ? startOfWeek(selectedDate, weekStart).slice(5).replace("-", "/")
    : language === "en" ? new Intl.DateTimeFormat("en-US", { month: "short" }).format(displayMonth) : t("{0}月", [displayMonth.getMonth() + 1]);
  const calendarWeekdays = weekStart === "monday" ? [...WEEKDAYS.slice(1), WEEKDAYS[0]] : WEEKDAYS;
  const upcomingDateFormat = new Intl.DateTimeFormat(locale(), { month: "numeric", day: "numeric", weekday: "short" });
  const returnViewLabel = weekly ? t("週間表示") : t("月間表示");

  const changeWeekStart = (next: WeekStart): boolean => {
    try {
      localStorage.setItem(WEEK_START_KEY, next);
      setWeekStart(next);
      return true;
    } catch {
      return false;
    }
  };

  const changeMiniMode = async (enabled: boolean) => {
    if (miniBusy) return false;
    setMiniBusy(true);
    try {
      await setCalendarMiniMode(enabled, sidebarCollapsed ?? false);
      setMiniMode(enabled);
      return true;
    } catch (error) {
      setToast(t("表示を切り替えられませんでした: {0}", [displayMessage(error)]));
      return false;
    } finally {
      setMiniBusy(false);
    }
  };

  const openNewEvent = (date = selectedDate) => {
    if (syncBusyRef.current) {
      setToast(t("Googleカレンダーとの同期完了後に予定を追加できます"));
      return;
    }
    setSelectedDate(date);
    setSaveError("");
    setEditing("new");
  };

  const openEventEditor = (event: CalendarEvent, date = event.date) => {
    if (syncBusyRef.current) {
      setToast(t("Googleカレンダーとの同期完了後に予定を編集できます"));
      return;
    }
    setSelectedDate(date);
    setSaveError("");
    setEditing(event);
  };

  const openSearchResult = async (event: CalendarEvent) => {
    if (syncBusyRef.current) {
      setSearchOpen(false);
      setToast(t("Googleカレンダーとの同期完了後に予定を開けます"));
      return;
    }
    if (miniMode && !await changeMiniMode(false)) {
      setSearchOpen(false);
      return;
    }
    setSearchOpen(false);
    showCalendarDate(event.date);
    openEventEditor(event);
  };

  const saveEvent = async (event: CalendarEvent, scope: RecurrenceEditScope = "series") => {
    if (!data) return;
    const now = new Date().toISOString();
    const occurrence = event.occurrence ?? (event.recurrenceException
      ? { masterId: event.recurrenceException.masterId, originalDate: event.recurrenceException.originalDate }
      : null);
    const master = occurrence ? data.events.find((item) => item.id === occurrence.masterId) : undefined;
    let nextEvents: CalendarEvent[];
    let exists = data.events.some((item) => item.id === event.id);

    if (occurrence && master && scope === "occurrence") {
      const storedException = Boolean(event.recurrenceException && exists);
      const nextEvent: CalendarEvent = {
        ...event,
        id: storedException ? event.id : crypto.randomUUID(),
        annual: false,
        recurrence: null,
        recurrenceException: occurrence,
        occurrence: undefined,
        syncConflict: null,
        origin: master.origin,
        syncTargets: [...master.syncTargets],
        googleLinks: storedException
          ? event.googleLinks
          : master.googleLinks.map((link) => ({
              ...link,
              eventId: "",
              etag: "",
              googleUpdatedAt: "",
              localUpdatedAt: now,
              recurringEventId: link.eventId,
              originalStart: occurrence.originalDate,
            })),
        updatedAt: now,
      };
      nextEvents = storedException
        ? data.events.map((item) => item.id === event.id ? nextEvent : item)
        : [...data.events, nextEvent];
      exists = storedException;
    } else if (occurrence && master) {
      const nextMaster: CalendarEvent = {
        ...master,
        ...event,
        id: master.id,
        date: master.date,
        endDate: addDays(master.date, daysBetween(event.date, event.endDate)),
        recurrenceException: null,
        occurrence: undefined,
        googleLinks: master.googleLinks,
        origin: master.origin,
        syncConflict: null,
        updatedAt: now,
      };
      nextEvents = data.events
        .filter((item) => item.id !== event.id || item.id === master.id)
        .map((item) => {
          if (item.id === master.id) return nextMaster;
          if (item.recurrenceException?.masterId === master.id) {
            return { ...item, syncTargets: [...nextMaster.syncTargets] };
          }
          return item;
        });
      exists = true;
    } else {
      const nextEvent = { ...event, occurrence: undefined, syncConflict: null, updatedAt: now };
      nextEvents = exists
        ? data.events.map((item) => item.id === event.id ? nextEvent : item)
        : [...data.events, nextEvent];
    }

    const next = { ...data, events: nextEvents };
    const saved = await persist(next, exists ? t("予定を更新しました") : t("予定を追加しました"));
    if (!saved) return;
    const sameStart = editing && editing !== "new" && editing.date === event.date;
    const keepDay = weekly && sameStart && event.date <= selectedDate && selectedDate <= event.endDate;
    showCalendarDate(keepDay ? selectedDate : event.date);
    setEditing(null);
    window.setTimeout(() => void runGoogleSync(false), 80);
  };

  const deleteEvent = async (event: CalendarEvent, scope: RecurrenceEditScope = "series") => {
    const deleteRange = event.occurrence || event.recurrenceException
      ? (scope === "occurrence" ? t("この回だけ") : t("シリーズごと"))
      : "";
    if (!data || !window.confirm(deleteRange
      ? t("「{0}」を{1}削除しますか？\n削除した予定はデータ内に保管されます。", [event.title, deleteRange])
      : t("「{0}」を削除しますか？\n削除した予定はデータ内に保管されます。", [event.title]))) return;
    const now = new Date().toISOString();
    const occurrence = event.occurrence ?? (event.recurrenceException
      ? { masterId: event.recurrenceException.masterId, originalDate: event.recurrenceException.originalDate }
      : null);
    const master = occurrence ? data.events.find((item) => item.id === occurrence.masterId) : undefined;
    let events: CalendarEvent[];
    let deletedEvent = event;

    if (occurrence && master && scope === "occurrence") {
      const recurrence = master.recurrence
        ? { ...master.recurrence, excludedDates: [...new Set([...master.recurrence.excludedDates, occurrence.originalDate])] }
        : null;
      events = data.events
        .filter((item) => item.id !== event.id || item.id === master.id)
        .map((item) => item.id === master.id ? { ...item, recurrence } : item);
      deletedEvent = event.recurrenceException
        ? { ...event, occurrence: undefined }
        : {
            ...event,
            id: crypto.randomUUID(),
            annual: false,
            recurrence: null,
            recurrenceException: occurrence,
            occurrence: undefined,
            googleLinks: master.googleLinks.map((link) => ({
              ...link,
              eventId: "",
              recurringEventId: link.eventId,
              originalStart: occurrence.originalDate,
            })),
          };
    } else if (occurrence && master) {
      events = data.events.filter((item) => item.id !== master.id && item.recurrenceException?.masterId !== master.id);
      deletedEvent = master;
    } else {
      events = data.events.filter((item) => item.id !== event.id);
    }

    const next = {
      ...data,
      events,
      deletedEvents: [...data.deletedEvents, { ...deletedEvent, deletedAt: now }],
    };
    const saved = await persist(next, t("予定を削除しました"));
    if (!saved) return;
    setEditing(null);
    window.setTimeout(() => void runGoogleSync(false), 80);
  };

  const copyEvent = (event: CalendarEvent) => {
    setCopiedContent(copyEventContent(event));
    setEditing(null);
    setContextMenu(null);
    setToast(t("「{0}」の内容をコピーしました", [event.title.trim()]));
  };

  const saveTemplateFromMenu = (event: CalendarEvent) => {
    setContextMenu(null);
    try {
      saveEventTemplate(event);
      setToast(t("ひな型をこの端末に保存しました。"));
    } catch {
      setToast(t("ひな型を保存できませんでした。予定データは保持しています。"));
    }
  };

  const pasteCopiedEvent = async (date: string) => {
    if (!copiedContent || !data) return;
    setContextMenu(null);
    const activeAccountIds = new Set(
      data.settings.google.enabled
        ? data.settings.google.accounts.filter((account) => account.syncEnabled).map((account) => account.id)
        : [],
    );
    const defaultSyncTargets = data.settings.google.defaultSyncTargets.filter((accountId) => activeAccountIds.has(accountId));
    await saveEvent(pasteEventContent(createDraft(date, undefined, defaultSyncTargets), copiedContent));
  };

  const goToToday = () => {
    const current = getTodayView();
    setToday(current.date);
    setDisplayMonth(current.displayMonth);
    setSelectedDate(current.dateKey);
    setContextMenu(null);
  };

  const showCalendarDate = (date: string) => {
    const day = fromDateKey(date);
    setSelectedDate(date);
    setDisplayMonth(new Date(day.getFullYear(), day.getMonth(), 1));
  };

  const navigateCalendar = (direction: number) => {
    if (weekly) showCalendarDate(addDays(selectedDate, direction * 7));
    else setDisplayMonth(shiftMonth(displayMonth, direction));
  };

  const changeCalendarView = (view: "month" | "week") => {
    if (view === calendarView) return;
    const visible = toDateKey(displayMonth);
    if (view === "week" && !selectedDate.startsWith(visible.slice(0, 7))) setSelectedDate(visible);
    if (view === "month") showCalendarDate(selectedDate);
    setCalendarView(view);
  };

  const startEventDrag = (dragEvent: ReactDragEvent<HTMLButtonElement>, event: CalendarEvent) => {
    dragEvent.stopPropagation();
    dragEvent.dataTransfer.effectAllowed = "copyMove";
    dragEvent.dataTransfer.setData(CALENDAR_EVENT_DRAG_TYPE, event.id);
    dragEvent.dataTransfer.setData("text/plain", event.id);
    setContextMenu(null);
    setDragState({
      eventId: event.id,
      event: structuredClone(event),
      sourceDate: event.date,
      targetDate: null,
      copy: dragEvent.ctrlKey,
    });
  };

  const updateDragTarget = (dragEvent: ReactDragEvent<HTMLDivElement>, targetDate: string) => {
    if (!dragState) return;
    dragEvent.preventDefault();
    dragEvent.stopPropagation();
    if (targetDate === dragState.sourceDate) {
      dragEvent.dataTransfer.dropEffect = "none";
      if (dragState.targetDate !== null) setDragState((current) => current ? { ...current, targetDate: null } : null);
      return;
    }
    const copy = dragEvent.ctrlKey;
    dragEvent.dataTransfer.dropEffect = copy ? "copy" : "move";
    if (dragState.targetDate !== targetDate || dragState.copy !== copy) {
      setDragState((current) => current ? { ...current, targetDate, copy } : null);
    }
  };

  const leaveDragTarget = (dragEvent: ReactDragEvent<HTMLDivElement>, targetDate: string) => {
    if (!dragState || dragState.targetDate !== targetDate) return;
    const nextTarget = dragEvent.relatedTarget;
    if (nextTarget instanceof Node && dragEvent.currentTarget.contains(nextTarget)) return;
    setDragState((current) => current ? { ...current, targetDate: null } : null);
  };

  const dropEventOnDate = async (dropEvent: ReactDragEvent<HTMLDivElement>, targetDate: string) => {
    dropEvent.preventDefault();
    dropEvent.stopPropagation();
    if (!data) return;
    const eventId = dropEvent.dataTransfer.getData(CALENDAR_EVENT_DRAG_TYPE) || dragState?.eventId;
    const copy = dropEvent.ctrlKey;
    setDragState(null);
    if (!eventId) return;
    const source = dragState?.eventId === eventId
      ? dragState.event
      : data.events.find((event) => event.id === eventId);
    if (!source) {
      setToast(t("移動する予定を確認できませんでした"));
      return;
    }
    if (source.date === targetDate) {
      setToast(t("別の日へドロップしてください"));
      return;
    }

    const now = new Date().toISOString();
    const targetLabel = formatDayMenuDate(targetDate);
    const occurrence = source.occurrence ?? (source.recurrenceException
      ? { masterId: source.recurrenceException.masterId, originalDate: source.recurrenceException.originalDate }
      : null);
    let next: AppData;
    if (copy) {
      const copied = duplicateEventToDate(source, targetDate, crypto.randomUUID(), now);
      next = {
        ...data,
        events: [...data.events, {
          ...copied,
          annual: false,
          recurrence: null,
          recurrenceException: null,
        }],
      };
    } else if (occurrence) {
      const storedException = data.events.find((event) => event.id === source.id && event.recurrenceException);
      if (storedException) {
        next = {
          ...data,
          events: data.events.map((event) => event.id === storedException.id ? moveEventToDate(storedException, targetDate, now) : event),
        };
      } else {
        const master = data.events.find((event) => event.id === occurrence.masterId);
        if (!master) {
          setToast(t("繰り返し予定の元データを確認できませんでした"));
          return;
        }
        const exception: CalendarEvent = {
          ...moveEventToDate(source, targetDate, now),
          id: crypto.randomUUID(),
          annual: false,
          recurrence: null,
          recurrenceException: occurrence,
          occurrence: undefined,
          googleLinks: master.googleLinks.map((link) => ({
            ...link,
            eventId: "",
            etag: "",
            googleUpdatedAt: "",
            localUpdatedAt: now,
            recurringEventId: link.eventId,
            originalStart: occurrence.originalDate,
          })),
          createdAt: now,
          updatedAt: now,
        };
        next = { ...data, events: [...data.events, exception] };
      }
    } else {
      next = { ...data, events: data.events.map((event) => event.id === source.id ? moveEventToDate(event, targetDate, now) : event) };
    }
    const saved = await persist(next, t(copy ? "「{0}」を{1}へコピーしました" : "「{0}」を{1}へ移動しました", [source.title, targetLabel]));
    if (saved) {
      setSelectedDate(targetDate);
      window.setTimeout(() => void runGoogleSync(false), 80);
    }
  };

  const openContextMenu = (
    mouseEvent: ReactMouseEvent,
    target: { kind: "event"; event: CalendarEvent } | { kind: "day"; date: string },
  ) => {
    mouseEvent.preventDefault();
    mouseEvent.stopPropagation();
    const menuWidth = 224;
    const menuHeight = target.kind === "event"
      ? (target.event.occurrence || target.event.recurrenceException ? 235 : 195)
      : 142;
    setContextMenu({
      ...target,
      x: Math.max(8, Math.min(mouseEvent.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(mouseEvent.clientY, window.innerHeight - menuHeight - 8)),
    });
  };

  const selectDate = (date: string, events: CalendarEvent[]) => {
    setSelectedDate(date);
    setContextMenu(null);
    if (events.length > 0) {
      setAgenda({ date });
    } else {
      openNewEvent(date);
    }
  };

  const updateSettings = async (settings: AppData["settings"]) => {
    if (!data) return;
    const connectedAccountIds = new Set(settings.google.accounts.map((account) => account.id));
    const activeAccountIds = new Set(settings.google.accounts.filter((account) => account.syncEnabled).map((account) => account.id));
    const normalizedSettings = {
      ...settings,
      google: {
        ...settings.google,
        defaultSyncTargets: [...new Set(settings.google.defaultSyncTargets.filter((accountId) => activeAccountIds.has(accountId)))],
      },
    };
    const removeDisconnectedLinks = (event: CalendarEvent): CalendarEvent => {
      const origin = event.origin.kind === "google" && !connectedAccountIds.has(event.origin.accountId)
        ? { kind: "local" as const }
        : event.origin;
      return {
        ...event,
        origin,
        syncTargets: event.syncTargets.filter((accountId) => connectedAccountIds.has(accountId)),
        googleLinks: event.googleLinks.filter((link) => connectedAccountIds.has(link.accountId)),
        syncConflict: event.syncConflict && connectedAccountIds.has(event.syncConflict.accountId) ? event.syncConflict : null,
      };
    };
    await persist({
      ...data,
      events: data.events.map(removeDisconnectedLinks),
      deletedEvents: data.deletedEvents.map((event) => ({ ...removeDisconnectedLinks(event), deletedAt: event.deletedAt })),
      settings: normalizedSettings,
    }, t("設定を保存しました"));
  };

  const handleStorageBusy = (busy: boolean) => { storageBusyRef.current = busy; startupLoaderRef.current?.setPaused(busy); setStorageBusy(busy); };
  const handleStorageChanged = (next: AppData) => {
    startupLoaderRef.current?.dispose();
    dataRef.current = next;
    setData(next); setLoadError(""); setSaveError(""); setSettingsOpen(false); setUiScalePreview(null);
    setToast(t("予定データの保存先を切り替えました。元のデータは残しています"));
  };

  if (loadError) {
    return (
      <main className="fatal-state">
        <p className="eyebrow">koyomado</p>
        <h1>{t("カレンダーを開けませんでした")}</h1>
        <p role="alert">{displayMessage(loadError)}</p>
        <LanguageSettings />
        <p>{t("保存先の接続・同期状態と読み書き権限を確認するか、下で別の既存データを選択してください。")}</p>
        <button type="button" className="primary-button" disabled={startupLoading || storageBusy} onClick={() => startupLoaderRef.current?.retry()}>{t("再読み込み")}</button>
        <p role="status">{startupLoading ? t("読み込みを確認しています…") : storageBusy ? t("保存先の操作が終わるまで自動再読み込みを待機しています。") : startupRetries > 0 ? t("10秒後に自動で再読み込みします（残り{0}回）。", [startupRetries]) : t("自動再読み込みを終了しました。接続を確認して再読み込みしてください。")}</p>
        <fieldset className="startup-recovery-options" disabled={startupLoading}>
          <StorageSettings onChanged={handleStorageChanged} onBusyChange={handleStorageBusy} />
          <BackupSettings onChanged={handleStorageChanged} onBusyChange={handleStorageBusy} />
        </fieldset>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="loading-state" aria-live="polite">
        <span className="loading-orb" />
        <p>{t("カレンダーを整えています…")}</p>
      </main>
    );
  }

  return (
    <div className={miniMode ? "app-shell mini-mode" : "app-shell"}>
      <header className="topbar">
        <div className="brand-block">
          <img className="brand-mark" src={koyomadoLogo} alt="" aria-hidden="true" />
          <div>
            <h1>koyomado</h1>
          </div>
        </div>

        {!miniMode && <nav className="month-nav" aria-label={weekly ? t("週の移動") : t("月の移動")}>
          <button className="icon-button" onClick={() => navigateCalendar(-1)} aria-label={weekly ? t("前の週") : t("前の月")}>‹</button>
          <button className="today-button" onClick={goToToday}>{t("今日")}</button>
          <button className="icon-button" onClick={() => navigateCalendar(1)} aria-label={weekly ? t("次の週") : t("次の月")}>›</button>
          <h2 className={weekly ? "week-period" : undefined} aria-label={calendarTitle} title={calendarTitle}>
            <span className="calendar-title-full">{calendarTitle}</span>
            {weekly && <span className="calendar-title-range" aria-hidden="true">{weekTitle(selectedDate, weekStart, true)}</span>}
            <span className="calendar-title-short" aria-hidden="true">{shortCalendarTitle}</span>
          </h2>
          <div className="calendar-view-switch" role="group" aria-label={t("カレンダーの表示")}>
            <button onClick={() => changeCalendarView("month")} aria-pressed={!weekly}>{t("月間")}</button>
            <button onClick={() => changeCalendarView("week")} aria-pressed={weekly}>{t("週間")}</button>
          </div>
        </nav>}

        <div className="top-actions" ref={topActionsRef}>
          <button className="secondary-button search-toggle-button" onClick={() => setSearchOpen(true)} aria-label={t("予定を検索")} aria-keyshortcuts="Control+F" title={t("予定を検索（Ctrl+F）")}>
            <span className="search-icon" aria-hidden="true" />
          </button>
          {!miniMode && <button className="secondary-button compact-actions-toggle" ref={compactActionsButtonRef}
            onClick={() => setCompactActionsOpen((open) => !open)} aria-label={t("その他の操作")} title={t("その他の操作")}
            aria-controls="secondary-calendar-actions" aria-expanded={compactActionsOpen}>
            <span aria-hidden="true">⋯</span>
          </button>}
          <div id="secondary-calendar-actions" className="top-actions-secondary" data-open={compactActionsOpen || undefined}
            onClick={() => setCompactActionsOpen(false)}>
            {!miniMode && googleSyncKey && (
              <button className="secondary-button sync-button" onClick={() => void runGoogleSync(true)} disabled={syncBusy} aria-label={t("Googleカレンダーと同期")} title={t("Googleカレンダーと同期")}>
                <span className={syncBusy ? "sync-icon spinning" : "sync-icon"} aria-hidden="true">↻</span><span className="action-label">{t("同期")}</span>
              </button>
            )}
            <button className="secondary-button mini-toggle-button" onClick={() => void changeMiniMode(!miniMode)} disabled={miniBusy}
              aria-label={miniMode ? t("{0}に戻る", [returnViewLabel]) : t("ミニ表示")} title={miniMode ? t("{0}に戻る", [returnViewLabel]) : t("今日とこれから7日間をミニ表示")}>
              {miniMode ? returnViewLabel : t("ミニ")}
            </button>
            {!miniMode && <button className="secondary-button sidebar-toggle-button"
              onClick={() => void updateSettings({ ...data.settings, sidebarCollapsed: !data.settings.sidebarCollapsed })}
              aria-label={data.settings.sidebarCollapsed ? t("サイドバーを開く") : t("サイドバーを折りたたむ")}
              title={data.settings.sidebarCollapsed ? t("サイドバーを開く") : t("サイドバーを折りたたむ")}>
              <span aria-hidden="true">{data.settings.sidebarCollapsed ? "▥" : "▤"}</span>
              <span className="action-label">{data.settings.sidebarCollapsed ? t("サイドバーを開く") : t("サイドバーを折りたたむ")}</span>
            </button>}
            {!miniMode && <button className="secondary-button settings-button" onClick={() => {
              if (syncBusyRef.current) return setToast(t("Googleカレンダーとの同期完了後に設定を開けます"));
              setSettingsOpen(true);
            }} aria-label={t("表示と起動の設定")} title={t("設定")}>
              <span aria-hidden="true">⚙</span><span className="action-label">{t("設定")}</span>
            </button>}
          </div>
          {!miniMode && <button className="primary-button" onClick={() => openNewEvent()} aria-label={t("予定を追加")}>
            <span aria-hidden="true">＋</span><span className="action-label">{t("予定を追加")}</span>
          </button>}
        </div>
      </header>

      <main className={!miniMode && data.settings.sidebarCollapsed ? "workspace sidebar-collapsed" : "workspace"}>
        <aside className="sidebar">
          <section className="today-card">
            <p className="section-kicker">TODAY</p>
            <div className="today-heading">
              <span className="today-number">{today.getDate()}</span>
              <div>
                <h2>{language === "en"
                  ? `${today.toLocaleDateString("en-US", { month: "short" })} · ${today.toLocaleDateString("en-US", { weekday: "long" })}`
                  : longDateLabel(today).replace(t("{0}日", [today.getDate()]), "・")}</h2>
                <p>{!todayEvents.length ? t("ゆとりのある一日です") : todayEvents.length === 1 ? t("1件の予定") : t("{0}件の予定", [todayEvents.length])}</p>
              </div>
            </div>
            <button className="sidebar-add" onClick={() => openNewEvent(todayKey)}>{t("今日の予定を追加 ")}<span>＋</span></button>
          </section>

          <section className="upcoming-section">
            <div className="section-title-row">
              <h2>{t("これから7日間")}</h2>
              <span>{language === "en" ? upcomingCount : `${upcomingCount}件`}</span>
            </div>
            {upcoming.length === 0 ? (
              <div className="empty-upcoming"><span aria-hidden="true">○</span><p>{t("直近の予定はありません")}</p></div>
            ) : (
              <div className="upcoming-list">
                {upcoming.map(({ date, events }) => (
                  <section key={date} className="upcoming-day" aria-labelledby={`upcoming-${date}`}>
                    <h3 id={`upcoming-${date}`} className="upcoming-date">
                      {date === todayKey ? t("今日 ") : date === tomorrowKey ? t("明日 ") : ""}{upcomingDateFormat.format(fromDateKey(date))}
                    </h3>
                    {events.map((event) => (
                      <button key={`${event.id}:${event.occurrence?.originalDate ?? event.date}`} className="upcoming-item" onClick={() => openEventEditor(event, date)}
                        onContextMenu={(mouse) => openContextMenu(mouse, { kind: "event", event })}>
                        <span className="upcoming-dot" style={{ background: event.style.color }} aria-hidden="true" />
                        <span className="upcoming-info"><strong title={event.title}>{event.title}</strong><small>{isRecurringEvent(event) ? `${recurrenceLabel(event.recurrence)}・${formatEventPeriod(event)}` : formatEventPeriod(event)}</small></span>
                      </button>
                    ))}
                  </section>
                ))}
              </div>
            )}
          </section>

          {!miniMode && <section className="theme-shortcut">
            <div>
              <p className="section-kicker">BACKGROUND</p>
              <h2>{t(THEMES.find((theme) => theme.id === data.settings.theme)?.name ?? "")}</h2>
            </div>
            <div className="mini-swatches" role="group" aria-label={t("背景テーマを選択")}>
              {THEMES.map((theme) => (
                <button
                  key={theme.id}
                  className={theme.id === data.settings.theme ? "mini-swatch active" : "mini-swatch"}
                  style={{ background: theme.colors[2] }}
                  onClick={() => updateSettings({ ...data.settings, theme: theme.id })}
                  aria-label={t("{0}に変更", [t(theme.name)])}
                  title={t(theme.name)}
                />
              ))}
            </div>
          </section>}
        </aside>

        {!miniMode && weekly && (
          <WeekCalendar title={calendarTitle} today={todayKey} selectedDate={selectedDate} weekStart={weekStart} events={data.events}
            onDay={selectDate}
            onOverflow={(date, group, trigger) => {
              setSelectedDate(date);
              setContextMenu(null);
              setAgenda({
                date,
                overflow: { keys: new Set(group.events.map(weekEventKey)), time: `${weekClock(group.start)}〜${weekClock(group.end)}`, trigger },
              });
            }}
            onDayMenu={(mouse, date) => openContextMenu(mouse, { kind: "day", date })}
            onEvent={openEventEditor}
            onEventMenu={(mouse, event) => openContextMenu(mouse, { kind: "event", event })}
          />
        )}
        {!miniMode && !weekly && <section className="calendar-panel" aria-label={t("{0}のカレンダー", [monthTitle(displayMonth)])}>
          <p id="calendar-drag-help" className="sr-only">{t("予定を別の日へドラッグすると移動します。Ctrlキーを押しながらドラッグするとコピーします。")}</p>
          <div className="weekday-row">
            {calendarWeekdays.map((day) => <div key={day} className={day === WEEKDAYS[0] ? "sunday" : day === WEEKDAYS[6] ? "saturday" : ""}>{t(day)}</div>)}
          </div>
          <div className="month-grid">
            {monthCells.map((cell) => {
              const events = eventsForDate(data.events, cell.dateKey);
              const selected = selectedDate === cell.dateKey;
              const holidayName = holidayMap.get(cell.dateKey);
              const visibleEvents = events.length > 2 || (holidayName && events.length > 1) ? events.slice(0, 1) : events;
              const dayOfWeek = cell.date.getDay();
              const dayType = holidayName || dayOfWeek === 0 ? " holiday" : dayOfWeek === 6 ? " saturday-day" : "";
              const isDropTarget = dragState?.targetDate === cell.dateKey;
              return (
                <div
                  key={cell.dateKey}
                  className={`day-cell${cell.isCurrentMonth ? "" : " outside"}${cell.isToday ? " today" : ""}${selected ? " selected" : ""}${dayType}${isDropTarget ? ` drop-target ${dragState.copy ? "drop-copy-target" : "drop-move-target"}` : ""}`}
                  data-drop-label={isDropTarget ? (dragState.copy ? t("コピー") : t("移動")) : undefined}
                  onClick={() => selectDate(cell.dateKey, events)}
                  onContextMenu={(mouseEvent) => openContextMenu(mouseEvent, { kind: "day", date: cell.dateKey })}
                  onDragEnter={(dragEvent) => updateDragTarget(dragEvent, cell.dateKey)}
                  onDragOver={(dragEvent) => updateDragTarget(dragEvent, cell.dateKey)}
                  onDragLeave={(dragEvent) => leaveDragTarget(dragEvent, cell.dateKey)}
                  onDrop={(dropEvent) => void dropEventOnDate(dropEvent, cell.dateKey)}
                >
                  <div className="day-cell-head">
                    <button
                      className="date-number"
                      onClick={(clickEvent) => { clickEvent.stopPropagation(); selectDate(cell.dateKey, events); }}
                      aria-label={t("{0}月{1}日を選択", [cell.date.getMonth() + 1, cell.date.getDate()])}
                      aria-current={cell.isToday ? "date" : undefined}
                    >
                      {cell.date.getDate()}
                    </button>
                    <button className="cell-add" onClick={(event) => { event.stopPropagation(); openNewEvent(cell.dateKey); }} aria-label={t("{0}月{1}日に予定を追加", [cell.date.getMonth() + 1, cell.date.getDate()])}>＋</button>
                  </div>
                  {holidayName && <span className="holiday-name" title={holidayName}>{holidayName}</span>}
                  <div className="event-stack">
                    {visibleEvents.map((event) => (
                      <button
                        key={`${event.id}:${event.occurrence?.originalDate ?? event.date}`}
                        className={dragState?.eventId === event.id ? "event-chip dragging" : "event-chip"}
                        style={styleForEvent(event.style)}
                        draggable
                        onDragStart={(dragEvent) => startEventDrag(dragEvent, event)}
                        onDragEnd={() => setDragState(null)}
                        onClick={(clickEvent) => { clickEvent.stopPropagation(); openEventEditor(event); }}
                        onContextMenu={(mouseEvent) => openContextMenu(mouseEvent, { kind: "event", event })}
                        aria-describedby="calendar-drag-help"
                        title={t("{0}{1} {2}\nドラッグで移動 / Ctrl＋ドラッグでコピー", [isRecurringEvent(event) ? `${recurrenceLabel(event.recurrence)} ` : "", formatEventPeriod(event), event.title])}
                      >
                        {isRecurringEvent(event) && <span className="annual-indicator" aria-label={t("繰り返し予定")}>↻</span>}
                        {!event.allDay && <span className="event-time">{event.startTime}</span>}
                        <span className="event-title">{event.title}</span>
                      </button>
                    ))}
                    {events.length > visibleEvents.length && <button className="more-events" onClick={(clickEvent) => { clickEvent.stopPropagation(); selectDate(cell.dateKey, events); }}>{t("ほか{0}件", [events.length - visibleEvents.length])}</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>}
      </main>

      {searchOpen && <EventSearch events={data.events} upcoming={upcoming} onClose={() => setSearchOpen(false)} onSelect={(event) => void openSearchResult(event)} />}
      {editing && (
        <EventEditor
          key={editing === "new" ? `new-${selectedDate}` : `${editing.id}:${editing.occurrence?.originalDate ?? editing.recurrenceException?.originalDate ?? editing.date}`}
          date={selectedDate}
          event={editing === "new" ? undefined : editing}
          masterEvent={editing !== "new" ? data.events.find(item => item.id === (editing.occurrence?.masterId ?? editing.recurrenceException?.masterId)) : undefined}
          saveError={saveError}
          copiedContent={copiedContent}
          googleAccounts={data.settings.google.enabled ? data.settings.google.accounts.filter((account) => account.syncEnabled) : []}
          defaultSyncTargets={data.settings.google.enabled ? data.settings.google.defaultSyncTargets : []}
          onClose={() => setEditing(null)}
          onSave={saveEvent}
          onDelete={deleteEvent}
          onCopy={copyEvent}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          settings={data.settings}
          weekStart={weekStart}
          onWeekStartChange={changeWeekStart}
          saveError={saveError}
          onChange={updateSettings}
          onStorageChanged={handleStorageChanged}
          onStorageBusyChange={handleStorageBusy}
          storageBusy={storageBusy}
          onPreviewUiScale={setUiScalePreview}
          onSync={() => runGoogleSync(true, true)}
          syncBusy={syncBusy}
          onClose={() => { setUiScalePreview(null); setSettingsOpen(false); }}
        />
      )}
      {agenda && (
        <DayAgendaDialog
          date={agenda.date}
          events={eventsForDate(data.events, agenda.date).filter((event) => !agenda.overflow || agenda.overflow.keys.has(weekEventKey(event)))}
          rangeLabel={agenda.overflow?.time}
          contextMenuOpen={Boolean(contextMenu)}
          onClose={() => { setAgenda(null); agenda.overflow?.trigger.focus({ preventScroll: true }); }}
          onAdd={() => { setAgenda(null); openNewEvent(agenda.date); }}
          onEdit={(event) => { setAgenda(null); openEventEditor(event, agenda.date); }}
          onEventMenu={(mouse, event) => openContextMenu(mouse, { kind: "event", event })}
        />
      )}
      {contextMenu && (
        <div
          className="calendar-context-menu"
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(clickEvent) => clickEvent.stopPropagation()}
        >
          {contextMenu.kind === "event" ? (
            <>
              <p className="context-menu-title" title={contextMenu.event.title}>{contextMenu.event.title}</p>
              <button role="menuitem" onClick={() => copyEvent(contextMenu.event)}>{t("内容をコピー")}</button>
              <button role="menuitem" onClick={() => saveTemplateFromMenu(contextMenu.event)}>{t("ひな型に保存")}</button>
              <button role="menuitem" onClick={() => { const event = contextMenu.event; setContextMenu(null); setAgenda(null); openEventEditor(event, agendaDate ?? event.date); }}>{t("編集")}</button>
              {contextMenu.event.occurrence || contextMenu.event.recurrenceException ? (
                <>
                  <button className="context-menu-delete" role="menuitem" onClick={() => { const event = contextMenu.event; setContextMenu(null); void deleteEvent(event, "occurrence"); }}>{t("この予定のみ削除")}</button>
                  <button className="context-menu-delete" role="menuitem" onClick={() => { const event = contextMenu.event; setContextMenu(null); void deleteEvent(event, "series"); }}>{t("シリーズ全体を削除")}</button>
                </>
              ) : (
                <button className="context-menu-delete" role="menuitem" onClick={() => { const event = contextMenu.event; setContextMenu(null); void deleteEvent(event); }}>{t("削除")}</button>
              )}
            </>
          ) : (
            <>
              <p className="context-menu-title">{formatDayMenuDate(contextMenu.date)}</p>
              <button role="menuitem" disabled={!copiedContent} onClick={() => void pasteCopiedEvent(contextMenu.date)}>
                {copiedContent ? t("ここに貼り付け") : t("コピーした予定はありません")}
              </button>
              <button role="menuitem" onClick={() => { const date = contextMenu.date; setContextMenu(null); openNewEvent(date); }}>{t("予定を追加")}</button>
            </>
          )}
        </div>
      )}
      {dragState && (
        <div className="drag-instruction" role="status">
          {dragState.copy ? t("コピー先の日付へドロップ（Ctrlを離すと移動）") : t("移動先の日付へドロップ（Ctrlを押すとコピー）")}
        </div>
      )}
      {currentNotification && (
        <NotificationPopup
          notification={currentNotification}
          remaining={notificationQueue.length}
          onAcknowledge={acknowledgeNotification}
          onOpen={() => {
            const event = currentNotification.event;
            acknowledgeNotification();
            setSearchOpen(false);
            showCalendarDate(event.date);
            openEventEditor(event);
          }}
        />
      )}
      {toast && !(saveError && (editing || settingsOpen)) && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function NotificationPopup({ notification, remaining, onAcknowledge, onOpen }: { notification: DueNotification; remaining: number; onAcknowledge: () => void; onOpen: () => void }) {
  const event = notification.event;
  const dialog = useRef<HTMLDialogElement>(null);
  const acknowledgeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    acknowledgeButton.current?.focus();
    return () => node?.close();
  }, [notification.key]);

  return (
    <dialog
      className="notification-backdrop"
      ref={dialog}
      role="alertdialog"
      aria-labelledby="notification-title"
      onCancel={(event) => event.preventDefault()}
    >
      <section className="notification-popup">
        <div className="notification-icon" aria-hidden="true">♬</div>
        <div className="notification-copy">
          <p className="section-kicker">REMINDER{remaining > 1 ? t(" ・ あと{0}件", [remaining - 1]) : ""}</p>
          <h2 id="notification-title">{event.title}</h2>
          <p>{formatDayMenuDate(event.date)}・{formatEventPeriod(event)}</p>
          {event.location && <p className="notification-location">{t("場所：")}{event.location}</p>}
          <small>{t("{0}の通知です", [reminderLabel(notification.reminderMinutes)])}</small>
        </div>
        <div className="notification-actions">
          <button type="button" className="secondary-button" onClick={onOpen}>{t("予定を開く")}</button>
          <button type="button" className="primary-button" ref={acknowledgeButton} onClick={onAcknowledge}>{t("OK（音を止める）")}</button>
        </div>
      </section>
    </dialog>
  );
}

function formatDayMenuDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
  return t("{0}月{1}日（{2}）", [month, day, t(weekday)]);
}

interface DayAgendaDialogProps {
  date: string;
  events: CalendarEvent[];
  rangeLabel?: string;
  contextMenuOpen: boolean;
  onClose: () => void;
  onAdd: () => void;
  onEdit: (event: CalendarEvent) => void;
  onEventMenu: (mouse: ReactMouseEvent, event: CalendarEvent) => void;
}

function DayAgendaDialog({ date, events, rangeLabel, contextMenuOpen, onClose, onAdd, onEdit, onEventMenu }: DayAgendaDialogProps) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (rangeLabel) closeButton.current?.focus();
  }, [rangeLabel]);

  useEffect(() => {
    if (contextMenuOpen) return;
    const closeOnEscape = (keyboardEvent: KeyboardEvent) => {
      if (keyboardEvent.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [contextMenuOpen, onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(mouseEvent) => { if (mouseEvent.target === mouseEvent.currentTarget) onClose(); }}>
      <section className="dialog agenda-dialog" aria-modal="true" role="dialog" aria-labelledby="agenda-dialog-title" aria-describedby={rangeLabel ? "agenda-time-range" : undefined}>
        <header className="dialog-header">
          <div>
            <p className="section-kicker">DAY SCHEDULE</p>
            <h2 id="agenda-dialog-title">{t(rangeLabel ? "{0}のその他の予定" : "{0}の予定", [formatDayMenuDate(date)])}</h2>
            {rangeLabel && <p id="agenda-time-range" className="agenda-time-range">{rangeLabel}</p>}
          </div>
          <button type="button" className="close-button" ref={closeButton} onClick={onClose} aria-label={t("閉じる")}>×</button>
        </header>
        <div className="agenda-list">
          {events.length === 0 && <p className="agenda-time-range">{t("表示する予定はありません。")}</p>}
          {events.map((event) => (
            <button key={`${event.id}:${event.occurrence?.originalDate ?? event.recurrenceException?.originalDate ?? event.date}`} className="agenda-event" onClick={() => onEdit(event)}
              onContextMenu={(mouse) => onEventMenu(mouse, event)}>
              <span className="agenda-event-dot" style={{ background: event.style.color }} />
              <span className="agenda-event-time">{formatEventTime(event)}</span>
              <span className="agenda-event-details">
                <strong title={event.title}>{event.title}</strong>
                {event.endDate > event.date && <small>{formatEventPeriod(event)}</small>}
                {event.location && <small title={event.location}>{event.location}</small>}
                {isRecurringEvent(event) && <span className="annual-badge">{recurrenceLabel(event.recurrence)}</span>}
              </span>
              <span className="agenda-event-arrow" aria-hidden="true">›</span>
            </button>
          ))}
        </div>
        <footer className="dialog-footer"><span /><button type="button" className="primary-button" onClick={onAdd}>{t("この日に予定を追加")}</button></footer>
      </section>
    </div>
  );
}

interface EventEditorProps {
  date: string;
  event?: CalendarEvent;
  masterEvent?: CalendarEvent;
  saveError: string;
  copiedContent: EventContent | null;
  googleAccounts: GoogleAccount[];
  defaultSyncTargets: string[];
  onClose: () => void;
  onSave: (event: CalendarEvent, scope?: RecurrenceEditScope) => Promise<void>;
  onDelete: (event: CalendarEvent, scope?: RecurrenceEditScope) => Promise<void>;
  onCopy: (event: CalendarEvent) => void;
}

function EventEditor({ date, event, masterEvent, saveError, copiedContent, googleAccounts, defaultSyncTargets, onClose, onSave, onDelete, onCopy }: EventEditorProps) {
  const [draft, setDraft] = useState(() => createDraft(
    date,
    event,
    defaultSyncTargets.filter((accountId) => googleAccounts.some((account) => account.id === accountId)),
  ));
  const [error, setError] = useState("");
  const isOccurrence = Boolean(event?.occurrence || event?.recurrenceException);
  const [recurrenceScope, setRecurrenceScope] = useState<RecurrenceEditScope>(isOccurrence ? "occurrence" : "series");

  useEffect(() => {
    const closeOnEscape = (keyboardEvent: KeyboardEvent) => {
      if (keyboardEvent.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const patchDraft = <K extends keyof CalendarEvent>(key: K, value: CalendarEvent[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const patchStyle = <K extends keyof EventStyle>(key: K, value: EventStyle[K]) => {
    setDraft((current) => ({ ...current, style: { ...current.style, [key]: value } }));
  };

  const setRecurrenceFrequency = (value: string) => {
    if (value === "none") {
      setDraft((current) => ({ ...current, annual: false, recurrence: null }));
      return;
    }
    if (value === "google") return;
    setDraft((current) => {
      const existing = current.recurrence?.kind === "simple"
        ? current.recurrence
        : structuredClone(DEFAULT_SIMPLE_RECURRENCE);
      return {
        ...current,
        annual: value === "yearly",
        recurrence: {
          ...existing,
          kind: "simple",
          frequency: value as typeof existing.frequency,
          weekDays: value === "weekly" && existing.weekDays.length === 0
            ? [new Date(`${current.date}T12:00:00`).getDay()]
            : existing.weekDays,
        },
      };
    });
  };

  const patchSimpleRecurrence = (patch: Partial<Extract<NonNullable<CalendarEvent["recurrence"]>, { kind: "simple" }>>) => {
    setDraft((current) => current.recurrence?.kind === "simple"
      ? { ...current, recurrence: { ...current.recurrence, ...patch } }
      : current);
  };

  const setReminderMinutes = (index: number, minutes: number) => {
    const value = Math.max(0, Math.min(MAX_REMINDER_MINUTES, Math.round(minutes) || 0));
    setDraft((current) => ({
      ...current,
      reminders: withEditedPopupReminders(
        current.reminders,
        current.reminders.popupMinutes.map((currentMinutes, currentIndex) => currentIndex === index ? value : currentMinutes),
      ),
    }));
  };

  const setReminderAmount = (index: number, amount: number, unit: ReminderUnit) => {
    setReminderMinutes(index, reminderMinutesFromInput(amount, unit));
  };

  const setReminderUnit = (index: number, unit: ReminderUnit) => {
    const currentMinutes = draft.reminders.popupMinutes[index] ?? 0;
    const currentAmount = reminderInputParts(currentMinutes).amount;
    setReminderMinutes(index, reminderMinutesFromInput(currentAmount, unit));
  };

  const addReminder = () => {
    setDraft((current) => current.reminders.popupMinutes.length + current.reminders.emailMinutes.length >= MAX_REMINDERS ? current : ({
      ...current,
      reminders: withEditedPopupReminders(current.reminders, [...current.reminders.popupMinutes, 10]),
    }));
  };

  const removeReminder = (index: number) => {
    setDraft((current) => ({
      ...current,
      reminders: withEditedPopupReminders(
        current.reminders,
        current.reminders.popupMinutes.filter((_, currentIndex) => currentIndex !== index),
      ),
    }));
  };

  const toggleReminderPreset = (minutes: number) => {
    setDraft((current) => ({
      ...current,
      reminders: togglePopupReminderPreset(current.reminders, minutes),
    }));
  };

  const submit = (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    const title = draft.title.trim();
    if (!title) return setError(t("予定名を入力してください。"));
    if (!draft.date) return setError(t("日付を選択してください。"));
    if (draft.endDate < draft.date) return setError(t("終了日は開始日以降にしてください。"));
    if (!isValidEventRange(draft)) return setError(t("同じ日の予定は、終了時刻を開始時刻より後にしてください。"));
    setError("");
    const popupMinutes = [...new Set(draft.reminders.popupMinutes)].sort((left, right) => left - right).slice(0, Math.max(0, MAX_REMINDERS - draft.reminders.emailMinutes.length));
    void onSave({ ...draft, title, location: draft.location.trim(), notes: draft.notes.trim(), reminders: { ...draft.reminders, popupMinutes } }, recurrenceScope);
  };

  const copyCurrentContent = () => {
    const title = draft.title.trim();
    if (!title) return setError(t("コピーする予定名を入力してください。"));
    setError("");
    onCopy({ ...draft, title, location: draft.location.trim(), notes: draft.notes.trim() });
  };

  const pasteCopiedContent = () => {
    if (!copiedContent) return;
    setDraft((current) => pasteEventContent(current, copiedContent));
    setError("");
  };

  const sourceGoogleAccountId = draft.origin.kind === "google" ? draft.origin.accountId : null;
  const selectedTargetCount = googleAccounts.filter((account) => draft.syncTargets.includes(account.id)).length;
  const toggleSyncTarget = (accountId: string, enabled: boolean) => {
    if (accountId === sourceGoogleAccountId) return;
    setDraft((current) => ({
      ...current,
      syncTargets: enabled
        ? [...new Set([...current.syncTargets, accountId])]
        : current.syncTargets.filter((target) => target !== accountId),
    }));
  };

  return (
    <div className="modal-backdrop" onMouseDown={(mouseEvent) => { if (mouseEvent.target === mouseEvent.currentTarget) onClose(); }}>
      <form className="dialog event-dialog" onSubmit={submit} aria-modal="true" role="dialog" aria-labelledby="event-dialog-title">
        <header className="dialog-header">
          <div><p className="section-kicker">SCHEDULE</p><h2 id="event-dialog-title">{event ? t("予定を編集") : t("予定を追加")}</h2></div>
          <button type="button" className="close-button" onClick={onClose} aria-label={t("閉じる")}>×</button>
        </header>

        <div className="form-body">
          {saveError && <p className="form-error" role="alert">{saveError}</p>}
          {draft.syncConflict && (
            <div className="sync-conflict-notice" role="alert">
              <strong>{t("Google同期で内容が競合しました")}</strong>
              <span>{displayMessage(draft.syncConflict.message)}</span>
              <small>{t("この予定を確認して保存すると、競合表示を解消します。")}</small>
            </div>
          )}
          {!event && copiedContent && (
            <div className="copy-paste-bar">
              <span className="copy-paste-details">
                <small>{t("コピーした予定")}</small>
                <strong title={copiedContent.title}>{copiedContent.title}</strong>
              </span>
              <button type="button" className="secondary-button paste-button" onClick={pasteCopiedContent}>{t("内容を貼り付け")}</button>
            </div>
          )}
          <EventTemplateControls draft={draft} isNew={!event} onApply={(next) => { setDraft(next); setError(""); }} />
          <label className="field title-field">
            <span>{t("予定名 ")}<b>{t("必須")}</b></span>
            <input autoFocus value={draft.title} onChange={(changeEvent) => patchDraft("title", changeEvent.target.value)} placeholder={t("例：定例ミーティング")} maxLength={80} />
          </label>

          <div className="form-row event-date-row">
            <label className="field"><span>{t("開始日")}</span><input type="date" value={draft.date} disabled={isOccurrence && recurrenceScope === "series"} onChange={(changeEvent) => {
              const date = changeEvent.target.value;
              setDraft((current) => ({ ...current, date, endDate: addDays(date, daysBetween(current.date, current.endDate)) }));
            }} /></label>
            <span className="time-separator">→</span>
            <label className="field"><span>{t("終了日")}</span><input type="date" min={draft.date} value={draft.endDate} onChange={(changeEvent) => patchDraft("endDate", changeEvent.target.value)} /></label>
            <label className="toggle-field"><input type="checkbox" checked={draft.allDay} onChange={(changeEvent) => patchDraft("allDay", changeEvent.target.checked)} /><span className="toggle-track" /><span>{t("終日")}</span></label>
          </div>
          {!draft.allDay && (
            <div className="form-row event-time-row">
                <label className="field"><span>{t("開始")}</span><input type="time" value={draft.startTime} onChange={(changeEvent) => {
                  const startTime = changeEvent.target.value;
                  const endTime = endTimeOneHourAfter(startTime);
                  setDraft((current) => ({
                    ...current,
                    startTime,
                    endTime,
                    endDate: addDays(current.date, endTime && endTime <= startTime ? 1 : 0),
                  }));
                }} /></label>
                <span className="time-separator">→</span>
                <label className="field"><span>{t("終了")}</span><input type="time" value={draft.endTime} onChange={(changeEvent) => patchDraft("endTime", changeEvent.target.value)} /></label>
            </div>
          )}

          {isOccurrence && (
            <fieldset className="recurrence-scope-panel">
              <legend>{t("変更する範囲")}</legend>
              <label><input type="radio" name="recurrence-scope" checked={recurrenceScope === "occurrence"} onChange={() => {
                setRecurrenceScope("occurrence");
                setDraft(current => ({ ...current, recurrence: event?.recurrence ?? null, annual: event?.annual ?? false }));
              }} />{t("この予定のみ")}</label>
              <label><input type="radio" name="recurrence-scope" checked={recurrenceScope === "series"} onChange={() => {
                setRecurrenceScope("series");
                if (masterEvent) setDraft(current => ({ ...current, recurrence: structuredClone(masterEvent.recurrence), annual: masterEvent.annual }));
              }} />{t("繰り返し全体")}</label>
              {recurrenceScope === "series" && <small>{t("日付の変更は下の周期・曜日で調整します。")}</small>}
            </fieldset>
          )}

          <fieldset className="recurrence-panel">
            <legend>{t("繰り返し")}</legend>
            <div className="recurrence-grid">
              <label className="field">
                <span>{t("繰り返し周期")}</span>
                <select
                  value={draft.recurrence?.kind === "google" ? "google" : draft.recurrence?.frequency ?? "none"}
                  onChange={(changeEvent) => setRecurrenceFrequency(changeEvent.target.value)}
                  disabled={isOccurrence && recurrenceScope === "occurrence"}
                >
                  <option value="none">{t("繰り返さない")}</option>
                  <option value="daily">{t("毎日")}</option>
                  <option value="weekly">{t("毎週")}</option>
                  <option value="monthly">{t("毎月")}</option>
                  <option value="yearly">{t("毎年（誕生日・記念日）")}</option>
                  {draft.recurrence?.kind === "google" && <option value="google">{t("Googleカレンダーの繰り返し")}</option>}
                </select>
              </label>

              {draft.recurrence?.kind === "simple" && !(isOccurrence && recurrenceScope === "occurrence") && (
                <>
                  <label className="field recurrence-interval">
                    <span>{t("間隔")}</span>
                    <span className="number-with-unit">
                      <input type="number" min="1" max="99" value={draft.recurrence.interval} onChange={(changeEvent) => patchSimpleRecurrence({ interval: Math.max(1, Math.min(99, Number(changeEvent.target.value) || 1)) })} />
                      <small>{t({
                        daily: "日ごと", weekly: "週ごと", monthly: "か月ごと", yearly: "年ごと",
                      }[draft.recurrence.frequency])}</small>
                    </span>
                  </label>

                  {draft.recurrence.frequency === "weekly" && (
                    <div className="weekday-picker" role="group" aria-label={t("繰り返す曜日")}>
                      <span>{t("曜日")}</span>
                      <div>{WEEKDAYS.map((weekday, index) => {
                        const active = draft.recurrence?.kind === "simple" && draft.recurrence.weekDays.includes(index);
                        return <button key={weekday} type="button" className={active ? "active" : ""} onClick={() => {
                          if (draft.recurrence?.kind !== "simple") return;
                          const next = active ? draft.recurrence.weekDays.filter((day) => day !== index) : [...draft.recurrence.weekDays, index].sort();
                          if (next.length) patchSimpleRecurrence({ weekDays: next });
                        }}>{t(weekday)}</button>;
                      })}</div>
                    </div>
                  )}

                  {draft.recurrence.frequency === "monthly" && (
                    <label className="field">
                      <span>{t("毎月の基準")}</span>
                      <select value={draft.recurrence.monthlyMode} onChange={(changeEvent) => patchSimpleRecurrence({ monthlyMode: changeEvent.target.value as "day-of-month" | "weekday-of-month" })}>
                        <option value="day-of-month">{t("同じ日付")}</option>
                        <option value="weekday-of-month">{t("同じ第何曜日")}</option>
                      </select>
                    </label>
                  )}

                  <label className="field">
                    <span>{t("終了")}</span>
                    <select value={draft.recurrence.end.type} onChange={(changeEvent) => {
                      const type = changeEvent.target.value;
                      patchSimpleRecurrence({ end: type === "until" ? { type, date: draft.date } : type === "count" ? { type, count: 10 } : { type: "never" } });
                    }}>
                      <option value="never">{t("終了しない")}</option>
                      <option value="until">{t("終了日を指定")}</option>
                      <option value="count">{t("回数を指定")}</option>
                    </select>
                  </label>
                  {draft.recurrence.end.type === "until" && <label className="field"><span>{t("繰り返し終了日")}</span><input type="date" min={draft.date} value={draft.recurrence.end.date} onChange={(changeEvent) => patchSimpleRecurrence({ end: { type: "until", date: changeEvent.target.value } })} /></label>}
                  {draft.recurrence.end.type === "count" && <label className="field"><span>{t("回数")}</span><span className="number-with-unit"><input type="number" min="1" max="999" value={draft.recurrence.end.count} onChange={(changeEvent) => patchSimpleRecurrence({ end: { type: "count", count: Math.max(1, Math.min(999, Number(changeEvent.target.value) || 1)) } })} /><small>{t("回")}</small></span></label>}
                </>
              )}
            </div>
            <p className="recurrence-summary">{recurrenceLabel(draft.recurrence)}{isOccurrence && recurrenceScope === "occurrence" ? t("のうち、この予定だけを変更します。") : t("として保存します。")}</p>
            {draft.recurrence?.kind === "google" && <p className="native-note">{t("この繰り返し規則はGoogleカレンダーから取得した内容を維持します。周期自体の変更はGoogleカレンダーで行えます。")}</p>}
          </fieldset>

          <label className="field"><span>{t("場所 ")}<small>{t("任意")}</small></span><input value={draft.location} onChange={(changeEvent) => patchDraft("location", changeEvent.target.value)} placeholder={t("会議室、訪問先など")} maxLength={100} /></label>
          <label className="field"><span>{t("メモ ")}<small>{t("任意")}</small></span><textarea value={draft.notes} onChange={(changeEvent) => patchDraft("notes", changeEvent.target.value)} placeholder={t("補足や持ち物など")} rows={3} maxLength={1000} /></label>

          <fieldset className="reminder-panel">
            <legend>{t("通知")}</legend>
            <div className="reminder-heading">
              <div><strong>{t("Koyomadoのポップアップ通知")}</strong><small>{t("アプリが起動している間、設定時刻に予定を表示し、通知音は設定した秒数だけ鳴ります。")}</small></div>
              <button type="button" className="secondary-button" onClick={addReminder} disabled={draft.reminders.popupMinutes.length + draft.reminders.emailMinutes.length >= MAX_REMINDERS}>{t("＋ 通知を追加")}</button>
            </div>
            <div className="reminder-presets">
              <div><strong>{t("よく使う通知時間")}</strong><small>{t("複数選択できます")}</small></div>
              <div className="reminder-preset-options" role="group" aria-label={t("よく使う通知時間")}>
                {REMINDER_PRESETS.map((preset) => {
                  const selected = draft.reminders.popupMinutes.includes(preset.minutes);
                  const full = draft.reminders.popupMinutes.length + draft.reminders.emailMinutes.length >= MAX_REMINDERS;
                  return (
                    <button
                      type="button"
                      className="reminder-preset-button"
                      key={preset.minutes}
                      aria-pressed={selected}
                      disabled={!selected && full}
                      onClick={() => toggleReminderPreset(preset.minutes)}
                    >
                      <span className="reminder-preset-dot" aria-hidden="true" />
                      {reminderLabel(preset.minutes)}
                    </button>
                  );
                })}
              </div>
            </div>
            {draft.reminders.popupMinutes.length === 0 ? (
              <p className="reminder-empty">{t("この予定の通知はありません。")}</p>
            ) : (
              <div className="reminder-list">
                {draft.reminders.popupMinutes.map((minutes, index) => {
                  const input = reminderInputParts(minutes);
                  return (
                    <div className="reminder-row" key={index}>
                      <input type="number" min="0" max={maxReminderInputAmount(input.unit)} step="1" value={input.amount} onChange={(changeEvent) => setReminderAmount(index, Number(changeEvent.target.value), input.unit)} aria-label={t("通知{0}の数値", [index + 1])} />
                      <select value={input.unit} onChange={(changeEvent) => setReminderUnit(index, changeEvent.target.value as ReminderUnit)} aria-label={t("通知{0}の単位", [index + 1])}>
                        <option value="minutes">{t("分前")}</option>
                        <option value="hours">{t("時間前")}</option>
                        <option value="days">{t("日前")}</option>
                      </select>
                      <small>{reminderLabel(minutes)}</small>
                      <button type="button" className="text-button danger-text" onClick={() => removeReminder(index)}>{t("削除")}</button>
                    </div>
                  );
                })}
              </div>
            )}
            {draft.allDay && draft.reminders.popupMinutes.length > 0 && <p className="native-note">{t("終日予定は開始日の0:00を基準に通知します。")}</p>}
            {(googleAccounts.length > 0 || sourceGoogleAccountId) && (
              <div className="google-reminder-mode">
                <strong>{t("Googleカレンダー側の通知")}</strong>
                <label><input type="radio" name="google-reminder-mode" checked={!draft.reminders.useGoogleDefault} onChange={() => setDraft((current) => ({ ...current, reminders: { ...current.reminders, useGoogleDefault: false } }))} />{t("上の通知時刻をGoogleにも保存する（おすすめ）")}</label>
                <label><input type="radio" name="google-reminder-mode" checked={draft.reminders.useGoogleDefault} onChange={() => setDraft((current) => ({ ...current, reminders: { ...current.reminders, useGoogleDefault: true } }))} />{t("Googleカレンダーの既定通知を使う")}</label>
                {draft.reminders.useGoogleDefault && draft.reminders.popupMinutes.length > 0 && (
                  <small className="google-reminder-note">{t("上の通知時刻はKoyomadoだけで使います。Google側ではカレンダーの既定通知が使われます。既定が30分前の場合、終日予定は前日の23:30に通知されます。")}</small>
                )}
                {draft.reminders.emailMinutes.length > 0 && <small>{t("Googleから取得したメール通知（")}{draft.reminders.emailMinutes.map(reminderLabel).join("、")}{t("）も維持します。")}</small>}
              </div>
            )}
          </fieldset>

          {googleAccounts.length > 0 && (
            <fieldset className="sync-target-panel">
              <legend>{t("Googleカレンダーへの保存先")}</legend>
              <div className="sync-target-heading">
                <span>{t("ローカルには常に保存されます。")}</span>
                {!sourceGoogleAccountId && (
                  <button type="button" className="text-button" onClick={() => {
                    const allSelected = selectedTargetCount === googleAccounts.length;
                    setDraft((current) => ({ ...current, syncTargets: allSelected ? [] : googleAccounts.map((account) => account.id) }));
                  }}>{selectedTargetCount === googleAccounts.length ? t("すべて解除") : t("すべて選択")}</button>
                )}
              </div>
              <div className="sync-target-list">
                {googleAccounts.map((account) => {
                  const source = account.id === sourceGoogleAccountId;
                  return (
                    <label key={account.id}>
                      <input type="checkbox" checked={source || draft.syncTargets.includes(account.id)} disabled={source} onChange={(changeEvent) => toggleSyncTarget(account.id, changeEvent.target.checked)} />
                      <span><strong>{account.displayName || account.email}</strong><small>{account.calendarName || account.email}{source ? t("・Googleから取得") : ""}</small></span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <fieldset className="decoration-panel color-panel">
            <legend>{t("予定の色")}</legend>
            <div className="color-row">
              <span>{t("背景色")}</span><div className="color-options">{EVENT_COLORS.map((color) => <button type="button" key={color} className={draft.style.color === color ? "color-dot active" : "color-dot"} style={{ background: color }} onClick={() => patchStyle("color", color)} aria-label={t("背景色 {0}", [color])} />)}</div>
            </div>
            <div className="event-preview" style={styleForEvent(draft.style)}><span>{draft.recurrence ? `${recurrenceLabel(draft.recurrence)}・${formatEventPeriod(draft)}` : formatEventPeriod(draft)}</span>{draft.title || t("予定のプレビュー")}</div>
          </fieldset>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>

        <footer className="dialog-footer">
          <div className="footer-left">
            {event && <button type="button" className="danger-button" onClick={() => void onDelete(event, recurrenceScope)}>{t("削除")}</button>}
            {event && <button type="button" className="secondary-button copy-button" onClick={copyCurrentContent}>{t("内容をコピー")}</button>}
          </div>
          <div className="footer-actions"><button type="button" className="secondary-button" onClick={onClose}>{t("キャンセル")}</button><button type="submit" className="primary-button">{event ? t("変更を保存") : t("予定を追加")}</button></div>
        </footer>
      </form>
    </div>
  );
}

interface SettingsDialogProps {
  settings: AppData["settings"];
  weekStart: WeekStart;
  onWeekStartChange: (weekStart: WeekStart) => boolean;
  saveError: string;
  onStorageChanged: (data: AppData) => void;
  onStorageBusyChange: (busy: boolean) => void;
  storageBusy: boolean;
  onChange: (settings: AppData["settings"]) => Promise<void>;
  onPreviewUiScale: (percent: number | null) => void;
  onSync: () => Promise<boolean>;
  syncBusy: boolean;
  onClose: () => void;
}

function SettingsDialog({ settings, weekStart, onWeekStartChange, saveError, onStorageChanged, onStorageBusyChange, storageBusy, onChange, onPreviewUiScale, onSync, syncBusy, onClose }: SettingsDialogProps) {
  const [autoStart, setAutoStart] = useState<boolean | null>(null);
  const [autoStartBusy, setAutoStartBusy] = useState(true);
  const [status, setStatus] = useState("");
  const [weekStartError, setWeekStartError] = useState(false);
  const [soundBusy, setSoundBusy] = useState(false);
  const [soundPreviewing, setSoundPreviewing] = useState(false);
  const [volumeDraft, setVolumeDraft] = useState(settings.notifications.volume);
  const [durationDraft, setDurationDraft] = useState(settings.notifications.soundDurationSeconds);
  const [uiScaleDraft, setUiScaleDraft] = useState(settings.uiScalePercent);
  const uiScaleDraftRef = useRef(settings.uiScalePercent);
  const soundPlaybackRef = useRef<NotificationPlayback | null>(null);
  const soundFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    getAutoStartState().then((enabled) => {
      setAutoStart(enabled);
      setAutoStartBusy(false);
    }).catch((error: unknown) => {
      setAutoStartBusy(false);
      setStatus(t("設定の確認に失敗しました: {0}", [displayMessage(error)]));
    });
  }, []);

  useEffect(() => () => soundPlaybackRef.current?.stop(), []);

  const stopSoundPreview = () => {
    soundPlaybackRef.current?.stop();
    soundPlaybackRef.current = null;
    setSoundPreviewing(false);
  };

  const toggleSoundPreview = async () => {
    if (soundPreviewing) return stopSoundPreview();
    setSoundBusy(true);
    try {
      const playback = await playNotificationSound({ ...settings.notifications, volume: volumeDraft });
      soundPlaybackRef.current = playback;
      setSoundPreviewing(true);
      setStatus(t("通知音を試聴しています。「試聴を停止」で止められます。"));
    } catch (error) {
      setStatus(t("通知音を再生できませんでした: {0}", [displayMessage(error)]));
    } finally {
      setSoundBusy(false);
    }
  };

  const chooseCustomSound = async (file: File | undefined) => {
    if (!file) return;
    stopSoundPreview();
    setSoundBusy(true);
    try {
      const customSound = await saveCustomNotificationSound(file);
      if (!customSound) throw new Error(t("保存した通知音を確認できません"));
      await onChange({ ...settings, notifications: { ...settings.notifications, soundId: "custom", customSound } });
      setStatus(t("「{0}」をカスタム通知音に設定しました。", [customSound.displayName]));
    } catch (error) {
      setStatus(t("カスタム通知音を設定できませんでした: {0}", [displayMessage(error)]));
    } finally {
      setSoundBusy(false);
      if (soundFileInputRef.current) soundFileInputRef.current.value = "";
    }
  };

  const commitVolume = () => {
    if (volumeDraft === settings.notifications.volume) return;
    void onChange({ ...settings, notifications: { ...settings.notifications, volume: volumeDraft } });
  };

  const commitDuration = () => {
    if (durationDraft === settings.notifications.soundDurationSeconds) return;
    void onChange({ ...settings, notifications: { ...settings.notifications, soundDurationSeconds: durationDraft } });
  };

  const previewUiScale = (value: number) => {
    uiScaleDraftRef.current = value;
    setUiScaleDraft(value);
    onPreviewUiScale(value);
  };

  const commitUiScale = async (value = uiScaleDraftRef.current) => {
    if (value === settings.uiScalePercent) return;
    await onChange({ ...settings, uiScalePercent: value });
  };

  const closeSettings = async () => {
    if (storageBusy) return;
    await commitUiScale();
    onPreviewUiScale(null);
    onClose();
  };

  const resetUiScale = () => {
    previewUiScale(100);
    void onChange({ ...settings, uiScalePercent: 100 });
  };

  const toggleAutoStart = async () => {
    if (autoStart === null) return;
    setAutoStartBusy(true);
    try {
      await setAutoStartState(!autoStart);
      setAutoStart(!autoStart);
      setStatus(!autoStart ? t("Windows起動時の自動起動を有効にしました。") : t("自動起動を無効にしました。"));
    } catch (error) {
      setStatus(t("自動起動を変更できませんでした: {0}", [displayMessage(error)]));
    } finally {
      setAutoStartBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(mouseEvent) => { if (mouseEvent.target === mouseEvent.currentTarget) void closeSettings(); }}>
      <section className="dialog settings-dialog" aria-modal="true" role="dialog" aria-labelledby="settings-dialog-title">
        <header className="dialog-header"><div><p className="section-kicker">PREFERENCES</p><h2 id="settings-dialog-title">{t("表示・通知・起動の設定")}</h2></div><button className="close-button" onClick={() => void closeSettings()} aria-label={t("閉じる")}>×</button></header>
        <div className="settings-body" inert={storageBusy}>
          {saveError && <p className="form-error" role="alert">{saveError}</p>}
          <LanguageSettings />
          <ManualHelp />
          <section className="settings-section">
            <div className="settings-heading"><div><h3>{t("背景テーマ")}</h3><p>{t("8つの落ち着いた配色から選べます。")}</p></div></div>
            <div className="theme-grid">
              {THEMES.map((theme) => (
                <button key={theme.id} className={settings.theme === theme.id ? "theme-card active" : "theme-card"} onClick={() => void onChange({ ...settings, theme: theme.id as ThemeId })}>
                  <span className="theme-preview" style={{ background: `linear-gradient(135deg, ${theme.colors[0]}, ${theme.colors[1]})` }}><i style={{ background: theme.colors[2] }} /></span>
                  <span><strong>{t(theme.name)}</strong><small>{t(theme.description)}</small></span>
                  <b className="theme-check">✓</b>
                </button>
              ))}
            </div>
          </section>

          <section className="settings-section">
            <div className="settings-heading"><div><h3>{t("表示サイズ")}</h3><p>{t("文字と操作部品を、PC環境に合わせて見やすく調整します。")}</p></div></div>
            <div className="ui-scale-row">
              <label htmlFor="ui-scale"><strong>{t("表示倍率")}</strong><span>{uiScaleDraft}%</span></label>
              <input id="ui-scale" type="range" min="80" max="130" step="5" value={uiScaleDraft} onChange={(changeEvent) => previewUiScale(Number(changeEvent.target.value))} onMouseUp={(mouseEvent) => void commitUiScale(Number(mouseEvent.currentTarget.value))} onTouchEnd={(touchEvent) => void commitUiScale(Number(touchEvent.currentTarget.value))} onKeyUp={(keyboardEvent) => void commitUiScale(Number(keyboardEvent.currentTarget.value))} onBlur={(focusEvent) => void commitUiScale(Number(focusEvent.currentTarget.value))} />
              <button type="button" className="secondary-button" onClick={resetUiScale} disabled={uiScaleDraft === 100}>{t("100%に戻す")}</button>
              <small>{t("80～130%・5%刻み。初期設定は100%です。")}</small>
            </div>
          </section>

          <section className="settings-section">
            <label className="field week-start-field">
              <span>{t("週の始まり")}</span>
              <select value={weekStart} onChange={(event) => {
                setWeekStartError(!onWeekStartChange(event.currentTarget.value === "monday" ? "monday" : "sunday"));
              }}>
                <option value="sunday">{t("日曜始まり")}</option>
                <option value="monday">{t("月曜始まり")}</option>
              </select>
            </label>
            {weekStartError && <p className="form-error" role="alert">{t("週の始まりの設定をこのPCに保存できませんでした。")}</p>}
          </section>

          {isTauriRuntime() && <WindowPositionSettings sidebarCollapsed={settings.sidebarCollapsed} />}

          <section className="settings-section native-settings">
            <div className="settings-heading"><div><h3>{t("ウィンドウの表示先")}</h3><p>{t("最小化時と起動中に表示する場所を選びます。")}</p></div></div>
            <div className="display-mode-options" role="radiogroup" aria-label={t("ウィンドウの表示先")}>
              {([
                ["taskbar", t("タスクバーのみ"), t("標準。閉じるとアプリを終了します。")],
                ["tray", t("タスクトレイのみ"), t("閉じる・最小化でトレイへ隠します。")],
                ["both", t("両方"), t("タスクバーとトレイの両方へ表示します。")],
              ] as const).map(([mode, label, description]) => (
                <button key={mode} type="button" role="radio" aria-checked={settings.windowDisplayMode === mode} className={settings.windowDisplayMode === mode ? "display-mode-card active" : "display-mode-card"} onClick={() => void onChange({ ...settings, windowDisplayMode: mode })}>
                  <span><strong>{label}</strong><small>{description}</small></span><b>✓</b>
                </button>
              ))}
            </div>
          </section>

          <section className="settings-section native-settings">
            <div className="settings-row">
              <div><h3>{t("Windows起動時に自動起動")}</h3><p>{t("最後に閉じた位置とサイズでカレンダーを開きます。")}</p></div>
              <button className={`switch ${autoStart ? "on" : ""}`} onClick={() => void toggleAutoStart()} disabled={autoStartBusy || autoStart === null} role="switch" aria-checked={Boolean(autoStart)}><span /></button>
            </div>
            {autoStart === null && !autoStartBusy && <p className="native-note">{t("Webプレビューでは変更できません。Windowsアプリ版で設定してください。")}</p>}
          </section>

          <section className="settings-section notification-settings">
            <div className="settings-heading"><div><h3>{t("予定の通知音")}</h3><p>{t("予定ごとの通知時刻に鳴らす音、音量、長さを設定します。")}</p></div></div>
            <div className="sound-grid" role="radiogroup" aria-label={t("通知音を選択")}>
              {BUILT_IN_NOTIFICATION_SOUNDS.map((sound) => (
                <button key={sound.id} type="button" role="radio" aria-checked={settings.notifications.soundId === sound.id} className={settings.notifications.soundId === sound.id ? "sound-card active" : "sound-card"} onClick={() => { stopSoundPreview(); void onChange({ ...settings, notifications: { ...settings.notifications, soundId: sound.id } }); }}>
                  <span aria-hidden="true">♪</span><span><strong>{t(sound.name)}</strong><small>{t(sound.description)}</small></span><b>✓</b>
                </button>
              ))}
              <button type="button" role="radio" aria-checked={settings.notifications.soundId === "silent"} className={settings.notifications.soundId === "silent" ? "sound-card active" : "sound-card"} onClick={() => { stopSoundPreview(); void onChange({ ...settings, notifications: { ...settings.notifications, soundId: "silent" } }); }}>
                <span aria-hidden="true">×</span><span><strong>{t("音なし")}</strong><small>{t("ポップアップだけ表示")}</small></span><b>✓</b>
              </button>
            </div>
            <div className="custom-sound-row">
              <div><strong>{t("自分の音声ファイル")}</strong><small>{settings.notifications.customSound?.displayName ?? t("MP3 / M4A / AAC / WAV / OGG / Opus / FLAC / MIDI、15 MBまで")}</small></div>
              <input ref={soundFileInputRef} type="file" hidden accept=".mp3,.m4a,.mp4,.aac,.wav,.ogg,.oga,.opus,.flac,.mid,.midi,audio/*" onChange={(changeEvent) => void chooseCustomSound(changeEvent.target.files?.[0])} />
              {settings.notifications.customSound && <button type="button" className={settings.notifications.soundId === "custom" ? "secondary-button active" : "secondary-button"} onClick={() => { stopSoundPreview(); void onChange({ ...settings, notifications: { ...settings.notifications, soundId: "custom" } }); }}>{t("この音を選択")}</button>}
              <button type="button" className="secondary-button" onClick={() => soundFileInputRef.current?.click()} disabled={soundBusy}>{t("ファイルを選ぶ")}</button>
            </div>
            <div className="volume-row">
              <label htmlFor="notification-volume"><strong>{t("音量")}</strong><span>{volumeDraft}%</span></label>
              <input id="notification-volume" type="range" min="0" max="100" step="1" value={volumeDraft} onChange={(changeEvent) => setVolumeDraft(Number(changeEvent.target.value))} onMouseUp={commitVolume} onTouchEnd={commitVolume} onKeyUp={commitVolume} onBlur={commitVolume} />
              <button type="button" className="secondary-button sound-preview-button" onClick={() => void toggleSoundPreview()} disabled={soundBusy || settings.notifications.soundId === "silent"}>{soundPreviewing ? t("試聴を停止") : t("選択中の音を試聴")}</button>
            </div>
            <div className="duration-row">
              <label htmlFor="notification-duration"><strong>{t("音を鳴らす長さ")}</strong><span>{durationDraft}{t("秒")}</span></label>
              <input id="notification-duration" type="range" min="3" max="60" step="1" value={durationDraft} onChange={(changeEvent) => setDurationDraft(Number(changeEvent.target.value))} onMouseUp={commitDuration} onTouchEnd={commitDuration} onKeyUp={commitDuration} onBlur={commitDuration} />
              <small>{t("3～60秒。初期設定は12秒です。")}</small>
            </div>
            <p className="native-note">{t("設定秒数で自動停止し、OKを押した場合はすぐ止まります。MIDIは内蔵の穏やかな音色で再生するため、元の楽器音とは異なる場合があります。通知はKoyomadoが起動している間だけ動作します。")}</p>
          </section>

          <GoogleSettings
            google={settings.google}
            onChange={(google) => onChange({ ...settings, google })}
            onSync={onSync}
            syncBusy={syncBusy}
          />

          <StorageSettings onChanged={onStorageChanged} onBusyChange={onStorageBusyChange} />
          <BackupSettings onChanged={onStorageChanged} onBusyChange={onStorageBusyChange} />
          {status && <p className="settings-status" role="status">{status}</p>}
        </div>
        <footer className="dialog-footer"><span role="status">{storageBusy ? t("データ操作を処理中…") : ""}</span><button className="primary-button" disabled={storageBusy} onClick={() => void closeSettings()}>{t("完了")}</button></footer>
      </section>
    </div>
  );
}

export default App;
