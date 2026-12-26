import { worldDirectionFromAngle } from "./math/world-coordinate-system.ts";

/** Angles use degrees in the world XY plane: +X is 0° and positive is counterclockwise. */
export type BehaviorInstruction =
  | { type: "set-movement-from-input" }
  | { type: "jump-if-pressed" }
  | { type: "yield" };

export type BehaviorInput = {
  /** Camera-relative input axes: +Y is forward and -X is left. */
  readonly movement: { readonly x: number; readonly y: number };
  /** Camera heading in world degrees, measured counterclockwise from +X. */
  readonly cameraAngle: number;
  readonly jumpPressed: boolean;
};

export type MovementCommand = {
  readonly directionAngle: number;
  readonly speed: number;
};

export type BehaviorOutput = {
  readonly movement: MovementCommand;
  readonly jumpRequested: boolean;
};

/** A small cooperative interpreter. A yield ends the current frame's execution. */
export class BehaviorRuntime {
  private programCounter = 0;
  private movement: MovementCommand = { directionAngle: 0, speed: 0 };

  constructor(
    private readonly program: readonly BehaviorInstruction[],
    private readonly maximumMoveSpeed: number,
  ) {
    if (program.length === 0)
      throw new Error("Behavior program cannot be empty");
    if (!Number.isFinite(maximumMoveSpeed) || maximumMoveSpeed < 0)
      throw new Error("Maximum movement speed must be a non-negative number");
    if (program[program.length - 1]?.type !== "yield")
      throw new Error("Behavior program must end with a yield instruction");
  }

  step(input: BehaviorInput): BehaviorOutput {
    let jumpRequested = false;
    let executed = 0;

    while (executed < this.program.length) {
      const instruction = this.program[this.programCounter];
      this.programCounter = (this.programCounter + 1) % this.program.length;
      executed += 1;

      switch (instruction.type) {
        case "set-movement-from-input": {
          const x = input.movement.x;
          const y = input.movement.y;
          const strength = Math.min(1, Math.hypot(x, y));
          this.movement = {
            directionAngle:
              strength === 0
                ? this.movement.directionAngle
                : input.cameraAngle + (Math.atan2(-x, y) * 180) / Math.PI,
            speed: this.maximumMoveSpeed * strength,
          };
          break;
        }
        case "jump-if-pressed":
          jumpRequested = input.jumpPressed;
          break;
        case "yield":
          return { movement: this.movement, jumpRequested };
      }
    }

    throw new Error(
      "Behavior program did not yield within one execution cycle",
    );
  }
}

/** The player is controlled by the same script runtime used by future mob behaviors. */
export const PLAYER_CONTROL_SCRIPT: readonly BehaviorInstruction[] = [
  { type: "set-movement-from-input" },
  { type: "jump-if-pressed" },
  { type: "yield" },
];
