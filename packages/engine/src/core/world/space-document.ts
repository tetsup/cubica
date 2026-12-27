import type {
  ObjectInstanceDocument,
  ObjectInstanceSaveData,
} from "../object/object-instance-document.ts";

export interface SpaceDefinitionDocument {
  readonly version: 1;
  readonly kind: "space";
  readonly id: string;
  readonly name: string;
  readonly objects?: readonly ObjectInstanceDocument[];
  readonly chunks?: readonly string[];
}

export interface SpaceChunkDefinitionDocument {
  readonly version: 1;
  readonly kind: "space-chunk";
  readonly coordinates: readonly [number, number];
  readonly objects: readonly ObjectInstanceDocument[];
}

export interface SpaceSaveDataDocument {
  readonly version: 1;
  readonly kind: "space-save";
  readonly space: string;
  readonly objects: readonly ObjectInstanceSaveData[];
}
