import { parse } from "yaml";

export interface PaletteBlockItem {
  readonly type: "block";
  readonly id: string;
  readonly name: string;
  readonly materialId: number;
  readonly color: string;
}

export interface PaletteCategory {
  readonly type: "category";
  readonly id: string;
  readonly name: string;
  readonly children: readonly PaletteEntry[];
}

export type PaletteEntry = PaletteCategory | PaletteBlockItem;

export interface EditorPaletteDocument {
  readonly version: 1;
  readonly kind: "editor-palette";
  readonly id: string;
  readonly name: string;
  readonly entries: readonly PaletteEntry[];
}

function parseEntries(value: unknown, path: string): PaletteEntry[] {
  if (!Array.isArray(value)) throw new TypeError(`${path} must be an array`);
  const ids = new Set<string>();
  return value.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new TypeError(`${path}[${index}] must be an object`);
    }
    const item = entry as Record<string, unknown>;
    if (
      typeof item.id !== "string" ||
      !item.id.trim() ||
      typeof item.name !== "string" ||
      !item.name.trim()
    ) {
      throw new TypeError(`${path}[${index}] requires an id and name`);
    }
    if (ids.has(item.id))
      throw new TypeError(`${path} has duplicate id: ${item.id}`);
    ids.add(item.id);
    if (item.type === "category") {
      return {
        type: "category",
        id: item.id,
        name: item.name,
        children: parseEntries(item.children, `${path}.${item.id}.children`),
      };
    }
    if (item.type === "block") {
      if (
        !Number.isInteger(item.materialId) ||
        (item.materialId as number) < 1 ||
        (item.materialId as number) > 0xffff ||
        typeof item.color !== "string" ||
        !/^#[0-9a-f]{6}$/i.test(item.color)
      ) {
        throw new TypeError(
          `${path}[${index}] has an invalid block definition`,
        );
      }
      return {
        type: "block",
        id: item.id,
        name: item.name,
        materialId: item.materialId as number,
        color: item.color,
      };
    }
    throw new TypeError(`${path}[${index}] has an unsupported entry type`);
  });
}

export function parseEditorPalette(source: string): EditorPaletteDocument {
  const value: unknown = parse(source);
  if (!value || typeof value !== "object")
    throw new TypeError("Editor palette must be an object");
  const document = value as Record<string, unknown>;
  if (
    document.version !== 1 ||
    document.kind !== "editor-palette" ||
    typeof document.id !== "string" ||
    typeof document.name !== "string"
  ) {
    throw new TypeError("Invalid editor palette document");
  }
  return {
    version: 1,
    kind: "editor-palette",
    id: document.id,
    name: document.name,
    entries: parseEntries(document.entries, "entries"),
  };
}
