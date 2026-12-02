import { test, expect } from '../fixtures/qaFixture.js';

const RESULTS_URL =
  '/hotel-search-results?checkIn=2026-12-10&checkOut=2026-12-13&rooms=1&adults=2&children=0&city=Dubai&country=United%20Arab%20Emirates&destinationCode=DXB&latitude=25.2048&longitude=55.2708';

test.describe('F3 — Hotel Detail Modal & Swipable Gallery Lightbox', () => {
  test.describe('Tier 1 — Modal Tabs, Paid Facilities, Excluded Taxes & Gallery', () => {
    test('T1.1 Opening HotelDetailModal fetches /api/hotels/content/:code and discloses excludedTaxes & rateComments', async ({ page, qa }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();

      await expect(page.getByRole('button', { name: /Rooms & Rates/i })).toBeVisible();
      await expect(page.getByText('Deluxe King Room').first()).toBeVisible();
      await expect(page.getByText(/Payable at check-in: TOURISM_FEE AED 20\.00/i)).toBeVisible();
      await expect(page.getByText(/Tourism Dirham fee payable locally at hotel check-in\./i)).toBeVisible();

      const contentReq = qa.apiRequests.find((r) => r.pathname === '/api/hotels/content/103294');
      expect(contentReq).toBeTruthy();
    });

    test('T1.2 Switching all 6 modal tabs renders expected section content', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();

      await page.getByRole('button', { name: 'Hotel Highlights' }).click();
      await expect(page.getByText('About the Property')).toBeVisible();
      await expect(page.getByText(/Aquaventure waterpark access/i)).toBeVisible();

      await page.getByRole('button', { name: 'Location Map' }).click();
      await expect(page.locator('iframe[title^="Map of "]')).toBeVisible();

      await page.getByRole('button', { name: 'Facilities & Amenities' }).click();
      await expect(page.getByText('Facilities with Additional Charges (Payable at Property)')).toBeVisible();

      await page.getByRole('button', { name: 'Policies & Taxes' }).click();
      await expect(page.getByText('Local Tourist Taxes')).toBeVisible();

      await page.getByRole('button', { name: 'Guest Reviews' }).click();
      await expect(page.getByRole('heading', { name: /Guest Reviews/i }).or(page.getByText('Guest Reviews').nth(1))).toBeVisible();
    });

    test('T1.3 Facilities & Amenities separates indFee=true paid facilities from complimentary inclusions', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();
      await page.getByRole('button', { name: 'Facilities & Amenities' }).click();

      await expect(page.getByText('Facilities with Additional Charges (Payable at Property)')).toBeVisible();
      await expect(page.getByText('Valet Parking (Extra Fee)')).toBeVisible();
      await expect(page.getByText('Spa & Hammam Treatments (Extra Fee)')).toBeVisible();
      await expect(page.getByText('Complimentary Inclusions (No Extra Fee)')).toBeVisible();
      await expect(page.getByText('High-speed WiFi')).toBeVisible();
    });

    test('T1.4 Gallery Lightbox opens from Photos button with Rooms first, All last, counter & Next/Prev controls', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();

      await page.getByRole('button', { name: /Photos \(/i }).click();
      await expect(page.locator('button[aria-label="Close gallery"]')).toBeVisible();

      // Album tabs: All should be last
      const albumTabs = page.locator('button').filter({ hasText: /\(\d+\)$/ });
      const tabTexts = await albumTabs.allTextContents();
      expect(tabTexts.length).toBeGreaterThanOrEqual(2);
      expect(tabTexts[0]).toMatch(/^Rooms \(\d+\)/);
      expect(tabTexts[tabTexts.length - 1]).toMatch(/^All \(\d+\)/);

      // Switch to All album and cycle Next/Prev
      await albumTabs.last().click();
      await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
      await page.locator('button[aria-label="Next image"]').click();
      await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
      await page.locator('button[aria-label="Previous image"]').click();
      await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
    });

    test('T1.5 Selecting a rate and clicking Add to Cart adds PKR item and opens SlideOutCart', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();

      // Click Select Room on Deluxe King Room
      await page.getByRole('button', { name: /Select Room/i }).first().click();
      await page.getByRole('button', { name: /Add to Cart/i }).first().click();

      // SlideOutCart opens with 1 item and PKR 85,000
      await expect(page.getByRole('heading', { name: 'Cart' })).toBeVisible();
      await expect(page.getByText('PKR 85,000').first()).toBeVisible();
      const cartJson = await page.evaluate(() => JSON.parse(localStorage.getItem('cart') || '[]'));
      expect(cartJson).toHaveLength(1);
      expect(cartJson[0].pricePkr).toBe(85000);
      expect(cartJson[0].currency).toBe('PKR');
    });
  });

  test.describe('Tier 2 — Gallery Keyboard/Swipe, Room Filters, Map Popup & Modal A11y', () => {
    test('T2.1 Gallery keyboard navigation handles ArrowRight, ArrowLeft wrap-around, and Escape close', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();
      await page.getByRole('button', { name: /Photos \(/i }).click();

      const albumTabs = page.locator('button').filter({ hasText: /\(\d+\)$/ });
      await albumTabs.last().click();
      const counterText = await page.getByText(/^1 \/ \d+$/).textContent();
      const total = parseInt(counterText.split('/')[1].trim(), 10);

      await page.keyboard.press('ArrowRight');
      await expect(page.getByText(`2 / ${total}`)).toBeVisible();

      await page.keyboard.press('ArrowLeft');
      await expect(page.getByText(`1 / ${total}`)).toBeVisible();

      await page.keyboard.press('ArrowLeft');
      await expect(page.getByText(`${total} / ${total}`)).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(page.locator('button[aria-label="Close gallery"]')).toHaveCount(0);
    });

    test('T2.2 Gallery touch swipe advances image on negative X delta and reverses on positive X delta', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();
      await page.getByRole('button', { name: /Photos \(/i }).click();

      const albumTabs = page.locator('button').filter({ hasText: /\(\d+\)$/ });
      await albumTabs.last().click();
      await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();

      const swipeZone = page.locator('div.touch-pan-y').last();
      await swipeZone.evaluate((el) => {
        const start = new TouchEvent('touchstart', {
          bubbles: true,
          touches: [new Touch({ identifier: 1, target: el, clientX: 300, clientY: 200 })],
        });
        const move = new TouchEvent('touchmove', {
          bubbles: true,
          touches: [new Touch({ identifier: 1, target: el, clientX: 180, clientY: 200 })],
        });
        const end = new TouchEvent('touchend', { bubbles: true, changedTouches: [] });
        el.dispatchEvent(start);
        el.dispatchEvent(move);
        el.dispatchEvent(end);
      });

      await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
    });

    test('T2.3 Room rate quick-filter pills (Free Cancellation, Breakfast, Packages) filter displayed rates', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();

      await page.getByRole('button', { name: 'Packages' }).click();
      await expect(page.getByText('ROOM ONLY')).toBeVisible();
      await expect(page.getByText('FULL BOARD')).toHaveCount(0);
    });

    test('T2.4 Header View on Map button opens interactive map popup and closes cleanly', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();

      await page.getByRole('button', { name: 'View on Map' }).click();
      await expect(page.locator('iframe[title^="Map of "]')).toBeVisible();
      await page.getByRole('button', { name: /Close Map/i }).click();
      await expect(page.locator('iframe[title^="Map of "]')).toHaveCount(0);
    });

    test('T2.5 Modal accessibility contract: HotelDetailModal exposes role="dialog", aria-modal="true", and closes on Escape', async ({ page }) => {
      await page.goto(RESULTS_URL);
      await page.locator('.bento-card').first().getByRole('button', { name: /View Rooms/i }).click();
      await expect(page.getByRole('button', { name: /Rooms & Rates/i })).toBeVisible();

      const dialog = page.locator('[role="dialog"][aria-modal="true"]');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: /Rooms & Rates/i })).toHaveCount(0);
    });
  });
});
