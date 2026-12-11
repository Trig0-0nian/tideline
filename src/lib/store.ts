import { useSyncExternalStore } from "react";
import type { ReadingResult } from "./analysis";

const KEY = "tideline.readings.v1";
const PREFS = "tideline.prefs.v1";
const MAX = 14;

type Listener = () => void;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l());

let cache: ReadingResult[] | null = null;

function read(): ReadingResult[] {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as ReadingResult[]) : [];
    cache = Array.isArray(parsed) ? parsed : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(list: ReadingResult[]) {
  cache = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: keep the in-memory copy for this session.
  }
  emit();
}

export function saveReading(r: ReadingResult) {
  write([r, ...read().filter((x) => x.id !== r.id)].slice(0, MAX));
}

export function removeReading(id: string) {
  write(read().filter((x) => x.id !== id));
}

export function clearReadings() {
  write([]);
}

export function getReading(id?: string): ReadingResult | undefined {
  const list = read();
  return id ? list.find((r) => r.id === id) : list[0];
}

const subscribe = (cb: Listener) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function useReadings(): ReadingResult[] {
  return useSyncExternalStore(subscribe, read, read);
}

/* ------------------------------------------------------------------ prefs */

export interface Prefs {
  sound: boolean;
  haptics: boolean;
}

let prefsCache: Prefs | null = null;

export function getPrefs(): Prefs {
  if (prefsCache) return prefsCache;
  try {
    const raw = localStorage.getItem(PREFS);
    prefsCache = { sound: true, haptics: true, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    prefsCache = { sound: true, haptics: true };
  }
  return prefsCache!;
}

export function setPrefs(p: Partial<Prefs>) {
  prefsCache = { ...getPrefs(), ...p };
  try {
    localStorage.setItem(PREFS, JSON.stringify(prefsCache));
  } catch {
    /* ignore */
  }
}
