import { test, expect } from '@playwright/test';

const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

async function projectFixture(request, name, duplicate = false) {
  const regions = [
    { id: '22ccac92-1f74-4bf6-987c-8af040b6f201', name: 'Main wall', category: 'wall', points: rect(.32, .25, .24, .19) },
    { id: '22ccac92-1f74-4bf6-987c-8af040b6f202', name: 'Balcony', category: 'balcony', points: rect(.31, .62, .2, .08) },
  ];
  if (duplicate) regions.push({
    id: '22ccac92-1f74-4bf6-987c-8af040b6f203', name: 'Side wall', category: 'wall', points: rect(.59, .38, .1, .08),
  });
  const create = await request.post('/api/projects', { data: { name } });
  expect(create.status()).toBe(201);
  const project = await create.json();
  const sample = await request.get('/samples/bungalow.jpg');
  const uploaded = await request.post('/api/projects/' + project.id + '/image?revision=0', {
    data: await sample.body(), headers: { 'Content-Type': 'image/jpeg' },
  });
  expect(uploaded.ok()).toBe(true);
  const response = await request.put('/api/projects/' + project.id, { data: { name, revision: 1, regions, reference: null } });
  expect(response.ok()).toBe(true);
  return project.id;
}

async function openAssistant(page, name) {
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('button', { name: 'Open Facade Voice Assistant' }).click();
  return page.getByRole('complementary', { name: 'Facade Voice Assistant' });
}

async function command(panel, input, output) {
  await panel.getByRole('textbox', { name: 'Type a command' }).fill(input);
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(panel.getByRole('log').getByText(output).last()).toBeVisible();
}

test('opens the reported saved name, resolves the displayed order and edits the newly opened project', async ({ page, request }) => {
  const original = await projectFixture(request, 'name my exterior');
  const boston = await projectFixture(request, 'Boston brick rowhouse');
  const seeded = await (await request.get('/api/projects/' + boston)).json();
  const setup = await request.put('/api/projects/' + boston, { data: {
    name: seeded.name, revision: seeded.revision, reference: null, regions: [
      ...seeded.regions.map(item => item.name === 'Main wall' ? { ...item, override: 100 } : item),
      { id: '22ccac92-1f74-4bf6-987c-8af040b6f204', name: 'Porch pillar', category: 'pillar', points: rect(.59, .4, .045, .24), override: 28 },
      { id: '22ccac92-1f74-4bf6-987c-8af040b6f205', name: 'Porch railing', category: 'railing', points: rect(.66, .53, .16, .09), override: 14 },
    ],
  } });
  expect(setup.ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Open Facade Voice Assistant' }).click();
  const panel = page.getByRole('complementary', { name: 'Facade Voice Assistant' });
  await command(panel, 'Open name my exterior.', 'Opened name my exterior.');
  await expect(page.getByRole('heading', { name: 'name my exterior' })).toBeVisible();
  await command(panel, 'List all projects.', /Your projects include/);
  const listed = (await (await request.get('/api/projects')).json())[1];
  await command(panel, 'Open the second project.', 'Opened ' + listed.name + '.');
  await expect(page.getByRole('heading', { name: listed.name, exact: true })).toBeVisible();
  await command(panel, 'Open my Boston project, paint the main walls ivory, apply stone cladding to the pillars, change the railings to black metal, generate the preview and calculate the renovation cost.', /Estimated total ₹/);
  await expect(page.getByRole('heading', { name: 'Boston brick rowhouse' })).toBeVisible();
  const target = await (await request.get('/api/projects/' + boston)).json();
  expect(target.regions[0].assignment.material_id).toBe('ivory');
  expect(target.regions[0].override).toBe(100);
  expect(target.regions[2].assignment.material_id).toBe('stone');
  expect(target.regions[3].assignment.material_id).toBe('metal');
  expect(target.preview_url).toBeTruthy();
  const pdf = page.waitForEvent('download');
  await command(panel, 'Save this design and download the report.', 'PDF report downloaded.');
  expect((await pdf).suggestedFilename()).toBe('facade-studio-estimate.pdf');
  expect((await (await request.get('/api/projects/' + original)).json()).regions[0].assignment).toBeNull();
  await command(panel, 'Create another design version.', /Created and opened Boston brick rowhouse — design/);
  await expect(page.getByRole('heading', { name: /Boston brick rowhouse — design/ })).toBeVisible();
  await command(panel, 'Switch back to my previous design.', 'Opened Boston brick rowhouse.');
  await expect(page.getByRole('heading', { name: 'Boston brick rowhouse', exact: true })).toBeVisible();
});

test('assistant shares active regions, saves measurements and rates, undoes, and downloads the project PDF', async ({ page, request }) => {
  const id = await projectFixture(request, 'Voice commands fixture');
  await page.goto('/');
  const panel = await openAssistant(page, 'Voice commands fixture');
  await command(panel, 'Select the main wall.', 'Selected Main wall.');
  await expect(panel.getByText('Selected: Main wall')).toBeVisible();
  await command(panel, 'Change it to beige.', 'Applied Warm Limestone to Main wall.');
  await command(panel, 'Apply stone cladding to the balcony.', 'Applied Splitface Sandstone to Balcony.');
  await command(panel, 'Set paint rate to 400 rupees.', 'Material rate for Main wall set to ₹400.00.');
  await command(panel, 'Calculate the total cost.', /No assigned region has a usable measurement/);
  await command(panel, 'Set area for Main wall to 100 square feet and set area for Balcony to 35 square feet.', 'Set Balcony to 35 sq ft.');
  await command(panel, 'Set labour rate for the balcony to 60 rupees.', 'Labour rate for Balcony set to ₹60.00.');
  await command(panel, 'Undo my last change.', 'Undid the last assistant change.');
  const saved = await (await request.get('/api/projects/' + id)).json();
  expect(saved.regions[0].assignment.inputs.material_rate).toBe(400);
  expect(saved.regions[0].override).toBe(100);
  expect(saved.regions[1].assignment.inputs.labour_rate).toBe(50);
  expect(saved.regions[1].override).toBe(35);
  await command(panel, 'Generate a preview.', 'Renovation preview generated.');
  await expect(page.getByRole('slider', { name: 'Before and after comparison' })).toBeVisible();
  await command(panel, 'Save this design.', 'The current design is saved.');
  await command(panel, 'Save design as Tropical study.', /Saved “Tropical study” as a design variant/);
  const downloaded = page.waitForEvent('download');
  await command(panel, 'Download the report.', 'PDF report downloaded.');
  expect((await downloaded).suggestedFilename()).toBe('facade-studio-estimate.pdf');
});

test('voice errors preserve typed commands, final transcripts run, and context resets on project switch', async ({ page, request }) => {
  const id = await projectFixture(request, 'Voice recovery fixture', true);
  await projectFixture(request, 'Different voice project');
  await page.addInitScript(() => {
    window.micStarts = 0;
    window.SpeechRecognition = class {
      start() {
        window.micStarts++;
        window.voiceRecognition = this;
        this.onstart?.();
      }
      stop() { this.onend?.(); }
      abort() {}
    };
  });
  await page.goto('/');
  const panel = await openAssistant(page, 'Voice recovery fixture');
  expect(await page.evaluate(() => window.micStarts)).toBe(0);
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(panel.getByRole('status')).toHaveText('Listening…');
  await page.evaluate(() => window.voiceRecognition.onerror({ error: 'not-allowed' }));
  await expect(panel.getByRole('status')).toContainText('Microphone access was denied');
  await page.getByRole('button', { name: 'Start listening' }).click();
  await page.evaluate(() => window.voiceRecognition.onerror({ error: 'network' }));
  await expect(panel.getByRole('status')).toContainText('speech service could not be reached');
  await page.getByRole('button', { name: 'Start listening' }).click();
  await page.getByRole('button', { name: 'Stop listening' }).click();
  await expect(panel.getByRole('status')).toContainText('No speech was captured');
  await page.getByRole('button', { name: 'Start listening' }).click();
  await page.evaluate(() => {
    window.voiceRecognition.onresult({ results: [Object.assign([{ transcript: 'Apply stone' }], { isFinal: false })] });
  });
  await expect(panel.getByText('Apply stone', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Stop listening' }).click();
  await expect(panel.getByRole('textbox')).toHaveValue('Apply stone');
  await expect(panel.getByRole('log').getByText('Apply stone', { exact: true })).toHaveCount(0);
  await command(panel, 'Select walls.', /Which region did you mean/);
  await command(panel, 'Apply lunar stone to the balcony.', /That finish is unavailable/);
  await command(panel, 'Set material rate to -100 rupees.', /zero or greater/);

  await page.getByRole('button', { name: 'Start listening' }).click();
  await page.evaluate(() => {
    window.voiceRecognition.onresult({ results: [Object.assign([{ transcript: 'Select the main wall' }], { isFinal: true })] });
    window.voiceRecognition.onend();
  });
  await expect(panel.getByRole('log').getByText('Selected Main wall.')).toBeVisible();
  await page.route('**/api/projects/' + id, async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    await route.fulfill({ status: 503, json: { message: 'Test server failure.' } });
  });
  await command(panel, 'Change it to beige.', 'Test server failure.');
  await expect(panel.getByRole('log').getByText(/Applied Warm Limestone/)).toHaveCount(0);
  await page.unroute('**/api/projects/' + id);
  await command(panel, 'Paint the main wall white, add stone cladding to the balcony and calculate the total cost.', 'Applied Ivory Exterior Paint to Main wall.');
  await expect(panel.getByRole('log').getByText('Applied Splitface Sandstone to Balcony.')).toBeVisible();
  await panel.getByRole('button', { name: 'Close assistant' }).click();
  await page.getByRole('button', { name: 'All projects' }).click();
  const other = await openAssistant(page, 'Different voice project');
  await expect(other.getByRole('log').getByText('Selected Main wall.')).toHaveCount(0);
  await command(other, 'Change it to beige.', /Select a region first/);
});

test('an injected structured plan updates the live design and quotes measured alternatives', async ({ page, request }) => {
  const id = await projectFixture(request, 'Planner integration fixture');
  await page.route('**/agent/plan', route => route.fulfill({ json: { source: 'ollama', actions: [
    { intent: 'apply_material', region: 'Balcony', material: 'Splitface Sandstone' },
    { intent: 'generate_preview' }, { intent: 'calculate_estimate' },
  ] } }));
  await page.goto('/');
  const panel = await openAssistant(page, 'Planner integration fixture');
  await command(panel, 'I would love a natural stone look across the balcony.', 'Renovation preview generated.');
  await command(panel, 'Set area for Balcony to 50 square feet.', 'Set Balcony to 50 sq ft.');
  await command(panel, 'Show cheaper alternatives.', /for Balcony/);
  await command(panel, 'Use the second option.', /Applied .* to Balcony/);
  await command(panel, 'Check budget of ₹100000.', /Illustrative budget.*is met/);
  const saved = await (await request.get('/api/projects/' + id)).json();
  expect(saved.regions[1].assignment.material_id).not.toBe('stone');
  expect(saved.regions[1].override).toBe(50);
});
