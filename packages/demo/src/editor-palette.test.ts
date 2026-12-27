import { describe, expect, it } from "vitest";
import { parseEditorPalette } from "./editor-palette.ts";

const nestedPalette = `
version: 1
kind: editor-palette
id: test
name: Test palette
entries:
  - type: category
    id: terrain
    name: Terrain
    children:
      - type: category
        id: stone-family
        name: Stone family
        children:
          - type: block
            id: stone
            name: Stone
            materialId: 3
            color: '#858b8d'
`;

describe("parseEditorPalette", () => {
  it("parses arbitrarily nested categories and block entries", () => {
    const palette = parseEditorPalette(nestedPalette);
    expect(palette.entries[0]).toMatchObject({
      type: "category",
      id: "terrain",
      children: [
        {
          type: "category",
          id: "stone-family",
          children: [
            { type: "block", id: "stone", materialId: 3, color: "#858b8d" },
          ],
        },
      ],
    });
  });

  it("rejects duplicate IDs within a category", () => {
    expect(() =>
      parseEditorPalette(
        nestedPalette.replace(
          "entries:\n",
          "entries:\n  - type: category\n    id: terrain\n    name: Duplicate\n    children: []\n",
        ),
      ),
    ).toThrow("duplicate id");
  });

  it("rejects invalid material IDs and colors", () => {
    expect(() =>
      parseEditorPalette(
        nestedPalette.replace("materialId: 3", "materialId: 0"),
      ),
    ).toThrow("invalid block definition");
    expect(() =>
      parseEditorPalette(nestedPalette.replace("#858b8d", "blue")),
    ).toThrow("invalid block definition");
  });
});
