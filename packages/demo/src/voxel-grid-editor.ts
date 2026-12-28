import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  VoxelGrid,
  applyVoxelBox,
  createHollowVoxelGrid,
  type VoxelBoxBounds,
  type VoxelMaterialDefinition,
} from "@cubica/engine";
import { createThreeMesh } from "@cubica/renderer";
import { ViewportCameraControls } from "./viewport-camera-controls.ts";
import { stringify } from "yaml";
import {
  createDefaultVoxelPalette,
  addVoxelPaletteEntry,
  createVoxelPaletteMaterial,
  updateVoxelPaletteEntry,
  type VoxelPaletteEntry,
} from "./voxel-grid-palette.ts";
import {
  copyVoxelCells,
  findConnectedVoxelCells,
  pasteVoxelCells,
  interpolateVoxelStrokeCells,
  type VoxelClipboard,
} from "./voxel-grid-paint.ts";

const GRID_SIZE = { x: 16, y: 16, z: 16 } as const;
const BASE_MATERIAL: VoxelMaterialDefinition = {
  id: 1,
  name: "shape",
  render: { mode: "opaque", color: "#9299a5" },
};

function materialForId(
  _id: number,
  definition?: VoxelMaterialDefinition,
): THREE.Material {
  const render = definition?.render;
  const emission = render?.emission;
  const transparent = render?.mode === "transparent";
  return new THREE.MeshStandardMaterial({
    color: render?.color ?? "#9299a5",
    roughness: transparent ? 0.2 : 0.82,
    metalness: 0,
    transparent,
    opacity: transparent ? render.opacity : 1,
    depthWrite: !transparent,
    emissive: emission?.color ?? "#000000",
    emissiveIntensity: emission?.intensity ?? 0,
  });
}

function createEditorShell(): HTMLElement {
  const root = document.createElement("section");
  root.className = "voxel-grid-editor";
  root.id = "voxel-grid-editor";
  root.hidden = true;
  root.innerHTML = `
    <div class="voxel-grid-editor-panel" role="dialog" aria-modal="true" aria-labelledby="voxel-grid-editor-title">
      <header class="voxel-grid-editor-header">
        <div>
          <span class="eyebrow">ASSET EDITOR</span>
          <h2 id="voxel-grid-editor-title">VoxelGrid Editor <small>16 × 16 × 16</small></h2>
        </div>
        <button class="voxel-grid-close" type="button" aria-label="Close editor">×</button>
      </header>
      <div class="voxel-grid-editor-body">
        <div class="voxel-grid-preview" id="voxel-grid-preview">
          <div class="voxel-grid-preview-hint" id="voxel-grid-preview-hint">Shape: drag to orbit · Pinch or wheel to zoom</div>
        </div>
        <aside class="voxel-grid-tools">
          <div class="voxel-grid-tabs" role="group" aria-label="Editing mode">
            <button type="button" data-mode="shape" class="active" aria-pressed="true">Shape</button>
            <button type="button" data-mode="surface" aria-pressed="false">Surface</button>
          </div>
          <section class="voxel-grid-tool-panel" data-panel="shape">
            <h3>Shape</h3>
            <p>Start with a hollow shell. Add or cut cuboids to form the shape.</p>
            <div class="voxel-grid-fields">
              <label>Width <input id="voxel-box-width" type="number" min="1" max="16" value="16"></label>
              <label>Depth <input id="voxel-box-depth" type="number" min="1" max="16" value="16"></label>
              <label>Height <input id="voxel-box-height" type="number" min="1" max="16" value="16"></label>
              <label>X <input id="voxel-box-x" type="number" min="0" max="15" value="0"></label>
              <label>Y <input id="voxel-box-y" type="number" min="0" max="15" value="0"></label>
              <label>Z <input id="voxel-box-z" type="number" min="0" max="15" value="0"></label>
            </div>
            <div class="voxel-grid-actions">
              <button type="button" class="primary" id="voxel-box-add">Add cuboid</button>
              <button type="button" id="voxel-box-cut">Cut cuboid</button>
              <button type="button" id="voxel-shell-reset">Reset hollow box</button>
            </div>
            <div class="voxel-grid-actions voxel-grid-cell-actions">
              <button type="button" id="voxel-add-face-cell">Add adjacent cell</button>
              <button type="button" id="voxel-remove-selected-cell">Remove selected cell</button>
            </div>
            <p class="voxel-grid-selection" id="voxel-grid-selection">Tap a surface cell to select it</p>
          </section>
          <section class="voxel-grid-tool-panel" data-panel="surface" hidden>
            <h3>Surface</h3>
            <div class="voxel-grid-paint-tools" role="group" aria-label="Paint tool">
              <button type="button" data-paint-tool="paint" class="active" aria-pressed="true">Brush</button>
              <button type="button" data-paint-tool="fill" aria-pressed="false">Fill</button>
              <button type="button" data-paint-tool="select" aria-pressed="false">Select</button>
              <button type="button" data-paint-tool="paste" aria-pressed="false">Paste</button>
            </div>
            <div class="voxel-grid-actions voxel-grid-selection-actions">
              <button type="button" id="voxel-copy-selection">Copy selection</button>
              <button type="button" id="voxel-clear-selection">Clear selection</button>
            </div>
            <p class="voxel-grid-selection" id="voxel-grid-selection-status">No cells selected · Tap and drag to paint</p>
            <div class="voxel-grid-palette-heading">
              <label>Color palette <small id="voxel-palette-count">32 colors</small></label>
              <button type="button" id="voxel-palette-add">+ Add</button>
            </div>
            <div class="voxel-grid-palette" id="voxel-grid-palette" role="group" aria-label="Color palette"></div>
            <div class="voxel-grid-palette-editor">
              <label class="voxel-grid-color-field">Color <input id="voxel-paint-color" type="color" value="#ffffff"></label>
              <label class="voxel-grid-range-field">Opacity <output id="voxel-paint-opacity-value">100%</output><input id="voxel-paint-opacity" type="range" min="0" max="100" value="100"></label>
              <label class="voxel-grid-check-field"><input id="voxel-paint-emission" type="checkbox"> Emission</label>
            </div>
          </section>
          <div class="voxel-grid-footer">
            <label class="voxel-grid-save-name">Name <input id="voxel-grid-name" type="text" maxlength="80" placeholder="My voxel grid"></label>
            <button type="button" class="primary" id="voxel-grid-save">Save to API</button>
            <label class="voxel-grid-load-label">Saved VoxelGrids <select id="voxel-grid-saved-list"><option value="">No saved VoxelGrids</option></select></label>
            <button type="button" id="voxel-grid-load">Load selected</button>
            <button type="button" id="voxel-grid-export">Export YAML</button>
            <span id="voxel-grid-status" role="status">Hollow shell ready</span>
          </div>
        </aside>
      </div>
    </div>`;
  document.body.append(root);
  return root;
}

export class VoxelGridEditor {
  private readonly root = createEditorShell();
  private readonly preview = this.root.querySelector<HTMLElement>(
    "#voxel-grid-preview",
  )!;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  private readonly renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
  });
  private readonly controls: OrbitControls;
  private readonly cameraControls: ViewportCameraControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly selectionOverlay = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private grid: VoxelGrid;
  private palette: VoxelPaletteEntry[] = createDefaultVoxelPalette();
  private materials: VoxelMaterialDefinition[] = [
    BASE_MATERIAL,
    ...this.palette.map(createVoxelPaletteMaterial),
  ];
  private selectedMaterialId = this.palette[0]!.id;
  private nextMaterialId = this.palette.length + 2;
  private mesh: THREE.Mesh | null = null;
  private activeMode: "shape" | "surface" = "shape";
  private paintTool: "paint" | "fill" | "select" | "paste" = "paint";
  private selectedCells = new Map<string, readonly [number, number, number]>();
  private selectedFaceTarget: readonly [number, number, number] | null = null;
  private clipboard: VoxelClipboard | null = null;
  private lastPaintCell: readonly [number, number, number] | null = null;
  private pointerStart: { x: number; y: number } | null = null;
  private paintedThisStroke = new Set<string>();
  private animationFrame = 0;
  private isOpen = false;

  constructor(openButton: HTMLButtonElement) {
    this.grid = createHollowVoxelGrid(GRID_SIZE, this.materials, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.preview.prepend(this.renderer.domElement);

    this.camera.up.set(0, 0, 1);
    this.camera.position.set(24, -28, 22);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 13;
    this.controls.maxDistance = 55;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.cameraControls = new ViewportCameraControls({
      container: this.preview,
      camera: this.camera,
      controls: this.controls,
      center: new THREE.Vector3(0, 0, 0),
      targetRange: { min: -16, max: 16 },
    });

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x69717c, 2));
    const light = new THREE.DirectionalLight(0xffffff, 2.2);
    light.position.set(-20, -24, 30);
    this.scene.add(light);
    this.scene.add(this.selectionOverlay);
    const floorGrid = new THREE.GridHelper(20, 20, 0x667080, 0x39414e);
    floorGrid.rotation.x = Math.PI / 2;
    floorGrid.position.set(0, 0, -8.05);
    this.scene.add(floorGrid);

    this.controls.addEventListener("change", () => this.render());
    this.root
      .querySelector(".voxel-grid-close")!
      .addEventListener("click", () => this.close());
    this.root.addEventListener("click", (event) => {
      if (event.target === this.root) this.close();
    });
    openButton.addEventListener("click", () => this.open());
    this.root
      .querySelectorAll<HTMLButtonElement>("[data-mode]")
      .forEach((button) => {
        button.addEventListener("click", () =>
          this.setMode(button.dataset.mode as "shape" | "surface"),
        );
      });
    this.root
      .querySelector<HTMLButtonElement>("#voxel-box-add")!
      .addEventListener("click", () => this.applyBox("add"));
    this.root
      .querySelector<HTMLButtonElement>("#voxel-box-cut")!
      .addEventListener("click", () => this.applyBox("subtract"));
    this.root
      .querySelector<HTMLButtonElement>("#voxel-shell-reset")!
      .addEventListener("click", () => this.resetShell());
    this.root
      .querySelector<HTMLButtonElement>("#voxel-add-face-cell")!
      .addEventListener("click", () => this.addAdjacentCell());
    this.root
      .querySelector<HTMLButtonElement>("#voxel-remove-selected-cell")!
      .addEventListener("click", () => this.removeSelectedCell());
    this.root
      .querySelectorAll<HTMLButtonElement>("[data-paint-tool]")
      .forEach((button) => {
        button.addEventListener("click", () =>
          this.setPaintTool(
            button.dataset.paintTool as "paint" | "fill" | "select" | "paste",
          ),
        );
      });
    this.root
      .querySelector<HTMLButtonElement>("#voxel-copy-selection")!
      .addEventListener("click", () => this.copySelection());
    this.root
      .querySelector<HTMLButtonElement>("#voxel-clear-selection")!
      .addEventListener("click", () => this.clearSelection());
    this.root
      .querySelector<HTMLButtonElement>("#voxel-palette-add")!
      .addEventListener("click", () => this.addPaletteColor());
    this.root
      .querySelector<HTMLInputElement>("#voxel-paint-color")!
      .addEventListener("input", () => this.updatePaintMaterial());
    this.root
      .querySelector<HTMLInputElement>("#voxel-paint-opacity")!
      .addEventListener("input", () => this.updatePaintMaterial());
    this.root
      .querySelector<HTMLInputElement>("#voxel-paint-emission")!
      .addEventListener("change", () => this.updatePaintMaterial());
    this.root
      .querySelector<HTMLInputElement>("#voxel-paint-opacity")!
      .addEventListener("input", (event) => {
        const value = (event.currentTarget as HTMLInputElement).value;
        this.root.querySelector("#voxel-paint-opacity-value")!.textContent =
          `${value}%`;
      });
    this.root
      .querySelector<HTMLButtonElement>("#voxel-grid-export")!
      .addEventListener("click", () => this.exportYaml());
    this.root
      .querySelector<HTMLButtonElement>("#voxel-grid-save")!
      .addEventListener("click", () => void this.saveToApi());
    this.root
      .querySelector<HTMLButtonElement>("#voxel-grid-load")!
      .addEventListener("click", () => void this.loadFromApi());
    this.renderPalette();
    this.syncPaletteEditor();
    this.renderer.domElement.addEventListener("pointerdown", (event) => {
      this.pointerStart = { x: event.clientX, y: event.clientY };
      if (this.activeMode === "surface") {
        this.controls.enabled = false;
        this.renderer.domElement.setPointerCapture(event.pointerId);
        this.paintedThisStroke.clear();
        this.lastPaintCell = null;
        this.handleSurfacePointer(event);
      }
    });
    this.renderer.domElement.addEventListener("pointermove", (event) => {
      if (
        this.pointerStart &&
        this.activeMode === "surface" &&
        this.paintTool === "paint"
      ) {
        this.handleSurfacePointer(event);
      }
    });
    this.renderer.domElement.addEventListener("pointerup", (event) => {
      if (this.activeMode === "surface") {
        this.pointerStart = null;
        this.controls.enabled = true;
        if (this.renderer.domElement.hasPointerCapture(event.pointerId)) {
          this.renderer.domElement.releasePointerCapture(event.pointerId);
        }
      } else {
        this.handlePointerUp(event);
      }
    });
    this.renderer.domElement.addEventListener("pointercancel", () => {
      this.pointerStart = null;
      this.controls.enabled = true;
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.preview);
    this.updateMesh();
  }

  private open(): void {
    this.root.hidden = false;
    this.isOpen = true;
    void this.refreshSavedGrids();
    this.resize();
    this.controls.update();
    this.animate();
  }

  private close(): void {
    this.root.hidden = true;
    this.isOpen = false;
    cancelAnimationFrame(this.animationFrame);
  }

  private animate = (): void => {
    if (!this.isOpen) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame(this.animate);
  };

  private resize(): void {
    const width = Math.max(1, this.preview.clientWidth);
    const height = Math.max(1, this.preview.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.render();
  }

  private render(): void {
    if (this.isOpen) this.renderer.render(this.scene, this.camera);
  }

  private setMode(mode: "shape" | "surface"): void {
    this.activeMode = mode;
    this.root
      .querySelectorAll<HTMLButtonElement>("[data-mode]")
      .forEach((button) => {
        const active = button.dataset.mode === mode;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      });
    this.root.querySelectorAll<HTMLElement>("[data-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.panel !== mode;
    });
    this.controls.enabled = true;
    this.root.querySelector("#voxel-grid-preview-hint")!.textContent =
      mode === "shape"
        ? "Shape: drag to orbit · Pinch or wheel to zoom"
        : "Surface: tap or drag to paint · Camera is locked while editing";
    this.setStatus(
      mode === "shape"
        ? "Shape editing · Drag to orbit"
        : "Surface editing · Drag to paint",
    );
  }

  private setPaintTool(tool: "paint" | "fill" | "select" | "paste"): void {
    this.paintTool = tool;
    this.root
      .querySelectorAll<HTMLButtonElement>("[data-paint-tool]")
      .forEach((button) => {
        const active = button.dataset.paintTool === tool;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      });
    const labels = {
      paint: "Brush: tap or drag to paint continuously",
      fill: "Fill: tap a cell to fill its connected area",
      select: "Select: tap cells to add or remove them from selection",
      paste: this.clipboard
        ? "Paste: tap a cell to place the copied cells"
        : "Copy cells first",
    };
    this.root.querySelector("#voxel-grid-selection-status")!.textContent =
      `${this.selectedCells.size} cells selected · ${labels[tool]}`;
    this.setStatus(labels[tool]);
  }

  private applyBox(operation: "add" | "subtract"): void {
    try {
      const read = (id: string) =>
        Number(this.root.querySelector<HTMLInputElement>(`#${id}`)!.value);
      const x = read("voxel-box-x");
      const y = read("voxel-box-y");
      const z = read("voxel-box-z");
      const width = read("voxel-box-width");
      const depth = read("voxel-box-depth");
      const height = read("voxel-box-height");
      const bounds: VoxelBoxBounds = {
        from: [x, y, z],
        to: [x + width, y + depth, z + height],
      };
      this.grid = applyVoxelBox(this.grid, bounds, operation, 1);
      this.updateMesh();
      this.setStatus(operation === "add" ? "Cuboid added" : "Cuboid cut");
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private resetShell(): void {
    try {
      const read = (id: string) =>
        Number(this.root.querySelector<HTMLInputElement>(`#${id}`)!.value);
      const x = read("voxel-box-x");
      const y = read("voxel-box-y");
      const z = read("voxel-box-z");
      const width = read("voxel-box-width");
      const depth = read("voxel-box-depth");
      const height = read("voxel-box-height");
      this.grid = createHollowVoxelGrid(GRID_SIZE, this.materials, 1, {
        from: [x, y, z],
        to: [x + width, y + depth, z + height],
      });
      this.clearSelection();
      this.updateMesh();
      this.setStatus("Hollow cuboid created");
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private addPaletteColor(): void {
    const id = this.nextMaterialId++;
    this.palette = addVoxelPaletteEntry(this.palette, id);
    this.selectedMaterialId = id;
    this.syncMaterials();
    this.renderPalette();
    this.syncPaletteEditor();
    this.setStatus("Palette color added");
  }

  private selectPaletteColor(id: number): void {
    this.selectedMaterialId = id;
    this.syncPaletteEditor();
    this.renderPalette();
  }

  private syncPaletteEditor(): void {
    const entry = this.palette.find(
      (candidate) => candidate.id === this.selectedMaterialId,
    );
    if (!entry) return;
    this.root.querySelector<HTMLInputElement>("#voxel-paint-color")!.value =
      entry.color;
    this.root.querySelector<HTMLInputElement>("#voxel-paint-opacity")!.value =
      String(Math.round(entry.opacity * 100));
    this.root.querySelector("#voxel-paint-opacity-value")!.textContent =
      `${Math.round(entry.opacity * 100)}%`;
    this.root.querySelector<HTMLInputElement>(
      "#voxel-paint-emission",
    )!.checked = entry.emission;
  }

  private renderPalette(): void {
    const container = this.root.querySelector<HTMLElement>(
      "#voxel-grid-palette",
    )!;
    container.replaceChildren();
    for (const entry of this.palette) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "voxel-grid-palette-swatch";
      button.style.setProperty("--swatch-color", entry.color);
      button.style.setProperty("--swatch-opacity", String(entry.opacity));
      button.classList.toggle("active", entry.id === this.selectedMaterialId);
      button.classList.toggle("emitting", entry.emission);
      button.setAttribute("aria-label", `Select ${entry.color} palette color`);
      button.setAttribute(
        "aria-pressed",
        String(entry.id === this.selectedMaterialId),
      );
      button.title = `${entry.color} · ${Math.round(entry.opacity * 100)}%${entry.emission ? " · Emission" : ""}`;
      button.addEventListener("click", () => this.selectPaletteColor(entry.id));
      container.append(button);
    }
    this.root.querySelector("#voxel-palette-count")!.textContent =
      `${this.palette.length} colors`;
  }

  private updatePaintMaterial(): void {
    const color =
      this.root.querySelector<HTMLInputElement>("#voxel-paint-color")!.value;
    const opacity =
      Number(
        this.root.querySelector<HTMLInputElement>("#voxel-paint-opacity")!
          .value,
      ) / 100;
    const emission = this.root.querySelector<HTMLInputElement>(
      "#voxel-paint-emission",
    )!.checked;
    this.palette = updateVoxelPaletteEntry(
      this.palette,
      this.selectedMaterialId,
      {
        color,
        opacity,
        emission,
      },
    );
    this.root.querySelector("#voxel-paint-opacity-value")!.textContent =
      `${Math.round(opacity * 100)}%`;
    this.syncMaterials();
    this.renderPalette();
  }

  private syncMaterials(): void {
    this.materials = [
      BASE_MATERIAL,
      ...this.palette.map(createVoxelPaletteMaterial),
    ];
    this.grid = new VoxelGrid(
      this.grid.size,
      this.grid.copyData(),
      this.materials,
    );
    this.updateMesh();
  }

  private addAdjacentCell(): void {
    const target = this.selectedFaceTarget;
    if (!target) {
      this.setStatus("Select a surface cell first");
      return;
    }
    if (
      target[0] < 0 ||
      target[0] >= this.grid.size.x ||
      target[1] < 0 ||
      target[1] >= this.grid.size.y ||
      target[2] < 0 ||
      target[2] >= this.grid.size.z ||
      this.grid.get(...target) !== 0
    ) {
      this.setStatus("Adjacent cell is outside the grid or already occupied");
      return;
    }
    this.grid.set(...target, 1);
    this.updateMesh();
    this.setStatus(`Added cell ${target.join(", ")}`);
  }

  private removeSelectedCell(): void {
    const cell = this.selectedCells.values().next().value as
      readonly [number, number, number] | undefined;
    if (!cell) {
      this.setStatus("Select a cell first");
      return;
    }
    this.grid.set(...cell, 0);
    this.clearSelection();
    this.updateMesh();
    this.setStatus("Selected cell removed");
  }

  private handlePointerUp(event: PointerEvent): void {
    if (!this.pointerStart) return;
    const start = this.pointerStart;
    this.pointerStart = null;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6)
      return;
    const picked = this.pickCell(event);
    if (!picked) return;
    const { cell } = picked;
    this.selectedCells.clear();
    this.selectedCells.set(this.cellKey(cell), cell);
    this.selectedFaceTarget = picked.adjacent;
    this.updateSelectionOverlay();
    this.root.querySelector("#voxel-grid-selection")!.textContent =
      `Selected cell ${cell.join(", ")}`;
  }

  private pickCell(event: PointerEvent): {
    cell: [number, number, number];
    normalAxis: 0 | 1 | 2;
    adjacent: [number, number, number];
  } | null {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (!this.mesh) return null;
    const hit = this.raycaster.intersectObject(this.mesh, false)[0];
    if (!hit || !hit.face) return null;
    const localPoint = hit.point.clone().sub(this.mesh.position);
    const normal = hit.face.normal;
    const cell: [number, number, number] = [
      Math.floor(localPoint.x - normal.x * 0.001),
      Math.floor(localPoint.y - normal.y * 0.001),
      Math.floor(localPoint.z - normal.z * 0.001),
    ];
    if (
      cell.some((value) => value < 0 || value >= 16) ||
      this.grid.get(...cell) === 0
    ) {
      return null;
    }
    const absoluteNormal = [
      Math.abs(normal.x),
      Math.abs(normal.y),
      Math.abs(normal.z),
    ];
    const normalAxis = absoluteNormal.indexOf(Math.max(...absoluteNormal)) as
      0 | 1 | 2;
    return {
      cell,
      normalAxis,
      adjacent: [
        cell[0] + Math.round(normal.x),
        cell[1] + Math.round(normal.y),
        cell[2] + Math.round(normal.z),
      ],
    };
  }

  private handleSurfacePointer(event: PointerEvent): void {
    const picked = this.pickCell(event);
    if (!picked) return;
    const { cell, normalAxis } = picked;
    if (this.paintTool === "paint") {
      const from = this.lastPaintCell ?? cell;
      let changed = 0;
      for (const strokeCell of interpolateVoxelStrokeCells([...from], cell)) {
        const key = this.cellKey(strokeCell);
        if (
          this.paintedThisStroke.has(key) ||
          this.grid.get(...strokeCell) === 0 ||
          this.grid.get(...strokeCell) === this.selectedMaterialId
        )
          continue;
        this.paintedThisStroke.add(key);
        this.grid.set(...strokeCell, this.selectedMaterialId);
        changed += 1;
      }
      this.lastPaintCell = cell;
      if (changed > 0) this.updateMesh();
      this.setStatus(`Painting · ${cell.join(", ")}`);
      return;
    }
    if (this.paintTool === "fill") {
      this.fillConnected(cell, normalAxis);
    } else if (this.paintTool === "select") {
      const key = this.cellKey(cell);
      if (this.selectedCells.has(key)) this.selectedCells.delete(key);
      else this.selectedCells.set(key, cell);
      this.updateSelectionOverlay();
      this.updateSelectionStatus();
    } else if (this.paintTool === "paste") {
      this.pasteAt(cell);
    }
  }

  private fillConnected(
    start: readonly [number, number, number],
    normalAxis: 0 | 1 | 2,
  ): void {
    const cells = findConnectedVoxelCells(this.grid, [...start], normalAxis);
    if (
      cells.length === 0 ||
      this.grid.get(...start) === this.selectedMaterialId
    )
      return;
    for (const cell of cells) this.grid.set(...cell, this.selectedMaterialId);
    this.updateMesh();
    this.setStatus(`Filled ${cells.length} connected cells`);
  }

  private copySelection(): void {
    if (this.selectedCells.size === 0) {
      this.setStatus("Select cells before copying");
      return;
    }
    const cells = [...this.selectedCells.values()];
    this.clipboard = copyVoxelCells(
      this.grid,
      cells.map((cell) => [...cell]),
    );
    this.setStatus(`Copied ${cells.length} cells`);
    this.updateSelectionStatus();
  }

  private pasteAt(anchor: readonly [number, number, number]): void {
    if (!this.clipboard) {
      this.setStatus("Copy cells before pasting");
      return;
    }
    const pasted = pasteVoxelCells(this.grid, this.clipboard, [...anchor]);
    this.updateMesh();
    this.setStatus(`Pasted ${pasted} cells`);
  }

  private clearSelection(): void {
    this.selectedCells.clear();
    this.selectedFaceTarget = null;
    this.updateSelectionOverlay();
    this.updateSelectionStatus();
  }

  private updateSelectionStatus(): void {
    const hint =
      this.paintTool === "select"
        ? "Tap cells to toggle selection"
        : "Choose Select to select cells";
    this.root.querySelector("#voxel-grid-selection-status")!.textContent =
      `${this.selectedCells.size} cells selected · ${hint}`;
  }

  private cellKey(cell: readonly [number, number, number]): string {
    return cell.join(",");
  }

  private updateSelectionOverlay(): void {
    while (this.selectionOverlay.children.length > 0) {
      const child = this.selectionOverlay.children[0]!;
      this.selectionOverlay.remove(child);
      if (child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }
    for (const cell of this.selectedCells.values()) {
      const boxGeometry = new THREE.BoxGeometry(1.04, 1.04, 1.04);
      const geometry = new THREE.EdgesGeometry(boxGeometry);
      boxGeometry.dispose();
      const material = new THREE.LineBasicMaterial({
        color: 0xffdf62,
        depthTest: false,
      });
      const outline = new THREE.LineSegments(geometry, material);
      outline.position.set(cell[0] - 7.5, cell[1] - 7.5, cell[2] - 7.5);
      outline.renderOrder = 10;
      this.selectionOverlay.add(outline);
    }
    this.render();
  }

  private updateMesh(): void {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      const oldMaterials = Array.isArray(this.mesh.material)
        ? this.mesh.material
        : [this.mesh.material];
      oldMaterials.forEach((material) => material.dispose());
    }
    this.mesh = createThreeMesh(this.grid.build(), materialForId);
    this.mesh.position.set(-8, -8, -8);
    this.mesh.castShadow = true;
    this.scene.add(this.mesh);
    this.updateSelectionOverlay();
    this.render();
  }

  private apiUrl(path = ""): string {
    return new URL(
      `${import.meta.env.BASE_URL}api/voxel-grids${path}`,
      window.location.origin,
    ).toString();
  }

  private async refreshSavedGrids(): Promise<void> {
    const select = this.root.querySelector<HTMLSelectElement>(
      "#voxel-grid-saved-list",
    )!;
    try {
      const response = await fetch(this.apiUrl());
      if (!response.ok) throw new Error("Unable to list saved VoxelGrids");
      const documents: unknown = await response.json();
      if (!Array.isArray(documents)) throw new Error("Invalid VoxelGrid list");
      const selected = select.value;
      select.replaceChildren();
      if (documents.length === 0) {
        select.add(new Option("No saved VoxelGrids", ""));
        return;
      }
      for (const item of documents) {
        if (
          !item ||
          typeof item !== "object" ||
          typeof item.id !== "string" ||
          typeof item.name !== "string"
        )
          continue;
        select.add(new Option(item.name, item.id));
      }
      if ([...select.options].some((option) => option.value === selected)) {
        select.value = selected;
      }
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private async saveToApi(): Promise<void> {
    const nameInput =
      this.root.querySelector<HTMLInputElement>("#voxel-grid-name")!;
    const name = nameInput.value.trim();
    if (!name) {
      this.setStatus("Enter a name before saving");
      nameInput.focus();
      return;
    }
    const document = {
      size: this.grid.size,
      materials: this.materials,
      voxels: Array.from(this.grid.copyData()),
    };
    try {
      const response = await fetch(this.apiUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, document }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message =
          result && typeof result === "object" && "error" in result
            ? String(result.error)
            : "Unable to save VoxelGrid";
        throw new Error(message);
      }
      this.setStatus(`Saved: ${name}`);
      await this.refreshSavedGrids();
      if (result && typeof result === "object" && "id" in result) {
        this.root.querySelector<HTMLSelectElement>(
          "#voxel-grid-saved-list",
        )!.value = String(result.id);
      }
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private async loadFromApi(): Promise<void> {
    const id = this.root.querySelector<HTMLSelectElement>(
      "#voxel-grid-saved-list",
    )!.value;
    if (!id) {
      this.setStatus("Select a saved VoxelGrid first");
      return;
    }
    try {
      const response = await fetch(this.apiUrl(`/${encodeURIComponent(id)}`));
      if (!response.ok) throw new Error("Unable to load selected VoxelGrid");
      const saved: unknown = await response.json();
      if (!saved || typeof saved !== "object") {
        throw new Error("Invalid saved VoxelGrid document");
      }
      const savedRecord = saved as Record<string, unknown>;
      if (
        typeof savedRecord.name !== "string" ||
        !savedRecord.document ||
        typeof savedRecord.document !== "object"
      )
        throw new Error("Invalid saved VoxelGrid document");
      const document = savedRecord.document as {
        size?: { x?: number; y?: number; z?: number };
        materials?: VoxelMaterialDefinition[];
        voxels?: number[];
      };
      const { size, materials, voxels } = document;
      if (
        !size ||
        !Number.isSafeInteger(size.x) ||
        !Number.isSafeInteger(size.y) ||
        !Number.isSafeInteger(size.z) ||
        !Array.isArray(materials) ||
        !Array.isArray(voxels) ||
        voxels.length !== size.x! * size.y! * size.z! ||
        !voxels.every(
          (value) => Number.isInteger(value) && value >= 0 && value <= 0xffff,
        )
      )
        throw new Error("Invalid saved VoxelGrid data");
      const nextGrid = new VoxelGrid(
        { x: size.x!, y: size.y!, z: size.z! },
        Uint16Array.from(voxels),
        materials,
      );
      const nextPalette = materials
        .filter((material) => material.id !== BASE_MATERIAL.id)
        .map((material) => {
          const render = material.render;
          return {
            id: material.id,
            color: render?.color ?? "#ffffff",
            opacity: render?.mode === "transparent" ? render.opacity : 1,
            emission: !!render?.emission,
          };
        });
      this.grid = nextGrid;
      this.materials = [...materials];
      this.palette = nextPalette;
      this.selectedMaterialId = nextPalette[0]?.id ?? 1;
      this.nextMaterialId =
        Math.max(1, ...materials.map((material) => material.id)) + 1;
      this.clearSelection();
      this.renderPalette();
      this.syncPaletteEditor();
      this.updateMesh();
      this.root.querySelector<HTMLInputElement>("#voxel-grid-name")!.value =
        savedRecord.name as string;
      this.setStatus(`Loaded: ${savedRecord.name as string}`);
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private exportYaml(): void {
    const boxes: {
      from: [number, number, number];
      to: [number, number, number];
      material: number;
    }[] = [];
    for (let z = 0; z < this.grid.size.z; z += 1) {
      for (let y = 0; y < this.grid.size.y; y += 1) {
        let x = 0;
        while (x < this.grid.size.x) {
          const material = this.grid.get(x, y, z);
          if (material === 0) {
            x += 1;
            continue;
          }
          const start = x;
          while (x < this.grid.size.x && this.grid.get(x, y, z) === material)
            x += 1;
          boxes.push({ from: [start, y, z], to: [x, y + 1, z + 1], material });
        }
      }
    }
    const document = {
      size: [this.grid.size.x, this.grid.size.y, this.grid.size.z],
      materials: this.materials,
      boxes,
    };
    const blob = new Blob([stringify(document)], {
      type: "application/yaml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = documentCreateDownload(url);
    anchor.download = "voxel-grid.yaml";
    anchor.click();
    URL.revokeObjectURL(url);
    this.setStatus("YAML exported");
  }

  private setStatus(message: string): void {
    this.root.querySelector("#voxel-grid-status")!.textContent = message;
  }
}

function documentCreateDownload(url: string): HTMLAnchorElement {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.addEventListener("click", () => anchor.remove(), { once: true });
  return anchor;
}
