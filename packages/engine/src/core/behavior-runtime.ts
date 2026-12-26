export type BehaviorExpression =
  | number
  | boolean
  | string
  | { sum: BehaviorExpression[] }
  | { subtract: [BehaviorExpression, BehaviorExpression] }
  | { multiply: BehaviorExpression[] }
  | { input: { name: string; property: string } };

export type BehaviorSequence = Array<
  | { set: Record<string, BehaviorExpression> }
  | { move: { direction: BehaviorExpression; speed: BehaviorExpression } }
  | { jump: Record<string, never> }
  | { control: { name: string; visible: boolean } }
  | { if: { condition: BehaviorExpression; sequences: BehaviorSequence } }
  | { yield: Record<string, never> }
>;

export type BehaviorDocument = {
  version: 1;
  kind: "behavior";
  id: string;
  variables: Record<string, number | boolean>;
  functions: Array<{ on: "tick"; sequences: BehaviorSequence }>;
};

export type BehaviorInput = {
  readonly camera_direction: number;
  readonly joystick_direction: number;
  readonly joystick_velocity: number;
  readonly jump_pressed: boolean;
  readonly delta_time: number;
  readonly controls: Record<string, Record<string, number | boolean>>;
};

export type MovementCommand = {
  readonly directionAngle: number;
  readonly speed: number;
};

export type BehaviorOutput = {
  readonly movement: MovementCommand;
  readonly jumpRequested: boolean;
  readonly controlVisibility: Readonly<Record<string, boolean>>;
};

/** Executes one tick of a YAML-defined behavior against per-instance variables. */
export class BehaviorRuntime {
  private readonly variables: Record<string, number | boolean>;
  private movement: MovementCommand = { directionAngle: 0, speed: 0 };
  private jumpRequested = false;
  private readonly controlVisibility: Record<string, boolean> = {};

  constructor(private readonly document: BehaviorDocument) {
    if (document.version !== 1 || document.kind !== "behavior")
      throw new TypeError("Invalid behavior document");
    if (!document.id || !Array.isArray(document.functions))
      throw new TypeError("Behavior requires an id and functions");
    this.variables = { ...document.variables };
  }

  step(input: BehaviorInput): BehaviorOutput {
    this.jumpRequested = false;
    const tick = this.document.functions.filter((fn) => fn.on === "tick");
    for (const fn of tick) this.execute(fn.sequences, input);
    return {
      movement: this.movement,
      jumpRequested: this.jumpRequested,
      controlVisibility: { ...this.controlVisibility },
    };
  }

  private evaluate(
    expression: BehaviorExpression,
    input: BehaviorInput,
  ): number | boolean {
    if (typeof expression === "number" || typeof expression === "boolean")
      return expression;
    if (typeof expression === "string") {
      if (expression in input)
        return input[expression as keyof BehaviorInput] as number | boolean;
      if (expression in this.variables) return this.variables[expression]!;
      throw new Error(`Unknown behavior variable: ${expression}`);
    }
    if ("input" in expression) {
      const value =
        input.controls[expression.input.name]?.[expression.input.property];
      if (value === undefined)
        throw new Error(
          `Unknown input ${expression.input.name}.${expression.input.property}`,
        );
      return value;
    }
    if ("sum" in expression)
      return expression.sum.reduce<number>(
        (sum, item) => sum + this.number(this.evaluate(item, input)),
        0,
      );
    if ("subtract" in expression)
      return (
        this.number(this.evaluate(expression.subtract[0], input)) -
        this.number(this.evaluate(expression.subtract[1], input))
      );
    return expression.multiply.reduce<number>(
      (product, item) => product * this.number(this.evaluate(item, input)),
      1,
    );
  }

  private number(value: number | boolean): number {
    if (typeof value !== "number" || !Number.isFinite(value))
      throw new TypeError("Expected a finite numeric behavior value");
    return value;
  }

  private execute(sequences: BehaviorSequence, input: BehaviorInput): void {
    for (const instruction of sequences) {
      if ("set" in instruction) {
        for (const [name, expression] of Object.entries(instruction.set)) {
          if (!(name in this.variables))
            throw new Error(`Unknown behavior variable: ${name}`);
          this.variables[name] = this.evaluate(expression, input);
        }
      } else if ("move" in instruction) {
        this.movement = {
          directionAngle: this.number(
            this.evaluate(instruction.move.direction, input),
          ),
          speed: Math.max(
            0,
            this.number(this.evaluate(instruction.move.speed, input)),
          ),
        };
      } else if ("jump" in instruction) {
        this.jumpRequested = true;
      } else if ("control" in instruction) {
        this.controlVisibility[instruction.control.name] =
          instruction.control.visible;
      } else if ("if" in instruction) {
        if (this.evaluate(instruction.if.condition, input))
          this.execute(instruction.if.sequences, input);
      } else if ("yield" in instruction) {
        return;
      }
    }
  }
}
