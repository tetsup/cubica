import type { VoxelMaterialDefinition } from "@cubica/engine";

export interface VoxelPaletteEntry {
  id: number;
  color: string;
  opacity: number;
  emission: boolean;
}

const DEFAULT_COLORS = [
  "#ffffff",
  "#c0c0c0",
  "#808080",
  "#202020",
  "#ff0000",
  "#800000",
  "#ff8000",
  "#804000",
  "#ffff00",
  "#808000",
  "#80ff00",
  "#408000",
  "#00ff00",
  "#008000",
  "#00ffff",
  "#008080",
  "#0080ff",
  "#004080",
  "#0000ff",
  "#000080",
  "#8000ff",
  "#400080",
  "#ff00ff",
  "#800080",
  "#ff80c0",
  "#804060",
  "#c08040",
  "#604020",
  "#a0c0ff",
  "#406080",
  "#80c0a0",
  "#406050",
] as const;

export function createDefaultVoxelPalette(): VoxelPaletteEntry[] {
  return DEFAULT_COLORS.map((color, index) => ({
    id: index + 2,
    color,
    opacity: 1,
    emission: false,
  }));
}

export function createVoxelPaletteMaterial(
  entry: VoxelPaletteEntry,
): VoxelMaterialDefinition {
  return {
    id: entry.id,
    name: `palette-${entry.id}`,
    render:
      entry.opacity < 1
        ? {
            mode: "transparent",
            color: entry.color,
            opacity: entry.opacity,
            ...(entry.emission
              ? { emission: { color: entry.color, intensity: 1.5 } }
              : {}),
          }
        : {
            mode: "opaque",
            color: entry.color,
            ...(entry.emission
              ? { emission: { color: entry.color, intensity: 1.5 } }
              : {}),
          },
  };
}

export function addVoxelPaletteEntry(
  palette: readonly VoxelPaletteEntry[],
  id: number,
  color = "#78a957",
): VoxelPaletteEntry[] {
  return [...palette, { id, color, opacity: 1, emission: false }];
}

export function updateVoxelPaletteEntry(
  palette: readonly VoxelPaletteEntry[],
  id: number,
  changes: Partial<Omit<VoxelPaletteEntry, "id">>,
): VoxelPaletteEntry[] {
  return palette.map((entry) =>
    entry.id === id ? { ...entry, ...changes, id } : entry,
  );
}
