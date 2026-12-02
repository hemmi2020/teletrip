import fs from 'fs';
import path from 'path';
import { test, expect } from '../fixtures/qaFixture.js';
import { buildIsolatedDist, startEphemeralPreviewServer } from '../utils/isolatedBuild.js';
import { makeActivitiesSearchPayload, makeActivityDetailPayload, REGULAR_USER } from '../fixtures/mockData.js';

let builtDist = null;
let previewServer = null;

test.describe('F9 — Frontend Security Probes (Preview Gate, XSS Sinks & Dist Secret Scan)', () => {
  test.beforeAll(async () => {
    test.setTimeout(300_000);
    builtDist = await buildIsolatedDist();
    previewServer = await startEphemeralPreviewServer(builtDist.outDir);
  });

  test.afterAll(async () => {
    if (previewServer) {
      await previewServer.close();
      previewServer = null;
    }
    if (builtDist) {
      builtDist.cleanup();
      builtDist = null;
    }
  });

  test.describe('Tier 1 — Preview Gate Security & XSS Sanitization', () => {
    test('T1.1 Production Preview Gate locks site when /api/site-access/status is locked and has NO 1-click bypass button', async ({ page, qa }) => {
      qa.stub('GET', '/api/site-access/status', { success: true, enabled: true, unlocked: false });

      await page.goto(`${previewServer.baseUrl}/home`);
      await expect(page.getByRole('heading', { name: 'Travel Smarter.' })).toBeVisible();
      await expect(page.locator('input[placeholder="Enter team passcode..."]')).toBeVisible();
      await expect(page.getByText(/Client & Stakeholder Instant Preview Access/i)).toHaveCount(0);
    });

    test('T1.2 Submitting hardcoded passcodes (telitrip2026 / teletrip2026) when server returns 401 keeps gate locked and mints NO preview_ token', async ({ page, qa }) => {
      qa.stub('GET', '/api/site-access/status', { success: true, enabled: true, unlocked: false });
      qa.stub('POST', '/api/site-access/verify', (route) =>
        route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Incorrect passcode. Please check and try again.' }),
        })
      );

      await page.goto(`${previewServer.baseUrl}/home`);
      await page.locator('input[placeholder="Enter team passcode..."]').fill('telitrip2026');
      await page.getByRole('button', { name: 'Enter Live Preview' }).click();

      await expect(page.getByText(/Incorrect passcode/i)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Travel Smarter.' })).toBeVisible();
      const token = await page.evaluate(() => localStorage.getItem('telitrip_site_access_token'));
      expect(token).toBeNull();
    });

    test('T1.3 Forged unsigned preview_ token in localStorage is rejected without server unlocked=true', async ({ page, qa }) => {
      const forged = 'preview_' + Buffer.from(JSON.stringify({ v: 1, p: 'telitrip2026', exp: Date.now() + 86400000 })).toString('base64');
      await page.addInitScript((tok) => {
        localStorage.setItem('telitrip_site_access_token', tok);
      }, forged);

      qa.stub('GET', '/api/site-access/status', { success: true, enabled: true, unlocked: false });

      await page.goto(`${previewServer.baseUrl}/home`);
      await expect(page.getByRole('heading', { name: 'Travel Smarter.' })).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('telitrip_site_access_token'))).toBeNull();
    });

    test('T1.4 Valid server gate token unlocks production app and propagates x-site-access-token across fetch & axios clients', async ({ page, qa }) => {
      let verified = false;
      qa.stub('GET', '/api/site-access/status', () => ({
        success: true,
        enabled: true,
        unlocked: verified,
      }));
      qa.stub('POST', '/api/site-access/verify', () => {
        verified = true;
        return { success: true, token: 'signed_srv_tok_999', expiresIn: 3600 };
      });

      await page.goto(`${previewServer.baseUrl}/home`);
      await page.locator('input[placeholder="Enter team passcode..."]').fill('real-secret-pass');
      await page.getByRole('button', { name: 'Enter Live Preview' }).click();

      await expect(page.locator('input[placeholder="Where are you going? e.g. Dubai, Atlantis..."]')).toBeVisible();
      const stored = await page.evaluate(() => localStorage.getItem('telitrip_site_access_token'));
      expect(stored).toBe('signed_srv_tok_999');

      // Trigger hotel search to verify x-site-access-token is attached to API requests
      await page.goto(`${previewServer.baseUrl}/hotel-search-results?checkIn=2026-12-10&checkOut=2026-12-13&rooms=1&adults=2&children=0&city=Dubai&destinationCode=DXB&latitude=25.2&longitude=55.27`);
      await expect(page.getByText('Atlantis The Palm').first()).toBeVisible();
      const searchReq = qa.apiRequests.find((r) => r.pathname === '/api/hotels/search');
      expect(searchReq.headers['x-site-access-token']).toBe('signed_srv_tok_999');
    });

    test('T1.5 Activity summary/description XSS payload (<img onerror>) is sanitized in ActivitySearchResults & ActivityDetails', async ({ page, qa }) => {
      const xssPayload = '<p>Safe text</p><img src=x onerror="window.__xssAct=true"><script>window.__xssActScript=true</script>';
      qa.stub('POST', '/api/activities/search', makeActivitiesSearchPayload({
        activities: [
          {
            ...makeActivitiesSearchPayload().data.activities[0],
            summary: xssPayload,
            description: xssPayload,
          },
        ],
      }));
      qa.stub('GET', '/api/activities/detail/ACT-SAFARI', makeActivityDetailPayload('ACT-SAFARI', {
        summary: xssPayload,
        description: xssPayload,
      }));

      await page.goto('/activity-search-results?destination=Dubai&country=AE&from=2026-12-10&to=2026-12-12&adults=2&children=0');
      await page.getByRole('button', { name: /View Options/i }).first().click();
      await expect(page.getByText('Safe text').first()).toBeVisible();

      const xssFired = await page.evaluate(() => Boolean(window.__xssAct || window.__xssActScript));
      expect(xssFired).toBe(false);
      const onerrorImgs = await page.locator('img[onerror]').count();
      expect(onerrorImgs).toBe(0);

      // Also check dedicated /activity/:code page
      await page.goto('/activity/ACT-SAFARI?from=2026-12-10&to=2026-12-12');
      await expect(page.getByText('Safe text').first()).toBeVisible();
      const detailXssFired = await page.evaluate(() => Boolean(window.__xssAct || window.__xssActScript));
      expect(detailXssFired).toBe(false);
      expect(await page.locator('img[onerror]').count()).toBe(0);
    });

    test('T1.6 BookingVoucher print HTML escapes confirmationNumber against </title><img onerror> injection', async ({ page, qa }) => {
      await qa.seedUser(REGULAR_USER);
      qa.stub('GET', '/api/user/dashboard', { success: true, data: { stats: {} } });
      qa.stub('GET', '/api/user/bookings', {
        success: true,
        data: {
          docs: [
            {
              _id: 'bk_xss_1',
              bookingReference: 'TT-SAFE-1',
              status: 'confirmed',
              paymentStatus: 'completed',
              totalAmount: 45000,
              createdAt: '2026-11-20T10:00:00Z',
              hotelBooking: {
                hotelName: 'Test Hotel',
                confirmationNumber: '</title><img src=x onerror="window.__xssVoucher=true">',
                checkIn: '2026-12-10',
                checkOut: '2026-12-13',
              },
            },
          ],
          totalDocs: 1,
          totalPages: 1,
        },
      });

      // Capture HTML written to printWindow.document.write without relying on popup race
      await page.addInitScript(() => {
        window.__capturedPrintHtml = '';
        window.open = () => ({
          document: {
            write: (html) => { window.__capturedPrintHtml += html; },
            close: () => {},
          },
          focus: () => {},
          print: () => {},
        });
      });

      await page.goto('/bookings');
      await expect(page.getByRole('button', { name: 'Voucher' }).first()).toBeVisible();
      await page.getByRole('button', { name: 'Voucher' }).first().click();
      await expect(page.getByRole('heading', { name: 'Booking Voucher' })).toBeVisible();
      await page.getByRole('button', { name: /Print \/ Save PDF/i }).click();

      const printedHtml = await page.evaluate(() => window.__capturedPrintHtml);
      expect(printedHtml.length).toBeGreaterThan(50);
      // Unescaped </title><img src=x onerror=...> MUST NOT appear in written HTML
      expect(printedHtml).not.toContain('</title><img src=x onerror=');
    });
  });

  test.describe('Tier 2 — Dist Bundle Secret Scan & Gate Edge Cases', () => {
    test('T2.1 Built assets/*.js contain zero hardcoded passcodes, private keys, or live HBX mTLS endpoints', async () => {
      const assetsDir = path.join(builtDist.outDir, 'assets');
      const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
      expect(jsFiles.length).toBeGreaterThan(0);

      for (const file of jsFiles) {
        const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
        expect(content).not.toMatch(/telitrip2026|teletrip2026/i);
        expect(content).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/);
        expect(content).not.toMatch(/sk_live_[A-Za-z0-9]+/);
        expect(content).not.toContain('api-mtls.hotelbeds.com');
      }
    });

    test('T2.2 Built assets/*.js with sandbox overrides contain zero live Render backend URL leaks', async () => {
      const assetsDir = path.join(builtDist.outDir, 'assets');
      const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
      for (const file of jsFiles) {
        const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
        expect(content).not.toContain('telitrip-backend.onrender.com');
      }
    });

    test('T2.3 Invalid ?preview=bad_code query parameter keeps production gate locked with error alert', async ({ page, qa }) => {
      qa.stub('GET', '/api/site-access/status', { success: true, enabled: true, unlocked: false });
      qa.stub('POST', '/api/site-access/verify', (route) =>
        route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Invalid URL preview passcode' }),
        })
      );

      await page.goto(`${previewServer.baseUrl}/home?preview=bad_code`);
      await expect(page.getByRole('heading', { name: 'Travel Smarter.' })).toBeVisible();
      await expect(page.getByText(/Invalid URL preview passcode/i)).toBeVisible();
    });

    test('T2.4 StaffPreviewBadge Lock Site action clears token and re-displays ComingSoonGate', async ({ page, qa }) => {
      qa.stub('GET', '/api/site-access/status', { success: true, enabled: true, unlocked: true });
      await page.addInitScript(() => {
        localStorage.setItem('telitrip_site_access_token', 'valid_tok_lock_test');
      });

      await page.goto(`${previewServer.baseUrl}/home`);
      const badge = page.locator('button[title="TeleTrip Private Preview Mode"]');
      await expect(badge).toBeVisible();
      await badge.click();
      await page.getByRole('button', { name: 'Lock Site' }).click();

      await expect(page.getByRole('heading', { name: 'Travel Smarter.' })).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('telitrip_site_access_token'))).toBeNull();
    });

    test('T2.5 /admin/dashboard rejects forged non-admin role in localStorage and clears adminToken', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('adminToken', 'forged_user_jwt');
        localStorage.setItem('adminData', JSON.stringify({ _id: 'u1', role: 'user', email: 'u@test.com' }));
      });

      await page.goto('/admin/dashboard');
      await page.waitForURL(/\/admin\/login/);
      expect(await page.evaluate(() => localStorage.getItem('adminToken'))).toBeNull();
    });
  });
});
