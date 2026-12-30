import assert from "node:assert/strict";
import { test } from "vitest";
import { ObjectDefinition } from "./object-definition.ts";
import { ObjectInstance } from "./object-instance.ts";
import { Rig } from "./rig.ts";

const definition = new ObjectDefinition("automatic-door", new Rig(), {
  version: 1,
  kind: "object-definition",
  id: "automatic-door",
  name: "自動扉",
  defaultVariant: "oak",
  variants: {
    oak: { name: "オーク", materials: { panel: { "1": "#805030" } } },
    white: { name: "ホワイト", materials: { panel: { "1": "#eeeeee" } } },
  },
  parameters: {
    speed: {
      type: "number",
      default: 1,
      min: 0.1,
      max: 3,
      step: 0.1,
      label: "開閉速度",
    },
    automatic: { type: "boolean", default: true },
    sound: {
      type: "string",
      default: "bell",
      options: ["bell", "silent"],
    },
  },
});

test("instances receive independent parameter values and default variants", () => {
  const first = new ObjectInstance("door-1", definition);
  const second = new ObjectInstance("door-2", definition);

  assert.equal(first.variant, "oak");
  assert.deepEqual(first.parameters, {
    speed: 1,
    automatic: true,
    sound: "bell",
  });

  first.variant = "white";
  first.setParameter("speed", 2.5);
  first.setParameter("automatic", false);

  assert.equal(first.variant, "white");
  assert.equal(second.variant, "oak");
  assert.equal(first.parameters.speed, 2.5);
  assert.equal(second.parameters.speed, 1);
  assert.equal(second.parameters.automatic, true);
});

test("rejects invalid variants and parameter values", () => {
  assert.throws(
    () => new ObjectInstance("door", definition, undefined, { variant: "red" }),
    /Unknown Object variant/,
  );
  const instance = new ObjectInstance("door", definition);
  assert.throws(() => instance.setParameter("speed", 4), /exceeds maximum/);
  assert.throws(() => instance.setParameter("speed", Number.NaN), /finite/);
  assert.throws(
    () => instance.setParameter("automatic", "yes"),
    /Invalid Object parameter/,
  );
  assert.throws(
    () => instance.setParameter("sound", "music"),
    /Invalid option/,
  );
  assert.throws(
    () => instance.setParameter("missing", 1),
    /Invalid Object parameter/,
  );
});

test("rejects invalid package parameter defaults and variants", () => {
  assert.throws(
    () =>
      new ObjectDefinition("bad", new Rig(), {
        version: 1,
        kind: "object-definition",
        id: "bad",
        name: "Bad",
        defaultVariant: "missing",
      }),
    /Unknown default Object variant/,
  );
  assert.throws(
    () =>
      new ObjectDefinition("bad", new Rig(), {
        version: 1,
        kind: "object-definition",
        id: "bad",
        name: "Bad",
        parameters: { speed: { type: "number", default: 5, max: 2 } },
      }),
    /Invalid numeric Object parameter/,
  );
});
