import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  VoxelAssembly,
  VoxelGrid,
  VoxelGridPlacement,
  identityTransform,
  type Transform,
  type VoxelMaterialDefinition,
} from "@cubica/engine";
import { createThreeMesh } from "@cubica/renderer";
import { ViewportCameraControls } from "./viewport-camera-controls.ts";

interface SavedGridSummary {
  id: string;
  name: string;
}

interface AssemblyPart {
  id: number;
  name: string;
  grid: VoxelGrid;
  placement: VoxelGridPlacement;
}

export type AssemblyJointType = "fixed" | "slide" | "rotation";

export interface AssemblyJointDefinition {
  parentPartId: number;
  childPartId: number;
  type: AssemblyJointType;
  pivotInChildLocal: THREE.Vector3;
  axisInChildLocal: THREE.Vector3;
  zeroTransformInParent: Transform;
}

interface SavedGridDocument {
  size: { x: number; y: number; z: number };
  materials: VoxelMaterialDefinition[];
  voxels: number[];
}

function createEditorShell(): HTMLElement {
  const root = document.createElement("section");
  root.className = "voxel-assembly-editor";
  root.id = "voxel-assembly-editor";
  root.hidden = true;
  root.innerHTML = `
    <div class="voxel-assembly-editor-panel" role="dialog" aria-modal="true" aria-labelledby="voxel-assembly-editor-title">
      <header class="voxel-assembly-editor-header">
        <div><span class="eyebrow">ASSET EDITOR</span><h2 id="voxel-assembly-editor-title">VoxelAssembly Editor <small>Parts: <output id="assembly-part-count">0</output></small></h2></div>
        <button class="voxel-grid-close" type="button" aria-label="Close editor">×</button>
      </header>
      <div class="voxel-assembly-editor-body">
        <div class="voxel-grid-preview voxel-assembly-preview" id="voxel-assembly-preview">
          <div class="voxel-grid-preview-hint">Drag to orbit · Pinch or wheel to zoom</div>
        </div>
        <aside class="voxel-assembly-tools">
          <section class="assembly-catalog">
            <div class="assembly-section-heading"><h3>Add parts</h3><span id="assembly-catalog-count">Loading…</span></div>
            <input id="assembly-search" type="search" placeholder="Search saved VoxelGrids" autocomplete="off" aria-label="Search saved VoxelGrids">
            <div id="assembly-search-results" class="assembly-search-results" role="list" aria-live="polite"></div>
          </section>
          <section class="assembly-parts-section">
            <div class="assembly-section-heading"><h3>Assembly parts</h3><span>Grid snapped</span></div>
            <div id="assembly-parts-list" class="assembly-parts-list"><p class="assembly-empty">No parts added yet</p></div>
          </section>
          <section class="assembly-transform-section">
            <div class="assembly-section-heading"><h3>Part transform</h3><span id="assembly-selected-name">No selection</span></div>
            <div class="assembly-transform-fields">
              <label>X <input data-transform="x" type="number" step="1" value="0" disabled></label>
              <label>Y <input data-transform="y" type="number" step="1" value="0" disabled></label>
              <label>Z <input data-transform="z" type="number" step="1" value="0" disabled></label>
              <label>Rotate X <input data-transform="rx" type="number" step="15" value="0" disabled></label>
              <label>Rotate Y <input data-transform="ry" type="number" step="15" value="0" disabled></label>
              <label>Rotate Z <input data-transform="rz" type="number" step="15" value="0" disabled></label>
            </div>
            <p class="assembly-transform-hint">Position snaps to 1 voxel. Rotation is entered in degrees.</p>
          </section>
          <section class="assembly-joint-section" id="assembly-joint-section" hidden>
            <div class="assembly-section-heading"><h3>Joint</h3><span id="assembly-joint-child-name">Select a child part</span></div>
            <label class="assembly-joint-type-field">Connection type
              <select id="joint-kind">
                <option value="fixed">Rigid (fixed)</option>
                <option value="slide">Slide</option>
                <option value="rotation">Rotation</option>
              </select>
            </label>
            <label class="assembly-joint-parent-field">Parent object (fixed)
              <select id="joint-parent"></select>
            </label>
            <fieldset id="joint-slide-fields" class="assembly-joint-axis-fields" hidden>
              <legend>Slide axis direction</legend>
              <div class="assembly-joint-origin assembly-joint-angle-fields">
                <label>θ · Azimuth<input id="joint-slide-theta" type="number" step="5" value="0"></label>
                <label>φ · Elevation<input id="joint-slide-phi" type="number" min="-90" max="90" step="5" value="0"></label>
              </div>
            </fieldset>
            <fieldset id="joint-rotation-fields" class="assembly-joint-axis-fields" hidden>
              <legend>Pivot point · child local coordinates</legend>
              <div class="assembly-joint-origin">
                <label>X<input data-joint="pivot-x" type="number" step="0.5" value="0"></label>
                <label>Y<input data-joint="pivot-y" type="number" step="0.5" value="0"></label>
                <label>Z<input data-joint="pivot-z" type="number" step="0.5" value="0"></label>
              </div>
              <div class="assembly-joint-origin assembly-joint-angle-fields">
                <label>θ · Azimuth<input id="joint-rotation-theta" type="number" step="5" value="0"></label>
                <label>φ · Elevation<input id="joint-rotation-phi" type="number" min="-90" max="90" step="5" value="90"></label>
              </div>
            </fieldset>
            <p id="assembly-joint-hint" class="assembly-transform-hint">The selected part is the child. Its Part Transform defines the zero pose.</p>
            <div id="assembly-joint-simulation" class="assembly-joint-simulation" hidden>
              <label for="joint-motion">Motion <output id="joint-motion-value">0°</output></label>
              <input id="joint-motion" type="range" min="-180" max="180" step="1" value="0">
              <div class="assembly-joint-range"><span>−180</span><span>0</span><span>+180</span></div>
            </div>
            <div id="assembly-joint-summary" class="assembly-joint-summary">Select an assembly part to configure its joint.</div>
          </section>
          <div id="assembly-editor-status" class="assembly-editor-status" role="status">Search and add saved VoxelGrids to begin.</div>
        </aside>
      </div>
    </div>`;
  document.body.append(root);
  return root;
}

export function parseGridDocument(value: unknown): SavedGridDocument {
  if (!value || typeof value !== "object") {
    throw new Error("Saved VoxelGrid document is missing");
  }
  const document = value as Partial<SavedGridDocument>;
  const size = document.size;
  const materials = document.materials;
  const voxels = document.voxels;
  if (
    !size ||
    ![size.x, size.y, size.z].every(
      (dimension) => Number.isSafeInteger(dimension) && dimension > 0,
    ) ||
    !Array.isArray(materials) ||
    !Array.isArray(voxels) ||
    voxels.length !== size.x * size.y * size.z ||
    !voxels.every(
      (voxel) => Number.isInteger(voxel) && voxel >= 0 && voxel <= 0xffff,
    )
  ) {
    throw new Error("Saved VoxelGrid data is invalid");
  }
  return { size, materials, voxels };
}

export function createPartHighlight(
  grid: VoxelGrid,
  transform: Transform,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(
    transform.position.x,
    transform.position.y,
    transform.position.z,
  );
  group.quaternion.set(
    transform.rotation.x,
    transform.rotation.y,
    transform.rotation.z,
    transform.rotation.w,
  );
  group.scale.set(transform.scale.x, transform.scale.y, transform.scale.z);

  const fillMaterial = new THREE.MeshBasicMaterial({
    color: 0xffd45a,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const fill = createThreeMesh(grid.build(), () => fillMaterial);
  fill.renderOrder = 2;
  group.add(fill);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(fill.geometry, 18),
    new THREE.LineBasicMaterial({
      color: 0xffd45a,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  edges.renderOrder = 3;
  group.add(edges);
  return group;
}

export function rotationAxisFromAngles(
  azimuthDegrees: number,
  elevationDegrees: number,
): THREE.Vector3 {
  if (![azimuthDegrees, elevationDegrees].every(Number.isFinite)) {
    throw new RangeError("Rotation axis angles must be finite numbers");
  }
  if (elevationDegrees < -90 || elevationDegrees > 90) {
    throw new RangeError(
      "Rotation axis elevation must be between -90 and 90 degrees",
    );
  }
  const azimuth = THREE.MathUtils.degToRad(azimuthDegrees);
  const elevation = THREE.MathUtils.degToRad(elevationDegrees);
  return new THREE.Vector3(
    Math.cos(elevation) * Math.cos(azimuth),
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
  ).normalize();
}

function matrixFromTransform(transform: Transform): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(
      transform.position.x,
      transform.position.y,
      transform.position.z,
    ),
    new THREE.Quaternion(
      transform.rotation.x,
      transform.rotation.y,
      transform.rotation.z,
      transform.rotation.w,
    ),
    new THREE.Vector3(transform.scale.x, transform.scale.y, transform.scale.z),
  );
}

function transformFromMatrix(matrix: THREE.Matrix4): Transform {
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  matrix.decompose(position, rotation, scale);
  return {
    position: { x: position.x, y: position.y, z: position.z },
    rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w },
    scale: { x: scale.x, y: scale.y, z: scale.z },
  };
}

export function createAssemblyJointDefinition(
  parentPartId: number,
  childPartId: number,
  type: AssemblyJointType,
  parentTransform: Transform,
  childTransform: Transform,
  pivotInChildLocal = new THREE.Vector3(),
  axisInChildLocal = new THREE.Vector3(1, 0, 0),
): AssemblyJointDefinition {
  if (parentPartId === childPartId)
    throw new RangeError("A joint requires two different objects");
  if (axisInChildLocal.lengthSq() === 0)
    throw new RangeError("Joint axis must be non-zero");
  return {
    parentPartId,
    childPartId,
    type,
    pivotInChildLocal: pivotInChildLocal.clone(),
    axisInChildLocal: axisInChildLocal.clone().normalize(),
    zeroTransformInParent: transformFromMatrix(
      matrixFromTransform(parentTransform)
        .invert()
        .multiply(matrixFromTransform(childTransform)),
    ),
  };
}

export function evaluateAssemblyJoint(
  parentTransform: Transform,
  joint: AssemblyJointDefinition,
  motion: number,
): Transform {
  if (!Number.isFinite(motion))
    throw new RangeError("Joint motion must be finite");
  const zero = joint.zeroTransformInParent;
  const position = new THREE.Vector3(
    zero.position.x,
    zero.position.y,
    zero.position.z,
  );
  const rotation = new THREE.Quaternion(
    zero.rotation.x,
    zero.rotation.y,
    zero.rotation.z,
    zero.rotation.w,
  );
  const scale = new THREE.Vector3(zero.scale.x, zero.scale.y, zero.scale.z);
  const axisInParent = joint.axisInChildLocal
    .clone()
    .applyQuaternion(rotation)
    .normalize();
  if (joint.type === "slide") {
    position.addScaledVector(axisInParent, motion);
  } else if (joint.type === "rotation") {
    const pivotInParent = joint.pivotInChildLocal
      .clone()
      .applyMatrix4(new THREE.Matrix4().compose(position, rotation, scale));
    const delta = new THREE.Quaternion().setFromAxisAngle(
      axisInParent,
      THREE.MathUtils.degToRad(motion),
    );
    rotation.premultiply(delta);
    position
      .copy(pivotInParent)
      .sub(
        joint.pivotInChildLocal
          .clone()
          .multiply(scale)
          .applyQuaternion(rotation),
      );
  }
  const childInParent = new THREE.Matrix4().compose(position, rotation, scale);
  return transformFromMatrix(
    matrixFromTransform(parentTransform).multiply(childInParent),
  );
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(
      object instanceof THREE.Mesh ||
      object instanceof THREE.LineSegments ||
      object instanceof THREE.Line
    ))
      return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    materials.forEach((material) => material.dispose());
  });
}

function materialForId(
  _id: number,
  definition?: VoxelMaterialDefinition,
): THREE.Material {
  const render = definition?.render;
  const transparent = render?.mode === "transparent";
  return new THREE.MeshStandardMaterial({
    color: render?.color ?? "#9299a5",
    roughness: transparent ? 0.2 : 0.82,
    transparent,
    opacity: transparent ? render.opacity : 1,
    depthWrite: !transparent,
    emissive: render?.emission?.color ?? "#000000",
    emissiveIntensity: render?.emission?.intensity ?? 0,
  });
}

export class VoxelAssemblyEditor {
  private readonly root = createEditorShell();
  private readonly preview = this.root.querySelector<HTMLElement>(
    "#voxel-assembly-preview",
  )!;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
  private readonly renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
  });
  private readonly controls: OrbitControls;
  private readonly cameraControls: ViewportCameraControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly assembly = new VoxelAssembly();
  private readonly parts: AssemblyPart[] = [];
  private readonly catalog: SavedGridSummary[] = [];
  private readonly searchInput =
    this.root.querySelector<HTMLInputElement>("#assembly-search")!;
  private readonly results = this.root.querySelector<HTMLElement>(
    "#assembly-search-results",
  )!;
  private readonly partsList = this.root.querySelector<HTMLElement>(
    "#assembly-parts-list",
  )!;
  private selectedPartId: number | null = null;
  private nextPartId = 1;
  private mesh: THREE.Mesh | null = null;
  private selectedHighlight: THREE.Group | null = null;
  private readonly jointHelpers = new THREE.Group();
  private readonly joints = new Map<number, AssemblyJointDefinition>();
  private readonly jointMotions = new Map<number, number>();
  private animationFrame = 0;
  private isOpen = false;

  constructor(openButton: HTMLButtonElement) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.preview.prepend(this.renderer.domElement);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(28, -34, 26);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 300;
    this.cameraControls = new ViewportCameraControls({
      container: this.preview,
      camera: this.camera,
      controls: this.controls,
      center: new THREE.Vector3(0, 0, 0),
      targetRange: { min: -128, max: 128 },
    });

    this.scene.add(this.jointHelpers);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x69717c, 2));
    const light = new THREE.DirectionalLight(0xffffff, 2.2);
    light.position.set(-20, -24, 30);
    this.scene.add(light);
    const floorGrid = new THREE.GridHelper(200, 200, 0x667080, 0x39414e);
    floorGrid.rotation.x = Math.PI / 2;
    floorGrid.position.z = -0.05;
    this.scene.add(floorGrid);

    this.controls.addEventListener("change", () => this.render());
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.preview);
    this.root
      .querySelector(".voxel-grid-close")!
      .addEventListener("click", () => this.close());
    this.root.addEventListener("click", (event) => {
      if (event.target === this.root) this.close();
    });
    openButton.addEventListener("click", () => this.open());
    this.searchInput.addEventListener("input", () =>
      this.renderSearchResults(),
    );
    this.root
      .querySelectorAll<HTMLInputElement>("[data-transform]")
      .forEach((input) => {
        input.addEventListener("change", () => this.updateSelectedTransform());
      });
    this.root
      .querySelector<HTMLSelectElement>("#joint-kind")!
      .addEventListener("change", (event) => {
        const child = this.parts.find(
          (part) => part.id === this.selectedPartId,
        );
        const kind = (event.currentTarget as HTMLSelectElement)
          .value as AssemblyJointType;
        this.loadJointFields(
          child ? this.joints.get(child.id) : undefined,
          kind,
        );
        this.updateSelectedJoint();
      });
    this.root
      .querySelector<HTMLSelectElement>("#joint-parent")!
      .addEventListener("change", () => this.updateSelectedJoint());
    this.root
      .querySelectorAll<HTMLInputElement>(
        "[data-joint], #joint-slide-theta, #joint-slide-phi, #joint-rotation-theta, #joint-rotation-phi",
      )
      .forEach((input) => {
        input.addEventListener("change", () => this.updateSelectedJoint());
      });
    this.root
      .querySelector<HTMLInputElement>("#joint-motion")!
      .addEventListener("input", (event) => {
        this.applyJointMotion(
          Number((event.currentTarget as HTMLInputElement).value),
        );
      });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.preview);
    this.resize();
    this.render();
  }

  private apiUrl(path = ""): string {
    return new URL(
      `${import.meta.env.BASE_URL}api/voxel-grids${path}`,
      window.location.origin,
    ).toString();
  }

  private async open(): Promise<void> {
    this.root.hidden = false;
    this.isOpen = true;
    await this.refreshCatalog();
    this.resize();
    this.render();
    if (!this.animationFrame) this.animate();
  }

  private close(): void {
    this.root.hidden = true;
    this.isOpen = false;
    cancelAnimationFrame(this.animationFrame);
    this.animationFrame = 0;
  }

  private async refreshCatalog(): Promise<void> {
    this.setStatus("Loading saved VoxelGrids…");
    try {
      const response = await fetch(this.apiUrl());
      if (!response.ok) throw new Error("Unable to list saved VoxelGrids");
      const result: unknown = await response.json();
      if (!Array.isArray(result)) throw new Error("Invalid VoxelGrid list");
      this.catalog.splice(0, this.catalog.length);
      for (const item of result) {
        if (
          item &&
          typeof item === "object" &&
          typeof item.id === "string" &&
          typeof item.name === "string"
        ) {
          this.catalog.push({ id: item.id, name: item.name });
        }
      }
      this.renderSearchResults();
      this.setStatus(
        this.catalog.length
          ? `${this.catalog.length} saved VoxelGrid(s) available.`
          : "No saved VoxelGrids. Create one in VoxelGrid Editor first.",
      );
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private renderSearchResults(): void {
    const query = this.searchInput.value.trim().toLocaleLowerCase();
    const matches = this.catalog.filter((item) =>
      item.name.toLocaleLowerCase().includes(query),
    );
    this.root.querySelector("#assembly-catalog-count")!.textContent =
      `${matches.length} / ${this.catalog.length}`;
    this.results.replaceChildren();
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.className = "assembly-empty";
      empty.textContent = this.catalog.length
        ? "No matching VoxelGrids"
        : "No saved VoxelGrids found";
      this.results.append(empty);
      return;
    }
    for (const item of matches) {
      const row = document.createElement("div");
      row.className = "assembly-catalog-item";
      row.setAttribute("role", "listitem");
      const name = document.createElement("span");
      name.textContent = item.name;
      const add = document.createElement("button");
      add.type = "button";
      add.textContent = "+ Add";
      add.addEventListener("click", () => void this.addPart(item));
      row.append(name, add);
      this.results.append(row);
    }
  }

  private async addPart(item: SavedGridSummary): Promise<void> {
    try {
      const response = await fetch(
        this.apiUrl(`/${encodeURIComponent(item.id)}`),
      );
      if (!response.ok) throw new Error(`Unable to load ${item.name}`);
      const saved: unknown = await response.json();
      if (!saved || typeof saved !== "object" || !("document" in saved)) {
        throw new Error(`Invalid saved VoxelGrid: ${item.name}`);
      }
      const document = parseGridDocument(saved.document);
      const grid = new VoxelGrid(
        document.size,
        Uint16Array.from(document.voxels),
        document.materials,
      );
      const baseTransform = identityTransform();
      const transform: Transform = {
        ...baseTransform,
        position: {
          x: this.parts.length * 20 - document.size.x / 2,
          y: -document.size.y / 2,
          z: -document.size.z / 2,
        },
      };
      const placement = new VoxelGridPlacement(grid, transform);
      this.assembly.add(placement);
      const part: AssemblyPart = {
        id: this.nextPartId++,
        name: item.name,
        grid,
        placement,
      };
      this.parts.push(part);
      this.selectPart(part.id);
      this.renderPartsList();
      this.renderJointPartOptions();
      this.updateAssemblyMesh();
      this.setStatus(`Added ${item.name} to the assembly.`);
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private renderPartsList(): void {
    this.partsList.replaceChildren();
    this.root.querySelector("#assembly-part-count")!.textContent = String(
      this.parts.length,
    );
    if (!this.parts.length) {
      const empty = document.createElement("p");
      empty.className = "assembly-empty";
      empty.textContent = "No parts added yet";
      this.partsList.append(empty);
      return;
    }
    for (const part of this.parts) {
      const row = document.createElement("div");
      row.className = "assembly-part-item";
      if (part.id === this.selectedPartId) row.classList.add("selected");
      const select = document.createElement("button");
      select.type = "button";
      select.className = "assembly-part-select";
      select.textContent = part.name;
      select.addEventListener("click", () => this.selectPart(part.id));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "assembly-part-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remove ${part.name}`);
      remove.addEventListener("click", () => this.removePart(part.id));
      row.append(select, remove);
      this.partsList.append(row);
    }
  }

  private selectPart(id: number): void {
    const part = this.parts.find((candidate) => candidate.id === id);
    if (!part) return;
    this.selectedPartId = id;
    this.updateSelectedHighlight();
    this.renderPartsList();
    this.renderJointPartOptions();
    this.root.querySelector("#assembly-selected-name")!.textContent = part.name;
    const transform = part.placement.transform;
    const euler = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion(
        transform.rotation.x,
        transform.rotation.y,
        transform.rotation.z,
        transform.rotation.w,
      ),
      "XYZ",
    );
    const values: Record<string, number> = {
      x: transform.position.x,
      y: transform.position.y,
      z: transform.position.z,
      rx: THREE.MathUtils.radToDeg(euler.x),
      ry: THREE.MathUtils.radToDeg(euler.y),
      rz: THREE.MathUtils.radToDeg(euler.z),
    };
    this.root
      .querySelectorAll<HTMLInputElement>("[data-transform]")
      .forEach((input) => {
        input.disabled = false;
        input.value = String(
          Number(values[input.dataset.transform!].toFixed(2)),
        );
      });
  }

  private updateSelectedTransform(): void {
    const part = this.parts.find(
      (candidate) => candidate.id === this.selectedPartId,
    );
    if (!part) return;
    const values: Record<string, number> = {};
    this.root
      .querySelectorAll<HTMLInputElement>("[data-transform]")
      .forEach((input) => {
        values[input.dataset.transform!] = Number(input.value);
      });
    if (!Object.values(values).every(Number.isFinite)) return;
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(values.rx!),
      THREE.MathUtils.degToRad(values.ry!),
      THREE.MathUtils.degToRad(values.rz!),
      "XYZ",
    );
    const quaternion = new THREE.Quaternion().setFromEuler(euler);
    const transform: Transform = {
      position: {
        x: Math.round(values.x!),
        y: Math.round(values.y!),
        z: Math.round(values.z!),
      },
      rotation: {
        x: quaternion.x,
        y: quaternion.y,
        z: quaternion.z,
        w: quaternion.w,
      },
      scale: part.placement.transform.scale,
    };
    part.placement.transform = transform;
    const ownJoint = this.joints.get(part.id);
    if (ownJoint) {
      const parent = this.parts.find(
        (candidate) => candidate.id === ownJoint.parentPartId,
      );
      if (parent)
        ownJoint.zeroTransformInParent = this.relativeTransform(
          parent.placement.transform,
          part.placement.transform,
        );
    }
    this.updateJointDescendants(part.id);
    this.jointMotions.set(part.id, 0);
    const motion = this.root.querySelector<HTMLInputElement>("#joint-motion");
    if (motion) motion.value = "0";
    const motionValue = this.root.querySelector<HTMLOutputElement>(
      "#joint-motion-value",
    );
    if (motionValue)
      motionValue.textContent =
        this.joints.get(part.id)?.type === "slide" ? "0 blocks" : "0°";
    this.updateAssemblyMesh();
    this.setStatus(`Updated ${part.name}.`);
  }

  private removePart(id: number): void {
    const index = this.parts.findIndex((part) => part.id === id);
    if (index < 0) return;
    const [part] = this.parts.splice(index, 1);
    this.assembly.remove(part!.placement);
    if (this.selectedPartId === id) {
      this.selectedPartId = null;
      this.root.querySelector("#assembly-selected-name")!.textContent =
        "No selection";
      this.root
        .querySelectorAll<HTMLInputElement>("[data-transform]")
        .forEach((input) => {
          input.disabled = true;
          input.value = "0";
        });
      if (this.parts.length) this.selectPart(this.parts.at(-1)!.id);
    }
    this.joints.delete(id);
    for (const [childId, joint] of this.joints) {
      if (joint.parentPartId === id) this.joints.delete(childId);
    }
    this.renderPartsList();
    this.renderJointPartOptions();
    this.updateAssemblyMesh();
    this.setStatus(`Removed ${part!.name}.`);
  }

  private updateAssemblyMesh(): void {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      disposeObject(this.mesh);
      this.mesh = null;
    }
    if (this.assembly.size) {
      this.mesh = createThreeMesh(this.assembly.build(), materialForId);
      this.mesh.castShadow = true;
      this.scene.add(this.mesh);
    }
    this.updateSelectedHighlight();
    this.updateJointPreview();
    this.render();
  }

  private updateSelectedHighlight(): void {
    if (this.selectedHighlight) {
      this.scene.remove(this.selectedHighlight);
      disposeObject(this.selectedHighlight);
      this.selectedHighlight = null;
    }
    const selected = this.parts.find((part) => part.id === this.selectedPartId);
    if (!selected) return;
    this.selectedHighlight = createPartHighlight(
      selected.grid,
      selected.placement.transform,
    );
    this.scene.add(this.selectedHighlight);
  }

  private renderJointPartOptions(): void {
    const section = this.root.querySelector<HTMLElement>(
      "#assembly-joint-section",
    )!;
    const child = this.parts.find((part) => part.id === this.selectedPartId);
    if (!child) {
      section.hidden = true;
      this.clearJointHelpers();
      return;
    }
    section.hidden = false;
    this.root.querySelector<HTMLElement>(
      "#assembly-joint-child-name",
    )!.textContent = `${child.name} · child`;
    const parentSelect =
      this.root.querySelector<HTMLSelectElement>("#joint-parent")!;
    parentSelect.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select parent object";
    parentSelect.append(placeholder);
    for (const part of this.parts) {
      if (part.id === child.id) continue;
      const option = document.createElement("option");
      option.value = String(part.id);
      option.textContent = part.name;
      parentSelect.append(option);
    }
    parentSelect.disabled = this.parts.length < 2;
    const joint = this.joints.get(child.id);
    const kind = this.root.querySelector<HTMLSelectElement>("#joint-kind")!;
    kind.value = joint?.type ?? "fixed";
    if (joint) parentSelect.value = String(joint.parentPartId);
    this.loadJointFields(joint, joint?.type ?? "fixed");
    if (joint && (this.jointMotions.get(child.id) ?? 0) !== 0)
      this.applyJointMotion(this.jointMotions.get(child.id)!);
    else this.updateJointPreview();
    if (parentSelect.options.length > 0) {
      this.root
        .querySelector<HTMLSelectElement>("#joint-kind")!
        .focus({ preventScroll: true });
      section.scrollIntoView({ block: "nearest" });
    }
  }

  private loadJointFields(
    joint?: AssemblyJointDefinition,
    typeOverride: AssemblyJointType = joint?.type ?? "fixed",
  ): void {
    const type = typeOverride;
    this.root.querySelector<HTMLElement>("#joint-slide-fields")!.hidden =
      type !== "slide";
    this.root.querySelector<HTMLElement>("#joint-rotation-fields")!.hidden =
      type !== "rotation";
    const simulation = this.root.querySelector<HTMLElement>(
      "#assembly-joint-simulation",
    )!;
    simulation.hidden = type === "fixed";
    const slider = this.root.querySelector<HTMLInputElement>("#joint-motion")!;
    slider.min = type === "slide" ? "-20" : "-180";
    slider.max = type === "slide" ? "20" : "180";
    slider.step = type === "slide" ? "0.1" : "1";
    const motion = joint ? (this.jointMotions.get(joint.childPartId) ?? 0) : 0;
    slider.value = String(motion);
    this.root.querySelector<HTMLOutputElement>(
      "#joint-motion-value",
    )!.textContent =
      type === "slide" ? `${motion.toFixed(1)} blocks` : `${motion}°`;
    const set = (selector: string, value: number) => {
      this.root.querySelector<HTMLInputElement>(selector)!.value =
        String(value);
    };
    set("#joint-slide-theta", 0);
    set("#joint-slide-phi", 0);
    set("#joint-rotation-theta", 0);
    set("#joint-rotation-phi", 90);
    for (const axis of ["x", "y", "z"]) set(`[data-joint="pivot-${axis}"]`, 0);
    if (joint) {
      const spherical = this.anglesFromAxis(joint.axisInChildLocal);
      if (type === "slide") {
        set("#joint-slide-theta", spherical.theta);
        set("#joint-slide-phi", spherical.phi);
      } else if (type === "rotation") {
        set("#joint-rotation-theta", spherical.theta);
        set("#joint-rotation-phi", spherical.phi);
        set('[data-joint="pivot-x"]', joint.pivotInChildLocal.x);
        set('[data-joint="pivot-y"]', joint.pivotInChildLocal.y);
        set('[data-joint="pivot-z"]', joint.pivotInChildLocal.z);
      }
    }
  }

  private anglesFromAxis(axis: THREE.Vector3): { theta: number; phi: number } {
    const direction = axis.clone().normalize();
    return {
      theta: THREE.MathUtils.radToDeg(Math.atan2(direction.y, direction.x)),
      phi: THREE.MathUtils.radToDeg(
        Math.asin(THREE.MathUtils.clamp(direction.z, -1, 1)),
      ),
    };
  }

  private updateSelectedJoint(): void {
    const child = this.parts.find((part) => part.id === this.selectedPartId);
    if (!child) return;
    const type = this.root.querySelector<HTMLSelectElement>("#joint-kind")!
      .value as AssemblyJointType;
    const parentId = Number(
      this.root.querySelector<HTMLSelectElement>("#joint-parent")!.value,
    );
    const parent = this.parts.find((part) => part.id === parentId);
    if (!parent || parent === child) {
      this.joints.delete(child.id);
      this.updateJointPreview();
      return;
    }
    let ancestor: number | undefined = parent.id;
    while (ancestor !== undefined) {
      if (ancestor === child.id) {
        this.setStatus("This parent selection would create a joint cycle.");
        const existing = this.joints.get(child.id);
        this.root.querySelector<HTMLSelectElement>("#joint-parent")!.value =
          existing ? String(existing.parentPartId) : "";
        return;
      }
      ancestor = [...this.joints.values()].find(
        (joint) => joint.childPartId === ancestor,
      )?.parentPartId;
    }
    const slide = type === "slide";
    const theta = Number(
      this.root.querySelector<HTMLInputElement>(
        slide ? "#joint-slide-theta" : "#joint-rotation-theta",
      )!.value,
    );
    const phi = Number(
      this.root.querySelector<HTMLInputElement>(
        slide ? "#joint-slide-phi" : "#joint-rotation-phi",
      )!.value,
    );
    const pivot =
      type === "rotation"
        ? new THREE.Vector3(
            Number(
              this.root.querySelector<HTMLInputElement>(
                '[data-joint="pivot-x"]',
              )!.value,
            ),
            Number(
              this.root.querySelector<HTMLInputElement>(
                '[data-joint="pivot-y"]',
              )!.value,
            ),
            Number(
              this.root.querySelector<HTMLInputElement>(
                '[data-joint="pivot-z"]',
              )!.value,
            ),
          )
        : new THREE.Vector3();
    if (
      type !== "fixed" &&
      (![theta, phi, pivot.x, pivot.y, pivot.z].every(Number.isFinite) ||
        phi < -90 ||
        phi > 90)
    ) {
      this.setStatus("Joint axis angles or pivot coordinates are invalid.");
      return;
    }
    const axis =
      type === "fixed"
        ? new THREE.Vector3(1, 0, 0)
        : rotationAxisFromAngles(theta, phi);
    const previous = this.joints.get(child.id);
    let zeroTransformInParent: Transform;
    if (previous?.parentPartId === parent.id) {
      zeroTransformInParent = previous.zeroTransformInParent;
    } else if (previous) {
      const previousParent = this.parts.find(
        (part) => part.id === previous.parentPartId,
      );
      const zeroWorld = previousParent
        ? matrixFromTransform(previousParent.placement.transform).multiply(
            matrixFromTransform(previous.zeroTransformInParent),
          )
        : matrixFromTransform(child.placement.transform);
      zeroTransformInParent = transformFromMatrix(
        matrixFromTransform(parent.placement.transform)
          .invert()
          .multiply(zeroWorld),
      );
    } else {
      zeroTransformInParent = this.relativeTransform(
        parent.placement.transform,
        child.placement.transform,
      );
    }
    const joint = createAssemblyJointDefinition(
      parent.id,
      child.id,
      type,
      parent.placement.transform,
      child.placement.transform,
      pivot,
      axis,
    );
    joint.zeroTransformInParent = zeroTransformInParent;
    this.joints.set(child.id, joint);
    child.placement.transform = evaluateAssemblyJoint(
      parent.placement.transform,
      joint,
      0,
    );
    this.jointMotions.set(child.id, 0);
    this.updateJointDescendants(child.id);
    this.root.querySelector<HTMLInputElement>("#joint-motion")!.value = "0";
    this.updateAssemblyMesh();
  }

  private applyJointMotion(value: number): void {
    const child = this.parts.find((part) => part.id === this.selectedPartId);
    const joint = child ? this.joints.get(child.id) : undefined;
    if (!child || !joint || joint.type === "fixed" || !Number.isFinite(value))
      return;
    const parent = this.parts.find((part) => part.id === joint.parentPartId);
    if (!parent) return;
    this.jointMotions.set(child.id, value);
    child.placement.transform = evaluateAssemblyJoint(
      parent.placement.transform,
      joint,
      value,
    );
    this.updateJointDescendants(child.id);
    this.root.querySelector<HTMLOutputElement>(
      "#joint-motion-value",
    )!.textContent =
      joint.type === "slide" ? `${value.toFixed(1)} blocks` : `${value}°`;
    this.updateAssemblyMesh();
  }

  private updateJointDescendants(parentPartId: number): void {
    const visited = new Set<number>([parentPartId]);
    const update = (parentId: number): void => {
      const parent = this.parts.find((part) => part.id === parentId);
      if (!parent) return;
      for (const [childId, joint] of this.joints) {
        if (joint.parentPartId !== parentId || visited.has(childId)) continue;
        const child = this.parts.find((part) => part.id === childId);
        if (!child) continue;
        child.placement.transform = evaluateAssemblyJoint(
          parent.placement.transform,
          joint,
          this.jointMotions.get(childId) ?? 0,
        );
        visited.add(childId);
        update(childId);
      }
    };
    update(parentPartId);
  }

  private relativeTransform(parent: Transform, child: Transform): Transform {
    return transformFromMatrix(
      matrixFromTransform(parent).invert().multiply(matrixFromTransform(child)),
    );
  }

  private clearJointHelpers(): void {
    for (const child of [...this.jointHelpers.children]) {
      this.jointHelpers.remove(child);
      disposeObject(child);
    }
  }

  private updateJointPreview(): void {
    this.clearJointHelpers();
    const child = this.parts.find((part) => part.id === this.selectedPartId);
    const joint = child ? this.joints.get(child.id) : undefined;
    const summary = this.root.querySelector<HTMLElement>(
      "#assembly-joint-summary",
    )!;
    if (!child || !joint || joint.type === "fixed") {
      summary.textContent = !child
        ? "Select an assembly part to configure its joint."
        : joint?.type === "fixed"
          ? "Rigid connection: the child follows the parent with its Part Transform relationship unchanged."
          : "Choose a parent object to define this part's joint.";
      return;
    }
    const transform = child.placement.transform;
    const rotation = new THREE.Quaternion(
      transform.rotation.x,
      transform.rotation.y,
      transform.rotation.z,
      transform.rotation.w,
    );
    const axis = joint.axisInChildLocal
      .clone()
      .applyQuaternion(rotation)
      .normalize();
    const pivot =
      joint.type === "rotation"
        ? joint.pivotInChildLocal
            .clone()
            .applyMatrix4(matrixFromTransform(transform))
        : new THREE.Vector3(
            transform.position.x,
            transform.position.y,
            transform.position.z,
          );
    const dimensions = child.grid.size;
    const objectDiagonal = Math.hypot(
      dimensions.x * transform.scale.x,
      dimensions.y * transform.scale.y,
      dimensions.z * transform.scale.z,
    );
    const halfLength = Math.max(8, objectDiagonal * 1.25);
    const color = joint.type === "rotation" ? 0xff35c7 : 0x35d6ff;
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        pivot.clone().addScaledVector(axis, -halfLength),
        pivot.clone().addScaledVector(axis, halfLength),
      ]),
      new THREE.LineBasicMaterial({
        color,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
      }),
    );
    line.renderOrder = 1000;
    this.jointHelpers.add(line);
    const arrow = new THREE.ArrowHelper(
      axis,
      pivot,
      halfLength,
      color,
      Math.max(1.8, halfLength * 0.12),
      Math.max(1.1, halfLength * 0.075),
    );
    arrow.renderOrder = 1001;
    for (const material of [arrow.line.material, arrow.cone.material]) {
      for (const item of Array.isArray(material) ? material : [material])
        item.depthTest = false;
    }
    this.jointHelpers.add(arrow);
    if (joint.type === "rotation") {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }),
      );
      marker.position.copy(pivot);
      marker.renderOrder = 1002;
      this.jointHelpers.add(marker);
    }
    summary.textContent =
      joint.type === "slide"
        ? "Cyan axis: slide direction. θ is azimuth from +X in XY; φ is elevation from XY."
        : "Magenta axis: rotation axis. White marker: pivot point. θ is azimuth from +X in XY; φ is elevation from XY. Positive rotation follows the right-hand rule.";
  }

  private resize(): void {
    const width = this.preview.clientWidth;
    const height = this.preview.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.render();
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private animate(): void {
    if (!this.isOpen) return;
    this.animationFrame = requestAnimationFrame(() => this.animate());
    this.controls.update();
    this.render();
  }

  private setStatus(message: string): void {
    this.root.querySelector("#assembly-editor-status")!.textContent = message;
  }
}
