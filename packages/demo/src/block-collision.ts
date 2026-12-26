export interface CollisionBox {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

export interface CharacterPosition {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface CharacterDisplacement {
  readonly x: number;
  readonly y: number;
}

export interface CharacterBody {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

export interface CollisionMoveResult {
  readonly position: CharacterPosition;
  readonly blocked: boolean;
}

export interface VerticalMoveResult {
  readonly position: CharacterPosition;
  readonly grounded: boolean;
  readonly hitCeiling: boolean;
}

export const DEFAULT_CHARACTER_BODY: CharacterBody = Object.freeze({
  width: 1,
  depth: 1,
  height: 2,
});

export const DEFAULT_STEP_HEIGHT = 0.5;
export interface CharacterPhysicsSettings {
  readonly jumpHeight: number;
  readonly gravity: number;
  /** Maximum downward speed in blocks per second. */
  readonly terminalVelocity: number;
}

export const DEFAULT_CHARACTER_PHYSICS: CharacterPhysicsSettings =
  Object.freeze({
    jumpHeight: 1.1,
    gravity: 24,
    terminalVelocity: 20,
  });

export function jumpVelocity(settings: CharacterPhysicsSettings): number {
  return Math.sqrt(2 * settings.gravity * settings.jumpHeight);
}

export function applyGravity(
  verticalVelocity: number,
  settings: CharacterPhysicsSettings,
  delta: number,
): number {
  return Math.max(
    -settings.terminalVelocity,
    verticalVelocity - settings.gravity * delta,
  );
}

export function restoreBelowVoid(
  position: CharacterPosition,
  respawnPosition: CharacterPosition,
  voidLevel = 0,
): CharacterPosition {
  return position.z < voidLevel ? { ...respawnPosition } : { ...position };
}
export const VERTICAL_COLLISION_TOLERANCE = 0.3;
const EPSILON = 1e-8;
const MAX_HORIZONTAL_SUBSTEP = 0.1;
const MAX_VERTICAL_SUBSTEP = 0.05;
const GROUND_SNAP_DISTANCE = 0.025;

/** Block-level collision world with a horizontal spatial index. */
export class BlockCollisionWorld {
  private readonly boxes: CollisionBox[] = [];
  private readonly buckets = new Map<string, number[]>();

  constructor(boxes: readonly CollisionBox[]) {
    for (const box of boxes) this.addBox(box);
  }

  /** Adds a solid box and updates the horizontal spatial index. */
  addBox(box: CollisionBox): void {
    if (
      ![box.minX, box.minY, box.minZ, box.maxX, box.maxY, box.maxZ].every(
        Number.isFinite,
      ) ||
      box.minX >= box.maxX ||
      box.minY >= box.maxY ||
      box.minZ > box.maxZ
    ) {
      throw new RangeError("Collision box bounds must be finite and non-empty");
    }
    const index = this.boxes.length;
    this.boxes.push({ ...box });
    const minX = Math.floor(box.minX);
    const maxX = Math.floor(box.maxX - EPSILON);
    const minY = Math.floor(box.minY);
    const maxY = Math.floor(box.maxY - EPSILON);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const key = `${x},${y}`;
        const bucket = this.buckets.get(key) ?? [];
        bucket.push(index);
        this.buckets.set(key, bucket);
      }
    }
  }

  /** Removes the most recently added box with exactly matching bounds. */
  removeBox(box: CollisionBox): boolean {
    let index = -1;
    for (
      let candidateIndex = this.boxes.length - 1;
      candidateIndex >= 0;
      candidateIndex -= 1
    ) {
      const candidate = this.boxes[candidateIndex];
      if (
        candidate.minX === box.minX &&
        candidate.minY === box.minY &&
        candidate.minZ === box.minZ &&
        candidate.maxX === box.maxX &&
        candidate.maxY === box.maxY &&
        candidate.maxZ === box.maxZ
      ) {
        index = candidateIndex;
        break;
      }
    }
    if (index < 0) return false;
    this.boxes.splice(index, 1);
    this.rebuildBuckets();
    return true;
  }

  private rebuildBuckets(): void {
    this.buckets.clear();
    this.boxes.forEach((box, index) => {
      const minX = Math.floor(box.minX);
      const maxX = Math.floor(box.maxX - EPSILON);
      const minY = Math.floor(box.minY);
      const maxY = Math.floor(box.maxY - EPSILON);
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const key = `${x},${y}`;
          const bucket = this.buckets.get(key) ?? [];
          bucket.push(index);
          this.buckets.set(key, bucket);
        }
      }
    });
  }

  get blockCount(): number {
    return this.boxes.length;
  }

  move(
    position: CharacterPosition,
    displacement: CharacterDisplacement,
    body: CharacterBody = DEFAULT_CHARACTER_BODY,
    stepHeight = DEFAULT_STEP_HEIGHT,
  ): CollisionMoveResult {
    const distance = Math.hypot(displacement.x, displacement.y);
    if (distance === 0) return { position: { ...position }, blocked: false };

    const steps = Math.max(1, Math.ceil(distance / MAX_HORIZONTAL_SUBSTEP));
    const deltaX = displacement.x / steps;
    const deltaY = displacement.y / steps;
    let current = { ...position };
    let blocked = false;

    for (let index = 0; index < steps; index += 1) {
      const candidate = {
        x: current.x + deltaX,
        y: current.y + deltaY,
        z: current.z,
      };

      const diagonalPosition = this.resolveHorizontalStep(
        candidate,
        current.z,
        body,
        stepHeight,
      );
      if (diagonalPosition !== undefined) {
        current = diagonalPosition;
        continue;
      }

      // If the diagonal is blocked, resolve each axis independently so the
      // character can slide along a wall instead of stopping at the corner.
      const xPosition = this.resolveHorizontalStep(
        { ...current, x: current.x + deltaX },
        current.z,
        body,
        stepHeight,
      );
      if (xPosition === undefined) {
        blocked = true;
      } else {
        current = xPosition;
      }

      const yPosition = this.resolveHorizontalStep(
        { ...current, y: current.y + deltaY },
        current.z,
        body,
        stepHeight,
      );
      if (yPosition === undefined) {
        blocked = true;
      } else {
        current = yPosition;
      }
    }

    return { position: current, blocked };
  }

  private resolveHorizontalStep(
    candidate: CharacterPosition,
    currentZ: number,
    body: CharacterBody,
    stepHeight: number,
  ): CharacterPosition | undefined {
    if (this.canOccupy(candidate, body)) {
      const supportedZ =
        this.findSupportHeight(candidate, body, stepHeight) ?? currentZ;
      const supported = { ...candidate, z: supportedZ };
      return this.canOccupy(supported, body) ? supported : undefined;
    }

    const steppedHeight = this.findStepHeight(
      candidate,
      currentZ,
      body,
      stepHeight,
    );
    if (steppedHeight === undefined) return undefined;

    const stepped = { ...candidate, z: steppedHeight };
    return this.canOccupy(stepped, body) ? stepped : undefined;
  }

  /** Sweeps vertically so floors and ceilings cannot be crossed between frames. */
  moveVertical(
    position: CharacterPosition,
    displacementZ: number,
    body: CharacterBody = DEFAULT_CHARACTER_BODY,
  ): VerticalMoveResult {
    if (Math.abs(displacementZ) <= EPSILON) {
      return {
        position: { ...position },
        grounded: this.hasSupport(position, body),
        hitCeiling: false,
      };
    }

    const steps = Math.max(
      1,
      Math.ceil(Math.abs(displacementZ) / MAX_VERTICAL_SUBSTEP),
    );
    const deltaZ = displacementZ / steps;
    let current = { ...position };

    for (let index = 0; index < steps; index += 1) {
      const candidate = { ...current, z: current.z + deltaZ };
      if (this.canOccupy(candidate, body)) {
        current = candidate;
        continue;
      }

      if (deltaZ < 0) {
        const floor = this.findFloorBetween(current, candidate, body);
        if (floor !== undefined) {
          return {
            position: { ...current, z: floor },
            grounded: true,
            hitCeiling: false,
          };
        }
      } else {
        const ceiling = this.findCeilingBetween(current, candidate, body);
        if (ceiling !== undefined) {
          return {
            position: { ...current, z: ceiling - body.height },
            grounded: false,
            hitCeiling: true,
          };
        }
      }

      return {
        position: current,
        grounded: deltaZ < 0 && this.hasSupport(current, body),
        hitCeiling: deltaZ > 0,
      };
    }

    return {
      position: current,
      grounded: deltaZ < 0 && this.hasSupport(current, body),
      hitCeiling: false,
    };
  }

  obstacleHeight(
    position: CharacterPosition,
    direction: CharacterDisplacement,
    body: CharacterBody = DEFAULT_CHARACTER_BODY,
    lookAhead = 0.8,
  ): number {
    const length = Math.hypot(direction.x, direction.y);
    if (length <= EPSILON || !Number.isFinite(lookAhead) || lookAhead <= 0)
      return 0;
    const center = {
      x: position.x + (direction.x / length) * (body.width / 2 + lookAhead),
      y: position.y + (direction.y / length) * (body.depth / 2 + lookAhead),
    };
    const bounds: CollisionBox = {
      minX: center.x - body.width / 2,
      maxX: center.x + body.width / 2,
      minY: center.y - body.depth / 2,
      maxY: center.y + body.depth / 2,
      minZ: position.z + EPSILON,
      maxZ: position.z + body.height,
    };
    return this.query(bounds).reduce((height, box) => {
      if (
        !overlapsHorizontal(bounds, box) ||
        box.maxZ <= position.z + EPSILON ||
        box.minZ >= position.z + body.height
      )
        return height;
      return Math.max(height, box.maxZ - position.z);
    }, 0);
  }

  hasSupport(
    position: CharacterPosition,
    body: CharacterBody = DEFAULT_CHARACTER_BODY,
  ): boolean {
    const bounds = this.characterBounds(position, body);
    return this.query({
      ...bounds,
      minZ: position.z - GROUND_SNAP_DISTANCE,
      maxZ: position.z + GROUND_SNAP_DISTANCE,
    }).some(
      (box) =>
        overlapsHorizontal(bounds, box) &&
        Math.abs(box.maxZ - position.z) <= GROUND_SNAP_DISTANCE,
    );
  }

  private canOccupy(position: CharacterPosition, body: CharacterBody): boolean {
    const bounds = this.characterBounds(position, body);
    return this.query(bounds).every((box) => !overlaps(bounds, box));
  }

  private findFloorBetween(
    current: CharacterPosition,
    candidate: CharacterPosition,
    body: CharacterBody,
  ): number | undefined {
    const bounds = this.characterBounds(candidate, body);
    const floors = this.query({
      ...bounds,
      minZ: candidate.z - EPSILON,
      maxZ: current.z + EPSILON,
    })
      .filter(
        (box) =>
          overlapsHorizontal(bounds, box) &&
          box.maxZ <= current.z + EPSILON &&
          box.maxZ >= candidate.z - EPSILON,
      )
      .sort((a, b) => b.maxZ - a.maxZ);

    return floors.find((box) =>
      this.canOccupy({ ...candidate, z: box.maxZ }, body),
    )?.maxZ;
  }

  private findCeilingBetween(
    current: CharacterPosition,
    candidate: CharacterPosition,
    body: CharacterBody,
  ): number | undefined {
    const bounds = this.characterBounds(candidate, body);
    const currentTop = this.collisionTop(current.z, body);
    const candidateTop = this.collisionTop(candidate.z, body);
    const ceilings = this.query({
      ...bounds,
      minZ: currentTop - EPSILON,
      maxZ: candidateTop + EPSILON,
    })
      .filter(
        (box) =>
          overlapsHorizontal(bounds, box) &&
          box.minZ >= currentTop - EPSILON &&
          box.minZ <= candidateTop + EPSILON,
      )
      .sort((a, b) => a.minZ - b.minZ);

    return ceilings[0]?.minZ;
  }

  private findStepHeight(
    position: CharacterPosition,
    currentZ: number,
    body: CharacterBody,
    stepHeight: number,
  ): number | undefined {
    const bounds = this.characterBounds(position, body);
    const candidates = this.query({
      ...bounds,
      minZ: currentZ,
      maxZ: currentZ + stepHeight,
    })
      .filter(
        (box) =>
          overlapsHorizontal(bounds, box) &&
          box.minZ < currentZ + stepHeight + EPSILON &&
          box.maxZ > currentZ + EPSILON &&
          box.maxZ <= currentZ + stepHeight + EPSILON,
      )
      .sort((a, b) => b.maxZ - a.maxZ);

    for (const box of candidates) {
      const stepped = { ...position, z: box.maxZ };
      if (this.canOccupy(stepped, body)) return box.maxZ;
    }
    return undefined;
  }

  private findSupportHeight(
    position: CharacterPosition,
    body: CharacterBody,
    stepHeight: number,
  ): number | undefined {
    const bounds = this.characterBounds(position, body);
    const candidates = this.query({
      ...bounds,
      minZ: position.z - stepHeight,
      maxZ: position.z + stepHeight,
    })
      .filter(
        (box) =>
          overlapsHorizontal(bounds, box) &&
          box.minZ < position.z + EPSILON &&
          box.maxZ >= position.z - stepHeight - EPSILON &&
          box.maxZ <= position.z + stepHeight + EPSILON,
      )
      .sort((a, b) => b.maxZ - a.maxZ);

    for (const box of candidates) {
      const supported = { ...position, z: box.maxZ };
      if (this.canOccupy(supported, body)) return box.maxZ;
    }
    return undefined;
  }

  private characterBounds(
    position: CharacterPosition,
    body: CharacterBody,
  ): CollisionBox {
    return {
      minX: position.x - body.width / 2,
      maxX: position.x + body.width / 2,
      minY: position.y - body.depth / 2,
      maxY: position.y + body.depth / 2,
      minZ: position.z,
      maxZ: this.collisionTop(position.z, body),
    };
  }

  private collisionTop(z: number, body: CharacterBody): number {
    const top = z + body.height;
    const integer = Math.floor(top);
    return top - integer <= VERTICAL_COLLISION_TOLERANCE ? integer : top;
  }

  private query(bounds: CollisionBox): CollisionBox[] {
    const minX = Math.floor(bounds.minX);
    const maxX = Math.floor(bounds.maxX - EPSILON);
    const minY = Math.floor(bounds.minY);
    const maxY = Math.floor(bounds.maxY - EPSILON);
    const indices = new Set<number>();
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        for (const index of this.buckets.get(`${x},${y}`) ?? [])
          indices.add(index);
      }
    }
    return [...indices].map((index) => this.boxes[index]!);
  }
}

function overlaps(a: CollisionBox, b: CollisionBox): boolean {
  return (
    overlapsHorizontal(a, b) &&
    a.minZ < b.maxZ - EPSILON &&
    a.maxZ > b.minZ + EPSILON
  );
}

function overlapsHorizontal(a: CollisionBox, b: CollisionBox): boolean {
  return (
    a.minX < b.maxX - EPSILON &&
    a.maxX > b.minX + EPSILON &&
    a.minY < b.maxY - EPSILON &&
    a.maxY > b.minY + EPSILON
  );
}
