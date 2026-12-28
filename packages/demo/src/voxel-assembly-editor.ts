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

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.LineSegments))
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
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.cameraControls = new ViewportCameraControls({
      container: this.preview,
      camera: this.camera,
      controls: this.controls,
      center: new THREE.Vector3(0, 0, 0),
      targetRange: { min: -128, max: 128 },
    });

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
    this.renderPartsList();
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
