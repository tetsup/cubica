import { ObjectInstance } from "../object/object-instance.ts";
import { Section } from "./section.ts";

export interface ChunkDimensions {
  readonly x: number;
  readonly y: number;
  readonly sectionHeight: number;
}

export const DEFAULT_CHUNK_DIMENSIONS: ChunkDimensions = Object.freeze({
  x: 32,
  y: 32,
  sectionHeight: 16,
});

export class Chunk {
  readonly x: number;
  readonly y: number;
  readonly dimensions: ChunkDimensions;
  private readonly sections = new Map<number, Section>();
  private readonly objects = new Map<string, ObjectInstance>();

  constructor(
    x: number,
    y: number,
    dimensions: ChunkDimensions = DEFAULT_CHUNK_DIMENSIONS,
  ) {
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
      throw new RangeError("Chunk coordinates must be safe integers");
    }
    if (
      ![dimensions.x, dimensions.y, dimensions.sectionHeight].every(
        (value) => Number.isSafeInteger(value) && value > 0,
      )
    ) {
      throw new RangeError("Chunk dimensions must be positive safe integers");
    }
    this.x = x;
    this.y = y;
    this.dimensions = { ...dimensions };
  }

  addObject(object: ObjectInstance): void {
    const anchor = object.transform.position;
    if (
      Math.floor(anchor.x / this.dimensions.x) !== this.x ||
      Math.floor(anchor.y / this.dimensions.y) !== this.y
    ) {
      throw new RangeError(
        `Object anchor does not belong to chunk (${this.x}, ${this.y}): ${object.id}`,
      );
    }
    if (this.objects.has(object.id))
      throw new Error(`Object instance already exists in chunk: ${object.id}`);
    const position = object.transform.position;
    const sectionZ = Math.floor(position.z / this.dimensions.sectionHeight);
    let section = this.sections.get(sectionZ);
    if (!section) {
      section = new Section(
        this.x,
        this.y,
        sectionZ,
        this.dimensions.sectionHeight,
      );
      this.sections.set(sectionZ, section);
    }
    section.addObject(object);
    this.objects.set(object.id, object);
  }

  removeObject(objectId: string): boolean {
    if (!this.objects.delete(objectId)) return false;
    for (const [z, section] of this.sections) {
      section.removeObject(objectId);
      if (section.size === 0) this.sections.delete(z);
    }
    return true;
  }

  getSection(z: number): Section | undefined {
    return this.sections.get(z);
  }
  get sectionsView(): readonly Section[] {
    return [...this.sections.values()].sort((a, b) => a.z - b.z);
  }
  get objectsView(): readonly ObjectInstance[] {
    return [...this.objects.values()];
  }
  get size(): number {
    return this.objects.size;
  }
}
