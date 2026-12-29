import type { ObjectDefinitionDocument } from "./object-definition-document.ts";
import { Rig } from "./rig.ts";

export class ObjectDefinition {
  readonly id: string;
  readonly rig: Rig;
  readonly name: string;
  readonly description?: string;
  readonly category?: string;
  readonly tags: readonly string[];
  readonly thumbnail?: string;
  readonly defaultVariant?: string;
  readonly variants: ObjectDefinitionDocument["variants"];
  readonly parameters: ObjectDefinitionDocument["parameters"];
  readonly metadata?: ObjectDefinitionDocument;

  constructor(id: string, rig: Rig, metadata?: ObjectDefinitionDocument) {
    if (!id.trim())
      throw new TypeError("Object definition ID must not be empty");
    this.id = id;
    this.rig = rig;
    this.name = metadata?.name ?? id;
    this.description = metadata?.description;
    this.category = metadata?.category;
    this.tags = [...(metadata?.tags ?? [])];
    this.thumbnail = metadata?.thumbnail;
    this.defaultVariant = metadata?.defaultVariant;
    this.variants = metadata?.variants;
    this.parameters = metadata?.parameters;
    this.metadata = metadata;
    if (
      metadata?.defaultVariant &&
      !metadata.variants?.[metadata.defaultVariant]
    ) {
      throw new TypeError(
        `Unknown default Object variant: ${metadata.defaultVariant}`,
      );
    }
    for (const [name, parameter] of Object.entries(
      metadata?.parameters ?? {},
    )) {
      if (!name.trim() || typeof parameter.default !== parameter.type) {
        throw new TypeError(`Invalid Object parameter definition: ${name}`);
      }
      if (
        parameter.type === "number" &&
        (!Number.isFinite(parameter.default) ||
          (parameter.min !== undefined &&
            Number(parameter.default) < parameter.min) ||
          (parameter.max !== undefined &&
            Number(parameter.default) > parameter.max) ||
          (parameter.min !== undefined &&
            parameter.max !== undefined &&
            parameter.min > parameter.max))
      ) {
        throw new TypeError(`Invalid numeric Object parameter: ${name}`);
      }
      if (
        parameter.options &&
        !parameter.options.includes(String(parameter.default))
      ) {
        throw new TypeError(`Invalid default Object parameter option: ${name}`);
      }
    }
  }
}
