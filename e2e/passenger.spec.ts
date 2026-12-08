import { spawn } from 'node:child_process';
import { test, expect, type Page } from '@playwright/test';
async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Open menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('navigation', { name: 'Passenger navigation' })
    .getByRole('button', { name, exact: true })
    .click();
}
test('traveler prepares, confirms and restores a structured request', async ({ page }) => {
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  await expect(page.getByText('No LLM inference · Research, not booking')).toBeVisible();
  await page
    .getByLabel('Your travel request or correction')
    .fill('Find me a flight from Bengaluru to Mumbai this Saturday morning for less than ₹5,000.');
  await page.getByRole('button', { name: 'Send travel request' }).click();
  const card = page.getByRole('region', { name: 'Interpreted travel requirements' });
  await expect(card).toContainText('BLR');
  await expect(card).toContainText('BOM');
  await expect(card).toContainText('Less than ₹5,000');
  await page
    .getByLabel('Your travel request or correction')
    .fill('Change my destination to Delhi and my budget to ₹6,000.');
  await page.getByRole('button', { name: 'Send travel request' }).click();
  await expect(card).toContainText('DEL');
  await expect(card).toContainText('Less than ₹6,000');
  await page.reload();
  await expect(card).toContainText('Less than ₹6,000');
  // The clock is real here: use a future ISO date to avoid a Saturday-after-noon run.
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await page.getByText('Edit travel details', { exact: true }).click();
  await page.getByLabel('Departure date', { exact: true }).fill(tomorrow);
  await page
    .getByRole('combobox', { name: 'Departure window', exact: true })
    .selectOption('any time');
  let messages = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/passenger/message')) messages++;
  });
  await page.getByRole('button', { name: 'Use correction in assistant' }).click();
  await expect(page.getByLabel('Your travel request or correction')).toHaveValue(
    `Change departure to ${tomorrow} any time. Budget under ₹6000.`,
  );
  expect(messages).toBe(0);
  await page.getByRole('button', { name: 'Send travel request' }).click();
  await page.getByRole('button', { name: 'Confirm travel requirements' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Your structured request is ready for the flight-search tool',
  );
  await page.reload();
  await expect(page.getByRole('button', { name: 'Requirements confirmed' })).toBeVisible();
  // Expand the collapsed Duffel legacy section
  await navigate(page, 'My Trips');
  await page.getByText('Legacy: Duffel test search (disabled)').click();
  await page.getByRole('button', { name: 'Search Duffel test flights' }).click();
  await expect(page.getByText('Duffel test search is disabled or unconfigured')).toBeVisible();
  await navigate(page, 'AI Assistant');
  await page.getByText('View structured request').click();
  await expect(page.locator('pre')).toContainText('"providerSearchExecuted": false');
  await expect(
    page.getByRole('link', { name: /Activity|Administration|Sales|Approvals/ }),
  ).toHaveCount(0);
  await page.screenshot({
    animations: 'disabled',
    path: 'artifacts/passenger-desktop.png',
    fullPage: true,
  });
});
test('a second browser cannot read, update or confirm another traveler conversation', async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  const pa = await a.newPage(),
    pb = await b.newPage();
  for (const p of [pa, pb]) {
    await p.goto('/dashboard');
    await p.getByRole('button', { name: 'Start private demo' }).click();
    await expect(p.getByLabel('Your travel request or correction')).toBeVisible();
  }
  const first = await a.request.get('/api/passenger/conversations');
  const c = (await first.json()).conversations[0];
  const read = await b.request.get(`/api/passenger/conversations?id=${c.id}`);
  expect(read.status()).toBe(404);
  for (const path of ['message', 'confirm']) {
    const r = await b.request.post(`/api/passenger/${path}`, {
      headers: { origin: `http://127.0.0.1:${process.env.E2E_PORT || '3000'}` },
      data: { id: c.id, version: c.version, ...(path === 'message' ? { text: 'to Delhi' } : {}) },
    });
    expect(r.status()).toBe(404);
  }
  expect((await a.request.get('/api/v1/snapshot')).status()).toBe(403);
  expect(
    (
      await a.request.post('/api/v1/auth/login', {
        headers: { origin: `http://127.0.0.1:${process.env.E2E_PORT || '3000'}` },
        data: { role: 'admin' },
      })
    ).status(),
  ).toBe(403);
  const mcp = await a.request.post('/api/mcp', {
    headers: { origin: `http://127.0.0.1:${process.env.E2E_PORT || '3000'}` },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  });
  expect(mcp.status()).toBe(403);
  await a.close();
  await b.close();
});
test('missing fields and mobile layout remain usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  for (const message of ['from Bengaluru', 'Mumbai', 'tomorrow']) {
    const input = page.getByLabel('Your travel request or correction');
    await input.fill(message);
    // Wait for any layout shifts to settle before clicking
    const btn = page.getByRole('button', { name: 'Send travel request' });
    await btn.waitFor({ state: 'visible' });
    await page.waitForTimeout(200);
    await btn.click();
    await expect(input).toHaveValue('');
  }
  await expect(page.getByRole('button', { name: 'Confirm travel requirements' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({
    animations: 'disabled',
    path: 'artifacts/passenger-mobile.png',
    fullPage: true,
  });
});
test('API rejects absent sessions, malformed requests and cross-origin changes', async ({
  request,
}) => {
  expect((await request.get('/api/passenger/conversations')).status()).toBe(401);
  expect(
    (
      await request.post('/api/passenger/demo-retry-investigation', {
        headers: { origin: `http://127.0.0.1:${process.env.E2E_PORT || '3000'}` },
        data: {},
      })
    ).status(),
  ).toBe(401);
  expect((await request.post('/api/v1/worker/run')).status()).toBe(401);
  expect(
    (
      await request.post('/api/v1/worker/run', { headers: { authorization: 'Bearer invalid' } })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post('/api/passenger/session', {
        headers: { origin: 'https://untrusted.invalid' },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post('/api/passenger/session', {
        headers: { origin: `http://127.0.0.1:${process.env.E2E_PORT || '3000'}` },
        data: {},
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.post('/api/passenger/message', {
        headers: { origin: `http://127.0.0.1:${process.env.E2E_PORT || '3000'}` },
        data: { id: 'bad', version: 0, text: '' },
      })
    ).status(),
  ).toBe(400);
});

test('synthetic browser fixtures exercise offer review, explicit approval and unresolved reconciliation UI', async ({
  page,
}) => {
  // UI-contract fixtures only: no provider access and no claim of a real sandbox order.
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await page
    .getByLabel('Your travel request or correction')
    .fill(`from BLR to BOM on ${date} any time`);
  await page.getByRole('button', { name: 'Send travel request' }).click();
  await page.getByRole('button', { name: 'Confirm travel requirements' }).click();
  const offer = {
    id: 'off_synthetic_fixture',
    source: 'DUFFEL_TEST',
    liveMode: false,
    observedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    amount: '4900.00',
    currency: 'INR',
    segments: [
      {
        origin: 'BLR',
        destination: 'BOM',
        departingAt: `${date}T08:00:00`,
        arrivingAt: `${date}T10:00:00`,
        carrier: 'SYNTHETIC BROWSER FIXTURE',
        flight: 'ZZ001',
        duration: 'PT2H',
      },
    ],
    duration: 'PT2H',
    passengerId: 'pas_fixture',
    baggage: [],
    conditions: null,
  };
  await page.route('**/api/passenger/search', (r) =>
    r.fulfill({ json: { id: 'search_fixture', offers: [offer] } }),
  );
  await page.route('**/api/passenger/checkout', (r) =>
    r.fulfill({
      json: {
        id: 'checkout_fixture',
        offer,
        persona: 'AVERY',
        payload_hash: 'a'.repeat(64),
        changed: true,
      },
    }),
  );
  let creates = 0;
  await page.route('**/api/passenger/book', (r) => {
    creates++;
    expect(r.request().postDataJSON().approved).toBe(true);
    return r.fulfill({ json: { id: 'attempt_fixture', status: 'UNCERTAIN', result: null } });
  });
  await page.route('**/api/passenger/reconcile', (r) =>
    r.fulfill({
      json: {
        id: 'attempt_fixture',
        status: 'CONFIRMED',
        result: {
          id: 'ord_synthetic_fixture',
          bookingReference: 'FIXTURE',
          amount: '4900.00',
          currency: 'INR',
          documents: [],
        },
      },
    }),
  );
  // Expand the collapsed Duffel legacy section
  await navigate(page, 'My Trips');
  await page.getByText('Legacy: Duffel test search (disabled)').click();
  await page.getByRole('button', { name: 'Search Duffel test flights' }).click();
  await expect(page.getByText('SYNTHETIC BROWSER FIXTURE', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh and select off_synthetic_fixture' }).click();
  await expect(page.getByRole('button', { name: 'Create approved test order' })).toBeDisabled();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create approved test order' }).click();
  await expect(
    page.getByRole('heading', { name: 'Booking outcome unresolved — do not book again' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Reconcile existing attempt' }).click();
  await expect(
    page.getByRole('heading', { name: 'Verified sandbox order — NOT a real ticket' }),
  ).toBeVisible();
  expect(creates).toBe(1);
  await expect(
    page.getByText('Itinerary saved for the next monitoring stage. Monitoring is not active.'),
  ).toBeVisible();
});

test('backend worker progresses with closed tab and recovers pending jobs after restart', async ({
  page,
  context,
}) => {
  test.setTimeout(240000);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  const departureDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await page
    .getByLabel('Your travel request or correction')
    .fill(`from BLR to BOM on ${departureDate} evening under ₹5000`);
  await page.getByRole('button', { name: 'Send travel request' }).click();
  await page.getByRole('button', { name: 'Confirm travel requirements' }).click();
  await navigate(page, 'My Trips');
  await page.getByRole('button', { name: 'Enter Synthetic Booking Demo' }).click();
  const region = page.getByRole('region', { name: 'Synthetic booking demo' });
  await expect(region).toContainText('SIMULATED — NOT A REAL AIRLINE TICKET');
  const history = await context.request.get('/api/passenger/conversations');
  const id = (await history.json()).conversations[0].id;
  await page.close();
  const logs: string[] = [];
  const startWorker = () => {
    const worker = spawn(process.execPath, ['--import', 'tsx', 'scripts/worker.ts'], {
      env: { ...process.env, APP_ORIGIN: `http://127.0.0.1:${process.env.E2E_PORT || '3000'}` },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    worker.stdout.on('data', (data) => logs.push(data.toString()));
    worker.stderr.on('data', (data) => logs.push(data.toString()));
    return worker;
  };
  let worker = startWorker();
  try {
    await new Promise((resolve) => setTimeout(resolve, 35000));
    const delayed = (
      await (await context.request.get(`/api/passenger/demo-session?conversationId=${id}`)).json()
    ).session;
    expect(delayed.current_step).toBe(2);
    worker.kill('SIGTERM');
    await new Promise<void>((resolve) => worker.once('exit', () => resolve()));
    await new Promise((resolve) => setTimeout(resolve, 30000));
    worker = startWorker();
    await expect
      .poll(
        async () => {
          const saved = (
            await (
              await context.request.get(`/api/passenger/demo-session?conversationId=${id}`)
            ).json()
          ).session;
          return saved.status;
        },
        { timeout: 20000 },
      )
      .toBe('CANCELLATION_DETECTED');
    const saved = (
      await (await context.request.get(`/api/passenger/demo-session?conversationId=${id}`)).json()
    ).session;
    expect(saved.automation.every((j: { status: string }) => j.status === 'DONE')).toBe(true);
    expect(saved.case_id).toBeTruthy();
    expect(saved.reservation).toMatchObject({
      origin: 'BLR',
      destination: 'BOM',
      requirements: { departureDate, timing: 'EVENING', budget: 5000 },
    });
    const replay = await context.request.post('/api/v1/worker/run', {
      headers: { authorization: `Bearer ${process.env.WORKER_SECRET}` },
    });
    expect(replay.ok()).toBe(true);
    const planResponse = await context.request.post('/api/passenger/demo-plan', {
      headers: { origin: `http://127.0.0.1:${process.env.E2E_PORT || '3000'}` },
      data: { sessionId: saved.id },
    });
    const storedPlan = await planResponse.json();
    expect(
      storedPlan.timeline.filter(
        (e: { action: string }) => e.action === 'SYNTHETIC_CANCELLATION_DETECTED',
      ),
    ).toHaveLength(1);
    expect(
      storedPlan.timeline.filter(
        (e: { action: string }) => e.action === 'SYNTHETIC_WORKER_COMPLETED',
      ),
    ).toHaveLength(2);
    await test
      .info()
      .attach('closed-browser-worker-log', { body: logs.join(''), contentType: 'text/plain' });
  } finally {
    worker.kill('SIGTERM');
  }
  const reopened = await context.newPage();
  await reopened.goto('/dashboard#recovery');
  const plan = reopened.getByRole('region', { name: 'Recovery plan' });
  await expect(plan).toBeVisible({ timeout: 15000 });
  await expect(plan).toContainText('REVIEW_REQUIRED');
  await expect(plan.locator('h2')).toHaveText([
    'What happened?',
    'Your available options',
    'Recommended next steps',
    'Recovery progress',
  ]);
  await expect(plan.getByLabel('Recovery progress')).toContainText('Recovery case saved');
  await expect(plan.getByRole('heading', { name: 'Recommended next steps' })).toBeVisible();
  await expect(plan.getByRole('heading', { name: /Policy investigation/ })).not.toBeVisible();
  await plan.getByText('Policy evidence and investigation details', { exact: true }).click();
  await expect(plan).toContainText('UNVERIFIED_REFERENCE');
  await expect(
    reopened.getByRole('region', { name: 'Grounded policy investigation' }),
  ).toContainText('SKIPPED', { timeout: 15000 });
  await expect(plan).toContainText('No validated LLM investigation yet');
  await plan.getByText('Activity timeline', { exact: true }).click();
  await expect(plan).toContainText('SYNTHETIC CANCELLATION DETECTED');
  await expect(plan).not.toContainText('LLM_RECOMMENDATION');
  for (const theme of ['Light', 'Dark']) {
    await navigate(reopened, 'Settings');
    await reopened.getByRole('button', { name: new RegExp(`^${theme}( Active)?$`) }).click();
    for (const mobile of [false, true]) {
      await reopened.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      );
      for (const section of [
        'Overview',
        'AI Assistant',
        'Explore Flights',
        'My Trips',
        'Recovery Center',
        'Settings',
      ]) {
        await navigate(reopened, section);
        await expect(reopened.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
        expect(
          await reopened.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        ).toBe(true);
        await reopened.screenshot({
          animations: 'disabled',
          path: `artifacts/redesign/${theme.toLowerCase()}-${mobile ? 'mobile' : 'desktop'}-${section.toLowerCase().replaceAll(' ', '-')}.png`,
          fullPage: true,
        });
      }
    }
  }
  await reopened.setViewportSize({ width: 1440, height: 1000 });
  await navigate(reopened, 'Recovery Center');

  await reopened.reload();
  await expect(plan).toBeVisible();
  await navigate(reopened, 'My Trips');
  await reopened.getByRole('button', { name: 'End synthetic demo' }).click();
  await navigate(reopened, 'Recovery Center');
  await reopened.reload();
  await expect(plan).toBeVisible();
  await reopened.screenshot({
    animations: 'disabled',
    path: 'artifacts/synthetic-recovery-verified.png',
    fullPage: true,
  });
});

test('research UI qualifies a provider pick outside the requested window (fixture only)', async ({
  page,
}) => {
  await page.route('**/api/passenger/config', async (r) => {
    const response = await r.fetch();
    await r.fulfill({ response, json: { ...(await response.json()), serpApiEnabled: true } });
  });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await page
    .getByLabel('Your travel request or correction')
    .fill(`from BLR to BOM on ${date} morning under ₹5000`);
  await page.getByRole('button', { name: 'Send travel request' }).click();
  await page.getByRole('button', { name: 'Confirm travel requirements' }).click();
  await page.route('**/api/passenger/serpapi-search', (r) =>
    r.fulfill({
      json: {
        id: 'fixture-research',
        conversation_version: r.request().postDataJSON().version,
        results: [
          {
            id: 'fixture-flight',
            price: 4000,
            currency: 'INR',
            stops: 0,
            totalDuration: 120,
            rank: 'best',
            observedAt: new Date().toISOString(),
            source: 'SERPAPI_FLIGHTS',
            layovers: [],
            googleFlightsUrl: null,
            carbonEmissions: null,
            preferenceWarnings: [
              'Departure is outside your requested time preference; shown as an alternative.',
            ],
            flights: [
              {
                airline: 'SYNTHETIC UI FIXTURE',
                flightNumber: 'UI123',
                origin: 'BLR',
                originName: 'Bengaluru',
                destination: 'BOM',
                destinationName: 'Mumbai',
                departureTime: `${date} 18:00`,
                arrivalTime: `${date} 20:00`,
                duration: 120,
                travelClass: 'Economy',
                extensions: [],
              },
            ],
          },
        ],
      },
    }),
  );
  await navigate(page, 'Explore Flights');
  await page.getByRole('button', { name: 'Search Google Flights' }).click();
  await expect(
    page.getByText('No returned flights satisfy your requested departure window.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByText('Alternative — preferences need review', { exact: true }),
  ).not.toBeVisible();
  await page
    .getByText('Alternative results — preference or evidence warnings (1)', { exact: true })
    .click();
  await page.getByText('Compare alternative flights', { exact: true }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(
    page.getByText('Alternative — preferences need review', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('★ Best', { exact: true })).toHaveCount(0);
  await expect(
    page.getByText(
      'Google Flights provider pick; this is not a guarantee of the best match for you.',
    ),
  ).toBeVisible();
  let additionalSearches = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/serpapi-search')) additionalSearches++;
  });
  await page.getByRole('combobox', { name: 'Sort results', exact: true }).selectOption('price');
  await page
    .getByRole('combobox', { name: 'Airline', exact: true })
    .selectOption('SYNTHETIC UI FIXTURE');
  await page.getByLabel('Nonstop only', { exact: true }).check();
  await expect(page.getByText('1 of 1 results · filters use saved data')).toBeVisible();
  for (const theme of ['light', 'dark']) {
    // Use the actual shared theme control, retaining loaded fixture results.
    for (let i = 0; i < 3 && (await page.locator('html').getAttribute('data-theme')) !== theme; i++)
      await page.getByRole('button', { name: /^Theme:/ }).click();
    for (const mobile of [false, true]) {
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      await page.screenshot({
        animations: 'disabled',
        path: `artifacts/redesign/${theme}-${mobile ? 'mobile' : 'desktop'}-flight-cards-fixture.png`,
        fullPage: true,
      });
    }
  }
  await page.getByRole('button', { name: 'Revise departure preference' }).click();
  await expect(page.getByLabel('Your travel request or correction')).toHaveValue(
    'Change departure time to any time',
  );
  expect(additionalSearches).toBe(0);
});

test('investigation retry API requires explicit approval and same-origin ownership', async ({
  request,
}) => {
  const origin = `http://127.0.0.1:${process.env.E2E_PORT || '3000'}`;
  await request.post('/api/passenger/session', { headers: { origin }, data: {} });
  const data = {
    sessionId: '00000000-0000-4000-8000-000000000001',
    jobId: '00000000-0000-4000-8000-000000000002',
    availableAt: new Date().toISOString(),
  };
  expect(
    (
      await request.post('/api/passenger/demo-retry-investigation', { headers: { origin }, data })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post('/api/passenger/demo-retry-investigation', {
        headers: { origin: 'https://untrusted.invalid' },
        data: { ...data, approved: true },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post('/api/passenger/demo-retry-investigation', {
        headers: { origin },
        data: { ...data, approved: true },
      })
    ).status(),
  ).toBe(409);
});

test('failed investigation retry requires passenger consent and queues only once (UI fixture)', async ({
  page,
}) => {
  const sessionId = '00000000-0000-4000-8000-000000000011';
  const jobId = '00000000-0000-4000-8000-000000000012';
  const at = new Date().toISOString();
  let retries = 0;
  const reservation = {
    airline: 'FICTIONAL UI FIXTURE',
    flightNumber: 'SIM123',
    origin: 'BLR',
    originCity: 'Bengaluru',
    destination: 'BOM',
    destinationCity: 'Mumbai',
    departure: at,
    arrival: at,
    passengerName: 'FICTIONAL',
    pnr: 'SIM-UI',
    ticketNumber: 'SIM-UI',
    price: 4000,
    disclaimer: 'SIMULATED — NOT A REAL AIRLINE TICKET',
    simulated: true,
  };
  await page.route('**/api/passenger/demo-session?*', (r) =>
    r.fulfill({
      json: {
        session: { id: sessionId, case_id: 'fixture-case', status: 'COMPLETED', reservation },
      },
    }),
  );
  await page.route('**/api/passenger/demo-plan', (r) =>
    r.fulfill({
      json: {
        caseId: 'fixture-case',
        tripId: 'fixture-trip',
        status: 'NEEDS_INFORMATION',
        reservation,
        disclaimer: 'SIMULATED',
        assessment: null,
        missingEvidence: [],
        recoveryOptions: [],
        timeline: [],
        investigation: {
          id: jobId,
          status: retries ? 'PENDING' : 'FAILED',
          error_code: retries ? null : 'UNSUPPORTED_CITATION',
          attempts: retries ? 0 : 3,
          available_at: at,
        },
      },
    }),
  );
  await page.route('**/api/passenger/demo-retry-investigation', (r) => {
    expect(r.request().postDataJSON()).toEqual({
      sessionId,
      jobId,
      availableAt: at,
      approved: true,
    });
    retries++;
    return r.fulfill({ json: { queued: true } });
  });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  await expect(page.getByLabel('Your travel request or correction')).toBeVisible();
  await navigate(page, 'Recovery Center');
  await page.getByText('Policy evidence and investigation details', { exact: true }).click();
  const retry = page.getByRole('button', { name: 'Retry policy investigation' });
  await expect(retry).toBeDisabled();
  await page
    .getByRole('checkbox', {
      name: 'I approve up to three more investigation attempts for this simulated case.',
    })
    .check();
  await retry.click();
  await expect(page.getByRole('heading', { name: 'Policy investigation · PENDING' })).toBeVisible();
  expect(retries).toBe(1);
  await expect(retry).toHaveCount(0);
});

test('saved research failure is visible and never triggers a new provider search', async ({
  page,
}) => {
  let searches = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/serpapi-search')) searches++;
  });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  await expect(page.getByLabel('Your travel request or correction')).toBeVisible();
  await page.route('**/api/passenger/serpapi-history?*', (r) =>
    r.fulfill({ status: 503, json: { error: 'Fixture history unavailable' } }),
  );
  await navigate(page, 'Explore Flights');
  await expect(
    page.getByText('Could not restore saved flight research.', { exact: false }),
  ).toBeVisible();
  expect(searches).toBe(0);
});

test('compact research separates checked matches from alternatives without extra searches', async ({
  page,
}) => {
  await page.route('**/api/passenger/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), serpApiEnabled: true } });
  });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await page
    .getByLabel('Your travel request or correction')
    .fill(`from BLR to BOM on ${date} morning under ₹5000`);
  await page.getByRole('button', { name: 'Send travel request' }).click();
  await page.getByRole('button', { name: 'Confirm travel requirements' }).click();
  const result = (id: string, warnings: string[] | undefined) => ({
    id,
    price: 4200,
    currency: 'INR',
    stops: 0,
    totalDuration: 110,
    rank: 'other',
    observedAt: new Date().toISOString(),
    source: 'SERPAPI_FLIGHTS',
    layovers: [],
    googleFlightsUrl: null,
    carbonEmissions: null,
    preferenceWarnings: warnings,
    flights: [
      {
        airline: 'Illustrative Air · UI fixture',
        flightNumber: 'UI101',
        origin: 'BLR',
        originName: 'Bengaluru',
        destination: 'BOM',
        destinationName: 'Mumbai',
        departureTime: `${date} ${id === 'match' ? '08:00' : '18:00'}`,
        arrivalTime: `${date} ${id === 'match' ? '09:50' : '19:50'}`,
        duration: 110,
        travelClass: 'Economy',
        extensions: [],
      },
    ],
  });
  let searches = 0;
  await page.route('**/api/passenger/serpapi-search', (route) => {
    searches++;
    return route.fulfill({
      json: {
        id: 'fixture-groups',
        conversation_version: route.request().postDataJSON().version,
        results: [
          result('match', []),
          result('alternative', [
            'Departure is outside your requested time preference; shown as an alternative.',
          ]),
          result('old', undefined),
        ],
      },
    });
  });
  await navigate(page, 'Explore Flights');
  await page.getByRole('button', { name: 'Search Google Flights' }).click();
  await expect(page.getByLabel('Result groups')).toContainText('1 matching checked preferences');
  await expect(page.getByLabel('Result groups')).toContainText('2 alternatives needing review');
  await expect(
    page.getByText('Matches checked requirements and departure preference', { exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByText('Alternative — preferences need review', { exact: true }),
  ).not.toBeVisible();
  for (const theme of ['light', 'dark']) {
    for (let i = 0; i < 3 && (await page.locator('html').getAttribute('data-theme')) !== theme; i++)
      await page.getByRole('button', { name: /^Theme:/ }).click();
    for (const mobile of [false, true]) {
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      await page.screenshot({
        path: `artifacts/usability/${theme}-${mobile ? 'mobile' : 'desktop'}-flights-fixture.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
  }
  await page
    .getByText('Alternative results — preference or evidence warnings (2)', { exact: true })
    .click();
  await expect(
    page.getByText('Earlier result · preference checks unavailable; review before choosing'),
  ).toBeVisible();
  expect(searches).toBe(1);
});
