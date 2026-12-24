import { Rig } from "./rig.ts";

export class ObjectDefinition {
  readonly id: string;
  readonly rig: Rig;

  constructor(id: string, rig: Rig) {
    if (!id.trim())
      throw new TypeError("Object definition ID must not be empty");
    this.id = id;
    this.rig = rig;
  }
}
