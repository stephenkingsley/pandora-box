/**
 * The document + manifest contract that the runtime renders against. These mirror the
 * shapes a low-code builder produces (a saved page document) and emits (a component
 * manifest describing each component's props). Kept dependency-free so the runtime is
 * platform-agnostic — the same JSON renders on React (web) and React Native.
 */

/** A translatable text value — a plain string, or a map of `locale → string`. */
export type LocalizedString = string | { [locale: string]: string };

export interface FieldOption {
    label: string;
    value: string | number | boolean;
}

/** Describes one configurable prop's type, so the runtime knows how to treat its value. */
export type FieldDescriptor =
    | { kind: 'text' }
    | { kind: 'textarea' }
    | { kind: 'number'; min?: number; max?: number }
    | { kind: 'select'; options: FieldOption[] }
    | { kind: 'radio'; options: FieldOption[] }
    | { kind: 'slot' }
    | { kind: 'color' }
    | { kind: 'image' }
    | { kind: 'url' }
    | { kind: 'action' }
    | { kind: 'dataMap'; itemFields?: ManifestField[] }
    | { kind: 'array'; itemFields: ManifestField[]; itemLabel?: string };

export interface ManifestField {
    name: string;
    label?: string;
    description?: string;
    field: FieldDescriptor;
    defaultValue?: unknown;
    required?: boolean;
}

export interface ComponentManifest {
    /** Stable type id used in the document (`Node.type`) and as the registry key. */
    name: string;
    source?: string;
    category?: string;
    fields: ManifestField[];
    slotFields?: string[];
}

export interface Manifest {
    version?: number;
    components: ComponentManifest[];
}

/** A placed component instance. Slot props hold a `Node[]`; array props hold rows. */
export interface Node {
    type: string;
    props: Record<string, unknown> & { id?: string };
}

/** The page document a builder saves and this runtime renders. */
export interface DocData {
    root?: { props?: Record<string, unknown> };
    content: Node[];
    /** Legacy zones — unused by this runtime (nesting is via slot props). */
    zones?: Record<string, Node[]>;
}
