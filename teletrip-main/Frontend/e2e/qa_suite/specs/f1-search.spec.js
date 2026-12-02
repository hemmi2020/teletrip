import { test, expect } from '../fixtures/qaFixture.js';
import { makeHotelSearchPayload } from '../fixtures/mockData.js';

const SEARCH_URL_BASE =
  '/hotel-search-results?checkIn=2026-12-10&checkOut=2026-12-13&rooms=1&adults=2&children=0&city=Dubai&country=United%20Arab%20Emirates&destinationCode=DXB&latitude=25.2048&longitude=55.2708';

test.describe('F1 — Hotel Search, Autocomplete & HBX Error Handling', () => {
  test.describe('Tier 1 — Core Search & Autocomplete Flows', () => {
    test('T1.1 Autocomplete in HeroSection renders Destinations & Cities and Hotels & Properties from API', async ({ page, qa }) => {
      await page.goto('/home');
      const input = page.locator('input[placeholder="Where are you going? e.g. Dubai, Atlantis..."]');
      await input.click();
      await input.fill('Dub');

      await expect(page.getByText('Destinations & Cities')).toBeVisible();
      await expect(page.getByText('Hotels & Properties')).toBeVisible();
      await expect(page.getByText('Dubai', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();

      const locReqs = qa.apiRequests.filter((r) => r.pathname === '/api/locations/search');
      const hotelNameReqs = qa.apiRequests.filter((r) => r.pathname === '/api/hotels/search-by-name');
      expect(locReqs.length).toBeGreaterThan(0);
      expect(hotelNameReqs.length).toBeGreaterThan(0);
      expect(qa.blockedRequests).toHaveLength(0);
    });

    test('T1.2 City selection and search submission navigates to /hotel-search-results and posts destination search', async ({ page, qa }) => {
      await page.goto('/home');
      const input = page.locator('input[placeholder="Where are you going? e.g. Dubai, Atlantis..."]');
      await input.click();
      await input.fill('Dub');

      await page.locator('text=Dubai, United Arab Emirates').first().or(page.getByText('City', { exact: true }).first()).click();
      await page.locator('button[type="submit"][aria-label="Search"]').click();

      await page.waitForURL(/\/hotel-search-results/);
      expect(page.url()).toContain('city=Dubai');

      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();
      const searchPost = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/hotels/search');
      expect(searchPost).toBeTruthy();
      const body = JSON.parse(searchPost.postData);
      expect(body.stay.checkIn).toBeTruthy();
      expect(body.stay.checkOut).toBeTruthy();
      expect(body.occupancies[0].adults).toBe(2);
    });

    test('T1.3 Specific hotel selection triggers POST /api/hotels/search-by-hotels with numeric hotelCode', async ({ page, qa }) => {
      await page.goto('/home');
      const input = page.locator('input[placeholder="Where are you going? e.g. Dubai, Atlantis..."]');
      await input.click();
      await input.fill('Atlantis');

      await page.getByText('Atlantis The Palm', { exact: true }).first().click();
      await page.locator('button[type="submit"][aria-label="Search"]').click();

      await page.waitForURL(/\/hotel-search-results/);
      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();

      const byHotelPost = qa.apiRequests.find(
        (r) => r.method === 'POST' && r.pathname === '/api/hotels/search-by-hotels'
      );
      expect(byHotelPost).toBeTruthy();
      const body = JSON.parse(byHotelPost.postData);
      expect(body.hotels).toEqual([103294]);
    });

    test('T1.4 Multi-room & child ages configuration serializes roomConfigs into occupancies paxes', async ({ page, qa }) => {
      await page.goto('/home');
      await page.getByText('Guests & Rooms').click();
      const portal = page.locator('[data-traveller-portal]');
      await expect(portal).toBeVisible();

      // Room 1: increment children to 1 and pick age 7
      const room1ChildrenPlus = portal.locator('button').filter({ has: page.locator('svg') }).nth(3);
      await room1ChildrenPlus.click();
      const ageSelect = portal.locator('select').first();
      await ageSelect.selectOption('7');

      // Add Room 2
      await portal.getByRole('button', { name: /Add another room/i }).click();
      await expect(portal.getByText('Room 2')).toBeVisible();
      await portal.getByRole('button', { name: 'Apply Guests' }).click();

      const input = page.locator('input[placeholder="Where are you going? e.g. Dubai, Atlantis..."]');
      await input.click();
      await input.fill('Dubai');
      await page.getByText('City', { exact: true }).first().click();
      await page.locator('button[type="submit"][aria-label="Search"]').click();

      await page.waitForURL(/\/hotel-search-results/);
      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();

      const searchPost = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/hotels/search');
      expect(searchPost).toBeTruthy();
      const body = JSON.parse(searchPost.postData);
      expect(body.occupancies).toHaveLength(2);
      expect(body.occupancies[0]).toMatchObject({
        rooms: 1,
        adults: 2,
        children: 1,
        paxes: [{ type: 'CH', age: 7 }],
      });
      expect(body.occupancies[1]).toMatchObject({ rooms: 1, adults: 2, children: 0 });
    });

    test('T1.5 Modify Search form on /hotel-search-results updates search params and re-queries', async ({ page, qa }) => {
      await page.goto(SEARCH_URL_BASE);
      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();

      await page.getByRole('button', { name: 'Modify Search' }).click();
      const modInput = page.locator('input[placeholder="Where are you going? e.g. Dubai, Atlantis..."]');
      await expect(modInput).toBeVisible();
      await modInput.fill('London');
      await page.getByText('London', { exact: true }).first().click();
      await page.locator('button[type="submit"][aria-label="Search"]').first().click();

      await page.waitForURL(/city=London/);
      const londonReq = qa.apiRequests.filter((r) => r.method === 'POST' && r.pathname === '/api/hotels/search');
      expect(londonReq.length).toBeGreaterThanOrEqual(2);
    });

    test('T1.6 HeaderSearchModal opens when scrolled on /home and submits search', async ({ page }) => {
      await page.goto('/home');
      // Scroll down so Hero search collapses into Header search icon
      await page.evaluate(() => window.scrollTo(0, 700));
      const headerSearchBtn = page.locator('header button[aria-label="Search"]').first();
      await expect(headerSearchBtn).toBeVisible();
      await headerSearchBtn.click();

      const modalInput = page.locator('input[placeholder="Where are you going?"]');
      await expect(modalInput).toBeVisible();
      await modalInput.fill('Dubai');
      await page.locator('button[type="submit"][aria-label="Search"], button:has-text("Search")').last().click();

      await page.waitForURL(/\/hotel-search-results/);
    });
  });

  test.describe('Tier 2 — Boundary & HBX Error Handling Paths', () => {
    test('T2.1 Less than 2 characters in autocomplete shows validation prompt without firing location API', async ({ page, qa }) => {
      await page.goto('/home');
      const input = page.locator('input[placeholder="Where are you going? e.g. Dubai, Atlantis..."]');
      await input.click();
      await input.fill('D');

      await expect(page.getByText('Please type at least 2 characters to search destinations or hotels.')).toBeVisible();
      const locReqs = qa.apiRequests.filter((r) => r.pathname === '/api/locations/search');
      expect(locReqs).toHaveLength(0);
    });

    test('T2.2 Specific hotel sold-out (404/empty) triggers destination fallback and displays Property Unavailable banner', async ({ page, qa }) => {
      qa.stub('POST', '/api/hotels/search-by-hotels', (route) =>
        route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'No hotel availability for dates' }),
        })
      );

      await page.goto(`${SEARCH_URL_BASE}&hotelCode=103294&hotelName=Atlantis%20The%20Palm`);
      await expect(page.getByText('Property Unavailable')).toBeVisible();
      await expect(page.getByText(/is sold out for your selected dates/i)).toBeVisible();
      // Fallback destination search still renders available properties
      await expect(page.getByText('Rove Downtown Dubai').first()).toBeVisible();
    });

    test('T2.3 Total destination sold-out shows No Live Availability empty state with date-shift buttons', async ({ page, qa }) => {
      qa.stub('POST', '/api/hotels/search', makeHotelSearchPayload({ hotels: [] }));

      await page.goto(SEARCH_URL_BASE);
      await expect(page.getByText('No Live Availability')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Shift +1 Day Later' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Next Weekend (Fri–Sun)' })).toBeVisible();

      await page.getByRole('button', { name: 'Shift +1 Day Later' }).click();
      await page.waitForURL(/checkIn=2026-12-11/);
    });

    test('T2.4 HBX upstream 429 rate-limit and 500 errors render graceful error screen without crash', async ({ page, qa }) => {
      const pageErrors = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      qa.stub('POST', '/api/hotels/search', (route) =>
        route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Too many requests to HBX APITUDE' }),
        })
      );

      await page.goto(SEARCH_URL_BASE);
      await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
      await expect(page.getByText(/Hotel search failed: 429/i)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Try Again' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Back to Search' })).toBeVisible();
      expect(pageErrors).toHaveLength(0);
    });

    test('T2.5 Network timeout / abort on /api/hotels/search renders recoverable error screen', async ({ page, qa }) => {
      qa.stub('POST', '/api/hotels/search', (route) => route.abort('timedout'));

      await page.goto(SEARCH_URL_BASE);
      await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Back to Search' })).toBeVisible();
    });

    test('T2.6 Geocode fallback resolves coordinates via /api/geocode when destinationCode & lat/lon are omitted', async ({ page, qa }) => {
      await page.goto('/hotel-search-results?checkIn=2026-12-10&checkOut=2026-12-13&rooms=1&adults=2&children=0&city=Dubai&country=AE');
      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();

      const geoReq = qa.apiRequests.find((r) => r.pathname === '/api/geocode');
      expect(geoReq).toBeTruthy();
      const searchReq = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/hotels/search');
      expect(searchReq).toBeTruthy();
      const body = JSON.parse(searchReq.postData);
      expect(body.geolocation).toMatchObject({ latitude: 25.2048, longitude: 55.2708 });
      // Ensure external Nominatim was never reached
      expect(qa.blockedRequests.filter((u) => u.includes('nominatim'))).toHaveLength(0);
    });
  });
});
