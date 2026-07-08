import { Component, createElement, Fragment, type ComponentType, type ReactNode } from 'react';
import type { DocData, Manifest, ManifestField, Node } from './types';
import { resolveLocalized } from './i18n';
import { resolveMedia } from './media';
import { isAction, type Action } from './action';
import { isDataBinding, resolveBinding, type TransformFns } from './mapping';
import { evalCondition, isNodeHidden, type Condition, type Flags } from './visibility';

/** Keeps one misbehaving component from crashing the whole render. */
class Boundary extends Component<{ name: string; children?: ReactNode }, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() {
        return { failed: true };
    }
    render() {
        return this.state.failed ? null : this.props.children;
    }
}

/** Maps a component type id (`node.type`) to its concrete React implementation. */
export type ComponentRegistry = Record<string, ComponentType<any>>;

export interface RenderProps {
    /** The page document produced by the builder. */
    data: DocData;
    /** Type id → React component (your dp-design / RN / web components). */
    registry: ComponentRegistry;
    /** Manifest — tells the walker which props are slots / arrays / text (to recurse / localize). */
    manifest: Manifest;
    /** Active content locale — localized text props resolve to this language. */
    locale?: string;
    /** Locale to fall back to when a string is missing for `locale`. */
    fallbackLocale?: string;
    /** Rendered when a `node.type` is missing from the registry (default: skip). */
    fallback?: (node: Node) => ReactNode;
    /** Host dispatcher for a component's declarative `action` (click) — navigate, emit, … */
    onAction?: (action: Action, info?: { node?: Node }) => void;
    /**
     * Raw server data per binding id. A data-bound component's `binding.source` looks up here;
     * the runtime maps the array onto the component's `items` via the saved field map. Absent /
     * missing source → the component keeps its static example.
     */
    bindings?: Record<string, unknown>;
    /** Host-registered transform functions referenced by a field map's `transform` (escape hatch). */
    transforms?: TransformFns;
    /**
     * Feature-flag / entitlement map the host fetched (e.g. `{ fastTrack:false, esim:true }`).
     * A node's reserved `visibleWhen` condition is evaluated against this and the node is hidden
     * when it fails. Absent (undefined) → visibility is NOT evaluated (everything renders), so a
     * document with conditions is safe under a host that doesn't supply flags.
     */
    flags?: Flags;
}

type Ctx = Pick<
    RenderProps,
    'registry' | 'manifest' | 'fallback' | 'locale' | 'fallbackLocale' | 'onAction' | 'bindings' | 'transforms' | 'flags'
>;

/** Turn a mapped item's declarative `action` into an `onClick` the card component wires up. */
function wireItemAction(item: Record<string, unknown>, ctx: Ctx): Record<string, unknown> {
    if (item.action === undefined) return item;
    const { action, ...row } = item;
    if (isAction(action) && ctx.onAction) row.onClick = () => ctx.onAction!(action);
    return row;
}

function findComponent(manifest: Manifest, type: string) {
    return manifest.components.find((c) => c.name === type);
}

/**
 * Turn a saved prop value into the real React prop: recurse into slots/arrays, resolve
 * localized text (a `{ locale: string }` map) to the active language, resolve `$media`
 * image references to their snapshot URL, and turn per-row declarative actions into
 * `onClick` handlers that call the host's `onAction` dispatcher.
 */
function resolveValue(field: ManifestField | undefined, value: unknown, ctx: Ctx): unknown {
    if (!field) return value;
    const kind = field.field.kind;
    if (kind === 'text' || kind === 'textarea' || kind === 'url') {
        return resolveLocalized(value, ctx.locale, ctx.fallbackLocale);
    }
    if (kind === 'image') {
        return resolveMedia(value);
    }
    if (kind === 'slot' && Array.isArray(value)) {
        return renderList(value as Node[], ctx);
    }
    if (field.field.kind === 'array' && Array.isArray(value)) {
        const itemFields = field.field.itemFields;
        return (value as Record<string, unknown>[]).map((item) => {
            const row = { ...item };
            for (const itf of itemFields) {
                const v = item[itf.name];
                if (itf.field.kind === 'slot' && Array.isArray(v)) {
                    row[itf.name] = renderList(v as Node[], ctx);
                } else if (itf.field.kind === 'text' || itf.field.kind === 'textarea' || itf.field.kind === 'url') {
                    row[itf.name] = resolveLocalized(v, ctx.locale, ctx.fallbackLocale);
                } else if (itf.field.kind === 'image') {
                    row[itf.name] = resolveMedia(v);
                } else if (itf.field.kind === 'action') {
                    // per-row action → an onClick the component (e.g. a carousel card) wires up
                    delete row[itf.name];
                    if (isAction(v) && ctx.onAction) {
                        const act = v;
                        row.onClick = () => ctx.onAction!(act);
                    }
                }
            }
            return row;
        });
    }
    return value;
}

/**
 * For `hideWhenEmpty`: true when the node has gated slot children (children with a `visibleWhen`)
 * and NONE of them are currently visible — so a section whose entire entitlement-gated content
 * dropped out collapses (its static heading included). Ungated children are ignored for the check.
 */
function gatedChildrenAllHidden(node: Node, ctx: Ctx): boolean {
    const comp = findComponent(ctx.manifest, node.type);
    let hasGated = false;
    for (const f of comp?.fields ?? []) {
        if (f.field.kind !== 'slot') continue;
        const kids = node.props[f.name];
        if (!Array.isArray(kids)) continue;
        for (const kid of kids as Node[]) {
            const vw = kid?.props?.visibleWhen as Condition | undefined;
            if (vw == null) continue;
            hasGated = true;
            if (evalCondition(vw, ctx.flags!)) return false;
        }
    }
    return hasGated;
}

function renderNode(node: Node, ctx: Ctx): ReactNode {
    const Comp = ctx.registry[node.type];
    if (!Comp) return ctx.fallback ? ctx.fallback(node) : null;

    // ── visibility (host-resolved) — only gate when the host actually supplied a flags map ──
    if (ctx.flags) {
        if (isNodeHidden(node.props, ctx.flags)) return null;
        if (node.props.hideWhenEmpty && gatedChildrenAllHidden(node, ctx)) return null;
    }

    const fieldByName = new Map<string, ManifestField>(
        (findComponent(ctx.manifest, node.type)?.fields ?? []).map((f) => [f.name, f]),
    );
    const { id, ...rest } = node.props;

    const props: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest)) {
        props[key] = resolveValue(fieldByName.get(key), value, ctx);
    }
    // reserved visibility props belong to the walker — never forward them to the component
    delete props.visibleWhen;
    delete props.hideWhenEmpty;

    // data binding: map the project's real data onto `items`, overriding the static example.
    // When no data is supplied for the source, the component keeps its configured items.
    const binding = props.binding;
    delete props.binding;
    if (isDataBinding(binding) && ctx.bindings && binding.source) {
        const raw = ctx.bindings[binding.source];
        if (Array.isArray(raw)) {
            props.items = resolveBinding(raw, binding.fields, ctx.transforms).map((it) =>
                wireItemAction(it, ctx),
            );
        }
    }

    // a declarative `action` becomes a real onClick that calls the host dispatcher
    const action = props.action;
    delete props.action;
    if (isAction(action) && ctx.onAction) {
        props.onClick = () => ctx.onAction!(action, { node });
    }

    return createElement(Boundary, { key: id, name: node.type }, createElement(Comp, props));
}

function renderList(nodes: Node[], ctx: Ctx): ReactNode {
    return createElement(Fragment, null, ...nodes.map((node) => renderNode(node, ctx)));
}

/**
 * Render a saved document to React elements. Depends only on the registry + manifest —
 * never on the editor / Puck. The React Native runtime is the same walk over the same
 * JSON with a native registry.
 */
export function Render({
    data,
    registry,
    manifest,
    fallback,
    locale,
    fallbackLocale,
    onAction,
    bindings,
    transforms,
    flags,
}: RenderProps) {
    return renderList(data.content, {
        registry,
        manifest,
        fallback,
        locale,
        fallbackLocale,
        onAction,
        bindings,
        transforms,
        flags,
    });
}
