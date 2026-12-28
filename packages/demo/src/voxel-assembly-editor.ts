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

export interface RotationJointDefinition {
  parentPartId: number;
  rotatingPartId: number;
  pivotInRotatingLocal: THREE.Vector3;
  axisInRotatingLocal: THREE.Vector3;
  pivotInParent: THREE.Vector3;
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
          <section class="assembly-joint-section">
            <div class="assembly-section-heading"><h3>Rotation joint</h3><span>One moving part</span></div>
            <div class="assembly-joint-endpoints">
              <label>Parent (fixed) <select id="joint-parent"></select></label>
              <label>Rotating object <select id="joint-rotating"></select></label>
            </div>
            <fieldset class="assembly-joint-axis-fields">
              <legend>Pivot point · rotating object's local coordinates</legend>
              <div class="assembly-joint-origin">
                <label>X<input data-joint="pivot-x" type="number" step="0.5" value="0"></label>
                <label>Y<input data-joint="pivot-y" type="number" step="0.5" value="0"></label>
                <label>Z<input data-joint="pivot-z" type="number" step="0.5" value="0"></label>
              </div>
              <div class="assembly-joint-origin assembly-joint-angle-fields">
                <label>Axis azimuth<input id="joint-azimuth" type="number" step="5" value="0"></label>
                <label>Axis elevation<input id="joint-elevation" type="number" min="-90" max="90" step="5" value="90"></label>
              </div>
            </fieldset>
            <p class="assembly-transform-hint">The axis is a line through the pivot. Azimuth is measured in XY from +X; elevation is measured from the XY plane. Positive rotation follows the right-hand rule.</p>
            <button id="assembly-joint-create" type="button" disabled>Capture current pose as 0°</button>
            <div class="assembly-joint-simulation">
              <label for="joint-angle">Rotation angle <output id="joint-angle-value">0°</output></label>
              <input id="joint-angle" type="range" min="-180" max="180" step="1" value="0" disabled>
              <div class="assembly-joint-range"><span>−180°</span><span>0°</span><span>+180°</span></div>
            </div>
            <div id="assembly-joint-summary" class="assembly-joint-summary">Add two parts to define a rotation joint.</div>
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

export function captureRotationJoint(
  parentPartId: number,
  rotatingPartId: number,
  parentTransform: Transform,
  rotatingTransform: Transform,
  pivotInRotatingLocal: THREE.Vector3,
  axisInRotatingLocal: THREE.Vector3,
): RotationJointDefinition {
  if (parentPartId === rotatingPartId) {
    throw new RangeError("A rotation joint requires two different objects");
  }
  if (axisInRotatingLocal.lengthSq() === 0) {
    throw new RangeError("Rotation axis must be non-zero");
  }
  const parentMatrix = matrixFromTransform(parentTransform);
  const rotatingInParent = parentMatrix
    .clone()
    .invert()
    .multiply(matrixFromTransform(rotatingTransform));
  const zeroTransformInParent = transformFromMatrix(rotatingInParent);
  const zeroRotation = new THREE.Quaternion(
    zeroTransformInParent.rotation.x,
    zeroTransformInParent.rotation.y,
    zeroTransformInParent.rotation.z,
    zeroTransformInParent.rotation.w,
  );
  return {
    parentPartId,
    rotatingPartId,
    pivotInRotatingLocal: pivotInRotatingLocal.clone(),
    axisInRotatingLocal: axisInRotatingLocal.clone().normalize(),
    pivotInParent: pivotInRotatingLocal.clone().applyMatrix4(rotatingInParent),
    zeroTransformInParent,
  };
}

export function evaluateRotationJoint(
  parentTransform: Transform,
  joint: RotationJointDefinition,
  angleDegrees: number,
): Transform {
  if (!Number.isFinite(angleDegrees)) {
    throw new RangeError("Rotation angle must be finite");
  }
  const parentMatrix = matrixFromTransform(parentTransform);
  const zero = joint.zeroTransformInParent;
  const zeroRotation = new THREE.Quaternion(
    zero.rotation.x,
    zero.rotation.y,
    zero.rotation.z,
    zero.rotation.w,
  );
  // Positive angles follow the right-hand rule around the configured positive axis.
  const axisInParent = joint.axisInRotatingLocal
    .clone()
    .applyQuaternion(zeroRotation)
    .normalize();
  const delta = new THREE.Quaternion().setFromAxisAngle(
    axisInParent,
    THREE.MathUtils.degToRad(angleDegrees),
  );
  const rotation = delta.multiply(zeroRotation);
  const scale = new THREE.Vector3(zero.scale.x, zero.scale.y, zero.scale.z);
  const pivotOffset = joint.pivotInRotatingLocal.clone().multiply(scale);
  const position = joint.pivotInParent
    .clone()
    .sub(pivotOffset.applyQuaternion(rotation));
  const rotatingInParent = new THREE.Matrix4().compose(
    position,
    rotation,
    scale,
  );
  return transformFromMatrix(parentMatrix.multiply(rotatingInParent));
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
  private joint: RotationJointDefinition | null = null;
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
      .querySelector<HTMLButtonElement>("#assembly-joint-create")!
      .addEventListener("click", () => this.createJoint());
    this.root
      .querySelectorAll<HTMLInputElement>(
        "[data-joint], #joint-azimuth, #joint-elevation",
      )
      .forEach((input) => {
        input.addEventListener("input", () => this.invalidateJointAndPreview());
      });
    this.root
      .querySelectorAll<HTMLSelectElement>("#joint-parent, #joint-rotating")
      .forEach((select) => {
        select.addEventListener("change", () =>
          this.invalidateJointAndPreview(),
        );
      });
    this.root
      .querySelector<HTMLInputElement>("#joint-angle")!
      .addEventListener("input", (event) => {
        const angle = Number((event.currentTarget as HTMLInputElement).value);
        this.applyJointAngle(angle);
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
    if (
      this.joint &&
      (this.joint.parentPartId === id || this.joint.rotatingPartId === id)
    ) {
      this.joint = null;
      this.root.querySelector<HTMLInputElement>("#joint-angle")!.disabled =
        true;
      this.root.querySelector("#assembly-joint-summary")!.textContent =
        "Joint removed because one of its parts was removed.";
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
    const parentSelect =
      this.root.querySelector<HTMLSelectElement>("#joint-parent")!;
    const rotatingSelect =
      this.root.querySelector<HTMLSelectElement>("#joint-rotating")!;
    const previousParent = parentSelect.value;
    const previousRotating = rotatingSelect.value;
    for (const [select, previous] of [
      [parentSelect, previousParent],
      [rotatingSelect, previousRotating],
    ] as const) {
      select.replaceChildren();
      for (const part of this.parts) {
        const option = document.createElement("option");
        option.value = String(part.id);
        option.textContent = part.name;
        select.append(option);
      }
      if (this.parts.some((part) => String(part.id) === previous))
        select.value = previous;
    }
    if (this.parts.length >= 2 && parentSelect.value === rotatingSelect.value) {
      rotatingSelect.value = String(
        this.parts.find((part) => String(part.id) !== parentSelect.value)!.id,
      );
    }
    parentSelect.disabled = rotatingSelect.disabled = this.parts.length < 2;
    this.root.querySelector<HTMLButtonElement>(
      "#assembly-joint-create",
    )!.disabled = this.parts.length < 2;
    if (
      this.joint &&
      (!this.parts.some((part) => part.id === this.joint!.parentPartId) ||
        !this.parts.some((part) => part.id === this.joint!.rotatingPartId))
    ) {
      this.joint = null;
      this.root.querySelector<HTMLInputElement>("#joint-angle")!.disabled =
        true;
      this.root.querySelector<HTMLOutputElement>(
        "#joint-angle-value",
      )!.textContent = "0°";
    }
    this.updateJointPreview();
  }

  private invalidateJointAndPreview(): void {
    if (this.joint) {
      const parent = this.parts.find(
        (part) => part.id === this.joint!.parentPartId,
      );
      const rotating = this.parts.find(
        (part) => part.id === this.joint!.rotatingPartId,
      );
      if (parent && rotating) {
        rotating.placement.transform = evaluateRotationJoint(
          parent.placement.transform,
          this.joint,
          0,
        );
      }
    }
    this.joint = null;
    const slider = this.root.querySelector<HTMLInputElement>("#joint-angle")!;
    slider.value = "0";
    slider.disabled = true;
    this.root.querySelector<HTMLOutputElement>(
      "#joint-angle-value",
    )!.textContent = "0°";
    this.updateAssemblyMesh();
  }

  private readJointInputs(): {
    parent: AssemblyPart;
    rotating: AssemblyPart;
    pivot: THREE.Vector3;
    axis: THREE.Vector3;
  } | null {
    const parentId = Number(
      this.root.querySelector<HTMLSelectElement>("#joint-parent")!.value,
    );
    const rotatingId = Number(
      this.root.querySelector<HTMLSelectElement>("#joint-rotating")!.value,
    );
    const parent = this.parts.find((part) => part.id === parentId);
    const rotating = this.parts.find((part) => part.id === rotatingId);
    if (!parent || !rotating || parent === rotating) return null;
    const read = (axis: string) =>
      Number(
        this.root.querySelector<HTMLInputElement>(
          `[data-joint="pivot-${axis}"]`,
        )!.value,
      );
    const azimuth = Number(
      this.root.querySelector<HTMLInputElement>("#joint-azimuth")!.value,
    );
    const elevation = Number(
      this.root.querySelector<HTMLInputElement>("#joint-elevation")!.value,
    );
    const pivot = new THREE.Vector3(read("x"), read("y"), read("z"));
    if (![pivot.x, pivot.y, pivot.z, azimuth, elevation].every(Number.isFinite))
      return null;
    try {
      return {
        parent,
        rotating,
        pivot,
        axis: rotationAxisFromAngles(azimuth, elevation),
      };
    } catch {
      return null;
    }
  }

  private createJoint(): void {
    const input = this.readJointInputs();
    if (!input) {
      this.setStatus(
        "Choose two different objects and valid pivot/axis values.",
      );
      return;
    }
    this.joint = captureRotationJoint(
      input.parent.id,
      input.rotating.id,
      input.parent.placement.transform,
      input.rotating.placement.transform,
      input.pivot,
      input.axis,
    );
    const slider = this.root.querySelector<HTMLInputElement>("#joint-angle")!;
    slider.value = "0";
    slider.disabled = false;
    this.root.querySelector<HTMLOutputElement>(
      "#joint-angle-value",
    )!.textContent = "0°";
    this.updateJointPreview();
    this.setStatus("Rotation joint captured. The current relative pose is 0°.");
  }

  private applyJointAngle(angleDegrees: number): void {
    if (!this.joint) return;
    const parent = this.parts.find(
      (part) => part.id === this.joint!.parentPartId,
    );
    const rotating = this.parts.find(
      (part) => part.id === this.joint!.rotatingPartId,
    );
    if (!parent || !rotating) return;
    rotating.placement.transform = evaluateRotationJoint(
      parent.placement.transform,
      this.joint,
      angleDegrees,
    );
    this.root.querySelector<HTMLOutputElement>(
      "#joint-angle-value",
    )!.textContent = `${angleDegrees}°`;
    this.updateAssemblyMesh();
  }

  private updateJointPreview(): void {
    for (const child of [...this.jointHelpers.children]) {
      this.jointHelpers.remove(child);
      disposeObject(child);
    }
    const input = this.readJointInputs();
    const summary = this.root.querySelector<HTMLElement>(
      "#assembly-joint-summary",
    )!;
    if (!input) {
      summary.textContent =
        this.parts.length < 2
          ? "Add two parts to define a rotation joint."
          : "Select different parent and rotating objects; check the axis angles.";
      return;
    }
    const rotatingTransform = input.rotating.placement.transform;
    const rotatingMatrix = matrixFromTransform(rotatingTransform);
    const pivot = input.pivot.clone().applyMatrix4(rotatingMatrix);
    const rotatingRotation = new THREE.Quaternion(
      rotatingTransform.rotation.x,
      rotatingTransform.rotation.y,
      rotatingTransform.rotation.z,
      rotatingTransform.rotation.w,
    );
    const axis = input.axis
      .clone()
      .applyQuaternion(rotatingRotation)
      .normalize();

    // Size the guide from the object's world-space diagonal so it remains
    // conspicuous even when the edited part is much larger than a unit grid.
    const dimensions = input.rotating.grid.size;
    const scale = rotatingTransform.scale;
    const objectDiagonal = Math.hypot(
      dimensions.x * scale.x,
      dimensions.y * scale.y,
      dimensions.z * scale.z,
    );
    const halfLength = Math.max(8, objectDiagonal * 1.25);
    const axisColor = 0xff35c7;
    const axisStart = pivot.clone().addScaledVector(axis, -halfLength);
    const axisEnd = pivot.clone().addScaledVector(axis, halfLength);
    const axisLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([axisStart, axisEnd]),
      new THREE.LineBasicMaterial({
        color: axisColor,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
      }),
    );
    axisLine.renderOrder = 1000;
    this.jointHelpers.add(axisLine);

    // ArrowHelper marks the positive direction; the line itself extends both ways.
    const arrow = new THREE.ArrowHelper(
      axis,
      pivot,
      halfLength,
      axisColor,
      Math.max(1.8, halfLength * 0.12),
      Math.max(1.1, halfLength * 0.075),
    );
    arrow.renderOrder = 1001;
    for (const material of [arrow.line.material, arrow.cone.material]) {
      for (const item of Array.isArray(material) ? material : [material]) {
        item.depthTest = false;
      }
    }
    this.jointHelpers.add(arrow);

    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        depthTest: false,
      }),
    );
    marker.position.copy(pivot);
    marker.renderOrder = 1002;
    this.jointHelpers.add(marker);
    const angle =
      this.root.querySelector<HTMLInputElement>("#joint-angle")!.value;
    summary.textContent = `Pivot: ${input.pivot
      .toArray()
      .map((value) => value.toFixed(1))
      .join(
        ", ",
      )} local · axis azimuth ${this.root.querySelector<HTMLInputElement>("#joint-azimuth")!.value}° / elevation ${this.root.querySelector<HTMLInputElement>("#joint-elevation")!.value}° · ${this.joint ? `captured zero pose; ${angle}°` : "preview only; capture to enable simulation"} · magenta line = rotation axis (extends beyond object) · arrow = positive direction · white marker = pivot · positive angle follows right-hand rule`;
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
