import type { SpaceSaveDataDocument } from "./space-document.ts";

/** Top-level authored game manifest. Space and Object definitions are separate YAML assets. */
export interface GameDefinitionDocument {
  readonly version: 1;
  readonly kind: "game";
  readonly id: string;
  readonly name: string;
  readonly space: string;
  /** ObjectInstance ID that receives player input. */
  readonly player: string;
}

export interface GameSaveDataDocument {
  readonly version: 1;
  readonly kind: "game-save";
  readonly game: string;
  readonly space: SpaceSaveDataDocument;
}
