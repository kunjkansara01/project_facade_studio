import { test, expect } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const samples = fileURLToPath(new URL('../../sample_data/', import.meta.url));
const capture = process.env.FACADE_CAPTURE;

async function screenshot(page, name) {
  if (!capture) return;
  await mkdir(capture, { recursive: true });
  await page.screenshot({ path: join(capture, name), fullPage: true, animations: 'disabled' });
}

async function mark(page, points) {
  const image = page.getByTestId('photo-editor');
  await image.scrollIntoViewIfNeeded();
  const box = await image.boundingBox();
  for (const [x, y] of points) {
    await image.click({ position: { x: box.width * x, y: box.height * y } });
  }
}

async function draw(page, name, category, points) {
  await page.getByRole('button', { name: 'Draw a region' }).click();
  await page.getByLabel('Region name', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'Region type', exact: true }).selectOption(category);
  await mark(page, points);
  await page.getByRole('button', { name: 'Confirm polygon' }).click();
}

test('homeowner can upload, edit regions, price a design, reopen and download a PDF', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Plan your home’s exterior' })).toBeVisible();
  await screenshot(page, 'dashboard.png');
  await page.getByRole('button', { name: 'New project', exact: true }).first().click();
  await page.getByLabel('Project name').fill('Bungalow browser walkthrough');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Upload a house photo' })).toBeVisible();

  await page.getByLabel('Choose house photo').setInputFiles({
    name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('corrupt'),
  });
  await expect(page.getByRole('alert')).toContainText('valid JPG or PNG');
  const photo = await readFile(join(samples, 'bungalow.jpg'));
  const transfer = await page.evaluateHandle(bytes => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(atob(bytes), char => char.charCodeAt(0))], 'bungalow.jpg', { type: 'image/jpeg' }));
    return data;
  }, photo.toString('base64'));
  await page.locator('.drop-zone').dispatchEvent('drop', { dataTransfer: transfer });
  await transfer.dispose();
  await expect(page.getByText('Image validated', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  await draw(page, 'Upper facade', 'wall', [[.28, .42], [.36,.30], [.45,.232], [.539,.181], [.609,.23], [.67,.45], [.26,.45]]);
  const handle = page.locator('ellipse[data-vertex="0"]');
  await handle.scrollIntoViewIfNeeded();
  const vertex = await handle.boundingBox();
  const viewport = await page.getByTestId('photo-editor').boundingBox();
  await page.mouse.move(vertex.x + vertex.width / 2, vertex.y + vertex.height / 2);
  await page.mouse.down();
  await page.mouse.move(viewport.x + viewport.width * .295, viewport.y + viewport.height * .421, { steps: 4 });
  await page.mouse.up();
  await expect(handle).not.toHaveAttribute('cx', /^28[0-1](\.|$)/);
  await page.getByLabel('Selected region name').fill('Painted gable');
  await draw(page, 'Gable window', 'window', [[.442,.237],[.552,.237],[.553,.33],[.442,.33]]);
  await draw(page, 'Porch skirt', 'wall', [[.269,.632],[.443,.625],[.415,.688],[.271,.727]]);
  await page.getByRole('button', { name: 'Remove region' }).click();
  await expect(page.getByRole('button', { name: /Porch skirt/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: /Porch skirt/ })).toBeVisible();
  await page.getByRole('button', { name: 'Save project' }).click();
  await expect(page.getByRole('status')).toContainText('Project saved.');
  await screenshot(page, 'regions.png');

  await page.getByRole('button', { name: 'Continue to materials' }).click();
  await page.getByRole('button', { name: /Painted gable/ }).click();
  await page.getByRole('button', { name: 'Apply Sage Wash' }).click();
  await page.getByRole('button', { name: /Porch skirt/ }).click();
  await page.getByRole('combobox', { name: 'Material category' }).selectOption('Stone cladding');
  await page.getByRole('button', { name: 'Apply Splitface Sandstone' }).click();
  await page.getByRole('button', { name: 'Continue to preview' }).click();
  await page.getByRole('button', { name: 'Generate preview' }).click();
  const slider = page.getByRole('slider', { name: 'Before and after comparison' });
  await expect(slider).toBeVisible();
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('51');
  await screenshot(page, 'preview.png');

  await page.getByRole('button', { name: 'Continue to estimate' }).click();
  await expect(page.getByText(/add a reference/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Set reference' }).click();
  await mark(page, [[.614,.474],[.673,.474]]);
  await page.getByLabel('Known distance (ft)').fill('3');
  await page.getByRole('combobox', { name: 'Measurement source' }).selectOption('assumed');
  await page.getByRole('button', { name: 'Apply reference' }).click();
  await page.getByRole('button', { name: 'Recalculate estimate' }).click();
  await expect(page.getByText('Estimate updated and saved.')).toBeVisible();
  const previous = await page.locator('.grand dd').textContent();
  await page.getByRole('button', { name: /Painted gable/ }).click();
  await page.getByLabel('Material rate (INR)').fill('900');
  await page.getByRole('button', { name: 'Recalculate estimate' }).click();
  await expect(page.locator('.grand dd')).not.toHaveText(previous);
  await expect(page.getByText('Assumption-based estimate').first()).toBeVisible();
  await screenshot(page, 'estimate.png');

  await page.getByRole('button', { name: 'All projects' }).click();
  await page.getByRole('button', { name: /Bungalow browser walkthrough/ }).click();
  await expect(page.getByRole('button', { name: /Painted gable/ })).toBeVisible();
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await page.getByLabel('Project name').fill('Bungalow revised');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bungalow revised' })).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Report', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  expect((await downloaded).suggestedFilename()).toBe('facade-studio-estimate.pdf');
  await expect(page.getByText('Report downloaded.')).toBeVisible();
  await screenshot(page, 'report.png');
  expect(pageErrors).toEqual([]);
});

test('two-storey sample supports railing lengths, variants and mobile layout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Two-storey residence/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const upload = page.waitForResponse(response => response.request().method() === 'POST' &&
    /^\/api\/projects\/[^/]+\/image$/.test(new URL(response.url()).pathname), { timeout: 20_000 });
  await page.getByRole('button', { name: /Two-storey residence/ }).click();
  expect((await upload).ok()).toBe(true);
  await expect(page.getByText('Image validated', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  await draw(page, 'Upper porch', 'railing', [[.32,.441],[.67,.441],[.67,.496],[.32,.496]]);
  await page.getByRole('button', { name: 'Continue to materials' }).click();
  await page.getByRole('button', { name: 'Apply Smoke Glass' }).click();
  await page.getByRole('button', { name: 'Continue to preview' }).click();
  await page.getByRole('button', { name: 'Generate preview' }).click();
  await expect(page.getByRole('slider')).toBeVisible();
  await page.getByRole('button', { name: 'Save design variant' }).click();
  await page.getByLabel('Project name').fill('Alternate rails');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Alternate rails' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Switch design' }).selectOption({ label: 'Two-storey residence' });
  await expect(page.getByRole('heading', { name: 'Two-storey residence' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue to estimate' }).click();
  await page.getByRole('button', { name: /Upper porch/ }).click();
  await page.getByLabel('Net override (running ft)').fill('20');
  await page.getByRole('button', { name: 'Recalculate estimate' }).click();
  await expect(page.locator('.grand dd')).toHaveText('₹28,000.00');
  await page.getByRole('button', { name: 'Continue to report' }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  expect((await downloaded).suggestedFilename()).toBe('facade-studio-estimate.pdf');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await screenshot(page, 'mobile-report.png');
});
