"use client";

/**
 * Utility functions shared between client and server components.
 * 
 * Design-system helpers, formatters, and common operations used across the UI.
 */

// Class name merging (Tailwind CSS)
export function cn(...classes: string[]): string {
  return classes.filter((c) => c && typeof c === "string").join(" ");
}

/**
 * Formats a date string to a readable format.
 * @param dateStr ISO date string or Date object
 * @returns Formatted date string
 */
export function formatDate(dateStr: string | Date): string {
  const date = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
  if (isNaN(date.getTime())) return "Invalid date";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Formats a number as a percentage with optional decimal places.
 * @param value The value (0-1 or 0-100)
 * @param options Formatting options
 */
export function formatPercentage(
  value: number | null | undefined,
  options: { minDecimalPlaces?: number; maxDecimalPlaces?: number } = {}
): string {
  if (value == null || value === undefined) return "--";
  const min = options.minDecimalPlaces ?? 0;
  const max = options.maxDecimalPlaces ?? 1;
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return `${pct}%`;
}

/**
 * Safely gets a nested property from an object.
 * @param obj The object to query
 * @param path The property path (e.g., "a.b.c")
 * @param defaultValue Value to return if path doesn't exist
 */
export function safeGet<T>(obj: unknown, path: string, defaultValue: T): T {
  if (!obj || typeof obj !== "object") return defaultValue;
  const parts = path.split(".");
  let current = obj;
  for (const part of parts) {
    if (current == null || typeof current !== "object") return defaultValue;
    current = (current as Record<string, unknown>)[part];
  }
  return current === undefined ? defaultValue : current as T;
}

/**
 * Debounces a function call — delays invoking the function until after wait milliseconds
 * have elapsed since the last time it was invoked.
 * @param func The function to debounce
 * @param wait The number of milliseconds to delay
 */
export function debounce(func: (...args: unknown[]) => void, wait: number): (...args: unknown[]) => void {
  let timeout: NodeJS.Timeout;
  return function executedFunction(...args: unknown[]) {
    const later = () => {
      timeout = null;
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

/**
 * Checks if the browser supports the File API and FileReader.
 */
export function hasFileAPI(): boolean {
  try {
    return window?.File && window?.FileReader && window?.Blob;
  } catch {
    return false;
  }
}

/**
 * Creates a UUID v4 (random).
 */
export function generateUUID(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
    /[xy]/g,
    (c) =>
      (c === "x"
        ? (Math.random() * 16) | 0
        : (Math.random() * 4) | 8 + "8")
  );
}

/**
 * Truncates text to a maximum length with an ellipsis.
 * @param text The text to truncate
 * @param maxLength Maximum characters (default: 50)
 * @param onEllipsis Optional callback when truncation occurs
 */
export function truncateText(
  text: string,
  maxLength = 50,
  onEllipsis?: () => void
): string {
  if (text.length <= maxLength) return text;
  if (onEllipsis) onEllipsis();
  return `${text.slice(0, maxLength - 1)}...`;
}