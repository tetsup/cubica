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
import { stringify } from "yaml";

const GRID_SIZE = { x: 16, y: 16, z: 16 } as const;
const BASE_MATERIAL: VoxelMaterialDefinition = {
  id: 1,
  name: "shape",
  render: { mode: "opaque", color: "#9299a5" },
};
const DEFAULT_PAINT_MATERIAL: VoxelMaterialDefinition = {
  id: 2,
  name: "paint-2",
  render: { mode: "opaque", color: "#78a957" },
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
          <div class="voxel-grid-preview-hint">Drag to orbit · Pinch or wheel to zoom · Tap a cell to paint</div>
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
            <p>Tap a surface cell in the preview. One cell uses the same material on all six directions.</p>
            <label class="voxel-grid-color-field">Paint color <input id="voxel-paint-color" type="color" value="#78a957"></label>
            <label class="voxel-grid-range-field">Opacity <output id="voxel-paint-opacity-value">100%</output><input id="voxel-paint-opacity" type="range" min="0" max="100" value="100"></label>
            <label class="voxel-grid-check-field"><input id="voxel-paint-emission" type="checkbox"> Emission</label>
            <p class="voxel-grid-selection" id="voxel-grid-painted">Tap a cell to paint it</p>
          </section>
          <div class="voxel-grid-footer">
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
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver;
  private grid: VoxelGrid;
  private materials: VoxelMaterialDefinition[] = [
    BASE_MATERIAL,
    DEFAULT_PAINT_MATERIAL,
  ];
  private selectedMaterialId = 2;
  private nextMaterialId = 3;
  private mesh: THREE.Mesh | null = null;
  private activeMode: "shape" | "surface" = "shape";
  private selectedCell: readonly [number, number, number] | null = null;
  private selectedFaceTarget: readonly [number, number, number] | null = null;
  private pointerStart: { x: number; y: number } | null = null;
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

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x69717c, 2));
    const light = new THREE.DirectionalLight(0xffffff, 2.2);
    light.position.set(-20, -24, 30);
    this.scene.add(light);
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
      .querySelector<HTMLInputElement>("#voxel-paint-color")!
      .addEventListener("change", () => this.updatePaintMaterial());
    this.root
      .querySelector<HTMLInputElement>("#voxel-paint-opacity")!
      .addEventListener("change", () => this.updatePaintMaterial());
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
    this.renderer.domElement.addEventListener("pointerdown", (event) => {
      this.pointerStart = { x: event.clientX, y: event.clientY };
    });
    this.renderer.domElement.addEventListener("pointerup", (event) =>
      this.handlePointerUp(event),
    );
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.preview);
    this.updateMesh();
  }

  private open(): void {
    this.root.hidden = false;
    this.isOpen = true;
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
    this.setStatus(mode === "shape" ? "Shape editing" : "Surface painting");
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
      this.selectedCell = null;
      this.selectedFaceTarget = null;
      this.root.querySelector("#voxel-grid-selection")!.textContent =
        "Tap a surface cell to select it";
      this.updateMesh();
      this.setStatus("Hollow cuboid created");
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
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
    this.selectedMaterialId = this.nextMaterialId++;
    const definition: VoxelMaterialDefinition = {
      id: this.selectedMaterialId,
      name: `paint-${this.selectedMaterialId}`,
      render:
        opacity < 1
          ? {
              mode: "transparent",
              color,
              opacity,
              ...(emission ? { emission: { color, intensity: 1.5 } } : {}),
            }
          : {
              mode: "opaque",
              color,
              ...(emission ? { emission: { color, intensity: 1.5 } } : {}),
            },
    };
    this.materials = [...this.materials, definition];
    this.grid = new VoxelGrid(
      this.grid.size,
      this.grid.copyData(),
      this.materials,
    );
    this.updateMesh();
  }

  private handlePointerUp(event: PointerEvent): void {
    if (!this.pointerStart) return;
    const start = this.pointerStart;
    this.pointerStart = null;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6)
      return;
    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (!this.mesh) return;
    const hit = this.raycaster.intersectObject(this.mesh, false)[0];
    if (!hit || !hit.face) return;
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
    )
      return;
    this.selectedCell = cell;
    this.selectedFaceTarget = [
      cell[0] + Math.round(normal.x),
      cell[1] + Math.round(normal.y),
      cell[2] + Math.round(normal.z),
    ];
    if (this.activeMode === "surface") {
      this.grid.set(...cell, this.selectedMaterialId);
      this.updateMesh();
      this.root.querySelector("#voxel-grid-painted")!.textContent =
        `Painted cell ${cell.join(", ")}`;
      this.setStatus(`Painted ${cell.join(", ")}`);
    } else {
      this.root.querySelector("#voxel-grid-selection")!.textContent =
        `Cell ${cell.join(", ")} · Adjacent ${this.selectedFaceTarget.join(", ")}`;
    }
  }

  private addAdjacentCell(): void {
    const target = this.selectedFaceTarget;
    if (!target) {
      this.setStatus("Select a surface cell first");
      return;
    }
    if (target.some((value) => value < 0 || value >= 16)) {
      this.setStatus("Adjacent cell is outside the grid");
      return;
    }
    if (this.grid.get(...target) !== 0) {
      this.setStatus("Adjacent cell is already occupied");
      return;
    }
    this.grid.set(...target, 1);
    this.updateMesh();
    this.setStatus(`Added cell ${target.join(", ")}`);
  }

  private removeSelectedCell(): void {
    if (!this.selectedCell) {
      this.setStatus("Select a cell first");
      return;
    }
    this.grid.set(...this.selectedCell, 0);
    this.selectedCell = null;
    this.selectedFaceTarget = null;
    this.root.querySelector("#voxel-grid-selection")!.textContent =
      "Tap a surface cell to select it";
    this.updateMesh();
    this.setStatus("Selected cell removed");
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
    this.render();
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
