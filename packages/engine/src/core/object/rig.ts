import { Part } from "./part.ts";

export class Rig {
  private readonly parts = new Map<string, Part>();
  private readonly parents = new Map<string, string | null>();

  addPart(part: Part, parentId: string | null = null): void {
    if (this.parts.has(part.id)) {
      throw new Error(`Part already exists in rig: ${part.id}`);
    }
    if (parentId !== null && !this.parts.has(parentId)) {
      throw new Error(`Parent part does not exist: ${parentId}`);
    }

    this.parts.set(part.id, part);
    this.parents.set(part.id, parentId);
  }

  setParent(partId: string, parentId: string | null): void {
    this.requirePart(partId);
    if (parentId !== null) {
      this.requirePart(parentId);
      if (partId === parentId || this.isDescendant(parentId, partId)) {
        throw new Error("Rig hierarchy must not contain cycles");
      }
    }
    this.parents.set(partId, parentId);
  }

  removePart(partId: string): boolean {
    if (!this.parts.has(partId)) return false;
    if (this.getChildren(partId).length > 0) {
      throw new Error(`Cannot remove a part that has children: ${partId}`);
    }
    this.parents.delete(partId);
    return this.parts.delete(partId);
  }

  getPart(partId: string): Part | undefined {
    return this.parts.get(partId);
  }

  getParent(partId: string): Part | undefined {
    this.requirePart(partId);
    const parentId = this.parents.get(partId);
    return parentId ? this.parts.get(parentId) : undefined;
  }

  getChildren(partId: string): Part[] {
    this.requirePart(partId);
    return [...this.parts.values()].filter(
      (part) => this.parents.get(part.id) === partId,
    );
  }

  get roots(): Part[] {
    return [...this.parts.values()].filter(
      (part) => this.parents.get(part.id) === null,
    );
  }

  get size(): number {
    return this.parts.size;
  }

  private requirePart(partId: string): Part {
    const part = this.parts.get(partId);
    if (!part) throw new Error(`Part does not exist in rig: ${partId}`);
    return part;
  }

  private isDescendant(candidateId: string, ancestorId: string): boolean {
    let currentId: string | null | undefined = candidateId;
    while (currentId !== null && currentId !== undefined) {
      if (currentId === ancestorId) return true;
      currentId = this.parents.get(currentId);
    }
    return false;
  }
}
