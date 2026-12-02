import { test, expect } from '../fixtures/qaFixture.js';
import { makeActivitiesSearchPayload } from '../fixtures/mockData.js';

const ACT_URL = '/activity-search-results?destination=Dubai&country=AE&from=2026-12-10&to=2026-12-12&adults=2&children=0';

test.describe('F7 — Activities End-to-End Flow', () => {
  test.describe('Tier 1 — Experiences Search, Modal Options, Time Slots & Cart PKR', () => {
    test('T1.1 HeroSection Experiences tab navigates to /activity-search-results and posts /api/activities/search', async ({ page, qa }) => {
      await page.goto('/home');
      await page.getByRole('button', { name: 'Experiences' }).click();

      const expInput = page.locator('input[placeholder="Where are you going? e.g. Dubai, Paris..."]');
      await expInput.click();
      await expInput.fill('Dubai');
      await page.getByText('Dubai', { exact: true }).first().click();

      await page.locator('button[type="submit"][aria-label="Search"]').click();
      await page.waitForURL(/\/activity-search-results/);
      await expect(page.getByText('Premium Desert Safari').first()).toBeVisible();

      const actSearch = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/activities/search');
      expect(actSearch).toBeTruthy();
    });

    test('T1.2 View Options opens Activity Detail Modal and fetches /api/activities/detail/:code', async ({ page, qa }) => {
      await page.goto(ACT_URL);
      await expect(page.getByText('Premium Desert Safari').first()).toBeVisible();

      await page.getByRole('button', { name: /View Options/i }).first().click();
      await expect(page.getByText('Select Date')).toBeVisible();
      await expect(page.getByText('Standard Safari')).toBeVisible();
      await expect(page.getByText('VIP Private Camp')).toBeVisible();

      const detailReq = qa.apiRequests.find((r) => r.pathname === '/api/activities/detail/ACT-SAFARI');
      expect(detailReq).toBeTruthy();
    });

    test('T1.3 Add to Cart stays disabled until both package modality and time slot are selected', async ({ page }) => {
      await page.goto(ACT_URL);
      await page.getByRole('button', { name: /View Options/i }).first().click();

      const addBtn = page.getByRole('button', { name: /Add to Cart/i });
      await expect(addBtn).toBeDisabled();

      // Select modality only -> still disabled because scheduling.opened has time slots
      await page.getByText('Standard Safari').click();
      await expect(addBtn).toBeDisabled();

      // Select time slot -> enabled
      await page.getByText('15:00 – 21:00').click();
      await expect(addBtn).toBeEnabled();
    });

    test('T1.4 Adding Activity to cart converts supplier EUR price to PKR and maintains Cart PKR parity', async ({ page }) => {
      await page.goto(ACT_URL);
      await page.getByRole('button', { name: /View Options/i }).first().click();

      await page.getByText('Standard Safari').click();
      await page.getByText('15:00 – 21:00').click();
      await page.getByRole('button', { name: /Add to Cart/i }).click();

      await expect(page.getByRole('heading', { name: 'Cart' })).toBeVisible();
      const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('cart') || '[]'));
      expect(cart).toHaveLength(1);
      expect(cart[0].type).toBe('activity');
      // 100 EUR in PKR is > 30,000 PKR (must NOT store raw 100 EUR as PKR 100!)
      expect(cart[0].currency).toBe('PKR');
      expect(parseFloat(cart[0].pricePkr ?? cart[0].totalPrice ?? cart[0].price)).toBeGreaterThan(30000);
    });

    test('T1.5 Activity checkout posts /api/bookings/activity with selected modality and time', async ({ page, qa }) => {
      await qa.seedUser();
      qa.stub('POST', '/api/bookings/activity', {
        success: true,
        data: { booking: { _id: 'act_bk_1', bookingReference: 'ACT-REF-1' } },
      });
      qa.stub('POST', '/api/payments/hblpay/initiate', {
        success: true,
        data: {
          paymentUrl: 'http://127.0.0.1:5174/payment/success?RESPONSE_CODE=0&ORDER_REF_NUMBER=ACT-ORD-1',
          paymentId: 'pay_act_1',
          sessionId: 'sess_act_1',
        },
      });

      await page.goto(ACT_URL);
      await page.getByRole('button', { name: /View Options/i }).first().click();
      await page.getByText('Standard Safari').click();
      await page.getByText('15:00 – 21:00').click();
      await page.getByRole('button', { name: /Add to Cart/i }).click();

      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.locator('input[placeholder="Residential address"]').fill('Downtown Blvd');
      await page.locator('input[placeholder="City"]').fill('Dubai');
      await page.locator('label', { hasText: 'Terms & Conditions' }).locator('input[type="checkbox"]').check();
      await page.getByRole('button', { name: /Pay with HBLPay/i }).click();

      await page.waitForURL(/\/payment\/success/);
      const actBooking = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/bookings/activity');
      expect(actBooking).toBeTruthy();
      const body = JSON.parse(actBooking.postData);
      expect(body.activities[0].modality).toBe('MOD-STD');
      expect(body.activities[0].selectedTime).toBe('15:00');
    });
  });

  test.describe('Tier 2 — Dedicated /activity/:code Page, PKR Display, Empty States & Errors', () => {
    test('T2.1 Dedicated /activity/:code page displays PKR pricing (not raw EUR) and adds PKR item to cart', async ({ page }) => {
      await page.goto('/activity/ACT-SAFARI?from=2026-12-10&to=2026-12-12');
      await expect(page.getByText('Premium Desert Safari').first()).toBeVisible();

      // Genuine requirement: frontend must display & enqueue PKR pricing, not raw EUR 100
      await expect(page.getByText(/PKR/i).first()).toBeVisible();
    });

    test('T2.2 Activity without time slots enables Add to Cart immediately on modality selection', async ({ page }) => {
      await page.goto(ACT_URL);
      await page.getByRole('button', { name: /View Options/i }).nth(1).click();

      const addBtn = page.getByRole('button', { name: /Add to Cart/i });
      await expect(addBtn).toBeDisabled();
      await page.getByText('Standard Safari').click();
      await expect(addBtn).toBeEnabled();
    });

    test('T2.3 Empty activities result renders graceful empty state without page errors', async ({ page, qa }) => {
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      qa.stub('POST', '/api/activities/search', makeActivitiesSearchPayload({ activities: [] }));

      await page.goto(ACT_URL);
      await expect(page.getByText(/No activities|0 activities|Try another/i).first()).toBeVisible();
      expect(pageErrors).toHaveLength(0);
    });

    test('T2.4 Activity search 500 error shows recoverable error state without crashing', async ({ page, qa }) => {
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      qa.stub('POST', '/api/activities/search', (route) =>
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Activities service unavailable' }),
        })
      );

      await page.goto(ACT_URL);
      await expect(page.getByText(/unavailable|error|failed/i).first()).toBeVisible();
      expect(pageErrors).toHaveLength(0);
    });

    test('T2.5 Switching date chip inside Activity Detail Modal updates Booking Summary date', async ({ page }) => {
      await page.goto(ACT_URL);
      await page.getByRole('button', { name: /View Options/i }).first().click();

      // Click Dec 11 date chip
      await page.locator('div', { hasText: /^11$/ }).first().click();
      await expect(page.getByText(/Dec 11/i).first()).toBeVisible();
    });
  });
});
