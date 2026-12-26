import type { CharacterAction } from "./character-action-queue.ts";

export type BehaviorExpression =
  | number
  | boolean
  | string
  | { sum: BehaviorExpression[] }
  | { subtract: [BehaviorExpression, BehaviorExpression] }
  | { multiply: BehaviorExpression[] }
  | { input: { name: string; property: string } }
  | { sensor: string }
  | { random: [BehaviorExpression, BehaviorExpression] }
  | { less_than: [BehaviorExpression, BehaviorExpression] }
  | { greater_than: [BehaviorExpression, BehaviorExpression] }
  | { greater_than_or_equal: [BehaviorExpression, BehaviorExpression] }
  | { equals: [BehaviorExpression, BehaviorExpression] };

export type BehaviorSequence = Array<
  | { set: Record<string, BehaviorExpression> }
  | { move: { direction: BehaviorExpression; speed: BehaviorExpression } }
  | {
      enqueue:
        | {
            move: {
              direction: BehaviorExpression;
              distance: BehaviorExpression;
              speed: BehaviorExpression;
            };
          }
        | { jump: Record<string, never> };
    }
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
  functions: Array<{
    on: "tick";
    interval?: number;
    sequences: BehaviorSequence;
  }>;
};

export type BehaviorInput = {
  readonly camera_direction: number;
  readonly joystick_direction: number;
  readonly joystick_velocity: number;
  readonly jump_pressed: boolean;
  readonly delta_time: number;
  readonly controls: Record<string, Record<string, number | boolean>>;
  readonly sensors: Record<string, number | boolean>;
};

export type MovementCommand = {
  readonly directionAngle: number;
  readonly speed: number;
};

export type BehaviorOutput = {
  readonly movement: MovementCommand;
  readonly actions: readonly CharacterAction[];
  readonly jumpRequested: boolean;
  readonly controlVisibility: Readonly<Record<string, boolean>>;
};

/** Executes independently scheduled behavior functions against per-instance state. */
export class BehaviorRuntime {
  private readonly variables: Record<string, number | boolean>;
  private readonly elapsed = new Map<number, number>();
  private movement: MovementCommand = { directionAngle: 0, speed: 0 };
  private readonly actions: CharacterAction[] = [];
  private jumpRequested = false;
  private readonly controlVisibility: Record<string, boolean> = {};

  constructor(
    private readonly document: BehaviorDocument,
    phaseOffset = 0,
  ) {
    if (document.version !== 1 || document.kind !== "behavior")
      throw new TypeError("Invalid behavior document");
    if (!document.id || !Array.isArray(document.functions))
      throw new TypeError("Behavior requires an id and functions");
    if (!Number.isFinite(phaseOffset) || phaseOffset < 0 || phaseOffset >= 1)
      throw new RangeError("Behavior phase offset must be in the range [0, 1)");
    document.functions.forEach((fn, index) => {
      if (
        fn.on !== "tick" ||
        (fn.interval !== undefined &&
          (!Number.isFinite(fn.interval) || fn.interval <= 0))
      ) {
        throw new TypeError("Behavior functions require a valid tick interval");
      }
      if (fn.interval !== undefined)
        this.elapsed.set(index, fn.interval * phaseOffset);
    });
    this.variables = { ...document.variables };
  }

  step(input: BehaviorInput): BehaviorOutput {
    if (!Number.isFinite(input.delta_time) || input.delta_time < 0)
      throw new RangeError(
        "Behavior delta time must be non-negative and finite",
      );
    this.jumpRequested = false;
    this.actions.length = 0;
    this.document.functions.forEach((fn, index) => {
      if (fn.interval === undefined) {
        this.execute(fn.sequences, input);
        return;
      }
      const elapsed = (this.elapsed.get(index) ?? 0) + input.delta_time;
      if (elapsed + Number.EPSILON < fn.interval) {
        this.elapsed.set(index, elapsed);
        return;
      }
      this.elapsed.set(index, elapsed % fn.interval);
      this.execute(fn.sequences, input);
    });
    return {
      movement: this.movement,
      actions: [...this.actions],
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
    if ("sensor" in expression) {
      if (expression.sensor === "action_queue_empty")
        return (
          input.sensors.action_queue_empty === true && this.actions.length === 0
        );
      const value = input.sensors[expression.sensor];
      if (value === undefined)
        throw new Error(`Unknown behavior sensor: ${expression.sensor}`);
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
    if ("multiply" in expression)
      return expression.multiply.reduce<number>(
        (product, item) => product * this.number(this.evaluate(item, input)),
        1,
      );
    if ("random" in expression) {
      const minimum = this.number(this.evaluate(expression.random[0], input));
      const maximum = this.number(this.evaluate(expression.random[1], input));
      if (maximum < minimum)
        throw new RangeError(
          "Random expression maximum must not be below minimum",
        );
      return minimum + Math.random() * (maximum - minimum);
    }
    const pair =
      "less_than" in expression
        ? expression.less_than
        : "greater_than" in expression
          ? expression.greater_than
          : "greater_than_or_equal" in expression
            ? expression.greater_than_or_equal
            : expression.equals;
    const left = this.evaluate(pair[0], input);
    const right = this.evaluate(pair[1], input);
    if ("less_than" in expression)
      return this.number(left) < this.number(right);
    if ("greater_than" in expression)
      return this.number(left) > this.number(right);
    if ("greater_than_or_equal" in expression)
      return this.number(left) >= this.number(right);
    return left === right;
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
      } else if ("enqueue" in instruction) {
        if ("jump" in instruction.enqueue) {
          this.actions.push({ type: "jump" });
        } else {
          this.actions.push({
            type: "move",
            direction: this.number(
              this.evaluate(instruction.enqueue.move.direction, input),
            ),
            distance: this.number(
              this.evaluate(instruction.enqueue.move.distance, input),
            ),
            speed: this.number(
              this.evaluate(instruction.enqueue.move.speed, input),
            ),
          });
        }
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
