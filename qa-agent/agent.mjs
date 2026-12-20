import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.BASE_URL || 'http://localhost:4010';
const API_URL = process.env.API_URL || 'http://localhost:4000';
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const reportDir = path.resolve('qa-agent/reports', runId);
fs.mkdirSync(reportDir, { recursive: true });

const results = [];
const errors = [];
const startedAt = new Date().toISOString();

function record(name, status, details = '') {
  results.push({ name, status, details, time: new Date().toISOString() });
  console.log(`${status === 'PASS' ? 'PASS' : 'FAIL'}: ${name}${details ? ` — ${details}` : ''}`);
}

async function check(name, fn) {
  try {
    const details = await fn();
    record(name, 'PASS', details || '');
  } catch (error) {
    record(name, 'FAIL', error instanceof Error ? error.message : String(error));
  }
}

async function screenshot(page, name) {
  await page.screenshot({
    path: path.join(reportDir, `${name}.png`),
    fullPage: true
  }).catch(() => {});
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const owner = await context.newPage();
const responder = await context.newPage();

for (const [label, page] of [['owner', owner], ['responder', responder]]) {
  page.on('pageerror', error => errors.push({ page: label, type: 'pageerror', message: error.message }));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push({ page: label, type: 'console', message: msg.text() });
  });
  page.on('requestfailed', req => errors.push({
    page: label, type: 'requestfailed', url: req.url(), message: req.failure()?.errorText
  }));
}

let incidentId = '';
let inviteCode = '';
let ownerId = '';
let responderId = '';

try {
  await check('Cockpit loads', async () => {
    const response = await owner.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response?.ok()) throw new Error(`Cockpit returned ${response?.status()}`);
    await owner.getByText('🚨 Incident Response', { exact: true }).waitFor({ timeout: 15000 });
    await screenshot(owner, '01-cockpit-loaded');
    return 'Cockpit and Incident Response panel visible';
  });

  await check('Socket connection remains healthy', async () => {
    const selector = '[data-testid="socket-status"]';

    await owner.waitForFunction((s) => {
      return document.querySelector(s)?.textContent?.trim() === 'socket connected';
    }, selector, { timeout: 8000 });

    const started = Date.now();
    let observations = 0;

    while (Date.now() - started < 5000) {
      const status = (await owner.locator(selector).textContent())?.trim();
      observations++;

      if (status !== 'socket connected') {
        throw new Error('Socket lost connection: ' + status);
      }

      await owner.waitForTimeout(250);
    }

    return 'Socket remained connected for 5 seconds; observations: ' + observations;
  });
  await check('Owner starts an incident', async () => {
    const ownerInputs = owner.locator('section').filter({ hasText: 'Incident Response' }).locator('input');
    await ownerInputs.nth(0).fill('QA Agent Industrial Emergency');
    await ownerInputs.nth(1).fill('QA Test Site');
    await owner.getByRole('button', { name: /Start incident/i }).click();
    await owner.getByText('ACTIVE', { exact: true }).waitFor({ timeout: 10000 });

    const body = await owner.locator('body').innerText();
    const idMatch = body.match(/Incident ID:\s*([0-9a-f-]{36})/i);
    const codeMatch = body.match(/Invitation code\s+([0-9a-f-]{36})/i);
    if (!idMatch || !codeMatch) throw new Error('Incident ID or invitation code not visible');
    incidentId = idMatch[1];
    inviteCode = codeMatch[1];

    const api = await owner.request.get(`${API_URL}/api/incidents/${incidentId}`);
    if (!api.ok()) throw new Error(`Incident API returned ${api.status()}`);
    const data = await api.json();
    ownerId = data.incident.ownerId;
    await screenshot(owner, '02-incident-created');
    return `Created incident ${incidentId}`;
  });

  await check('Second responder joins', async () => {
    await responder.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });

    const responderInputs = responder.locator('section').filter({ hasText: 'Incident Response' }).locator('input');
    await responderInputs.nth(3).fill(incidentId);
    await responderInputs.nth(4).fill(inviteCode);
    await responderInputs.nth(2).fill('QA Responder');
    await responderInputs.nth(5).fill('Fire Department');

    await responder.getByRole('button', { name: /^Join incident$/i }).click();
    await responder.getByText('ACTIVE', { exact: true }).waitFor({ timeout: 10000 });

    const api = await responder.request.get(`${API_URL}/api/incidents/${incidentId}`);
    if (!api.ok()) throw new Error(`Incident API returned ${api.status()}`);

    const data = await api.json();
    const participant = data.incident.participants.find(p => p.name === 'QA Responder');

    if (!participant) throw new Error('Responder missing from incident API participant list');

    responderId = participant.id;
    await screenshot(responder, '03-responder-joined');
    return 'Responder successfully joined; verified through incident API';
  });

  await check('Participant list synchronizes across sessions', async () => {
    await owner.getByText('QA Responder', { exact: true }).waitFor({ timeout: 8000 });
    await screenshot(owner, '04-two-participants');
    return 'Owner session displays QA Responder';
  });

  await check('Responder message synchronizes to owner', async () => {
    const input = responder.getByPlaceholder('Send an incident update...');
    await input.fill('QA AGENT: Fire detected near warehouse.');
    await responder.getByRole('button', { name: 'Send update' }).click();
    await owner.getByText('QA AGENT: Fire detected near warehouse.', { exact: true }).waitFor({ timeout: 10000 });
    await screenshot(owner, '05-message-synchronized');
    return 'Message appeared in the owner session';
  });

  await check('Owner ends incident', async () => {
    await owner.getByRole('button', { name: 'End incident' }).click();
    await owner.getByText('ENDED', { exact: true }).waitFor({ timeout: 10000 });
    await screenshot(owner, '06-incident-ended');
    return 'Owner closed the incident';
  });

  await check('Closed state synchronizes to responder', async () => {
    await responder.getByText('ENDED', { exact: true }).waitFor({ timeout: 10000 });
    await screenshot(responder, '07-responder-sees-closed');
    return 'Responder session displays ended state';
  });

  await check('Ended incident rejects new messages', async () => {
    const response = await owner.request.post(`${API_URL}/api/incidents/${incidentId}/messages`, {
      data: { participantId: responderId, text: 'QA AGENT: should be rejected after closure' }
    });
    if (response.ok()) throw new Error(`Unexpected HTTP ${response.status()}`);
    return `Rejected with HTTP ${response.status()}`;
  });

  await check('Ended incident rejects new joins', async () => {
    const response = await owner.request.post(`${API_URL}/api/incidents/${incidentId}/join`, {
      data: { inviteCode, name: 'Late QA Responder', organization: 'QA' }
    });
    if (response.ok()) throw new Error(`Unexpected HTTP ${response.status()}`);
    return `Rejected with HTTP ${response.status()}`;
  });

} finally {
  await screenshot(owner, 'final-owner-state');
  await screenshot(responder, 'final-responder-state');
  await browser.close();
}

const passed = results.filter(r => r.status === 'PASS').length;
const failed = results.filter(r => r.status === 'FAIL').length;
const report = {
  project: 'FlytBase Agentic QA',
  runId,
  startedAt,
  completedAt: new Date().toISOString(),
  baseUrl: BASE_URL,
  apiUrl: API_URL,
  summary: { total: results.length, passed, failed },
  results,
  browserErrors: errors,
  artifactsDirectory: reportDir
};

fs.writeFileSync(path.join(reportDir, 'report.json'), JSON.stringify(report, null, 2));

const rows = results.map(r =>
  `<tr><td>${r.name}</td><td class="${r.status.toLowerCase()}">${r.status}</td><td>${r.details}</td></tr>`
).join('\n');

const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>FlytBase QA Report</title>
<style>
body{font:15px Arial,sans-serif;margin:32px;background:#0f172a;color:#e2e8f0}
h1{color:#67e8f9}table{border-collapse:collapse;width:100%;margin-top:20px}
td,th{padding:12px;border:1px solid #334155;text-align:left}
th{background:#1e293b}.pass{color:#4ade80;font-weight:bold}.fail{color:#f87171;font-weight:bold}
.summary{padding:16px;background:#1e293b;border-radius:8px}
</style></head><body>
<h1>FlytBase Agentic QA Report</h1>
<div class="summary"><b>Passed:</b> ${passed} &nbsp; <b>Failed:</b> ${failed} &nbsp; <b>Total:</b> ${results.length}</div>
<p>Run: ${runId}</p><table><tr><th>Test</th><th>Status</th><th>Evidence</th></tr>${rows}</table>
<h2>Browser errors and network failures</h2><pre>${JSON.stringify(errors, null, 2)}</pre>
</body></html>`;

fs.writeFileSync(path.join(reportDir, 'report.html'), html);
console.log('\nQA SUMMARY');
console.log(`${passed}/${results.length} passed; ${failed} failed`);
console.log(`HTML report: ${path.join(reportDir, 'report.html')}`);
console.log(`JSON report: ${path.join(reportDir, 'report.json')}`);
console.log(`Screenshots: ${reportDir}`);

if (failed > 0) process.exitCode = 1;




