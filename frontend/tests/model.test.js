import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { basisFor, isOpening, makeRegion, relativePoint, stateChanged, withMaterial } from '../src/model.js';

test('image pointer coordinates are normalized and clamped', () => {
  const bounds = { left: 20, top: 40, width: 200, height: 100 };
  assert.deepEqual(relativePoint(bounds, 120, 65), [.5, .25]);
  assert.deepEqual(relativePoint(bounds, 520, 25), [1, 0]);
});

test('material inputs are copied per region', () => {
  const region = makeRegion([[0, 0], [1, 0], [0, 1]], 'wall', ' Front ');
  const material = { id: 'paint', coverage: 100, material_rate: 350, labour_rate: 20, waste: 10, coats: 2 };
  const applied = withMaterial(region, material);
  material.material_rate = 999;
  assert.equal(region.name, 'Front');
  assert.equal(applied.assignment.inputs.material_rate, 350);
  assert.equal(region.assignment, null);
  assert.equal(withMaterial(applied, null).assignment, null);
});

test('state comparison excludes computed fields and detects a design edit', () => {
  const source = { name: 'Test', revision: 1, regions: [], reference: null };
  assert.equal(stateChanged(source, { ...source, revision: 2, preview_url: '/preview' }), false);
  assert.equal(stateChanged(source, { ...source, name: 'New name' }), true);
  assert.equal(isOpening('door'), true);
  assert.equal(basisFor('railing'), 'running ft');
});
