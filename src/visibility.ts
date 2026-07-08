/**
 * Conditional visibility — the 4th "host-resolved" concern (after i18n text, `$media`,
 * `action`, and data `binding`). The document carries a declarative {@link Condition} on a
 * node's reserved `visibleWhen` prop; the host injects a flat `flags` map (feature switches /
 * entitlements it fetched); the runtime walker hides the node when the condition fails.
 *
 * Same portability contract as data binding: the document references flags BY NAME only (no
 * user data), the host supplies the values under those names, and the shared vocabulary — the
 * flag catalog — is the interface between the ops-built page and the server's entitlement API.
 * One rule for every block → gating is never wired per-component.
 */
import { getByPath } from './mapping';

/**
 * A visibility condition.
 *  - `"fastTrack"` — shorthand: show when `flags.fastTrack` is truthy (dot-paths allowed).
 *  - `{ flag, equals }` / `{ flag, oneOf }` — compare the flag's value.
 *  - `{ flag, default }` — value to use when the flag is ABSENT from the map (unknown).
 *  - `{ all | any | not }` — compose (AND / OR / NOT), nest freely.
 */
export type Condition =
    | string
    | { flag: string; equals?: unknown; oneOf?: unknown[]; default?: boolean }
    | { all: Condition[] }
    | { any: Condition[] }
    | { not: Condition };

/** The host-supplied entitlement/feature-flag map (e.g. `{ fastTrack:true, esim:false }`). */
export type Flags = Record<string, unknown>;

/** Loose truthiness that also treats the string forms `"false"` / `"0"` as false (servers vary). */
function truthy(v: unknown): boolean {
    return v !== undefined && v !== null && v !== false && v !== 0 && v !== '' && v !== 'false' && v !== '0';
}

/** Evaluate a {@link Condition} against a flags map. Missing condition → visible. */
export function evalCondition(cond: Condition | undefined | null, flags: Flags): boolean {
    if (cond == null) return true;
    if (typeof cond === 'string') return truthy(getByPath(flags, cond));
    if ('all' in cond) return cond.all.every((c) => evalCondition(c, flags));
    if ('any' in cond) return cond.any.some((c) => evalCondition(c, flags));
    if ('not' in cond) return !evalCondition(cond.not, flags);
    if ('flag' in cond) {
        const v = getByPath(flags, cond.flag);
        if (v === undefined && 'default' in cond) return !!cond.default;
        if ('equals' in cond) return v === cond.equals;
        if (cond.oneOf) return cond.oneOf.includes(v);
        return truthy(v);
    }
    return true;
}

/** Reserved node props the walker owns (stripped before props reach a component). */
export type Visibility = {
    /** Hide this node when the condition fails. */
    visibleWhen?: Condition;
    /**
     * On a CONTAINER: collapse the whole node (its non-gated children like a heading included)
     * when it has gated children and NONE of them are visible — so an empty section disappears.
     */
    hideWhenEmpty?: boolean;
};

/** A node is hidden when it declares a `visibleWhen` that evaluates false against `flags`. */
export function isNodeHidden(props: Record<string, unknown>, flags: Flags): boolean {
    return props.visibleWhen != null && !evalCondition(props.visibleWhen as Condition, flags);
}
