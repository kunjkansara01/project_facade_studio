import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { parseCommand, parseNumber } from '../src/agent.js';

const expressions = [
  ['list the regions', 'list_regions'], ['show me all selected areas', 'list_regions'],
  ['what parts of my house can I modify?', 'list_regions'], ['which wall is currently selected?', 'selected_region'],
  ['select the balcony', 'select_region'], ['change it to beige', 'change_color'],
  ['apply stone cladding to the balcony', 'apply_material'], ['what is the total cost?', 'calculate_estimate'],
  ['how much will that cost?', 'calculate_estimate'], ['show cheaper alternatives', 'recommend_materials'],
  ['use the second option', 'use_option'], ['take me to the preview', 'navigate'],
  ['show me the estimate', 'navigate'], ['show the original photograph', 'navigate'],
  ['open the material catalogue', 'navigate'], ['save this design', 'save_design'],
  ['set paint rate to four hundred rupees', 'update_material_rate'], ['apply a modern theme', 'apply_theme'],
];
for (const [text, intent] of expressions) {
  for (const prefix of ['', 'Now ', 'Could you please ']) {
    test(prefix + text, () => assert.equal(parseCommand(prefix + text)[0].intent, intent));
  }
}
test('Indian budget expressions and incomplete input', () => {
  assert.equal(parseNumber('₹2 lakh'), 200000);
  assert.equal(parseNumber('one lakh'), 100000);
  assert.equal(parseCommand('Keep the cost below ₹2 lakh.')[0].amount, 200000);
  assert.equal(parseCommand('now please')[0].intent, 'unsupported');
});
