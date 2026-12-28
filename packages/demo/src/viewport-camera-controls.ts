import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

export interface ViewportCameraControlsOptions {
  container: HTMLElement;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  center: THREE.Vector3;
  targetRange?: { min: number; max: number };
  visible?: () => boolean;
}

/** Shared compact camera controls for editor viewports. */
export class ViewportCameraControls {
  private readonly root = document.createElement("section");
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly center: THREE.Vector3;
  private readonly targetRange: { min: number; max: number };
  private readonly visible: () => boolean;
  private readonly initialDistance: number;
  private readonly values = new Map<string, HTMLInputElement>();
  private expanded = false;

  constructor(options: ViewportCameraControlsOptions) {
    this.camera = options.camera;
    this.controls = options.controls;
    this.center = options.center.clone();
    this.targetRange = options.targetRange ?? { min: -128, max: 128 };
    this.visible = options.visible ?? (() => true);
    this.initialDistance = Math.max(
      this.camera.position.distanceTo(this.controls.target),
      1,
    );
    this.controls.addEventListener("change", () => this.syncFromCamera());

    this.root.className = "viewport-camera-controls";
    this.root.innerHTML = `
      <button class="viewport-camera-toggle" type="button" aria-label="Open camera controls" aria-expanded="false" title="Camera controls">⌖</button>
      <div class="viewport-camera-panel" hidden>
        <header><strong>Camera</strong><button class="viewport-camera-close" type="button" aria-label="Close camera controls">×</button></header>
        <section class="viewport-camera-directions" aria-label="View direction">
          <button type="button" data-view="+X">+X</button><button type="button" data-view="+Y">+Y</button><button type="button" data-view="+Z">+Z</button>
          <button type="button" data-view="-X">−X</button><button type="button" data-view="-Y">−Y</button><button type="button" data-view="-Z">−Z</button>
        </section>
        <label class="viewport-camera-range"><span>θ <output data-value="theta">0°</output></span><input data-control="theta" type="range" min="0" max="359" value="45"></label>
        <label class="viewport-camera-range"><span>φ <output data-value="phi">30°</output></span><input data-control="phi" type="range" min="-89" max="89" value="30"></label>
        <label class="viewport-camera-range"><span>Zoom <output data-value="zoom">100%</output></span><input data-control="zoom" type="range" min="20" max="200" value="100"></label>
        <div class="viewport-camera-position-title">Viewport center</div>
        <label class="viewport-camera-range"><span>X <output data-value="x">0</output></span><input data-control="x" type="range"></label>
        <label class="viewport-camera-range"><span>Y <output data-value="y">0</output></span><input data-control="y" type="range"></label>
        <button class="viewport-camera-reset" type="button">◎ Center reset</button>
      </div>`;
    options.container.append(this.root);

    const panel = this.root.querySelector<HTMLElement>(
      ".viewport-camera-panel",
    )!;
    const toggle = this.root.querySelector<HTMLButtonElement>(
      ".viewport-camera-toggle",
    )!;
    const setExpanded = (expanded: boolean) => {
      this.expanded = expanded;
      panel.hidden = !expanded;
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute(
        "aria-label",
        expanded ? "Close camera controls" : "Open camera controls",
      );
      this.syncVisibility();
    };
    toggle.addEventListener("click", () => setExpanded(!this.expanded));
    this.root
      .querySelector(".viewport-camera-close")!
      .addEventListener("click", () => setExpanded(false));
    this.root.addEventListener("pointerdown", (event) =>
      event.stopPropagation(),
    );
    this.root.addEventListener("wheel", (event) => event.stopPropagation());
    options.container.addEventListener("pointerdown", (event) => {
      if (!this.root.contains(event.target as Node)) setExpanded(false);
    });

    for (const input of this.root.querySelectorAll<HTMLInputElement>(
      "input[data-control]",
    )) {
      const key = input.dataset.control!;
      this.values.set(key, input);
      if (key === "x" || key === "y") {
        input.min = String(this.targetRange.min);
        input.max = String(this.targetRange.max);
        input.step = "0.5";
      }
      input.addEventListener("input", () => this.updateFromInput(key));
    }
    this.root
      .querySelectorAll<HTMLButtonElement>("[data-view]")
      .forEach((button) => {
        button.addEventListener("click", () =>
          this.setDirection(button.dataset.view!),
        );
      });
    this.root
      .querySelector(".viewport-camera-reset")!
      .addEventListener("click", () => this.resetCenter());
    this.syncFromCamera();
    this.syncVisibility();
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  private syncVisibility(): void {
    this.root.hidden = !this.visible();
  }

  private updateFromInput(key: string): void {
    const value = Number(this.values.get(key)?.value ?? 0);
    if (key === "x" || key === "y") {
      this.controls.target[key] = value;
      this.controls.update();
    } else {
      if (key === "theta" || key === "phi") {
        this.camera.up.set(0, 0, 1);
        this.controls.minPolarAngle = 0.001;
        this.controls.maxPolarAngle = Math.PI - 0.001;
      }
      const offset = this.camera.position.clone().sub(this.controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      if (key === "theta") spherical.theta = THREE.MathUtils.degToRad(value);
      if (key === "phi") spherical.phi = THREE.MathUtils.degToRad(90 - value);
      if (key === "zoom")
        spherical.radius = this.initialDistance * (100 / value);
      offset.setFromSpherical(spherical);
      this.camera.position.copy(this.controls.target).add(offset);
      this.controls.update();
    }
    this.syncFromCamera();
  }

  private setDirection(direction: string): void {
    const distance = this.camera.position.distanceTo(this.controls.target);
    const vectors: Record<string, THREE.Vector3> = {
      "+X": new THREE.Vector3(1, 0, 0),
      "-X": new THREE.Vector3(-1, 0, 0),
      "+Y": new THREE.Vector3(0, 1, 0),
      "-Y": new THREE.Vector3(0, -1, 0),
      "+Z": new THREE.Vector3(0, 0, 1),
      "-Z": new THREE.Vector3(0, 0, -1),
    };
    const vector = vectors[direction];
    if (!vector) return;
    this.controls.minPolarAngle = 0.001;
    this.controls.maxPolarAngle = Math.PI - 0.001;
    this.camera.up.set(0, 0, 1);
    if (direction === "+Z" || direction === "-Z")
      this.camera.up.set(0, direction === "+Z" ? 1 : -1, 0);
    this.camera.position
      .copy(this.controls.target)
      .addScaledVector(vector, distance);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this.syncFromCamera();
  }

  private resetCenter(): void {
    this.controls.target.copy(this.center);
    this.controls.update();
    this.syncFromCamera();
  }

  private syncFromCamera(): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    const theta = (THREE.MathUtils.radToDeg(spherical.theta) + 360) % 360;
    const phi = 90 - THREE.MathUtils.radToDeg(spherical.phi);
    const zoom = (this.initialDistance / spherical.radius) * 100;
    this.setInputValue("theta", Math.round(theta));
    this.setInputValue("phi", Math.round(THREE.MathUtils.clamp(phi, -89, 89)));
    this.setInputValue(
      "zoom",
      Math.round(THREE.MathUtils.clamp(zoom, 20, 200)),
    );
    this.setInputValue("x", this.controls.target.x);
    this.setInputValue("y", this.controls.target.y);
  }

  private setInputValue(key: string, value: number): void {
    const input = this.values.get(key);
    if (!input) return;
    input.value = String(value);
    this.updateOutput(key, value);
  }

  private updateOutput(key: string, value: number): void {
    const output = this.root.querySelector<HTMLOutputElement>(
      `[data-value="${key}"]`,
    );
    if (output)
      output.value = `${Number(value.toFixed(1))}${key === "theta" || key === "phi" ? "°" : key === "zoom" ? "%" : ""}`;
  }
}
