import type { ComponentType, ReactNode } from 'react';
import type { DocData, Manifest, Node } from './types';
import { Render, type ComponentRegistry } from './render';

export interface PageRuntimeProps {
    /** The page document JSON produced by the builder. */
    doc: DocData;
    /** Type id → component (your dp-design web / RN components + any primitives). */
    registry: ComponentRegistry;
    /** The component manifest (so the walker knows slots / arrays / localized text). */
    manifest: Manifest;
    /** Active content locale. @default undefined (uses first/plain value) */
    locale?: string;
    /** Locale to fall back to for missing translations. */
    fallbackLocale?: string;
    /** Rendered when a `node.type` has no registered component. */
    fallback?: (node: Node) => ReactNode;
    /**
     * Optional wrapper around the rendered page — e.g. a design-system provider that
     * sets up theme tokens / locale (dp-design's `ConfigProvider`). Receives `locale`.
     */
    wrapper?: ComponentType<{ locale?: string; children: ReactNode }>;
}

/**
 * PageRuntime — give it the builder's page JSON, your component registry, and the
 * manifest; it renders the page. No editor, no Puck. The React Native runtime is the
 * SAME component with a native registry.
 */
export function PageRuntime({
    doc,
    registry,
    manifest,
    locale,
    fallbackLocale,
    fallback,
    wrapper: Wrapper,
}: PageRuntimeProps) {
    const content = (
        <Render
            data={doc}
            registry={registry}
            manifest={manifest}
            locale={locale}
            fallbackLocale={fallbackLocale}
            fallback={fallback}
        />
    );
    return Wrapper ? <Wrapper locale={locale}>{content}</Wrapper> : content;
}

export interface RuntimeConfig {
    registry: ComponentRegistry;
    manifest: Manifest;
    wrapper?: ComponentType<{ locale?: string; children: ReactNode }>;
    fallbackLocale?: string;
}

/** Per-render props for a runtime pre-bound with {@link createRuntime}. */
export interface BoundRuntimeProps {
    doc: DocData;
    locale?: string;
    fallbackLocale?: string;
    fallback?: (node: Node) => ReactNode;
}

/**
 * Pre-bind a runtime to YOUR registry + manifest (+ optional provider/fallback locale)
 * once, and get back a `<Runtime doc locale />` you can drop in anywhere:
 *
 *     import { createRuntime } from 'pandora-box';
 *     import { registry, manifest } from './my-components';
 *
 *     export const PageRuntime = createRuntime({ registry, manifest, wrapper: DpProvider });
 *     // …later
 *     <PageRuntime doc={pageJson} locale="zh" />
 */
export function createRuntime(config: RuntimeConfig) {
    return function BoundPageRuntime({ doc, locale, fallbackLocale, fallback }: BoundRuntimeProps) {
        return (
            <PageRuntime
                doc={doc}
                registry={config.registry}
                manifest={config.manifest}
                wrapper={config.wrapper}
                locale={locale}
                fallbackLocale={fallbackLocale ?? config.fallbackLocale}
                fallback={fallback}
            />
        );
    };
}
