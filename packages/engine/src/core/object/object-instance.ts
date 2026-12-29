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
  private currentVariant?: string;
  private readonly parameterValues = new Map<
    string,
    string | number | boolean
  >();

  constructor(
    id: string,
    definition: ObjectDefinition,
    transform: Transform = identityTransform(),
    options: {
      variant?: string;
      parameters?: Readonly<Record<string, string | number | boolean>>;
    } = {},
  ) {
    if (!id.trim()) throw new TypeError("Object instance ID must not be empty");
    validateTransform(transform);
    this.id = id;
    this.definition = definition;
    this.currentTransform = copyTransform(transform);
    this.currentVariant = options.variant ?? definition.defaultVariant;
    if (this.currentVariant && !definition.variants?.[this.currentVariant]) {
      throw new TypeError(`Unknown Object variant: ${this.currentVariant}`);
    }
    for (const [name, value] of Object.entries(options.parameters ?? {})) {
      const parameter = definition.parameters?.[name];
      if (!parameter || typeof value !== parameter.type) {
        throw new TypeError(`Invalid Object parameter: ${name}`);
      }
      this.setParameter(name, value);
    }
    for (const [name, parameter] of Object.entries(
      definition.parameters ?? {},
    )) {
      if (!this.parameterValues.has(name))
        this.setParameter(name, parameter.default);
    }
  }

  get variant(): string | undefined {
    return this.currentVariant;
  }

  set variant(value: string | undefined) {
    if (value !== undefined && !this.definition.variants?.[value]) {
      throw new TypeError(`Unknown Object variant: ${value}`);
    }
    this.currentVariant = value;
  }

  get parameters(): Readonly<Record<string, string | number | boolean>> {
    return Object.fromEntries(this.parameterValues);
  }

  setParameter(name: string, value: string | number | boolean): void {
    const definition = this.definition.parameters?.[name];
    if (!definition || typeof value !== definition.type) {
      throw new TypeError(`Invalid Object parameter: ${name}`);
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value))
        throw new TypeError(`Object parameter must be finite: ${name}`);
      if (definition.min !== undefined && value < definition.min)
        throw new RangeError(`Object parameter is below minimum: ${name}`);
      if (definition.max !== undefined && value > definition.max)
        throw new RangeError(`Object parameter exceeds maximum: ${name}`);
    }
    if (definition.options && !definition.options.includes(String(value))) {
      throw new TypeError(`Invalid option for Object parameter: ${name}`);
    }
    this.parameterValues.set(name, value);
  }

  get transform(): Transform {
    return copyTransform(this.currentTransform);
  }

  set transform(transform: Transform) {
    validateTransform(transform);
    this.currentTransform = copyTransform(transform);
  }
}
