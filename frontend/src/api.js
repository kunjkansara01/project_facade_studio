async function request(path, options = {}) {
  let response = await fetch(path, options);
  if (!options.method && [502, 503, 504].includes(response.status)) {
    await response.body?.cancel();
    await new Promise(resolve => setTimeout(resolve, 750));
    response = await fetch(path, options);
  }
  const content = response.headers.get('content-type') || '';
  if (!response.ok) {
    const problem = content.includes('json') ? await response.json() : {};
    throw new Error(problem.message || `Request failed (${response.status}).`);
  }
  return content.includes('json') ? response.json() : response.blob();
}

function json(method, body) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

const project = id => `/api/projects/${id}`;

export const api = {
  plan: (id, body, signal) => request(`${project(id)}/agent/plan`, { ...json('POST', body), signal }),
  alternatives: (id, region) => request(`${project(id)}/agent/alternatives/${region}`),
  projects: () => request('/api/projects'),
  materials: () => request('/api/materials'),
  create: name => request('/api/projects', json('POST', { name })),
  get: id => request(project(id)),
  save: ({ id, name, regions, reference, revision }) => request(project(id), json('PUT', { name, regions, reference, revision })),
  duplicate: (id, name) => request(`${project(id)}/variants`, json('POST', { name })),
  upload: ({ id, revision }, file) => request(`${project(id)}/image?revision=${revision}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  }),
  preview: id => request(`${project(id)}/preview`, { method: 'POST' }),
  estimate: id => request(`${project(id)}/estimate`, { method: 'POST' }),
  report: id => request(`${project(id)}/report`),
};

export function download(blob, filename) {
  const location = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = location;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(location), 1000);
}
