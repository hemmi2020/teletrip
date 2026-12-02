import { test as base, expect } from '@playwright/test';
import {
  DEFAULT_CURRENCY_RATES,
  makeHotelSearchPayload,
  makeHotelContentPayload,
  makeTransfersSearchPayload,
  makeActivitiesSearchPayload,
  makeActivityDetailPayload,
  REGULAR_USER,
} from './mockData.js';

// Valid 1x1 transparent PNG buffer for local image stubbing (never hits live internet)
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

const STRICT_ABORT_HOSTS = [
  'onrender.com',
  'hotelbeds.com',
  'hbl.com',
  'opencagedata.com',
  'nominatim.openstreetmap.org',
  'api.content.tripadvisor.com',
  'maps.google.com',
  'accounts.google.com',
  'apis.google.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

const LOCAL_IMAGE_STUB_HOSTS = [
  'images.unsplash.com',
  'images.pexels.com',
  'cdn-icons-png.flaticon.com',
];

function isHostMatch(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export const test = base.extend({
  qa: [
    async ({ context, page }, use) => {
    const blockedRequests = [];
    const apiRequests = [];
    const customHandlers = [];

    await context.route('**/*', async (route) => {
      const request = route.request();
      const rawUrl = request.url();

      if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.startsWith('about:')) {
        return route.continue();
      }

      let parsed;
      try {
        parsed = new URL(rawUrl);
      } catch {
        blockedRequests.push(rawUrl);
        return route.abort('blockedbyclient');
      }

      const hostname = parsed.hostname.toLowerCase();
      const isLoopback = hostname === '127.0.0.1' || hostname === 'localhost';

      // Strict external-host firewall
      if (!isLoopback) {
        if (STRICT_ABORT_HOSTS.some((d) => isHostMatch(hostname, d))) {
          blockedRequests.push(rawUrl);
          return route.abort('blockedbyclient');
        }
        if (LOCAL_IMAGE_STUB_HOSTS.some((d) => isHostMatch(hostname, d))) {
          return route.fulfill({
            status: 200,
            contentType: 'image/png',
            body: PNG_1X1,
          });
        }
        // Abort any other external internet host
        blockedRequests.push(rawUrl);
        return route.abort('blockedbyclient');
      }

      const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
      const pathname = parsed.pathname;
      const isApiTarget =
        port === '3000' ||
        port === '5000' ||
        pathname.startsWith('/api/') ||
        pathname === '/api' ||
        pathname.startsWith('/users/');

      // Allow Vite dev server (5174) and ephemeral preview servers (127.0.0.1:<ephemeral>)
      if (!isApiTarget) {
        return route.continue();
      }

      // Record API traffic for assertions
      apiRequests.push({
        method: request.method(),
        url: rawUrl,
        pathname,
        search: parsed.search,
        headers: request.headers(),
        postData: request.postData(),
      });

      // Custom per-test handlers registered via qa.stub(...)
      for (let i = customHandlers.length - 1; i >= 0; i--) {
        const h = customHandlers[i];
        if (h.matches(request.method(), pathname, parsed)) {
          return h.handle(route, request, parsed);
        }
      }

      // Default sandbox API stubs
      const json = (data, status = 200) =>
        route.fulfill({
          status,
          contentType: 'application/json',
          body: JSON.stringify(data),
        });

      if (pathname === '/api/currency/rate') return json(DEFAULT_CURRENCY_RATES);
      if (pathname === '/api/currency/convert') {
        let body = {};
        try { body = JSON.parse(request.postData() || '{}'); } catch {}
        const amt = parseFloat(body.amount || 0);
        const cur = (body.currency || 'AED').toUpperCase();
        const rate = DEFAULT_CURRENCY_RATES.data.rates[cur] || 75.39;
        return json({
          success: true,
          data: {
            totalPKR: Math.round(amt * rate * 1.01),
            originalCurrency: cur,
            retailAmount: amt,
            exchangeRate: rate,
          },
        });
      }
      if (pathname === '/api/destinations') return json({ success: true, data: [] });
      if (pathname === '/api/site-access/status') return json({ success: true, enabled: true, unlocked: true });
      if (pathname === '/api/locations/search') {
        return json({
          success: true,
          data: [
            {
              type: 'city',
              name: 'Dubai',
              city: 'Dubai',
              country: 'United Arab Emirates',
              countryCode: 'AE',
              destinationCode: 'DXB',
              displayName: 'Dubai, United Arab Emirates',
            },
            {
              type: 'city',
              name: 'London',
              city: 'London',
              country: 'United Kingdom',
              countryCode: 'GB',
              destinationCode: 'LON',
              displayName: 'London, United Kingdom',
            },
          ],
        });
      }
      if (pathname === '/api/hotels/search-by-name') {
        return json({
          success: true,
          data: [
            {
              type: 'hotel',
              code: 103294,
              name: 'Atlantis The Palm',
              city: 'Dubai',
              destinationName: 'Dubai',
              destinationCode: 'DXB',
              countryCode: 'AE',
              categoryCode: '5EST',
              zoneName: 'Palm Jumeirah',
              displayName: 'Atlantis The Palm, Dubai',
            },
          ],
        });
      }
      if (pathname === '/api/locations/address') {
        return json({
          success: true,
          data: [
            { short: 'Palm Jumeirah', display: 'Palm Jumeirah, Dubai, AE', type: 'zone', lat: '25.1124', lon: '55.1390' },
          ],
        });
      }
      if (pathname === '/api/geocode') {
        return json({ success: true, data: [{ lat: '25.2048', lon: '55.2708' }] });
      }
      if (pathname === '/api/hotels/search' || pathname === '/api/hotels/search-auth' || pathname === '/api/hotels/search-by-hotels') {
        return json(makeHotelSearchPayload());
      }
      if (/^\/api\/hotels\/\d+\/reviews$/.test(pathname)) {
        return json({
          success: true,
          data: {
            locationId: 'loc-103294',
            rating: 4.7,
            numReviews: 320,
            rankingData: { ranking_string: '#3 of 400 hotels in Dubai' },
            reviews: [
              { id: 'rev-1', rating: 5, title: 'Outstanding stay', text: 'Amazing beach and service', user: { username: 'Amina' } },
            ],
          },
        });
      }
      if (/^\/api\/hotels\/content\/\d+$/.test(pathname)) {
        const code = pathname.split('/').pop();
        return json(makeHotelContentPayload(code));
      }
      if (pathname === '/api/hotels/checkrate') {
        return json({
          success: true,
          quoteId: 'quote_default_1',
          data: {
            hotel: {
              rooms: [
                {
                  rates: [
                    {
                      rateKey: 'RK_FRESH_DEFAULT',
                      pricePkr: 85000,
                      totalAmountPkr: 85000,
                      rateComments: 'Verified checkRate quote.',
                      excludedTaxes: [],
                    },
                  ],
                },
              ],
            },
          },
        });
      }
      if (pathname === '/api/locations/transfers') {
        return json({
          success: true,
          data: [
            { code: 'DXB', name: 'Dubai International Airport (DXB)', type: 'IATA', country: 'AE' },
            { code: '103294', name: 'Atlantis The Palm', type: 'ATLAS', country: 'AE' },
          ],
          grouped: [],
        });
      }
      if (pathname === '/api/transfers/search') return json(makeTransfersSearchPayload());
      if (pathname === '/api/activities/search') return json(makeActivitiesSearchPayload());
      if (pathname.startsWith('/api/activities/detail/')) {
        const code = pathname.split('/').pop();
        return json(makeActivityDetailPayload(code));
      }
      if (pathname === '/api/user/profile') return json({ success: true, data: REGULAR_USER });
      if (pathname === '/api/user/bookings') return json({ success: true, data: { bookings: [] } });

      return json({ success: true, data: {} });
    });

    const qaApi = {
      blockedRequests,
      apiRequests,
      stub(method, pathMatcher, handler) {
        customHandlers.push({
          matches(reqMethod, pathname) {
            if (method && method !== '*' && reqMethod.toUpperCase() !== method.toUpperCase()) return false;
            if (typeof pathMatcher === 'string') return pathname === pathMatcher;
            if (pathMatcher instanceof RegExp) return pathMatcher.test(pathname);
            if (typeof pathMatcher === 'function') return pathMatcher(pathname);
            return false;
          },
          handle(route, request, parsed) {
            if (typeof handler === 'function') {
              return handler(route, request, parsed);
            }
            return route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify(handler),
            });
          },
        });
      },
      async seedUser(user = REGULAR_USER, token = 'eyJhbGciOiJIUzI1NiJ9.user.sig') {
        await page.addInitScript(
          ({ u, t }) => {
            localStorage.setItem('token', t);
            localStorage.setItem('userData', JSON.stringify(u));
          },
          { u: user, t: token }
        );
      },
      async seedCart(items) {
        await page.addInitScript((cartItems) => {
          localStorage.setItem('cart', JSON.stringify(cartItems));
        }, items);
      },
    };

    await use(qaApi);
    },
    { auto: true },
  ],
});

export { expect };
