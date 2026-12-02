import { useSyncExternalStore } from "react";
import english from "../locales/en.json";
import nativeEnglish from "../locales/native.en.json";

export type Language = "ja" | "en";
type Value = string | number;
const languageKey = "koyomado-language-v1";
const listeners = new Set<() => void>();
const englishMessages: Readonly<Record<string, string>> = english;
const nativeMessages: Readonly<Record<string, string>> = nativeEnglish;

let current: Language = "ja";
try {
  if (globalThis.localStorage?.getItem(languageKey) === "en") current = "en";
} catch {
  // A restricted web preview can still use the default language.
}
if (typeof document !== "undefined") document.documentElement.lang = current;

export function getLanguage(): Language {
  return current;
}

export function locale(): "ja-JP" | "en-US" {
  return current === "en" ? "en-US" : "ja-JP";
}

export function setLanguage(language: Language): boolean {
  try {
    globalThis.localStorage?.setItem(languageKey, language);
  } catch {
    return false;
  }
  if (language !== current) {
    current = language;
    if (typeof document !== "undefined") document.documentElement.lang = current;
    listeners.forEach((listener) => listener());
  }
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage, getLanguage);
}

function interpolate(message: string, values: readonly Value[]) {
  return message.replace(/\{(\d+)\}/g, (field, index: string) => String(values[Number(index)] ?? field));
}

export function translate(source: string, values: readonly Value[] = []): string {
  const template = current === "en" && Object.hasOwn(englishMessages, source) ? englishMessages[source] : source;
  return interpolate(template, values);
}

const japanese = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const placeholder = /\{\w*\}/g;
const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const diagnosticTemplates = Object.entries({ ...englishMessages, ...nativeMessages }).flatMap(([source, english]) => {
  const parts = source.split(placeholder);
  if (parts.length === 1) return [];
  return [{ pattern: new RegExp(`^${parts.map(escapePattern).join("([\\s\\S]+?)")}$`), english }];
});

/** Localizes app-generated diagnostics at the display boundary, including older saved warnings. */
export function displayMessage(value: unknown): string {
  const original = String(value);
  if (current === "ja" || !japanese.test(original)) return original;
  const message = value instanceof Error ? value.message : original;
  if (Object.hasOwn(nativeMessages, message)) return nativeMessages[message];
  if (Object.hasOwn(englishMessages, message)) return englishMessages[message];
  for (const { pattern, english } of diagnosticTemplates) {
    const match = pattern.exec(message);
    if (match) return interpolate(english, match.slice(1).map((detail) => displayMessage(detail)));
  }
  // Sync warnings may include an account name or address before the diagnostic.
  const accountPrefix = /^([^:\r\n]+): (.+)$/s.exec(message);
  if (accountPrefix && (accountPrefix[1] === "Error" || accountPrefix[1].includes("@"))) {
    return `${accountPrefix[1]}: ${displayMessage(accountPrefix[2])}`;
  }
  return translate("操作を完了できませんでした。");
}
