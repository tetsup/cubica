import type {
  TransformDocument,
  Vector3Tuple,
} from "../math/transform-document.ts";
import type { VoxelGridDocument } from "../voxel/voxel-grid-document.ts";

/** Part names are stable identifiers used by joints, motions, and scripts. */
export interface AssemblyPartDefinition {
  readonly origin: Vector3Tuple;
  readonly transform?: TransformDocument;
  /** Imported grid data is embedded by value; there is no source Part reference. */
  readonly grid: VoxelGridDocument;
}

interface JointBaseDefinition {
  readonly parent: string;
  readonly child: string;
  readonly anchor: Vector3Tuple;
}

export interface FixedJointDefinition extends JointBaseDefinition {
  readonly type: "fixed";
}

export interface RevoluteJointDefinition extends JointBaseDefinition {
  readonly type: "revolute";
  readonly axis: Vector3Tuple;
  readonly limits?: readonly [number, number];
  readonly initialValue?: number;
}

export interface PrismaticJointDefinition extends JointBaseDefinition {
  readonly type: "prismatic";
  readonly axis: Vector3Tuple;
  readonly limits?: readonly [number, number];
  readonly initialValue?: number;
}

/** Joint names are stable identifiers used by motions and scripts. */
export type AssemblyJointDefinition =
  FixedJointDefinition | RevoluteJointDefinition | PrismaticJointDefinition;

/** Inline Assembly data. Part and Joint record keys are their script-visible names. */
export interface AssemblyDefinition {
  readonly parts: Readonly<Record<string, AssemblyPartDefinition>>;
  readonly joints: Readonly<Record<string, AssemblyJointDefinition>>;
}

export interface AssemblyDefinitionDocument {
  readonly version: 1;
  readonly kind: "object-assembly";
  readonly id: string;
  readonly name: string;
  readonly assembly: AssemblyDefinition;
}
