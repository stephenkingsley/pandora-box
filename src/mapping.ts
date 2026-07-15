/**
 * Data binding — map a server response (raw rows) to a component's item shape via a declarative
 * field map. The PROJECT fetches raw data and passes it to the runtime under a binding id; the
 * document carries only the map config (no data). Same philosophy as i18n / $media / actions:
 * shaping is data the host resolves, so the document stays portable.
 */

/** One field's mapping rule. A bare string is a path (`a.b`) or a template with optional filters. */
export type MapRule =
    | string
    | {
          /** Read this dot-path from the raw row. */
          path?: string;
          /** A template with `{{path}}` placeholders (and optional `| filters`). */
          template?: string;
          /** A literal value (string leaves still get `{{path}}` substitution). */
          const?: unknown;
          /** Built-in formatter applied to the value. */
          format?: 'date' | 'datetime' | 'time';
          /** Map a raw value → an output (e.g. status → tone). */
          valueMap?: Record<string, unknown>;
          /** Fallback when the result is empty / unmapped. */
          default?: unknown;
          /** Name of a host-registered transform function (the escape hatch). */
          transform?: string;
      };

/** card field → rule. */
export type FieldMap = Record<string, MapRule>;

/** A component's data binding: which source + how to map it. */
export interface DataBinding {
    /** Binding id — the project passes its raw array under this key. */
    source?: string;
    /** Field map: card field → rule. */
    fields?: FieldMap;
    /** Design-time sample rows (pasted in the builder). IGNORED by the runtime. */
    sample?: unknown[];
}

/** Host-registered transform functions referenced by a field map's `transform` (escape hatch). */
export type TransformFns = Record<string, (value: unknown, raw: Record<string, unknown>) => unknown>;

/** Read a dot-path (`a.b.c`) out of an object. */
export function getByPath(obj: unknown, path: string): unknown {
    if (!path) return undefined;
    let cur: unknown = obj;
    for (const key of path.split('.')) {
        if (cur == null || typeof cur !== 'object') return undefined;
        cur = (cur as Record<string, unknown>)[key];
    }
    return cur;
}

const TEMPLATE_RE = /\{\{\s*([^}]+?)\s*\}\}/g;
const HAS_TEMPLATE = /\{\{[^}]+\}\}/;
/** True when a string carries at least one `{{ … }}` slot. */
export const hasTemplate = (s: string) => HAS_TEMPLATE.test(s);

interface TemplateFilter {
    name: string;
    arg: string;
}

function parseExpr(expr: string): { path: string; filters: TemplateFilter[] } {
    const parts = expr.split('|');
    const filters = parts.slice(1).map((seg): TemplateFilter => {
        const i = seg.indexOf(':');
        return i === -1 ? { name: seg.trim(), arg: '' } : { name: seg.slice(0, i).trim(), arg: seg.slice(i + 1).trim() };
    });
    return { path: parts[0].trim(), filters };
}

function parseMapArg(arg: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const pair of arg.split(',')) {
        const i = pair.indexOf('=');
        if (i !== -1) out[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
    }
    return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** `…T14:00:00+01:00` → 60. `…Z` → 0. No offset in the string → null. */
function isoOffsetMinutes(v: unknown): number | null {
    if (typeof v !== 'string') return null;
    const m = /([+-])(\d{2}):?(\d{2})$/.exec(v);
    if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
    return /[Zz]$/.test(v) ? 0 : null;
}

/**
 * The wall-clock parts to print for a timestamp.
 *
 * An ISO string carries its own offset, and that offset is the whole point: something scheduled
 * for 14:00 in London is 14:00 to everyone who looks at it, including someone reading their phone
 * in Singapore. Reading it with `getHours()` re-states it in the DEVICE's timezone, which silently
 * turns that 14:00 into 21:00 — a number that is wrong and looks deliberate.
 *
 * So a value that says where it is gets printed where it is. Only a value that never said —
 * a bare `2026-06-08T14:00` or an epoch number — falls back to the device.
 */
function wallClock(v: unknown, d: Date) {
    const off = isoOffsetMinutes(v);
    if (off == null) return { dd: d.getDate(), mo: d.getMonth(), yr: d.getFullYear(), hh: d.getHours(), mi: d.getMinutes() };
    const t = new Date(d.getTime() + off * 60_000);
    return { dd: t.getUTCDate(), mo: t.getUTCMonth(), yr: t.getUTCFullYear(), hh: t.getUTCHours(), mi: t.getUTCMinutes() };
}

function formatValue(v: unknown, fmt: 'date' | 'datetime' | 'time'): unknown {
    const d = v instanceof Date ? v : new Date(v as string | number);
    if (Number.isNaN(d.getTime())) return v;
    const { dd, mo, yr, hh, mi } = wallClock(v, d);
    const day = String(dd).padStart(2, '0');
    const time = `${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    if (fmt === 'date') return `${day} ${MONTHS[mo]} ${yr}`;
    if (fmt === 'time') return time;
    return `${day} ${MONTHS[mo]} ${yr} • ${time}`;
}

function applyFilter(value: unknown, f: TemplateFilter, raw: Record<string, unknown>, transforms?: TransformFns): unknown {
    switch (f.name) {
        case 'map': {
            const m = parseMapArg(f.arg);
            const k = value == null ? '' : String(value);
            return k in m ? m[k] : undefined;
        }
        case 'default':
            return value == null || value === '' ? f.arg : value;
        case 'date':
        case 'datetime':
        case 'time':
            return formatValue(value, f.name);
        case 'upper':
            return value == null ? value : String(value).toUpperCase();
        case 'lower':
            return value == null ? value : String(value).toLowerCase();
        case 'encode':
            return value == null ? '' : encodeURIComponent(String(value));
        case 'transform':
            return f.arg && transforms?.[f.arg] ? transforms[f.arg](value, raw) : value;
        default:
            return value;
    }
}

/** Substitute `{{ path | filter | … }}` slots in `tpl`, reading paths out of `raw`. */
export function applyTemplate(tpl: string, raw: unknown, transforms?: TransformFns): string {
    const row = (raw ?? {}) as Record<string, unknown>;
    return tpl.replace(TEMPLATE_RE, (_m, expr: string) => {
        const { path, filters } = parseExpr(expr);
        let v: unknown = getByPath(row, path);
        for (const f of filters) v = applyFilter(v, f, row, transforms);
        return v == null ? '' : String(v);
    });
}

function deepTemplate(value: unknown, raw: unknown, transforms?: TransformFns): unknown {
    if (typeof value === 'string') return hasTemplate(value) ? applyTemplate(value, raw, transforms) : value;
    if (Array.isArray(value)) return value.map((v) => deepTemplate(v, raw, transforms));
    if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value)) out[k] = deepTemplate(v, raw, transforms);
        return out;
    }
    return value;
}

function resolveRule(raw: Record<string, unknown>, rule: MapRule, transforms?: TransformFns): unknown {
    if (typeof rule === 'string') {
        return hasTemplate(rule) ? applyTemplate(rule, raw, transforms) : getByPath(raw, rule);
    }
    let v: unknown;
    if (rule.const !== undefined) v = deepTemplate(rule.const, raw, transforms);
    else if (rule.template != null) v = applyTemplate(rule.template, raw, transforms);
    else if (rule.path != null) v = getByPath(raw, rule.path);
    if (rule.transform && transforms?.[rule.transform]) v = transforms[rule.transform](v, raw);
    if (rule.format) v = formatValue(v, rule.format);
    if (rule.valueMap) {
        const mapped = v == null ? undefined : rule.valueMap[String(v)];
        v = mapped !== undefined ? mapped : rule.default ?? v;
    }
    if ((v === undefined || v === null || v === '') && rule.default !== undefined) v = rule.default;
    return v;
}

/** Map one raw row → a component item per the field map. */
export function mapItem(
    raw: Record<string, unknown>,
    fields: FieldMap,
    transforms?: TransformFns,
): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [field, rule] of Object.entries(fields)) out[field] = resolveRule(raw, rule, transforms);
    return out;
}

/** Map a raw server array → component items via the field map. */
export function resolveBinding(
    rawArray: unknown,
    fields: FieldMap | undefined,
    transforms?: TransformFns,
): Record<string, unknown>[] {
    if (!Array.isArray(rawArray) || !fields) return [];
    return rawArray.map((raw) => mapItem((raw ?? {}) as Record<string, unknown>, fields, transforms));
}

/** True when a value is a usable {@link DataBinding} (has a non-empty source). */
export function isDataBinding(value: unknown): value is DataBinding {
    return (
        !!value &&
        typeof value === 'object' &&
        typeof (value as DataBinding).source === 'string' &&
        !!(value as DataBinding).source
    );
}
