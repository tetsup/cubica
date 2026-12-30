import { parse, stringify } from "yaml";
import type { ObjectDefinitionDocument } from "@cubica/engine";

const TEMPLATE = `version: 1
kind: object-definition
id: automatic-door
name: Automatic Door
description: A configurable articulated door.
category: fixtures
tags: [door, automatic]
thumbnail: ./thumbnails/automatic-door.png
defaultVariant: oak
variants:
  oak:
    name: Oak
    materials:
      panel:
        "1": "#805030"
  white:
    name: White
    materials:
      panel:
        "1": "#eeeeee"
parameters:
  speed:
    type: number
    label: Opening speed
    description: Multiplier applied to the opening animation.
    default: 1
    min: 0.1
    max: 3
    step: 0.1
  automatic:
    type: boolean
    label: Automatic close
    default: true
assembly:
  parts: {}
  joints: {}
states: {}
methods: {}
events: {}
scripts:
  methods: {}
  events: {}
motions: {}
`;

function createShell(): HTMLElement {
  const root = document.createElement("section");
  root.className = "object-definition-editor";
  root.id = "object-definition-editor";
  root.hidden = true;
  root.innerHTML = `
    <div class="object-definition-editor-panel" role="dialog" aria-modal="true" aria-labelledby="object-definition-editor-title">
      <header class="object-definition-editor-header">
        <div><span class="eyebrow">PACKAGE EDITOR</span><h2 id="object-definition-editor-title">ObjectDefinition Editor</h2></div>
        <button class="voxel-grid-close" type="button" aria-label="Close editor">×</button>
      </header>
      <div class="object-definition-editor-content">
        <p class="object-definition-editor-help">Define a reusable object package. Assembly structure, DML methods/events, appearance variants, and user-facing parameters are stored together in this YAML document.</p>
        <div class="object-definition-editor-actions">
          <label>Saved packages <select id="object-definition-saved"><option value="">Choose a package</option></select></label>
          <button type="button" id="object-definition-load">Load</button>
          <button type="button" id="object-definition-template">New template</button>
        </div>
        <label class="object-definition-editor-yaml-label" for="object-definition-yaml">Package YAML</label>
        <textarea id="object-definition-yaml" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
        <div class="object-definition-editor-footer">
          <span id="object-definition-status" role="status">Edit the package YAML, then save.</span>
          <button type="button" class="primary" id="object-definition-save">Save package</button>
        </div>
      </div>
    </div>`;
  document.body.append(root);
  return root;
}

function validateDocument(value: unknown): ObjectDefinitionDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Package YAML must contain an object");
  }
  const document = value as Partial<ObjectDefinitionDocument>;
  if (
    document.version !== 1 ||
    document.kind !== "object-definition" ||
    typeof document.id !== "string" ||
    !document.id.trim() ||
    typeof document.name !== "string" ||
    !document.name.trim() ||
    !document.assembly?.parts ||
    !document.assembly.joints
  ) {
    throw new TypeError(
      "Package requires version, kind, id, name, and assembly parts/joints",
    );
  }
  return document as ObjectDefinitionDocument;
}

export class ObjectDefinitionEditor {
  private readonly root = createShell();
  private readonly yaml = this.root.querySelector<HTMLTextAreaElement>(
    "#object-definition-yaml",
  )!;
  private readonly saved = this.root.querySelector<HTMLSelectElement>(
    "#object-definition-saved",
  )!;
  private readonly status = this.root.querySelector<HTMLElement>(
    "#object-definition-status",
  )!;

  constructor(openButton: HTMLButtonElement) {
    this.root
      .querySelector(".voxel-grid-close")!
      .addEventListener("click", () => this.close());
    this.root.addEventListener("click", (event) => {
      if (event.target === this.root) this.close();
    });
    openButton.addEventListener("click", () => void this.open());
    this.root
      .querySelector("#object-definition-template")!
      .addEventListener("click", () => {
        this.yaml.value = TEMPLATE;
        this.setStatus("New package template ready.");
      });
    this.root
      .querySelector("#object-definition-load")!
      .addEventListener("click", () => void this.loadSelected());
    this.root
      .querySelector("#object-definition-save")!
      .addEventListener("click", () => void this.save());
    this.yaml.value = TEMPLATE;
  }

  private apiUrl(path = ""): string {
    return new URL(
      `${import.meta.env.BASE_URL}api/object-definitions${path}`,
      window.location.origin,
    ).toString();
  }

  private async open(): Promise<void> {
    this.root.hidden = false;
    await this.refreshList();
  }

  private close(): void {
    this.root.hidden = true;
  }

  private async refreshList(): Promise<void> {
    try {
      const response = await fetch(this.apiUrl());
      if (!response.ok)
        throw new Error("Unable to list ObjectDefinition packages");
      const entries: unknown = await response.json();
      if (!Array.isArray(entries)) throw new TypeError("Invalid package list");
      this.saved.replaceChildren(new Option("Choose a package", ""));
      for (const entry of entries) {
        if (
          entry &&
          typeof entry.id === "string" &&
          typeof entry.name === "string"
        ) {
          this.saved.add(new Option(entry.name, entry.id));
        }
      }
      this.setStatus(`${entries.length} saved package(s).`);
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private async loadSelected(): Promise<void> {
    if (!this.saved.value) return;
    try {
      const response = await fetch(
        this.apiUrl(`/${encodeURIComponent(this.saved.value)}`),
      );
      if (!response.ok) throw new Error("Unable to load package");
      const document = validateDocument(parse(await response.text()));
      this.yaml.value = stringify(document);
      this.setStatus(`Loaded ${document.name}.`);
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private async save(): Promise<void> {
    try {
      const document = validateDocument(parse(this.yaml.value));
      const response = await fetch(this.apiUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/yaml; charset=utf-8" },
        body: this.yaml.value,
      });
      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        throw new Error(body.error ?? "Unable to save package");
      }
      this.saved.value = document.id;
      this.setStatus(`Saved ${document.name}.`);
      await this.refreshList();
      this.saved.value = document.id;
    } catch (error) {
      this.setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  private setStatus(message: string): void {
    this.status.textContent = message;
  }
}
