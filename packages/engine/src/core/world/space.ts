import { ObjectInstance } from "../object/object-instance.ts";

export class Space {
  private readonly objects = new Map<string, ObjectInstance>();

  addObject(object: ObjectInstance): void {
    if (this.objects.has(object.id)) {
      throw new Error(`Object instance already exists in space: ${object.id}`);
    }
    this.objects.set(object.id, object);
  }

  removeObject(objectId: string): boolean {
    return this.objects.delete(objectId);
  }

  getObject(objectId: string): ObjectInstance | undefined {
    return this.objects.get(objectId);
  }

  get objectsView(): readonly ObjectInstance[] {
    return [...this.objects.values()];
  }

  get size(): number {
    return this.objects.size;
  }
}
