import { test, expect } from '../fixtures/qaFixture.js';

const HOLD_ITEM = {
  id: 'hold-103294',
  type: 'hotel',
  hotelName: 'Atlantis The Palm',
  roomName: 'Deluxe King Room',
  rateKey: 'RK_HOLD_1',
  rateClass: 'NOR',
  price: 85000,
  pricePkr: 85000,
  totalPrice: 85000,
  currency: 'PKR',
  checkIn: '2026-12-10',
  checkOut: '2026-12-13',
  nights: 3,
  adults: 2,
  hasFreeCancellation: true,
};

test.describe('F5 — Cart & Checkout 15-Minute Hold Timer (page.clock)', () => {
  test.describe('Tier 1 — Deterministic Countdown & Expiry Modal', () => {
    test('T1.1 SlideOutCart displays initial 14:59 countdown and ticks down deterministically with page.clock', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await expect(page.getByText('Inventory held for checkout')).toBeVisible();
      await expect(page.locator('span.font-mono', { hasText: '14:59' })).toBeVisible();

      await page.clock.runFor(5_000);
      await expect(page.locator('span.font-mono', { hasText: '14:54' })).toBeVisible();
    });

    test('T1.2 SlideOutCart interval pauses/stops when cart drawer is closed', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.clock.runFor(3_000);
      await expect(page.locator('span.font-mono', { hasText: '14:56' })).toBeVisible();

      // Close drawer via backdrop click
      await page.locator('div.fixed.inset-0.bg-black\\/30').click({ force: true });
      await page.clock.runFor(10_000);

      // Re-open drawer — timeLeft should still be 14:56 (paused while closed)
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await expect(page.locator('span.font-mono', { hasText: '14:56' })).toBeVisible();
    });

    test('T1.3 Checkout timer counts down from 14:59 to 14:50 over 9 seconds of virtual clock ticks', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedUser();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await expect(page.getByText('Room & Guaranteed Net Rate Held')).toBeVisible();
      await expect(page.locator('span.font-mono', { hasText: '14:59' })).toBeVisible();

      await page.clock.runFor(9_000);
      await expect(page.locator('span.font-mono', { hasText: '14:50' })).toBeVisible();
    });

    test('T1.4 Checkout expiry at 00:00 displays Booking Hold Expired modal, clears cart, and disables payment CTA', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedUser();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.clock.runFor(900_000);

      await expect(page.getByRole('heading', { name: 'Booking Hold Expired' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Search Stays Again' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Pay with HBLPay/i })).toBeDisabled();

      const cartAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('cart') || '[]'));
      expect(cartAfter).toEqual([]);
    });

    test('T1.5 Clicking Search Stays Again on expired hold modal navigates back to /home', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedUser();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.clock.runFor(900_000);
      await page.getByRole('button', { name: 'Search Stays Again' }).click();
      await page.waitForURL(/\/home/);
    });
  });

  test.describe('Tier 2 — Boundary & Direct-Checkout Expiry Resilience', () => {
    test('T2.1 Direct /checkout entry (without router state) keeps Booking Hold Expired modal visible on expiry without premature /home redirect', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedUser();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/checkout');
      await expect(page.getByRole('heading', { name: 'Secure Checkout' })).toBeVisible();

      await page.clock.runFor(900_000);

      // Genuine requirement: user MUST see "Booking Hold Expired" on /checkout rather than silent redirect to /home!
      expect(page.url()).toContain('/checkout');
      await expect(page.getByRole('heading', { name: 'Booking Hold Expired' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Search Stays Again' })).toBeVisible();
    });

    test('T2.2 Timer clamps cleanly at 00:00 and does not underflow to negative values after extra ticks', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedUser();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.clock.runFor(920_000);
      await expect(page.locator('span.font-mono', { hasText: '00:00' })).toBeVisible();
      const bodyText = await page.locator('body').textContent();
      expect(bodyText).not.toContain('-1');
    });

    test('T2.3 Empty checkout entry (empty cart) redirects safely to /home', async ({ page, qa }) => {
      await qa.seedUser();
      await qa.seedCart([]);

      await page.goto('/checkout');
      await page.waitForURL(/\/home/);
    });

    test('T2.4 SlideOutCart timer clamps at 00:00 without crashing after 910s virtual time', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.clock.runFor(910_000);

      await expect(page.locator('span.font-mono', { hasText: '00:00' })).toBeVisible();
    });

    test('T2.5 Expired hold blocks Pay Later submission even if Terms checkbox was checked before expiry', async ({ page, qa }) => {
      await page.clock.install();
      await qa.seedUser();
      await qa.seedCart([HOLD_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.getByRole('button', { name: /Book Now & Pay Later/i }).click();
      await page.locator('label', { hasText: 'Terms & Conditions' }).locator('input[type="checkbox"]').check();

      await page.clock.runFor(900_000);
      await expect(page.getByRole('button', { name: /Confirm Reservation · Pay Later/i })).toBeDisabled();
      expect(qa.apiRequests.filter((r) => r.pathname === '/api/payments/pay-on-site')).toHaveLength(0);
    });
  });
});
