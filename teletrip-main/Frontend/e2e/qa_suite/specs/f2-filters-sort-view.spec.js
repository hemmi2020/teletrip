import { test, expect } from '../fixtures/qaFixture.js';

const RESULTS_URL =
  '/hotel-search-results?checkIn=2026-12-10&checkOut=2026-12-13&rooms=1&adults=2&children=0&city=Dubai&country=United%20Arab%20Emirates&destinationCode=DXB&latitude=25.2048&longitude=55.2708';

test.describe('F2 — Filters, Sort & List/Grid View Toggle', () => {
  test.describe('Tier 1 — Core Filter, Sort & View Controls', () => {
    test('T1.1 Hotel name filter narrows rendered cards live and updates verified count', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await expect(page.getByText('Showing 3 verified Dubai properties')).toBeVisible();

      await page.locator('input[placeholder="Search hotel name..."]').fill('Rove');
      await expect(page.getByText('Showing 1 verified Dubai properties')).toBeVisible();
      await expect(page.getByText('Rove Downtown Dubai').first()).toBeVisible();
      await expect(page.getByText('Atlantis The Palm')).toHaveCount(0);
    });

    test('T1.2 Board and Star Category sidebar filters combine via intersection', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await expect(page.getByText('Showing 3 verified Dubai properties')).toBeVisible();

      // Filter by 5 STARS category
      await page.locator('label', { hasText: '5 STARS' }).locator('input[type="checkbox"]').check();
      await expect(page.getByText('Showing 1 verified Dubai properties')).toBeVisible();
      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();

      // Also check FULL BOARD — Atlantis has FULL BOARD on Ocean Suite, so still 1
      await page.locator('label', { hasText: 'FULL BOARD' }).locator('input[type="checkbox"]').check();
      await expect(page.getByText('Showing 1 verified Dubai properties')).toBeVisible();
    });

    test('T1.3 PKR Price Range bounds & filter work without 76x double-conversion inflation', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await expect(page.getByText('Showing 3 verified Dubai properties')).toBeVisible();

      // Price bounds in sidebar should be min=35000, max=85000 (not 75x inflated to ~6,400,000!)
      const minInput = page.locator('input[type="number"][placeholder="35000"]');
      const maxInput = page.locator('input[type="number"][placeholder="85000"]');
      await expect(minInput).toBeVisible();
      await expect(maxInput).toBeVisible();

      // Filter max 60000 PKR -> Rove (35,000) and Jumeirah (58,000) remain; Atlantis (85,000) excluded
      await maxInput.fill('60000');
      await expect(page.getByText('Showing 2 verified Dubai properties')).toBeVisible();
      await expect(page.getByText('Rove Downtown Dubai').first()).toBeVisible();
      await expect(page.getByText('Jumeirah Beach Resort').first()).toBeVisible();
      await expect(page.getByText('Atlantis The Palm')).toHaveCount(0);
    });

    test('T1.4 Sort dropdown reorders hotels accurately by priceLowHigh, priceHighLow, and ratingHighLow', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await expect(page.locator('.bento-card')).toHaveCount(3);

      const sortSelect = page.locator('select').filter({ has: page.locator('option[value="priceLowHigh"]') });
      await sortSelect.selectOption('priceLowHigh');
      const firstLow = await page.locator('.bento-card').first().textContent();
      expect(firstLow).toContain('Rove Downtown Dubai');

      await sortSelect.selectOption('priceHighLow');
      const firstHigh = await page.locator('.bento-card').first().textContent();
      expect(firstHigh).toContain('Atlantis The Palm');

      await sortSelect.selectOption('ratingHighLow');
      const firstStar = await page.locator('.bento-card').first().textContent();
      expect(firstStar).toContain('Atlantis The Palm');
    });

    test('T1.5 List vs Grid toggle switches container layout between space-y-4 and multi-column grid', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await expect(page.locator('.bento-card')).toHaveCount(3);

      const listBtn = page.locator('button[title="List View"]');
      const gridBtn = page.locator('button[title="Grid View"]');

      await gridBtn.click();
      await expect(page.locator('div.grid.grid-cols-2.lg\\:grid-cols-3')).toBeVisible();

      await listBtn.click();
      await expect(page.locator('div.space-y-4.pb-6')).toBeVisible();
    });
  });

  test.describe('Tier 2 — Boundary, Reset, Address Search, Mobile Sheet & CheapestRate Parity', () => {
    test('T2.1 Reset all restores full hotel list after multiple active filters', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('input[placeholder="Search hotel name..."]').fill('Atlantis');
      await expect(page.getByText('Showing 1 verified Dubai properties')).toBeVisible();

      await page.getByRole('button', { name: 'Reset all' }).click();
      await expect(page.getByText('Showing 3 verified Dubai properties')).toBeVisible();
    });

    test('T2.2 Over-constrained filters render No Hotels Match Your Active Filters empty state with Clear All Filters', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('input[placeholder="Search hotel name..."]').fill('NonExistentResortXYZ');

      await expect(page.getByText('No Hotels Match Your Active Filters')).toBeVisible();
      const clearBtn = page.getByRole('button', { name: /Clear All Filters/i });
      await expect(clearBtn).toBeVisible();
      await clearBtn.click();
      await expect(page.getByText('Showing 3 verified Dubai properties')).toBeVisible();
    });

    test('T2.3 Specific address filter calls /api/locations/address and filters matching properties', async ({ page, qa }) => {
      await page.goto(RESULTS_URL);
      const addrInput = page.locator('input[placeholder="Street, point of interest..."]');
      await addrInput.fill('Palm');

      await expect(page.getByText('Palm Jumeirah, Dubai, AE')).toBeVisible();
      await page.getByText('Palm Jumeirah, Dubai, AE').click();

      await expect(page.getByText('Showing 1 verified Dubai properties')).toBeVisible();
      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();
      const addrReqs = qa.apiRequests.filter((r) => r.pathname === '/api/locations/address');
      expect(addrReqs.length).toBeGreaterThan(0);
    });

    test('T2.4 Mobile viewport (390x844) Filters FAB opens MobileFilters sheet and Show Results applies', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(RESULTS_URL);
      await expect(page.getByText('Showing 3 verified Dubai properties')).toBeVisible();

      await page.getByRole('button', { name: /Filters/i }).last().click();
      await expect(page.getByRole('button', { name: 'Show Results' })).toBeVisible();
      await page.locator('input[placeholder="Search hotel name..."]').last().fill('Jumeirah');
      await page.getByRole('button', { name: 'Show Results' }).click();

      await expect(page.getByText('Showing 1 verified Dubai properties')).toBeVisible();
    });

    test('T2.5 Cheapest rate cancellation status uses pricePkr when rate.net is stripped by PricingEngine', async ({ page }) => {
      // Rove Downtown Dubai has rooms[0].rates[0] = NRF @ 45000 PKR and rooms[0].rates[1] = FREE @ 35000 PKR (no rate.net).
      // The cheapest rate IS free cancellation (35000 < 45000), so "Free Cancellation" quick chip MUST include Rove Downtown Dubai!
      await page.goto(RESULTS_URL);
      await expect(page.getByText('Showing 3 verified Dubai properties')).toBeVisible();

      await page.getByRole('button', { name: 'Free Cancellation' }).click();
      await expect(page.getByText('Rove Downtown Dubai').first()).toBeVisible();
    });
  });
});
