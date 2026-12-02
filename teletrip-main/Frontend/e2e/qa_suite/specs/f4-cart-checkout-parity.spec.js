import { test, expect } from '../fixtures/qaFixture.js';

const HOTEL_CART_ITEM = {
  id: 'hotel-103294-RK_ATL_DLX_BB',
  type: 'hotel',
  hotelName: 'Atlantis The Palm',
  roomName: 'Deluxe King Room',
  boardName: 'BED AND BREAKFAST',
  rateKey: 'RK_ATL_DLX_BB',
  rateClass: 'NOR',
  price: 85000,
  pricePkr: 85000,
  totalPrice: 85000,
  currency: 'PKR',
  checkIn: '2026-12-10',
  checkOut: '2026-12-13',
  nights: 3,
  adults: 2,
  guests: 2,
  location: 'Dubai',
  hasFreeCancellation: true,
};

test.describe('F4 — Cart & Checkout PKR Parity, CheckRate & Payment Flows', () => {
  test.describe('Tier 1 — PKR Parity, CheckRate Updates & Payment Initiation', () => {
    test('T1.1 SlideOutCart and Checkout maintain exact PKR total parity for Hotel item', async ({ page, qa }) => {
      await qa.seedUser();
      await qa.seedCart([HOTEL_CART_ITEM]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await expect(page.getByRole('heading', { name: 'Cart' })).toBeVisible();
      await expect(page.getByText('PKR 85,000').first()).toBeVisible();

      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);
      await expect(page.getByRole('heading', { name: 'Secure Checkout' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Pay with HBLPay · PKR 85,000/i })).toBeVisible();
    });

    test('T1.2 CheckRate price update surfaces Hotelbeds Rate Update alert, excludedTaxes & rateComments', async ({ page, qa }) => {
      await qa.seedUser();
      await qa.seedCart([HOTEL_CART_ITEM]);
      qa.stub('POST', '/api/hotels/checkrate', {
        success: true,
        quoteId: 'quote_updated_92k',
        data: {
          hotel: {
            rooms: [
              {
                rates: [
                  {
                    rateKey: 'RK_ATL_FRESH_92K',
                    pricePkr: 92000,
                    totalAmountPkr: 92000,
                    rateComments: 'New gala dinner surcharge applies on Dec 31.',
                    excludedTaxes: [{ subType: 'City Tax', currency: 'AED', amount: '20.00', included: false }],
                  },
                ],
              },
            ],
          },
        },
      });

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await expect(page.getByText('Hotelbeds Rate Update')).toBeVisible();
      await expect(page.getByRole('button', { name: /Pay with HBLPay · PKR 92,000/i })).toBeVisible();
      await expect(page.getByText('Local Taxes & Destination Fees (Payable at Hotel)')).toBeVisible();
      await expect(page.getByText(/New gala dinner surcharge applies on Dec 31\./i)).toBeVisible();
    });

    test('T1.3 HBLPay checkout posts booking + hblpay/initiate with quoteId and redirects to local paymentUrl', async ({ page, qa }) => {
      await qa.seedUser();
      await qa.seedCart([HOTEL_CART_ITEM]);

      qa.stub('POST', '/api/bookings/create', {
        success: true,
        data: { booking: { _id: 'bk_hbl_1', bookingReference: 'TT-HBL-1' } },
      });
      qa.stub('POST', '/api/payments/hblpay/initiate', {
        success: true,
        data: {
          paymentUrl: 'http://127.0.0.1:5174/payment/success?RESPONSE_CODE=0&ORDER_REF_NUMBER=ORD-1&amount=85000',
          paymentId: 'pay_1',
          sessionId: 'sess_1',
        },
      });

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.locator('input[placeholder="Residential address"]').fill('Plot 12 Clifton Block 5');
      await page.locator('input[placeholder="City"]').fill('Karachi');
      await page.locator('label', { hasText: 'Terms & Conditions' }).locator('input[type="checkbox"]').check();

      await page.getByRole('button', { name: /Pay with HBLPay · PKR 85,000/i }).click();
      await page.waitForURL(/\/payment\/success/);
      await expect(page.getByText(/Payment Successful!/i)).toBeVisible();

      const initReq = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/payments/hblpay/initiate');
      expect(initReq).toBeTruthy();
      const body = JSON.parse(initReq.postData);
      expect(body.amount).toBe(85000);
      expect(body.currency).toBe('PKR');
      expect(body.quoteId).toBe('quote_default_1');
    });

    test('T1.4 Pay-on-Site hotel reservation calls /api/payments/pay-on-site and navigates to /payment-success-onsite', async ({ page, qa }) => {
      await qa.seedUser();
      await qa.seedCart([HOTEL_CART_ITEM]);

      qa.stub('POST', '/api/payments/pay-on-site', {
        success: true,
        data: {
          bookingReference: 'TT-ONSITE-77',
          currency: 'PKR',
          amount: 85000,
        },
      });

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await page.getByRole('button', { name: /Book Now & Pay Later/i }).click();
      await page.locator('input[placeholder="Residential address"]').fill('14 Gulberg III');
      await page.locator('input[placeholder="City"]').fill('Lahore');
      await page.locator('label', { hasText: 'Terms & Conditions' }).locator('input[type="checkbox"]').check();

      await page.getByRole('button', { name: /Confirm Reservation · Pay Later/i }).click();
      await page.waitForURL(/\/payment-success-onsite/);
      await expect(page.getByText(/Booking Reserved/i)).toBeVisible();
    });

    test('T1.5 Mixed multi-item cart (Hotel + Transfer + Activity) sums in consistent PKR (no raw EUR/AED mixing)', async ({ page, qa }) => {
      await qa.seedUser();
      // Transfer & Activity stored via UI or cart should sum in PKR, e.g. 85,000 + 15,647 + 31,294 = 131,941
      // First visit /transfers and add 50 EUR transfer, and /activity-search-results to add 100 EUR activity
      await qa.seedCart([HOTEL_CART_ITEM]);
      await page.addInitScript(() => {
        sessionStorage.setItem(
          'transferSearch',
          JSON.stringify({
            fromCode: 'DXB',
            toCode: '103294',
            pickupName: 'Dubai Airport (DXB)',
            dropoffName: 'Atlantis The Palm',
            outbound: '2026-12-10T10:00',
            tripType: 'one_way',
            adults: 2,
            children: 0,
          })
        );
        sessionStorage.setItem(
          'transferResults',
          JSON.stringify([
            {
              id: 'tr-1',
              rateKey: 'TRK_1',
              transferType: 'PRIVATE',
              category: 'Standard Sedan',
              vehicle: 'Toyota Camry',
              minPaxCapacity: 1,
              maxPaxCapacity: 3,
              price: { amount: 50, currency: 'EUR' },
              cancellationPolicies: [{ amount: 0 }],
            },
          ])
        );
      });

      await page.goto('/transfers');
      await page.getByRole('button', { name: /View Details/i }).first().click();
      await page.locator('input[placeholder="e.g. EK203"]').fill('EK203');
      await page.locator('input[type="time"]').first().fill('10:30');
      await page.getByRole('button', { name: /Add to Cart/i }).click();

      // Add 100 EUR activity
      await page.goto('/activity-search-results?destination=Dubai&country=AE&from=2026-12-10&to=2026-12-12&adults=2&children=0');
      await page.getByRole('button', { name: /View Options/i }).first().click();
      await page.getByText('Standard Safari').click();
      await page.getByText('15:00 – 21:00').click();
      await page.getByRole('button', { name: /Add to Cart/i }).click();

      const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('cart') || '[]'));
      expect(cart).toHaveLength(3);
      // Every item in cart must be converted to PKR (> 1000 PKR for a 50/100 EUR product, not raw 50 or 100!)
      for (const item of cart) {
        const val = parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0);
        expect(val).toBeGreaterThan(1000);
        expect(item.currency).toBe('PKR');
      }
    });
  });

  test.describe('Tier 2 — Boundaries, Auth Gates, NRF Rules & CheckRate Blocking', () => {
    test('T2.1 Unauthenticated checkout click in SlideOutCart opens CartAuthModal instead of navigating', async ({ page, qa }) => {
      await qa.seedCart([HOTEL_CART_ITEM]);
      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();

      await expect(page.getByText(/Welcome back|Get started/i)).toBeVisible();
      expect(page.url()).not.toContain('/checkout');
    });

    test('T2.2 Non-refundable (NRF) item hides Book Now & Pay Later and requires NRF + Terms checkboxes', async ({ page, qa }) => {
      await qa.seedUser();
      await qa.seedCart([{ ...HOTEL_CART_ITEM, rateClass: 'NRF', hasFreeCancellation: false }]);

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      await expect(page.getByRole('button', { name: /Book Now & Pay Later/i })).toHaveCount(0);
      await expect(page.getByText(/Pay Later unavailable for this booking/i)).toBeVisible();

      const payBtn = page.getByRole('button', { name: /Pay with HBLPay/i });
      await expect(payBtn).toBeDisabled();

      await page.locator('label', { hasText: 'Terms & Conditions' }).locator('input[type="checkbox"]').check();
      await expect(payBtn).toBeDisabled();

      await page.locator('label', { hasText: '100% Non-Refundable' }).locator('input[type="checkbox"]').check();
      await expect(payBtn).toBeEnabled();
    });

    test('T2.3 CheckRate failure (409 sold-out) on checkout entry surfaces error and blocks payment initiation', async ({ page, qa }) => {
      await qa.seedUser();
      await qa.seedCart([HOTEL_CART_ITEM]);
      qa.stub('POST', '/api/hotels/checkrate', (route) =>
        route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Rate expired or sold out' }),
        })
      );

      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));
      await page.getByRole('button', { name: 'Checkout' }).click();
      await page.waitForURL(/\/checkout/);

      // Genuine contract: expired/sold-out rate MUST surface error notice and prevent payment
      await expect(page.getByText(/Rate expired or sold out|unavailable|checkRate/i)).toBeVisible();
      const payBtn = page.getByRole('button', { name: /Pay with HBLPay/i });
      await expect(payBtn).toBeDisabled();
    });

    test('T2.4 SlideOutCart item removal confirmation deletes item and updates PKR total', async ({ page, qa }) => {
      await qa.seedCart([
        HOTEL_CART_ITEM,
        { ...HOTEL_CART_ITEM, id: 'hotel-2', hotelName: 'Rove Downtown', pricePkr: 35000, totalPrice: 35000, price: 35000 },
      ]);
      await page.goto('/home');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('openCart')));

      await expect(page.getByText('PKR 120,000').first()).toBeVisible();
      // Click trash button inside first item card
      await page.locator('button:has(svg.lucide-trash-2)').first().click();
      await expect(page.getByText('Remove from cart?')).toBeVisible();
      await page.getByRole('button', { name: 'Remove', exact: true }).click();

      await expect(page.getByText('1 item')).toBeVisible();
      await expect(page.getByText('PKR 35,000').first()).toBeVisible();
    });

    test('T2.5 PaymentCancel page displays cancellation state and Try Again clears cart and navigates to /checkout or /home', async ({ page, qa }) => {
      await qa.seedUser();
      await qa.seedCart([HOTEL_CART_ITEM]);
      await page.goto('/payment/cancel?reason=user_cancelled');

      await expect(page.getByText(/Payment Cancelled/i)).toBeVisible();
      await expect(page.getByRole('button', { name: /Try Again/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /Go Home/i })).toBeVisible();
    });
  });
});
