import {
  copyTransform,
  identityTransform,
  type Transform,
  validateTransform,
} from "../math/transform.ts";
import { ObjectDefinition } from "./object-definition.ts";

export class ObjectInstance {
  readonly id: string;
  readonly definition: ObjectDefinition;
  private currentTransform: Transform;

  constructor(
    id: string,
    definition: ObjectDefinition,
    transform: Transform = identityTransform(),
  ) {
    if (!id.trim()) throw new TypeError("Object instance ID must not be empty");
    validateTransform(transform);
    this.id = id;
    this.definition = definition;
    this.currentTransform = copyTransform(transform);
  }

  get transform(): Transform {
    return copyTransform(this.currentTransform);
  }

  set transform(transform: Transform) {
    validateTransform(transform);
    this.currentTransform = copyTransform(transform);
  }
}
