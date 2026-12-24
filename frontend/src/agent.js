import { basisFor, isOpening, money, number, types, withMaterial } from './model.js';

export const MAX_COMMAND = 500;

const regionAliases = {
  wall: ['walls', 'main walls', 'front wall', 'facade wall'],
  window: ['window', 'windows'], door: ['door', 'doors'],
  balcony: ['balcony', 'balconies'], pillar: ['pillar', 'pillars', 'column', 'columns'],
  parapet: ['parapet'], gate: ['gate area'], roof: ['roof'], railing: ['railings', 'rails'],
};

const simple = new Map([
  [/^(?:list|show) (?:the )?(?:building )?regions$/i, 'list_regions'],
  [/^(?:generate|render|show) (?:a |the |an )?(?:updated )?(?:renovation )?preview$/i, 'generate_preview'],
  [/^(?:calculate|recalculate|estimate) (?:the )?(?:total cost|cost|renovation estimate|estimate)$/i, 'calculate_estimate'],
  [/^(?:show|give me|list) (?:the )?cost breakdown$/i, 'get_cost_breakdown'],
  [/^save (?:this|the|current) (?:design|project)$/i, 'save_design'],
  [/^undo(?: (?:my|the) last (?:change|action))?$/i, 'undo_last_action'],
  [/^download (?:the |a )?(?:pdf )?report$/i, 'download_report'],
]);

const patterns = [
  [/^(?:select|choose)\s+(.+)$/i, match => ({ intent: 'select_region', region: match[1] })],
  [/^(?:list|show)\s+(?:materials|finishes)\s+(?:in|for)\s+(.+)$/i,
    match => ({ intent: 'list_materials', category: match[1] })],
  [/^(?:list|show)\s+(?:(?:available|the)\s+)?(?:(.+?)\s+)?(?:materials|finishes)$/i,
    match => ({ intent: 'list_materials', category: match[1] })],
  [/^(?:apply|add|use)\s+(.+?)(?:\s+(?:to|on)\s+(.+))?$/i,
    match => ({ intent: 'apply_material', material: match[1], region: match[2] })],
  [/^paint\s+(.+?)\s+(.+)$/i, match => {
    const full = match[1] + ' ' + match[2];
    const colour = full.match(/(?:off[- ]white|sage green|\S+)$/i)[0];
    return { intent: 'change_color', region: full.slice(0, -colour.length).trim().replace(/\s+(?:in|with|to)$/i, ''),
      material: colour, paint: true };
  }],
  [/^(?:change|set)\s+(?:the\s+)?(?:colou?r\s+of\s+)?(.+?)\s+(?:colou?r\s+)?to\s+(.+)$/i,
    match => ({ intent: 'change_color', region: match[1], material: match[2] })],
];

const units = /^(.*?)(?:\s+(square\s+(?:feet|foot|ft)|sq\.?\s*ft|ft[²2]|(?:running|linear)\s+(?:feet|foot|ft)|(?:feet|foot|ft)))?$/i;
const smallNumbers = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function spokenInteger(words) {
  if (words.length === 1) {
    const single = smallNumbers.indexOf(words[0]);
    if (single >= 0) return single;
  }
  const hundred = words.indexOf('hundred');
  if (hundred === 1 && smallNumbers.slice(1, 10).includes(words[0])) {
    const rest = words.slice(2);
    if (rest[0] === 'and') rest.shift();
    if (!rest.length && words.at(-1) !== 'and') return smallNumbers.indexOf(words[0]) * 100;
    if (rest.length > 0 && rest.length <= 2 && !rest.includes('hundred')) {
      const suffix = spokenInteger(rest);
      if (Number.isFinite(suffix)) return smallNumbers.indexOf(words[0]) * 100 + suffix;
    }
  }
  const decade = tens.indexOf(words[0]);
  const digit = words.length === 1 ? 0 : smallNumbers.indexOf(words[1]);
  return decade >= 0 && digit >= 0 && digit < 10 && words.length <= 2 ? (decade + 2) * 10 + digit : NaN;
}

function parseNumber(input) {
  const raw = input.trim().toLowerCase().replace(/^₹\s*/, '')
    .replace(/\s*(?:rupees?|inr|percent(?:age)?|%)$/, '').trim();
  if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+|\d{1,3}(?:,\d{2,3})+)(?:\.\d+)?$/.test(raw)) {
    return Number(raw.replaceAll(',', ''));
  }
  const words = raw.replaceAll('-', ' ').split(/\s+/);
  const negative = ['minus', 'negative'].includes(words[0]);
  if (negative) words.shift();
  const point = words.indexOf('point');
  const integer = spokenInteger(point < 0 ? words : words.slice(0, point));
  const decimals = point < 0 ? [] : words.slice(point + 1).map(word => smallNumbers.indexOf(word));
  if (point >= 0 && (!decimals.length || decimals.some(digit => digit < 0 || digit > 9))) return NaN;
  return (negative ? -1 : 1) * (integer + (decimals.length ? Number('0.' + decimals.join('')) : 0));
}

function parseClause(clause) {
  if (/^(?:please\s+)?(?:delete|reset|remove all|clear all|overwrite|replace the design)\b/i.test(clause)) {
    return { intent: 'unsupported', message: 'This assistant cannot delete, reset, or replace a design. Use the available project controls for changes that require confirmation.' };
  }
  for (const [pattern, intent] of simple) if (pattern.test(clause)) return { intent };
  const variant = clause.match(/^save (?:a |this |the )?(?:design(?: variant)?|variant)\s+(?:as|called|named)\s+(.+)$/i);
  if (variant) return { intent: 'save_design', name: variant[1] };
  const reference = clause.match(/^(?:set|update|change) (?:the )?reference(?: (?:distance|measurement))? (?:to|as) (.+)$/i);
  if (reference) {
    const [, value, unit] = reference[1].match(units);
    return { intent: 'set_reference_measurement', amount: parseNumber(value), unit };
  }
  const measurement = clause.match(/^(?:set|update|change) (?:the )?(?:net )?(measurement|area|length)(?: (?:of|for) (.+?))? to (.+)$/i);
  if (measurement) {
    const [, value, unit] = measurement[3].match(units);
    return { intent: 'set_measurement', region: measurement[2], amount: parseNumber(value), unit,
      measure: measurement[1].toLowerCase() };
  }
  const rate = clause.match(/^(?:set|update|change) (?:the )?(.+?)(?: (?:of|for) (.+?))? to (.+)$/i);
  const rateKind = rate?.[1].match(/(?:^|\s)(labou?r rate|material rate|wastage|waste|rate)$/i);
  if (rateKind) {
    const kind = rateKind[1].toLowerCase();
    const intent = kind.startsWith('lab') ? 'update_labour_rate' : kind.startsWith('wast') ? 'update_wastage' : 'update_material_rate';
    return { intent, region: rate[2], finish: rate[1].slice(0, rateKind.index).trim() || undefined, amount: parseNumber(rate[3]) };
  }
  for (const [pattern, parse] of patterns) {
    const match = clause.match(pattern);
    if (match) return parse(match);
  }
  return { intent: 'unsupported', message: 'I didn’t recognize that command. Try “List regions”, “Generate a preview”, or one of the examples.' };
}

export function parseCommand(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > MAX_COMMAND) {
    throw new Error('Enter an English command up to 500 characters.');
  }
  const nextVerb = '(?:and\\s+)?(?:please\\s+)?(?:select|choose|list|show|apply|add|use|paint|change|set|update|generate|render|recalculate|calculate|estimate|undo|save|download|delete|reset|remove|clear|replace|overwrite)\\b';
  const split = new RegExp('(?:\\s*(?:[;!?]|\\.(?!\\d)|,(?!\\d))\\s*|\\s+\\band\\s+(?:then\\s+)?)\\s*(?=' + nextVerb + ')', 'i');
  const clauses = input.trim().split(split).map(part => part.replace(/^(?:and\s+)?(?:please\s+)?/i, '').replace(/[.!?]+$/, '').trim());
  if (clauses.length > 6) throw new Error('Send no more than six actions at a time.');
  return clauses.map(parseClause);
}

function normalized(value) {
  return (value || '').trim().toLowerCase().replace(/^(?:the|a|an)\s+/, '').replace(/^["']|["']$/g, '')
    .replace(/[-‐–—]/g, ' ').replace(/\s+/g, ' ');
}

function selectRegion(regions, selection, query) {
  const target = normalized(query);
  if (!target || /^(?:it|its|that|this region|selected region|colou?r)$/.test(target)) {
    const selected = regions.find(region => region.id === selection);
    if (!selected) throw new Error('Select a region first, or name it in the command. Draw regions in the Regions step if needed.');
    return selected;
  }
  const exact = regions.filter(region => normalized(region.name) === target);
  const byType = regions.filter(region => [region.category, types[region.category], ...(regionAliases[region.category] || [])]
    .some(alias => normalized(alias) === target));
  const matches = exact.length ? exact : byType.length ? byType :
    regions.filter(region => normalized(region.name).includes(target));
  if (matches.length > 1) {
    throw new Error('Which region did you mean? ' + matches.slice(0, 8).map(region => region.name).join(', ') +
      '. Repeat the command with the full region name, or select it in Regions.');
  }
  if (!matches.length) throw new Error('I couldn’t find that region. Say “List regions” to see its saved name.');
  return matches[0];
}

function listMaterials(catalogue, query) {
  const key = normalized(query);
  const matches = key ? catalogue.filter(item => [item.category, item.texture].some(label => normalized(label) === key)) : catalogue;
  if (!matches.length) throw new Error('No finishes match that category. Say “List materials” for the available names.');
  return matches;
}

function chooseMaterial(catalogue, region, query, recolor) {
  const key = normalized(query);
  const current = catalogue.find(item => item.id === region.assignment?.material_id);
  const allowed = catalogue.filter(item => item.compatible.includes(region.category) &&
    (!recolor || item.category === (current?.category || 'Paint')));
  const byName = value => allowed.filter(item => [item.name, item.id, ...(item.voice_aliases || [])]
    .some(alias => normalized(alias) === value));
  const exact = byName(key);
  const byColour = exact.length ? exact : byName(key.replace(/\s+paint$/, ''));
  const matches = byColour.length ? byColour : allowed.filter(item => normalized(item.category) === key);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) throw new Error('Which finish did you mean? ' + matches.map(item => item.name).join(', ') + '.');
  throw new Error('That finish is unavailable for ' + region.name + '. ' +
    (allowed.length ? 'Choose ' + allowed.map(item => item.name).join(', ') + '.' : 'Select a surface compatible with materials.'));
}

function requireAmount(amount, min, max, label) {
  if (!Number.isFinite(amount) || amount < min || amount > max || (min === 0 && Object.is(amount, -0))) {
    const range = min > 0 ? 'greater than zero' : 'zero or greater';
    throw new Error(label + ' must be a number ' + range + ' and no more than ' + number(max) + '.');
  }
  return amount;
}

function regionUnits(unit) {
  if (!unit) return null;
  if (/^(?:square|sq\.?)\s|ft[²2]/i.test(unit)) return 'sq ft';
  return 'running ft';
}

function getRegionForRate(state, action) {
  const { project, selection, catalogue } = state;
  if (!action.finish) return selectRegion(project.regions, selection, action.region);
  const key = normalized(action.finish);
  const candidates = project.regions.filter(region => catalogue.some(item => item.id === region.assignment?.material_id &&
    [item.category, item.texture, item.name, ...(item.voice_aliases || [])].some(value => normalized(value) === key)));
  if (action.region) return selectRegion(candidates, selection, action.region);
  const selected = candidates.find(region => region.id === selection);
  if (selected) return selected;
  if (candidates.length === 1) return candidates[0];
  if (candidates.length > 1) throw new Error('Which region should get the new rate? ' + candidates.map(region => region.name).join(', ') + '.');
  throw new Error('No region has that finish assigned. Apply a material before setting its rates.');
}

function replaceRegion(project, region, patch) {
  return { ...project, regions: project.regions.map(item => item.id === region.id ? { ...item, ...patch } : item) };
}

function costMessage(result, detail) {
  const priced = result.rows.filter(row => row.total != null);
  const assigned = result.rows.filter(row => row.material);
  const pending = assigned.filter(row => row.measurement == null);
  if (!assigned.length) return 'Assign a finish to at least one region before calculating the cost.';
  if (!priced.length) return 'No assigned region has a usable measurement. Set a photo reference or a net measurement to calculate the cost.';
  const total = 'Estimated total ' + money(result.grand_total) + '.';
  const breakdown = detail ? ' ' + result.categories.map(row =>
    row.category + ' ' + money(row.total) + ' (materials ' + money(row.material_cost) + ', labour ' + money(row.labour_cost) + ')').join(' · ') + '.' : '';
  return total + breakdown + (pending.length ? ' Measurement pending for ' + pending.map(row => row.region).join(', ') + '. The total covers priced regions.' : '');
}

const defaultDestinations = { generate_preview: 3, calculate_estimate: 4, get_cost_breakdown: 4, download_report: 5 };

const tools = {
  list_regions: ({ project }) => ({ message: project.regions.length ?
    'Regions: ' + project.regions.map(region => region.name).join(', ') + '.' : 'There are no regions yet. Draw one in the Regions step.' }),
  select_region: ({ project, selection }, action) => {
    const region = selectRegion(project.regions, selection, action.region);
    return { message: 'Selected ' + region.name + '.', selection: region.id, step: 1 };
  },
  list_materials: ({ catalogue }, action) => ({
    message: 'Finishes: ' + listMaterials(catalogue, action.category).map(item => item.name).join(', ') + '.',
  }),
  apply_material: assignMaterial,
  change_color: assignMaterial,
  set_measurement: ({ project, selection }, action) => {
    const region = selectRegion(project.regions, selection, action.region);
    if (isOpening(region.category)) throw new Error('Openings do not take installation measurements.');
    const basis = basisFor(region.category);
    const unit = regionUnits(action.unit);
    if ((!unit && action.measure === 'measurement') || (unit && unit !== basis) ||
        (action.measure === 'area' && basis !== 'sq ft') || (action.measure === 'length' && basis !== 'running ft')) {
      throw new Error('Specify the net measurement for ' + region.name + ' in ' + basis + '.');
    }
    const amount = requireAmount(action.amount, Number.MIN_VALUE, 100_000, 'Measurement');
    return { patch: replaceRegion(project, region, { override: amount }), selection: region.id,
      step: 4, message: 'Set ' + region.name + ' to ' + number(amount) + ' ' + basis + '.' };
  },
  set_reference_measurement: ({ project }, action) => {
    if (!project.reference) throw new Error('In Estimate, mark the two reference points and apply a reference first. Then you can update its distance here.');
    if (regionUnits(action.unit) !== 'running ft') throw new Error('Enter the reference distance in feet.');
    const amount = requireAmount(action.amount, Number.MIN_VALUE, 100_000, 'Reference distance');
    return { patch: { ...project, reference: { ...project.reference, feet: amount } }, step: 4,
      message: 'Set the ' + project.reference.method + ' reference distance to ' + number(amount) + ' ft.' };
  },
  update_material_rate: (state, action) => updateInput(state, action, 'material_rate', 'Material rate', 10_000_000),
  update_labour_rate: (state, action) => updateInput(state, action, 'labour_rate', 'Labour rate', 10_000_000),
  update_wastage: (state, action) => updateInput(state, action, 'waste', 'Wastage', 100),
  generate_preview: () => ({ operation: 'preview' }),
  calculate_estimate: () => ({ operation: 'estimate' }),
  get_cost_breakdown: () => ({ operation: 'estimate', detail: true }),
  save_design: (_state, action) => {
    if (action.name && action.name.trim().length > 80) throw new Error('Design names can contain up to 80 characters.');
    return { operation: 'save', name: action.name?.trim() };
  },
  undo_last_action: () => ({ operation: 'undo' }),
  download_report: () => ({ operation: 'report' }),
};

function assignMaterial({ project, selection, catalogue }, action) {
  const region = selectRegion(project.regions, selection, action.region);
  const recolor = action.intent === 'change_color' && !action.paint;
  const material = chooseMaterial(catalogue, region, action.material, recolor);
  if (action.paint && material.texture !== 'paint') throw new Error('Choose a paint colour from the catalogue.');
  const updated = withMaterial(region, material);
  if (region.assignment?.material_id === material.id ||
      (recolor && region.assignment?.inputs &&
       catalogue.find(item => item.id === region.assignment.material_id)?.unit === material.unit)) {
    updated.assignment.inputs = region.assignment.inputs;
  }
  return { patch: replaceRegion(project, region, updated), selection: region.id, step: 2, visual: true,
    message: 'Applied ' + material.name + ' to ' + region.name + '.' };
}

function updateInput(state, action, field, label, max) {
  const amount = requireAmount(action.amount, 0, max, label);
  const region = getRegionForRate(state, action);
  if (!region.assignment?.inputs) throw new Error('Apply a finish to ' + region.name + ' before editing its rates or wastage.');
  const assignment = { ...region.assignment, inputs: { ...region.assignment.inputs, [field]: amount } };
  return { patch: replaceRegion(state.project, region, { assignment }), selection: region.id, step: 4,
    message: label + ' for ' + region.name + ' set to ' + (field === 'waste' ? number(amount) + '%' : money(amount)) + '.' };
}

export function registeredAction(state, action) {
  if (action.intent === 'unsupported') throw new Error(action.message);
  if (!Object.hasOwn(tools, action.intent)) throw new Error('That action is unavailable.');
  return { step: defaultDestinations[action.intent], ...tools[action.intent](state, action) };
}

export { costMessage };
