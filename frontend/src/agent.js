import { basisFor, isOpening, money, number, types, withMaterial } from './model.js';

export const MAX_COMMAND = 500;

const regionAliases = {
  wall: ['walls', 'main walls', 'front wall', 'facade wall'],
  window: ['window', 'windows'], door: ['door', 'doors'],
  balcony: ['balcony', 'balconies'], pillar: ['pillar', 'pillars', 'column', 'columns'],
  parapet: ['parapet'], gate: ['gate area'], roof: ['roof'], railing: ['railings', 'rails'],
};

const simple = new Map([
  [/^(?:list|show(?: me)?) (?:the )?(?:building )?regions$/i, 'list_regions'],
  [/^(?:generate|render|show) (?:a |the |an )?(?:updated )?(?:renovation )?preview$/i, 'generate_preview'],
  [/^(?:calculate|recalculate|estimate) (?:the )?(?:total cost|cost|renovation estimate|estimate)$/i, 'calculate_estimate'],
  [/^(?:show|give me|list) (?:the )?cost breakdown$/i, 'get_cost_breakdown'],
  [/^save (?:this|the|current|my current) (?:design|project)$/i, 'save_design'],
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

export function parseNumber(input) {
  const raw = input.trim().toLowerCase().replace(/^₹\s*/, '')
    .replace(/\s*(?:rupees?|inr|percent(?:age)?|%)$/, '').trim();
  const scale = raw.match(/^(.+?)\s*(lakhs?|thousand)$/);
  if (scale) return parseNumber(scale[1]) * (scale[2] === 'thousand' ? 1000 : 100000);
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
  const wantsFinishHelp = /\b(?:finish(?:es)?|materials?)\b/i.test(clause) &&
    /\b(?:unable|cannot|can't|couldn't|help|how (?:do|can)|won't|not able)\b/i.test(clause);
  if (wantsFinishHelp) return { intent: 'finish_help' };
  const budget = clause.match(/^(?:check|compare|keep (?:it|the cost)) (?:against |under |below |within )?(?:a |the )?(?:budget (?:of )?)?(.+)$/i);
  if (budget && Number.isFinite(parseNumber(budget[1]))) return { intent: 'compare_budget', amount: parseNumber(budget[1]) };
  const theme = clause.match(/^(?:apply|try) (?:a |the )?(modern|minimalist|contemporary|classic|premium|industrial|budget-friendly|natural|earthy) (?:design|theme|style)$/i);
  if (theme) return { intent: 'apply_theme', name: theme[1].toLowerCase() };
  if (/^(?:(?:what|which) (?:regions|areas|parts).*(?:available|modify|change)|show me (?:all )?(?:selected )?areas)$/i.test(clause)) return { intent: 'list_regions' };
  if (/^(?:which|what) .+ (?:currently )?selected$/i.test(clause)) return { intent: 'selected_region' };
  if (/^(?:how much (?:will|does) (?:that|it|this) cost|what(?: is|'s) the total cost)$/i.test(clause)) return { intent: 'calculate_estimate' };
  if (/^(?:calculate everything|tell me (?:the )?total renovation cost|calculate (?:the )?renovation cost)$/i.test(clause)) return { intent: 'calculate_estimate' };
  if (/^make (?:it|that material)(?: a little)? cheaper$/i.test(clause)) return { intent: 'recommend_materials' };
  if (/^help me select (?:a |the )?region$/i.test(clause)) return { intent: 'navigate', screen: 'regions' };
  const editor = clause.match(/^open (?:the )?(.+) editor$/i);
  if (editor && !/^region$/i.test(editor[1])) return { intent: 'select_region', region: editor[1] };
  if (/^(?:show|suggest|find)(?: me)? cheaper alternatives$/i.test(clause)) return { intent: 'recommend_materials' };
  if (/^(?:show|list)(?: me)? (?:only )?labou?r (?:charges|costs)$/i.test(clause)) return { intent: 'labour_costs' };
  if (/^which material (?:is costing|costs) the most$/i.test(clause)) return { intent: 'largest_material_cost' };
  if (/^(?:help me renovate my house|show (?:the )?(?:project|design) summary)$/i.test(clause)) return { intent: 'project_summary' };
  const option = clause.match(/^(?:use|apply) (?:the )?(first|second|third|[123]) option$/i);
  if (option) return { intent: 'use_option', index: ['first', 'second', 'third'].indexOf(option[1].toLowerCase()) + 1 || Number(option[1]) };
  const navigation = clause.match(/^(?:open|show(?: me)?|take me to|go to) (?:the )?(material catalogue|estimate|preview|regions|region editor|report(?: screen)?|original photograph|photo)$/i);
  if (navigation) return { intent: 'navigate', screen: ({ 'material catalogue': 'materials', 'original photograph': 'photo', 'region editor': 'regions', 'report screen': 'report' })[navigation[1].toLowerCase()] || navigation[1].toLowerCase() };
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

export function splitCommand(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > MAX_COMMAND) {
    throw new Error('Enter an English command up to 500 characters.');
  }
  const nextVerb = '(?:and\\s+)?(?:please\\s+)?(?:select|choose|list|show|apply|add|use|paint|change|set|update|generate|render|recalculate|calculate|estimate|undo|save|download|delete|reset|remove|clear|replace|overwrite)\\b';
  const split = new RegExp('(?:\\s*(?:[;!?]|\\.(?!\\d)|,(?!\\d))\\s*|\\s+\\band\\s+(?:then\\s+)?)\\s*(?=' + nextVerb + ')', 'i');
  const clauses = input.trim().split(split).map(part => part.trim().replace(/^(?:(?:and|now|then|okay|ok|please)[, ]+|(?:can|could|would) you (?:please )?)+/i, '').replace(/[.!?]+$/, '').trim());
  if (clauses.length > 6) throw new Error('Send no more than six actions at a time.');
  return clauses;
}

export const parseCommand = input => splitCommand(input).map(parseClause);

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
    (!recolor || (current ? item.category === current.category : region.category === 'railing' || item.category === 'Paint')));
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
  finish_help: ({ project, selection, catalogue }) => {
    if (!project.image) return { step: 0, message: 'Upload an exterior photo before choosing finishes.' };
    const surfaces = project.regions.filter(region => !isOpening(region.category));
    if (!surfaces.length) return { step: 1, message: 'Trace or label a region as a surface, such as a wall or railing. Window and door openings don’t take finishes.' };
    const region = surfaces.find(item => item.id === selection) || (surfaces.length === 1 ? surfaces[0] : null);
    if (!region) return { step: 2, message: 'Which surface would you like to finish? Choose one in Materials or say “Select ' + surfaces[0].name + '”.' };
    const compatible = catalogue.filter(item => item.compatible.includes(region.category));
    if (!compatible.length) return { step: 2, selection: region.id, message: 'The catalogue is unavailable or has no compatible finish for ' + region.name + '.' };
    return { step: 2, selection: region.id, message: 'Opened Materials for ' + region.name + '. Choose a compatible finish there, or say “Apply ' + compatible[0].name + '”.' };
  },
  labour_costs: () => ({ operation: 'estimate', view: 'labour', step: 4 }),
  largest_material_cost: () => ({ operation: 'estimate', view: 'material', step: 4 }),
  apply_theme: ({ project, catalogue }, action) => {
    const palettes = { modern: ['ivory', 'grey-stone', 'metal'], minimalist: ['ivory', 'ivory', 'metal'], contemporary: ['lime', 'tile', 'glass'], classic: ['lime', 'stone', 'metal'], premium: ['ivory', 'stone', 'glass'], industrial: ['sage', 'grey-stone', 'metal'], 'budget-friendly': ['sage', 'sage', 'metal'], natural: ['sage', 'stone', 'metal'], earthy: ['lime', 'stone', 'metal'] };
    const palette = palettes[action.name];
    if (!palette) throw new Error('Choose a supported theme.');
    if (!project.image) return { step: 0, message: 'Upload a photograph before applying a theme.' };
    if (!project.regions.some(region => !isOpening(region.category))) return { step: 1, message: 'Trace the surfaces before applying a theme.' };
    const applied = [];
    const regions = project.regions.map(region => {
      if (isOpening(region.category)) return region;
      const id = palette[region.category === 'railing' ? 2 : ['pillar', 'balcony'].includes(region.category) ? 1 : 0];
      const material = catalogue.find(item => item.id === id && item.compatible.includes(region.category));
      if (!material) return region;
      applied.push(region.name + ' gets ' + material.name);
      return region.assignment?.material_id === id ? region : withMaterial(region, material);
    });
    if (!applied.length) throw new Error('No compatible theme finishes are available.');
    return { patch: { ...project, regions }, step: 3, visual: true, message: 'Applied the ' + action.name + ' theme. ' + applied.join('; ') + '.' };
  },
  selected_region: ({ project, selection }) => ({ message: project.regions.find(region => region.id === selection)?.name || 'Select a region first.' }),
  project_summary: ({ project }) => ({ step: !project.image ? 0 : !project.regions.length ? 1 : undefined,
    message: !project.image ? 'Upload a photograph to begin.' : !project.regions.length ? 'Trace the walls, railings or other areas you want to renovate.' : 'Your project has ' + project.regions.length + ' traced regions. Tell me the finishes, style or budget you want to explore.' }),
  navigate: ({ project }, action) => {
    const step = ['photo', 'regions', 'materials', 'preview', 'estimate', 'report'].indexOf(action.screen);
    if (step < 0) throw new Error('Choose an available workspace screen.');
    if (step && !project.image) return { step: 0, message: 'Upload a photograph before opening that screen.' };
    return { step, operation: step >= 4 ? 'estimate' : undefined, message: 'Opened ' + action.screen + '.' };
  },
  remove_material: ({ project, selection }, action) => {
    const region = selectRegion(project.regions, selection, action.region);
    return { patch: replaceRegion(project, region, { assignment: null }), selection: region.id, step: 2, visual: true, message: 'Cleared the finish on ' + region.name + '.' };
  },
  update_coverage: (state, action) => {
    requireAmount(action.amount, .001, 100_000, 'Coverage');
    return updateInput(state, action, 'coverage', 'Coverage', 100_000);
  },
  compare_budget: (_state, action) => ({ operation: 'estimate', budget: requireAmount(action.amount, 0, 100_000_000, 'Budget'), step: 4 }),
  recommend_materials: ({ project, selection }, action) => ({ operation: 'options', region: selectRegion(project.regions, selection, action.region) }),
  use_option: (state, action) => {
    const option = state.options?.[action.index - 1];
    if (!option) throw new Error('Ask for available alternatives first.');
    return assignMaterial({ ...state, selection: option.region_id }, { intent: 'apply_material', material: option.material_id });
  },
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
    message: label + ' for ' + region.name + ' set to ' + (field === 'waste' ? number(amount) + '%' : field === 'coverage' ? number(amount) : money(amount)) + '.' };
}

export function registeredAction(state, action) {
  if (action.intent === 'unsupported') throw new Error(action.message);
  if (!Object.hasOwn(tools, action.intent)) throw new Error('That action is unavailable.');
  return { step: defaultDestinations[action.intent], ...tools[action.intent](state, action) };
}

export { costMessage };
