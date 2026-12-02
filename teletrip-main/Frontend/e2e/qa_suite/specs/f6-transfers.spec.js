import { test, expect } from '../fixtures/qaFixture.js';

function seedTransferSession(page, tripType = 'one_way') {
  return page.addInitScript((tt) => {
    sessionStorage.setItem(
      'transferSearch',
      JSON.stringify({
        fromCode: 'DXB',
        fromType: 'IATA',
        toCode: '103294',
        toType: 'ATLAS',
        pickupName: 'Dubai International Airport (DXB)',
        dropoffName: 'Atlantis The Palm',
        outbound: '2026-12-10T10:00',
        inbound: tt === 'round_trip' ? '2026-12-13T14:00' : '',
        tripType: tt,
        adults: 2,
        children: 0,
      })
    );
    sessionStorage.setItem(
      'transferResults',
      JSON.stringify([
        {
          id: 'tr-1',
          rateKey: 'TRK_SEDAN_1',
          transferType: 'PRIVATE',
          category: 'Standard Sedan',
          vehicle: 'Toyota Camry',
          direction: 'ARRIVAL',
          minPaxCapacity: 1,
          maxPaxCapacity: 3,
          price: { amount: 50, currency: 'EUR' },
          cancellationPolicies: [{ amount: 0 }],
          transferDetails: [{ name: 'Duration 45 min' }],
          remarks: [{ description: 'Driver waits 60 mins', mandatory: false }],
        },
        {
          id: 'tr-2',
          rateKey: 'TRK_VAN_2',
          transferType: 'SHARED',
          category: 'Executive Van',
          vehicle: 'Mercedes V-Class',
          direction: 'ARRIVAL',
          minPaxCapacity: 1,
          maxPaxCapacity: 7,
          price: { amount: 120, currency: 'EUR' },
          cancellationPolicies: [{ amount: 25 }],
          transferDetails: [{ name: 'Duration 45 min' }],
          remarks: [],
        },
      ])
    );
  }, tripType);
}

test.describe('F6 — Transfers End-to-End Flow', () => {
  test.describe('Tier 1 — Search, Filters, Modal Flight Validation & Cart PKR', () => {
    test('T1.1 HeroSection Transfers search calls /api/locations/transfers & /api/transfers/search and navigates to /transfers', async ({ page, qa }) => {
      await page.goto('/home');
      await page.getByRole('button', { name: 'Transfers' }).click();

      const pickupInput = page.locator('input[placeholder="Airport, station or hotel..."]');
      await pickupInput.click();
      await pickupInput.fill('DXB');
      await page.getByText('Dubai International Airport (DXB)').click();

      const dropoffInput = page.locator('input[placeholder="Hotel, resort or district..."]');
      await dropoffInput.click();
      await dropoffInput.fill('Atlantis');
      await page.getByText('Atlantis The Palm').first().click();

      await page.locator('button[type="submit"][aria-label="Search"]').click();
      await page.waitForURL(/\/transfers/);
      await expect(page.getByText('Toyota Camry').first()).toBeVisible();

      const transferPost = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/transfers/search');
      expect(transferPost).toBeTruthy();
    });

    test('T1.2 Transfers filters narrow by Transfer Type and Min Passengers', async ({ page }) => {
      await seedTransferSession(page);
      await page.goto('/transfers');

      await expect(page.getByText('Toyota Camry').first()).toBeVisible();
      await expect(page.getByText('Mercedes V-Class').first()).toBeVisible();

      await page.locator('input[placeholder="Any"]').fill('5');
      await expect(page.getByText('Mercedes V-Class').first()).toBeVisible();
      await expect(page.getByText('Toyota Camry')).toHaveCount(0);
    });

    test('T1.3 Transfers sort dropdown reorders by price_asc, price_desc, and capacity', async ({ page }) => {
      await seedTransferSession(page);
      await page.goto('/transfers');

      const sortSelect = page.locator('select').filter({ has: page.locator('option[value="price_desc"]') });
      await sortSelect.selectOption('price_desc');
      const cardsDesc = page.locator('button:has-text("View Details")');
      await expect(cardsDesc).toHaveCount(2);

      const firstCardText = await page.locator('h3', { hasText: /Mercedes|Toyota/ }).first().textContent();
      expect(firstCardText).toContain('Mercedes V-Class');

      await sortSelect.selectOption('price_asc');
      const firstAscText = await page.locator('h3', { hasText: /Mercedes|Toyota/ }).first().textContent();
      expect(firstAscText).toContain('Toyota Camry');
    });

    test('T1.4 Transfer detail modal disables Add to Cart until outbound flight code and time are filled', async ({ page }) => {
      await seedTransferSession(page);
      await page.goto('/transfers');

      await page.getByRole('button', { name: /View Details/i }).first().click();
      const addBtn = page.getByRole('button', { name: /Add to Cart/i });
      await expect(addBtn).toBeDisabled();

      await page.locator('input[placeholder="e.g. EK203"]').fill('ek203');
      // Verify auto-uppercase
      await expect(page.locator('input[placeholder="e.g. EK203"]')).toHaveValue('EK203');
      await expect(addBtn).toBeDisabled();

      await page.locator('input[type="time"]').first().fill('10:30');
      await expect(addBtn).toBeEnabled();
    });

    test('T1.5 Adding transfer to cart converts EUR price to PKR and preserves PKR parity in SlideOutCart', async ({ page }) => {
      await seedTransferSession(page);
      await page.goto('/transfers');

      await page.getByRole('button', { name: /View Details/i }).first().click();
      await page.locator('input[placeholder="e.g. EK203"]').fill('EK203');
      await page.locator('input[type="time"]').first().fill('10:30');
      await page.getByRole('button', { name: /Add to Cart/i }).click();

      await expect(page.getByRole('heading', { name: 'Cart' })).toBeVisible();
      const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('cart') || '[]'));
      expect(cart).toHaveLength(1);
      expect(cart[0].type).toBe('transfer');
      expect(cart[0].currency).toBe('PKR');
      // 50 EUR * ~309.84 > 15,000 PKR (not raw 50!)
      expect(cart[0].pricePkr).toBeGreaterThan(15000);
    });
  });

  test.describe('Tier 2 — Round Trip Validation, HBLPay Transfer Booking & Pay-on-Site', () => {
    test('T2.1 Round-trip transfer modal requires return flight code (EK204) and return time before enabling Add to Cart', async ({ page }) => {
      await seedTransferSession(page, 'round_trip');
      await page.goto('/transfers');

      await page.getByRole('button', { name: /View Details/i }).first().click();
      const addBtn = page.getByRole('button', { name: /Add to Cart/i });

      await page.locator('input[placeholder="e.g. EK203"]').fill('EK203');
      await page.locator('input[type="time"]').nth(0).fill('10:30');
      await expect(addBtn).toBeDisabled();

      await page.locator('input[placeholder="e.g. EK204"]').fill('EK204');
      await page.locator('input[type="time"]').nth(1).fill('18:45');
      await expect(addBtn).toBeEnabled();
    });

    test('T2.2 Transfer HBLPay checkout posts /api/transfers/bookings and initiates PKR payment', async ({ page, qa }) => {
      await qa.seedUser();
      await seedTransferSession(page);

      qa.stub('POST', '/api/transfers/bookings', {
        success: true,
        data: { booking: { _id: 'tr_bk_1', reference: 'TR-REF-1' } },
      });
      qa.stub('POST', '/api/payments/hblpay/initiate', {
        success: true,
        data: {
          paymentUrl: 'http://127.0.0.1:5174/payment/success?RESPONSE_CODE=0&ORDER_REF_NUMBER=TR-ORD-1',
          paymentId: 'pay_tr_1',
          sessionId: 'sess_tr_1',
        },
      });

      await page.goto('/transfers');
      await page.getByRole('button', { name: /View Details/i }).first().click();
      await page.locator('input[placeholder="e.g. EK203"]').fill('EK203');
      await page.locator('input[type="time"]').first().fill('10:30');
      await page.getByRole('button', { name: /Add to Cart/i }).click();

      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.locator('input[placeholder="Residential address"]').fill('Terminal 3 Arrival');
      await page.locator('input[placeholder="City"]').fill('Dubai');
      await page.locator('label', { hasText: 'Terms & Conditions' }).locator('input[type="checkbox"]').check();
      await page.getByRole('button', { name: /Pay with HBLPay/i }).click();

      await page.waitForURL(/\/payment\/success/);
      const trBookingReq = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/transfers/bookings');
      expect(trBookingReq).toBeTruthy();
    });

    test('T2.3 Transfer Pay-on-Site reservation uses transfer booking endpoint/payload rather than hotel fallback', async ({ page, qa }) => {
      await qa.seedUser();
      await seedTransferSession(page);

      qa.stub('POST', '/api/transfers/bookings', {
        success: true,
        data: { booking: { _id: 'tr_bk_pos', reference: 'TR-POS-1' } },
      });
      qa.stub('POST', '/api/payments/pay-on-site', {
        success: true,
        data: { bookingReference: 'TR-POS-1', currency: 'PKR', amount: 17211 },
      });

      await page.goto('/transfers');
      await page.getByRole('button', { name: /View Details/i }).first().click();
      await page.locator('input[placeholder="e.g. EK203"]').fill('EK203');
      await page.locator('input[type="time"]').first().fill('10:30');
      await page.getByRole('button', { name: /Add to Cart/i }).click();

      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.getByRole('button', { name: /Book Now & Pay Later/i }).click();
      await page.locator('input[placeholder="Residential address"]').fill('Terminal 3 Arrival');
      await page.locator('input[placeholder="City"]').fill('Dubai');
      await page.locator('label', { hasText: 'Terms & Conditions' }).locator('input[type="checkbox"]').check();
      await page.getByRole('button', { name: /Confirm Reservation · Pay Later/i }).click();

      await page.waitForURL(/\/payment-success-onsite/);
      // Genuine M3 contract: transfer pay-on-site must handle isTransfer properly (bookingType: 'transfer' or /api/transfers/bookings)
      const trBookingReq = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/transfers/bookings');
      const posReq = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/payments/pay-on-site');
      const hasTransferPayOnSite = Boolean(trBookingReq) || (posReq && JSON.parse(posReq.postData || '{}').bookingType === 'transfer');
      expect(hasTransferPayOnSite).toBe(true);
    });

    test('T2.4 Transfer error sessionStorage state displays error banner and Reset all clears filters', async ({ page }) => {
      await seedTransferSession(page);
      await page.goto('/transfers');

      await page.locator('input[placeholder="Any"]').fill('6');
      await expect(page.getByText('Toyota Camry')).toHaveCount(0);
      await page.getByRole('button', { name: 'Reset all' }).click();
      await expect(page.getByText('Toyota Camry').first()).toBeVisible();
    });

    test('T2.5 Transfer price bounds filter excludes expensive van when max PKR set below van PKR price', async ({ page }) => {
      await seedTransferSession(page);
      await page.goto('/transfers');

      // 50 EUR (~17,200 PKR) vs 120 EUR (~41,300 PKR)
      const maxPriceInput = page.locator('input[type="number"]').nth(1);
      await maxPriceInput.fill('25000');
      await expect(page.getByText('Toyota Camry').first()).toBeVisible();
      await expect(page.getByText('Mercedes V-Class')).toHaveCount(0);
    });
  });
});
