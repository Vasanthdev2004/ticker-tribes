import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { buildTrack, step, tracks } from "../../public/race/engine.js";
import { bakeShade, planCircuit, updateBatches } from "../../public/race/districts.js";
import { readModel, unpackKit } from "../../public/race/models.js";
import { mapRoute } from "../../public/race/scout.js";

const binary = (name: string) => Uint8Array.from(readFileSync(`public/race/${name}.bin`)).buffer;
const road = unpackKit(binary("road")),
  city = unpackKit(binary("city"));

it("ships complete indexed Blender assets with in-bounds indices", () => {
  const assets = new Map([
    ...road,
    ...city,
    ...["coast", "canyon", "port"].flatMap((name) => [...unpackKit(binary(name))]),
  ]);
  assets.set("velocity", readModel(binary("velocity")));
  assets.set("velocity-lod", readModel(binary("velocity-lod")));
  expect(assets.get("velocity-lod").elements).toBeLessThan(assets.get("velocity").elements / 3);
  for (const { width, indices, count, vertices } of assets.values()) {
    const array = width === 2 ? Uint16Array : Uint32Array;
    const ids = new array(indices.buffer, indices.byteOffset, indices.byteLength / width);
    expect(ids.every((index) => index < count)).toBe(true);
    expect(vertices.length).toBe(count * 16);
  }
  expect(() => readModel(binary("velocity").slice(0, 64))).toThrow();
  expect(() => unpackKit(binary("road").slice(0, -1))).toThrow();
});

it.each([0, 1, 2])("keeps circuit %i populated through the finish and each sector transition", (index) => {
  const course = tracks[index],
    route = buildTrack(index);
  const kit = unpackKit(binary(["coast", "canyon", "port"][index]));
  const models = new Map([...road, ...kit, ...(index === 1 ? [] : city)]);
  const layout = planCircuit(index, course, route);
  for (const [key, batch] of layout) {
    expect(models.has(key), key).toBe(true);
    expect(batch.locations.flat().every(Number.isFinite)).toBe(true);
  }
  const line = layout.get("line").locations.map((p: number[]) => p[2]);
  expect(line).toContain(route.roadEnd);
  expect(layout.get("guide").locations.map((p: number[]) => p[2] + 36)).toEqual(route.gates.map((g) => g.z));
  expect(layout.get("asphalt").locations.every((p: number[], i: number) => p[2] === i * 8 - 96)).toBe(true);
  if (index !== 1) {
    const docks = layout.get("apron").locations;
    expect(docks.slice(1).every((p: number[], i: number) => p[4] === docks[i][7])).toBe(true);
    expect(layout.get("seawall").locations.length).toEqual(docks.length);
  }
  const light = bakeShade(layout, route.headings);
  expect(light.length).toBe(2048 * 160);
  expect(light.some((n) => n > 0)).toBe(true);
  for (let z = 0; z <= route.roadEnd; z += 128) {
    updateBatches(layout, z);
    expect(layout.get("asphalt").length).toBeGreaterThan(40);
    expect(layout.get("rail").length).toEqual(layout.get("asphalt").length);
  }
  // SNDK's line falls halfway between two mesh samples.
  const map = mapRoute(route.roadEnd, (z: number) => [Math.sin(z * 0.001) * 130, 0, z]);
  expect(map).toHaveLength(Math.ceil(route.roadEnd / step) + 1);
  expect(map.flat().every(Number.isFinite)).toBe(true);
});
