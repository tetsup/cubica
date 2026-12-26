export type CharacterAction =
  | {
      readonly type: "move";
      readonly direction: number;
      readonly distance: number;
      readonly speed: number;
    }
  | { readonly type: "jump" };

const EPSILON = 1e-8;

/** FIFO queue of resolved, low-level character actions. */
export class CharacterActionQueue {
  private readonly actions: CharacterAction[] = [];

  get length(): number {
    return this.actions.length;
  }

  enqueue(action: CharacterAction): void {
    if (action.type === "move") {
      if (
        ![action.direction, action.distance, action.speed].every(
          Number.isFinite,
        ) ||
        action.distance <= 0 ||
        action.speed <= 0
      ) {
        throw new RangeError(
          "Move actions require finite positive distance and speed",
        );
      }
      this.actions.push({ ...action });
      return;
    }
    this.actions.push({ type: "jump" });
  }

  peek(): CharacterAction | undefined {
    return this.actions[0];
  }

  shift(): CharacterAction | undefined {
    return this.actions.shift();
  }

  /** Consumes actual movement and drops the command when collision blocks it. */
  consumeMove(distance: number, blocked: boolean): void {
    const action = this.actions[0];
    if (!action || action.type !== "move")
      throw new Error("The next queued action is not a move");
    if (!Number.isFinite(distance) || distance < 0)
      throw new RangeError(
        "Consumed movement distance must be non-negative and finite",
      );
    const remaining = action.distance - distance;
    if (blocked || remaining <= EPSILON) {
      this.actions.shift();
      return;
    }
    this.actions[0] = { ...action, distance: remaining };
  }

  clearMoves(): void {
    for (let index = this.actions.length - 1; index >= 0; index -= 1) {
      if (this.actions[index]?.type === "move") this.actions.splice(index, 1);
    }
  }

  clear(): void {
    this.actions.length = 0;
  }
}
