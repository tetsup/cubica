import { ObjectInstance } from "../object/object-instance.ts";
import {
  Chunk,
  DEFAULT_CHUNK_DIMENSIONS,
  type ChunkDimensions,
} from "./chunk.ts";

export class Space {
  private readonly chunks = new Map<string, Chunk>();
  private readonly objects = new Map<string, ObjectInstance>();
  readonly chunkDimensions: ChunkDimensions;

  constructor(chunkDimensions: ChunkDimensions = DEFAULT_CHUNK_DIMENSIONS) {
    if (
      ![
        chunkDimensions.x,
        chunkDimensions.y,
        chunkDimensions.sectionHeight,
      ].every((value) => Number.isSafeInteger(value) && value > 0)
    ) {
      throw new RangeError("Chunk dimensions must be positive safe integers");
    }
    this.chunkDimensions = { ...chunkDimensions };
  }

  addObject(object: ObjectInstance): void {
    if (this.objects.has(object.id))
      throw new Error(`Object instance already exists in space: ${object.id}`);
    const position = object.transform.position;
    const x = Math.floor(position.x / this.chunkDimensions.x);
    const y = Math.floor(position.y / this.chunkDimensions.y);
    const key = `${x},${y}`;
    let chunk = this.chunks.get(key);
    if (!chunk) {
      chunk = new Chunk(x, y, this.chunkDimensions);
    }
    chunk.addObject(object);
    if (!this.chunks.has(key)) this.chunks.set(key, chunk);
    this.objects.set(object.id, object);
  }

  addChunk(chunk: Chunk): void {
    const key = `${chunk.x},${chunk.y}`;
    if (this.chunks.has(key))
      throw new Error(`Chunk already exists in space: ${key}`);
    if (
      chunk.dimensions.x !== this.chunkDimensions.x ||
      chunk.dimensions.y !== this.chunkDimensions.y ||
      chunk.dimensions.sectionHeight !== this.chunkDimensions.sectionHeight
    ) {
      throw new RangeError(
        "Chunk dimensions do not match the space dimensions",
      );
    }
    for (const object of chunk.objectsView) {
      if (this.objects.has(object.id))
        throw new Error(
          `Object instance already exists in space: ${object.id}`,
        );
    }
    this.chunks.set(key, chunk);
    for (const object of chunk.objectsView) this.objects.set(object.id, object);
  }

  removeChunk(x: number, y: number): boolean {
    const key = `${x},${y}`;
    const chunk = this.chunks.get(key);
    if (!chunk) return false;
    this.chunks.delete(key);
    for (const object of chunk.objectsView) this.objects.delete(object.id);
    return true;
  }

  removeObject(objectId: string): boolean {
    if (!this.objects.delete(objectId)) return false;
    for (const [key, chunk] of this.chunks) {
      chunk.removeObject(objectId);
      if (chunk.size === 0) this.chunks.delete(key);
    }
    return true;
  }

  getObject(objectId: string): ObjectInstance | undefined {
    return this.objects.get(objectId);
  }
  getChunk(x: number, y: number): Chunk | undefined {
    return this.chunks.get(`${x},${y}`);
  }
  get chunksView(): readonly Chunk[] {
    return [...this.chunks.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  }
  get objectsView(): readonly ObjectInstance[] {
    return [...this.objects.values()];
  }
  get size(): number {
    return this.objects.size;
  }
}
