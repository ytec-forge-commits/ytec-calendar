import { afterEach, describe, expect, it } from "vitest";
import { getHolidayMap, monthTitle } from "./calendar";
import { displayMessage, getLanguage, setLanguage, translate as t } from "./localization";
import { weekTitle } from "./week";

afterEach(() => setLanguage("ja"));

describe("application language", () => {
  it("switches existing calendar formatters to English and back", () => {
    const date = new Date(2026, 11, 28);
    setLanguage("en");
    expect(monthTitle(date)).toBe("December 2026");
    expect(weekTitle("2026-12-28")).toBe("Dec 27, 2026 – Jan 2, 2027");
    setLanguage("ja");
    expect(monthTitle(date)).toBe("2026年 12月");
    expect(weekTitle("2026-12-28")).toBe("2026年 12/27〜2027年 1/2");
  });

  it("keeps Japanese public holidays while showing their English names", () => {
    setLanguage("en");
    const date = new Date(2026, 0, 1);
    expect(getHolidayMap(date, date).get("2026-01-01")).toBe("New Year's Day");
    setLanguage("ja");
    expect(getHolidayMap(date, date).get("2026-01-01")).toBe("元日");
  });

  it("keeps user-entered text verbatim in translated messages", () => {
    setLanguage("en");
    expect(getLanguage()).toBe("en");
    expect(t("「{0}」の内容をコピーしました", ["今日"])).toBe("Copied the details of “今日”.");
  });

  it("translates both a native error and its nested app-generated cause", () => {
    setLanguage("en");
    expect(displayMessage("ZIPを開けません: ZIPが破損しています")).toBe("Could not open the ZIP: The ZIP is damaged.");
  });
});
