import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseCommand, registeredAction, costMessage } from '../src/agent.js';
import { executeAgent } from '../src/agentExecution.js';
import { withMaterial } from '../src/model.js';

const catalogue = JSON.parse(readFileSync(new URL('../../backend/app/catalogue.json', import.meta.url), 'utf8'));
const project = {
  id: 'project', name: 'Elevation', revision: 1, reference: null,
  regions: [{ id: 'wall', name: 'Main wall', category: 'wall' }, { id: 'balcony', name: 'Balcony', category: 'balcony' }],
};
const state = { project, catalogue, selection: 'wall' };
const action = text => parseCommand(text)[0];

test('finish troubleshooting opens compatible materials for a sole custom-named region', () => {
  const custom = { ...project.regions[0], name: 'Region1' };
  const context = { ...state, selection: null, project: { ...project, image: {}, regions: [custom] } };
  const help = registeredAction(context, action('I am unable to select any exterior finishes'));
  assert.equal(help.step, 2);
  assert.equal(help.selection, custom.id);
  assert.match(help.message, /Opened Materials for Region1.*Apply Sage Wash/);
  const opening = registeredAction({ ...context, project: { ...context.project, regions: [{ ...custom, category: 'window' }] } },
    action('I am unable to select any exterior finishes'));
  assert.equal(opening.step, 1);
  assert.match(opening.message, /openings don’t take finishes/);
});

test('English transcripts produce ordered structured actions', () => {
  const parsed = parseCommand('Paint the main walls white, add stone cladding to the balcony and calculate the total cost.');
  assert.deepEqual(parsed.map(item => item.intent), ['change_color', 'apply_material', 'calculate_estimate']);
  assert.equal(parsed[0].region, 'the main walls');
  assert.equal(parsed[0].material, 'white');
  assert.equal(parsed[1].region, 'the balcony');
  assert.equal(action('Set labour rate for the balcony to 65 rupees').intent, 'update_labour_rate');
  assert.equal(action('Set paint rate to four hundred rupees').amount, 400);
  assert.equal(action('Set area to one hundred and twenty square feet and calculate the total cost').amount, 120);
  assert.equal(action('Set material rate to ₹1,200.50').amount, 1200.5);
  assert.equal(action('Set wastage to twelve point five percent').amount, 12.5);
  assert.equal(action('Set reference distance to 3.5 feet').amount, 3.5);
  assert.equal(action('Paint the main wall off-white').material, 'off-white');
});

test('region, finish, numeric and unit validation precede save', () => {
  let plan = registeredAction(state, action('Select the main wall.'));
  assert.equal(plan.selection, 'wall');
  plan = registeredAction(state, action('Change it to beige.'));
  assert.equal(plan.patch.regions[0].assignment.material_id, 'lime');
  assert.equal(registeredAction(state, action('Apply stone cladding to the balcony.')).patch.regions[1].assignment.material_id, 'stone');
  assert.equal(registeredAction(state, action('Apply grey stone cladding to the balcony.')).patch.regions[1].assignment.material_id, 'grey-stone');
  assert.equal(registeredAction(state, action('Apply Ivory Exterior Paint to the main wall.')).patch.regions[0].assignment.material_id, 'ivory');
  assert.equal(registeredAction(state, action('Apply beige paint to the main wall.')).patch.regions[0].assignment.material_id, 'lime');
  assert.equal(registeredAction(state, action('Set area to 100 square feet')).patch.regions[0].override, 100);
  assert.throws(() => registeredAction(state, action('Set measurement to 20 feet')), /sq ft/);
  assert.throws(() => registeredAction(state, action('Set paint rate to negative ten rupees')), /zero or greater/);
  assert.throws(() => registeredAction(state, action('Set area to 0 square feet')), /greater than zero/);
  assert.throws(() => registeredAction(state, action('Apply titanium cladding')), /unavailable/);
  assert.throws(() => registeredAction(state, action('Apply glass railing')), /unavailable/);
  assert.throws(() => registeredAction(state, action('Set reference to three feet')), /mark the two reference points/);
  assert.throws(() => registeredAction(state, action('Delete this project')), /cannot delete/);
  assert.throws(() => registeredAction(state, { intent: 'constructor' }), /unavailable/);
  const duplicate = { ...project, regions: [...project.regions, { id: 'west', category: 'wall', name: 'West wall' }] };
  assert.throws(() => registeredAction({ ...state, project: duplicate }, action('Select walls')), /Which region/);
});

test('recolouring keeps adjusted inputs and a material-specific rate resolves by current assignment', () => {
  const wall = withMaterial(project.regions[0], catalogue.find(item => item.id === 'sage'));
  const balcony = withMaterial(project.regions[1], catalogue.find(item => item.id === 'stone'));
  wall.assignment.inputs.material_rate = 425;
  const configured = { ...state, project: { ...project, regions: [wall, balcony] }, selection: 'balcony' };
  const priced = registeredAction(configured, action('Set paint rate to 400 rupees')).patch.regions[0];
  assert.equal(priced.assignment.inputs.material_rate, 400);
  const updated = registeredAction({ ...configured, selection: 'wall' }, action('Change it to beige')).patch.regions[0];
  assert.equal(updated.assignment.material_id, 'lime');
  assert.equal(updated.assignment.inputs.material_rate, 425);
});

test('reports distinguish a missing measure from a zero-priced measured line', () => {
  const pending = { rows: [{ material: 'Paint', region: 'Wall', measurement: null }], categories: [], grand_total: 0 };
  assert.match(costMessage(pending), /No assigned region has a usable measurement/);
  const some = { ...pending, rows: [{ material: 'Paint', region: 'Measured', measurement: 100, total: 0 }, ...pending.rows] };
  assert.match(costMessage(some), /Estimated total.*Measurement pending for Wall/);
});

function fakeServices(initial = project) {
  let current = initial;
  let history = null;
  const calls = [];
  const estimate = { rows: [], categories: [], grand_total: 0 };
  return {
    calls,
    read: () => ({ current, history }),
    save: async patch => {
      calls.push('save');
      current = { ...patch, revision: current.revision + 1, preview_url: null };
      return current;
    },
    preview: async () => { calls.push('preview'); return { url: '/preview' }; },
    estimate: async () => { calls.push('estimate'); return estimate; },
    adopt: next => { current = next; },
    remember: item => { history = item; },
    showEstimate: () => {},
    showStep: () => {},
    select: () => {},
    get: async () => current,
  };
}

test('compound actions save, refresh the preview, and estimate in order, then undo the last saved edit', async () => {
  const service = fakeServices();
  const result = await executeAgent('Paint the main walls white, add stone cladding to the balcony and calculate the total cost.', {
    draft: project, saved: project, selection: 'wall', catalogue, names: [],
  }, service);
  assert.equal(result.failures, 0);
  assert.deepEqual(service.calls, ['save', 'save', 'preview', 'estimate']);
  const { current, history } = service.read();
  assert.equal(current.regions[0].assignment.material_id, 'ivory');
  assert.equal(current.regions[1].assignment.material_id, 'stone');
  const undo = await executeAgent('Undo my last change.', {
    draft: current, saved: current, catalogue, history, names: [],
  }, service);
  assert.match(undo.messages.join(' '), /Undid/);
  assert.equal(service.read().current.regions[0].assignment.material_id, 'ivory');
  assert.equal(service.read().current.regions[1].assignment, undefined);
});

test('partial validation failures are reported and an API failure stops remaining writes', async () => {
  const service = fakeServices();
  const context = { draft: project, saved: project, selection: 'wall', catalogue, names: [] };
  const response = await executeAgent('Apply titanium cladding to the balcony; change the main wall to beige', context, service);
  assert.equal(response.failures, 1);
  assert.match(response.messages.join(' '), /unavailable.*Applied Warm Limestone/);
  const broken = fakeServices();
  broken.save = async () => { throw new Error('Server unavailable.'); };
  const failure = await executeAgent('Change the main wall to white; apply stone cladding to the balcony', context, broken);
  assert.deepEqual(failure.messages, ['Server unavailable.']);
  assert.equal(broken.read().current, project);
});

test('history from another project or a manually edited revision cannot be applied', async () => {
  const service = fakeServices();
  const context = { draft: project, saved: project, catalogue, names: [],
    history: { id: 'another-project', revision: project.revision, entries: [{ before: project }] } };
  const response = await executeAgent('Undo my last change.', context, service);
  assert.match(response.messages[0], /no assistant change/);
  assert.deepEqual(service.calls, []);
});

test('an assistant change can restore a saved finish over a different unsaved manual selection', async () => {
  const wall = project.regions[0];
  const saved = { ...project, regions: [withMaterial(wall, catalogue.find(item => item.id === 'sage'))] };
  const draft = { ...saved, regions: [withMaterial(wall, catalogue.find(item => item.id === 'ivory'))] };
  const service = fakeServices(saved);
  await executeAgent('Apply Sage Wash', { draft, saved, selection: 'wall', catalogue, names: [] }, service);
  assert.deepEqual(service.calls, ['save', 'preview', 'estimate']);
  assert.equal(service.read().current.regions[0].assignment.material_id, 'sage');
  assert.equal(service.read().history.entries[0].before.regions[0].assignment.material_id, 'ivory');
});
