import { Component, createElement, Fragment, type ComponentType, type ReactNode } from 'react';
import type { DocData, Manifest, ManifestField, Node } from './types';
import { resolveLocalized } from './i18n';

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
}

type Ctx = Pick<RenderProps, 'registry' | 'manifest' | 'fallback' | 'locale' | 'fallbackLocale'>;

function findComponent(manifest: Manifest, type: string) {
    return manifest.components.find((c) => c.name === type);
}

/**
 * Turn a saved prop value into the real React prop: recurse into slots/arrays, and
 * resolve localized text (a `{ locale: string }` map) to the active language.
 */
function resolveValue(field: ManifestField | undefined, value: unknown, ctx: Ctx): unknown {
    if (!field) return value;
    const kind = field.field.kind;
    if (kind === 'text' || kind === 'textarea') {
        return resolveLocalized(value, ctx.locale, ctx.fallbackLocale);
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
                } else if (itf.field.kind === 'text' || itf.field.kind === 'textarea') {
                    row[itf.name] = resolveLocalized(v, ctx.locale, ctx.fallbackLocale);
                }
            }
            return row;
        });
    }
    return value;
}

function renderNode(node: Node, ctx: Ctx): ReactNode {
    const Comp = ctx.registry[node.type];
    if (!Comp) return ctx.fallback ? ctx.fallback(node) : null;

    const fieldByName = new Map<string, ManifestField>(
        (findComponent(ctx.manifest, node.type)?.fields ?? []).map((f) => [f.name, f]),
    );
    const { id, ...rest } = node.props;

    const props: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest)) {
        props[key] = resolveValue(fieldByName.get(key), value, ctx);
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
export function Render({ data, registry, manifest, fallback, locale, fallbackLocale }: RenderProps) {
    return renderList(data.content, { registry, manifest, fallback, locale, fallbackLocale });
}
