export const types = {
  wall: 'Main wall', window: 'Window opening', door: 'Door opening', balcony: 'Balcony wall',
  pillar: 'Pillar / column', parapet: 'Parapet wall', gate: 'Gate', roof: 'Roof edge',
  railing: 'Railing', other: 'Other exterior surface',
};
export const isOpening = category => category === 'window' || category === 'door';
export const basisFor = category => category === 'railing' ? 'running ft' : 'sq ft';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const decimal = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const smallDecimal = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 });
export const money = value => value == null ? '—' : currency.format(value);
export function number(value) {
  if (value == null) return '—';
  if (value > 0 && value < 0.005) return smallDecimal.format(value);
  return decimal.format(value);
}

export function relativePoint(bounds, clientX, clientY) {
  const limit = value => Math.min(1, Math.max(0, value));
  return [limit((clientX - bounds.left) / bounds.width), limit((clientY - bounds.top) / bounds.height)];
}

export function makeRegion(points, category, name) {
  return { id: crypto.randomUUID(), name: name.trim() || types[category], category, points, assignment: null, override: null };
}

export function withMaterial(region, material) {
  if (!material) return { ...region, assignment: null };
  const { coverage, material_rate, labour_rate, waste, coats } = material;
  return { ...region, assignment: { material_id: material.id, inputs: { coverage, material_rate, labour_rate, waste, coats } } };
}

export function stateChanged(a, b) {
  return a.name !== b.name || JSON.stringify(a.regions) !== JSON.stringify(b.regions)
    || JSON.stringify(a.reference) !== JSON.stringify(b.reference);
}
