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

export const DEFAULT_CHARACTER_BODY: CharacterBody = Object.freeze({
  width: 1,
  depth: 1,
  height: 2,
});

export const DEFAULT_STEP_HEIGHT = 0.5;
const EPSILON = 1e-8;
const MAX_SUBSTEP = 0.1;

/** Block-level collision world with a horizontal spatial index. */
export class BlockCollisionWorld {
  private readonly boxes: readonly CollisionBox[];
  private readonly buckets = new Map<string, number[]>();

  constructor(boxes: readonly CollisionBox[]) {
    this.boxes = boxes.map((box) => ({ ...box }));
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

    const steps = Math.max(1, Math.ceil(distance / MAX_SUBSTEP));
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

      if (this.canOccupy(candidate, body)) {
        candidate.z =
          this.findSupportHeight(candidate, body, stepHeight) ?? current.z;
      } else {
        const steppedHeight = this.findStepHeight(
          candidate,
          current.z,
          body,
          stepHeight,
        );
        if (steppedHeight === undefined) {
          blocked = true;
          break;
        }
        candidate.z = steppedHeight;
      }

      if (!this.canOccupy(candidate, body)) {
        blocked = true;
        break;
      }
      current = candidate;
    }

    return { position: current, blocked };
  }

  private canOccupy(position: CharacterPosition, body: CharacterBody): boolean {
    const bounds = this.characterBounds(position, body);
    return this.query(bounds).every((box) => !overlaps(bounds, box));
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
      maxZ: position.z + body.height,
    };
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
