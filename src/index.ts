/**
 * pandora-box — a Puck-free, framework-agnostic runtime that renders low-code builder
 * JSON with YOUR own components. Give it the page document + a component registry + the
 * manifest; it walks the JSON and renders. The same document renders on React (web) and
 * React Native — only the registry differs.
 */
export { Render, type RenderProps, type ComponentRegistry } from './render';
export {
    PageRuntime,
    createRuntime,
    type PageRuntimeProps,
    type RuntimeConfig,
    type BoundRuntimeProps,
} from './runtime';
export { resolveLocalized, isLocalizedMap } from './i18n';
export { resolveMedia, isMediaRef, type MediaRef, type MediaValue } from './media';
export { isAction, type Action, type ActionTarget } from './action';
export {
    resolveBinding,
    mapItem,
    getByPath,
    isDataBinding,
    applyTemplate,
    hasTemplate,
    type DataBinding,
    type FieldMap,
    type MapRule,
    type TransformFns,
} from './mapping';
export { evalCondition, isNodeHidden, type Condition, type Flags, type Visibility } from './visibility';
export type {
    DocData,
    Node,
    Manifest,
    ComponentManifest,
    ManifestField,
    FieldDescriptor,
    FieldOption,
    LocalizedString,
} from './types';
