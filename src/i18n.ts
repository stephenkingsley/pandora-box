/**
 * Resolve a possibly-localized text value to a string for `locale`.
 * Order: exact locale → `fallback` locale → first available string → the value as-is.
 * Plain strings / non-objects pass through unchanged (single-language / not translated).
 */
export function resolveLocalized(value: unknown, locale?: string, fallback?: string): unknown {
    if (value == null || typeof value !== 'object' || Array.isArray(value)) return value;
    const map = value as Record<string, unknown>;
    if (locale && typeof map[locale] === 'string') return map[locale];
    if (fallback && typeof map[fallback] === 'string') return map[fallback];
    for (const v of Object.values(map)) if (typeof v === 'string') return v;
    return value;
}

/** True when a value is a `locale → string` map (vs a plain string). */
export function isLocalizedMap(value: unknown): value is Record<string, string> {
    return (
        value != null &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.values(value as Record<string, unknown>).every((v) => typeof v === 'string')
    );
}
