import { describe, expect, it } from "vitest";
import {
  addVoxelPaletteEntry,
  createDefaultVoxelPalette,
  createVoxelPaletteMaterial,
  updateVoxelPaletteEntry,
} from "./voxel-grid-palette.ts";

describe("voxel color palette", () => {
  it("starts with 32 editable opaque colors", () => {
    const palette = createDefaultVoxelPalette();
    expect(palette).toHaveLength(32);
    expect(palette[0]).toEqual({
      id: 2,
      color: "#ffffff",
      opacity: 1,
      emission: false,
    });
    expect(new Set(palette.map((entry) => entry.id)).size).toBe(32);
  });

  it("appends entries without changing existing palette slots", () => {
    const palette = createDefaultVoxelPalette();
    const expanded = addVoxelPaletteEntry(palette, 34, "#123456");
    expect(expanded).toHaveLength(33);
    expect(expanded[32]).toEqual({
      id: 34,
      color: "#123456",
      opacity: 1,
      emission: false,
    });
    expect(palette).toHaveLength(32);
  });

  it("updates color, transparency, and emission on the same material ID", () => {
    const palette = updateVoxelPaletteEntry(createDefaultVoxelPalette(), 2, {
      color: "#abcdef",
      opacity: 0.4,
      emission: true,
    });
    const material = createVoxelPaletteMaterial(palette[0]!);
    expect(material.id).toBe(2);
    expect(material.render).toEqual({
      mode: "transparent",
      color: "#abcdef",
      opacity: 0.4,
      emission: { color: "#abcdef", intensity: 1.5 },
    });
  });
});
