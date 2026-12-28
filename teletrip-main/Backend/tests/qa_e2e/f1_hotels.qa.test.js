const request = require('supertest');
const {
  app,
  models,
  nodeFetchMock,
  globalFetchMock,
  makeFetchResponse,
  createUserJwt,
  createAdminJwt,
  authedHeaders,
  resetSandboxState,
} = require('./_helpers/sandbox');

describe('F1 — Hotel Search, Autocomplete & HBX APITUDE Error Handling', () => {
  beforeEach(() => {
    resetSandboxState();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ==========================================================================
  // Tier 1: Functional & Partition Coverage (6 cases)
  // ==========================================================================
  describe('Tier 1 — Functional & Partition Coverage', () => {
    test('F1-T1-01: POST /api/hotels/search returns PKR-priced hotels enhanced with content images and amenities', async () => {
      nodeFetchMock.mockImplementation(async (url) => {
        if (String(url).includes('/hotel-api/1.0/hotels')) {
          return makeFetchResponse(200, {
            auditData: { processTime: '120' },
            hotels: {
              total: 1,
              checkIn: '2026-12-10',
              checkOut: '2026-12-12',
              hotels: [
                {
                  code: 10101,
                  name: 'QA Grand Dubai',
                  categoryCode: '5EST',
                  currency: 'AED',
                  destinationName: 'Dubai',
                  rooms: [
                    {
                      code: 'DBL.ST',
                      name: 'Standard Double',
                      rates: [
                        {
                          rateKey: 'RK_SEARCH_101',
                          net: '100.00',
                          sellingRate: '120.00',
                          rateClass: 'NOR',
                          boardCode: 'BB',
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          });
        }
        if (String(url).includes('/hotel-content-api/1.0/hotels')) {
          return makeFetchResponse(200, {
            hotels: [
              {
                code: 10101,
                images: [{ imageTypeCode: 'GEN', path: '01/010101_a.jpg' }],
                facilities: [{ facilityCode: 20 }, { facilityCode: 110 }],
                accommodationTypeCode: 'H',
              },
            ],
          });
        }
        return makeFetchResponse(404, {});
      });

      const res = await request(app)
        .post('/api/hotels/search')
        .set(authedHeaders())
        .send({
          stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
          occupancies: [{ rooms: 1, adults: 2, children: 0 }],
          destination: { code: 'DXB' },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const hotel = res.body.data.hotels.hotels[0];
      expect(hotel.thumbnail).toBe('https://photos.hotelbeds.com/giata/bigger/01/010101_a.jpg');
      expect(hotel.amenities).toEqual(expect.arrayContaining(['WIFI', 'POOL']));
      expect(hotel.currency).toBe('PKR');
      expect(hotel.displayCurrency).toBe('PKR');
      expect(hotel.minRatePkr).toBeGreaterThan(0);

      const hbxCall = nodeFetchMock.mock.calls.find(([u]) => String(u).includes('/hotel-api/1.0/hotels'));
      const sentBody = JSON.parse(hbxCall[1].body);
      expect(sentBody.sourceMarket).toBe('PK');
      expect(sentBody.source.channel).toBe('B2C');
    });

    test('F1-T1-02: POST /api/hotels/search-auth requires auth (401) and sanitizes invalid/NaN geolocation falling back to DXB', async () => {
      const unauthRes = await request(app)
        .post('/api/hotels/search-auth')
        .set(authedHeaders())
        .send({
          stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
          occupancies: [{ rooms: 1, adults: 2, children: 0 }],
        });
      expect(unauthRes.status).toBe(401);

      nodeFetchMock.mockImplementation(async (url) => {
        if (String(url).includes('/hotel-api/1.0/hotels')) {
          return makeFetchResponse(200, {
            hotels: { total: 0, hotels: [] },
          });
        }
        return makeFetchResponse(200, { hotels: [] });
      });

      const { token } = createUserJwt();
      const res = await request(app)
        .post('/api/hotels/search-auth')
        .set(authedHeaders({ token }))
        .send({
          stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
          occupancies: [{ rooms: 1, adults: 2, children: 0 }],
          geolocation: { latitude: 'invalid', longitude: null },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const sentBody = JSON.parse(nodeFetchMock.mock.calls[0][1].body);
      expect(sentBody.geolocation).toBeUndefined();
      expect(sentBody.destination).toEqual({ code: 'DXB' });
    });

    test('F1-T1-03: POST /api/hotels/search-by-hotels validates empty & >2000 batches and maps valid codes', async () => {
      const emptyRes = await request(app)
        .post('/api/hotels/search-by-hotels')
        .set(authedHeaders())
        .send({ stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' }, occupancies: [{ rooms: 1, adults: 2 }], hotels: [] });
      expect(emptyRes.status).toBe(400);

      const tooMany = Array.from({ length: 2001 }, (_, i) => i + 1);
      const overflowRes = await request(app)
        .post('/api/hotels/search-by-hotels')
        .set(authedHeaders())
        .send({ stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' }, occupancies: [{ rooms: 1, adults: 2 }], hotels: tooMany });
      expect(overflowRes.status).toBe(400);
      expect(overflowRes.body.error).toMatch(/2000/);
      expect(nodeFetchMock).not.toHaveBeenCalled();

      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(200, { hotels: { total: 0, hotels: [] } })
      );
      const validRes = await request(app)
        .post('/api/hotels/search-by-hotels')
        .set(authedHeaders())
        .send({
          stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
          occupancies: [{ rooms: 1, adults: 2 }],
          hotels: ['101', '102'],
        });
      expect(validRes.status).toBe(200);
      const sentBody = JSON.parse(nodeFetchMock.mock.calls[0][1].body);
      expect(sentBody.hotels).toEqual({ hotel: [101, 102] });
    });

    test('F1-T1-04: GET /api/hotels/search-by-name enforces min length 2 and filters escaped regex + destinationCode', async () => {
      const shortRes = await request(app)
        .get('/api/hotels/search-by-name?q=a')
        .set(authedHeaders());
      expect(shortRes.status).toBe(200);
      expect(shortRes.body.data).toEqual([]);
      expect(models.HotelIndex.find).not.toHaveBeenCalled();

      await models.HotelIndex.create({
        code: 555,
        name: 'Dubai Marina Suites',
        destinationCode: 'DXB',
        destinationName: 'Dubai',
        zoneName: 'Dubai Marina',
        countryCode: 'AE',
        categoryCode: '4EST',
      });

      const res = await request(app)
        .get('/api/hotels/search-by-name?q=Dubai&destination=dxb')
        .set(authedHeaders());

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(models.HotelIndex.find).toHaveBeenCalledWith(
        expect.objectContaining({
          destinationCode: 'DXB',
          name: expect.objectContaining({ $regex: 'Dubai', $options: 'i' }),
        })
      );
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].displayName).toContain('Dubai Marina Suites');
    });

    test('F1-T1-05: GET /api/hotels/content/:hotelCode separates paidFacilities, freeFacilities, and roomPaidFacilities', async () => {
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(200, {
          hotel: {
            code: 20202,
            name: { content: 'Palm Resort' },
            description: { content: 'Luxury resort' },
            accommodationType: { typeDescription: { content: 'Resort' } },
            facilities: [
              { facilityCode: 20, facilityGroupCode: 60, description: { content: 'Free Wi-Fi' }, indFee: false },
              { facilityCode: 260, facilityGroupCode: 60, description: { content: 'Spa Access' }, indFee: true },
            ],
            rooms: [
              {
                roomCode: 'JSU-1',
                roomDescription: 'Junior Suite',
                facilities: [
                  { facilityCode: 300, facilityGroupCode: 61, description: { content: 'Minibar' }, indFee: true },
                  { facilityCode: 301, facilityGroupCode: 61, description: { content: 'Air Conditioning' }, indFee: false },
                ],
              },
            ],
            images: [{ path: '02/020202.jpg', type: { code: 'GEN', description: { content: 'General' } } }],
          },
        })
      );

      const res = await request(app)
        .get('/api/hotels/content/20202')
        .set(authedHeaders());

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.paidFacilities).toHaveLength(1);
      expect(res.body.data.paidFacilities[0].code).toBe(260);
      expect(res.body.data.freeFacilities).toHaveLength(1);
      expect(res.body.data.freeFacilities[0].code).toBe(20);
      expect(res.body.data.roomPaidFacilities).toHaveLength(1);
      expect(res.body.data.roomPaidFacilities[0]).toMatchObject({
        roomCode: 'JSU-1',
        code: 300,
        indFee: true,
      });
    });

    test('F1-T1-06: POST /api/hotels/checkrate strips sourceMarket and persists tamper-proof PKR Quote', async () => {
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(200, {
          hotel: {
            code: 30303,
            name: 'CheckRate Hotel',
            currency: 'AED',
            checkIn: '2026-12-10',
            checkOut: '2026-12-12',
            rooms: [
              {
                code: 'DBL',
                name: 'Double Room',
                rates: [
                  {
                    rateKey: 'RK_CHECK_303',
                    net: '200.00',
                    sellingRate: '230.00',
                  },
                ],
              },
            ],
          },
        })
      );

      const res = await request(app)
        .post('/api/hotels/checkrate')
        .set(authedHeaders())
        .send({
          sourceMarket: 'PK',
          source: { channel: 'B2C', sourceMarket: 'PK' },
          rooms: [{ rateKey: 'RK_CHECK_303' }],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const sentBody = JSON.parse(nodeFetchMock.mock.calls[0][1].body);
      expect(sentBody.sourceMarket).toBeUndefined();
      expect(sentBody.source.sourceMarket).toBeUndefined();

      expect(res.body.quoteId).toMatch(/^QT_/);
      expect(res.body.quote).toMatchObject({
        quoteId: res.body.quoteId,
        rateKey: 'RK_CHECK_303',
        displayCurrency: 'PKR',
      });
      expect(res.body.quote.totalPkr).toBeGreaterThan(0);
      expect(res.body.quote.baseFarePkr + res.body.quote.taxesAndFeesPkr).toBe(res.body.quote.totalPkr);
      expect(new Date(res.body.quote.expiresAt).getTime()).toBeGreaterThan(Date.now() + 20 * 60 * 1000);
      expect(models.Quote.create).toHaveBeenCalledTimes(1);
    });
  });

  // ==========================================================================
  // Tier 2: Boundary, Error & Resilience Coverage (7 cases)
  // ==========================================================================
  describe('Tier 2 — Boundary, Error & Resilience Coverage', () => {
    test('F1-T2-01: HBX 400, 401, and 500 statuses propagate cleanly as 400/502 error responses on /search and /checkrate', async () => {
      const expectedStatuses = {
        400: [400],
        401: [401, 502],
        500: [500, 502],
      };

      for (const status of [400, 401, 500]) {
        nodeFetchMock.mockResolvedValueOnce(
          makeFetchResponse(status, JSON.stringify({ error: { message: `HBX_${status}` } }))
        );
        const searchRes = await request(app)
          .post('/api/hotels/search')
          .set(authedHeaders())
          .send({
            stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
            occupancies: [{ rooms: 1, adults: 2 }],
            destination: { code: 'DXB' },
          });
        expect(expectedStatuses[status]).toContain(searchRes.status);
        expect(searchRes.body.success).toBe(false);

        nodeFetchMock.mockResolvedValueOnce(
          makeFetchResponse(status, JSON.stringify({ error: { message: `HBX_${status}` } }))
        );
        const checkRes = await request(app)
          .post('/api/hotels/checkrate')
          .set(authedHeaders())
          .send({ rooms: [{ rateKey: 'RK_ERR' }] });
        expect(expectedStatuses[status]).toContain(checkRes.status);
        expect(checkRes.body.success).toBe(false);
      }
    });

    test('F1-T2-02: HBX 429 rate limit propagates on /search and Content API returns non-404 rate-limit error [APP_BUG_PENDING_M1/M2]', async () => {
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(429, JSON.stringify({ error: { message: 'Quota exceeded' } }))
      );
      const searchRes = await request(app)
        .post('/api/hotels/search')
        .set(authedHeaders())
        .send({
          stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
          occupancies: [{ rooms: 1, adults: 2 }],
          destination: { code: 'DXB' },
        });
      expect(searchRes.status).toBe(429);
      expect(searchRes.body.success).toBe(false);

      // Avoid 7s real wait during exponential backoff retries
      const origSetTimeout = global.setTimeout;
      jest.spyOn(global, 'setTimeout').mockImplementation((fn, ms, ...args) =>
        origSetTimeout(fn, ms >= 500 ? 0 : ms, ...args)
      );

      nodeFetchMock.mockResolvedValue(makeFetchResponse(429, { error: 'Rate limit exceeded' }));
      const contentRes = await request(app)
        .get('/api/hotels/content/99901')
        .set(authedHeaders());

      expect(nodeFetchMock).toHaveBeenCalledTimes(4); // 1 search + 3 content retries
      // [APP_BUG_PENDING_M1/M2]: hotelbeds.content.service.js catches 429 retry exhaustion and returns null -> 404 instead of 429/503
      expect([429, 503]).toContain(contentRes.status);
    });

    test('F1-T2-03: HBX timeout / AbortError fails cleanly with AbortController timeout guard', async () => {
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      nodeFetchMock.mockRejectedValueOnce(abortErr);

      const searchRes = await request(app)
        .post('/api/hotels/search')
        .set(authedHeaders())
        .send({
          stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
          occupancies: [{ rooms: 1, adults: 2 }],
          destination: { code: 'DXB' },
        });

      expect([500, 504]).toContain(searchRes.status);
      expect(searchRes.body.success).toBe(false);

      const fetchOpts = nodeFetchMock.mock.calls[0][1];
      expect(Boolean(fetchOpts.signal || fetchOpts.timeout)).toBe(true);
    });

    test('F1-T2-04: HBX sold-out and price-changed errors map to user-friendly messages on /checkrate and /book (admin-gated)', async () => {
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(400, JSON.stringify({ error: { message: 'Insufficient allotment' } }))
      );
      const checkRes = await request(app)
        .post('/api/hotels/checkrate')
        .set(authedHeaders())
        .send({ rooms: [{ rateKey: 'RK_SOLD' }] });
      expect([400, 409]).toContain(checkRes.status);
      expect(checkRes.body.success).toBe(false);
      expect(checkRes.body.error).toMatch(/no longer available/i);

      const { token: userToken } = createUserJwt();
      const nonAdminBook = await request(app)
        .post('/api/hotels/book')
        .set(authedHeaders({ token: userToken }))
        .send({
          holder: { name: 'Ali', surname: 'Khan' },
          rooms: [{ rateKey: 'RK_PRICE_CHG', paxes: [{ roomId: 1, type: 'AD', name: 'Ali', surname: 'Khan' }] }],
        });
      expect(nonAdminBook.status).toBe(403);

      const { token: adminToken } = createAdminJwt();
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(400, JSON.stringify({ error: { message: 'Price has changed' } }))
      );
      const bookRes = await request(app)
        .post('/api/hotels/book')
        .set(authedHeaders({ token: adminToken }))
        .send({
          holder: { name: 'Ali', surname: 'Khan' },
          rooms: [{ rateKey: 'RK_PRICE_CHG', paxes: [{ roomId: 1, type: 'AD', name: 'Ali', surname: 'Khan' }] }],
        });
      expect([400, 409]).toContain(bookRes.status);
      expect(bookRes.body.error).toMatch(/price or availability has changed/i);
    });

    test('F1-T2-05: POST /api/hotels/search-by-hotels treats HBX 400/404 as empty portfolio warning while propagating 500/502', async () => {
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(400, JSON.stringify({ error: { message: 'Invalid hotel code' } }))
      );
      const uncontractedRes = await request(app)
        .post('/api/hotels/search-by-hotels')
        .set(authedHeaders())
        .send({
          stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
          occupancies: [{ rooms: 1, adults: 2 }],
          hotels: ['999999'],
        });
      expect(uncontractedRes.status).toBe(200);
      expect(uncontractedRes.body.data.hotels.hotels).toEqual([]);
      expect(uncontractedRes.body.warning).toMatch(/active portfolio/i);

      nodeFetchMock.mockResolvedValueOnce(makeFetchResponse(500, 'Upstream error'));
      const errRes = await request(app)
        .post('/api/hotels/search-by-hotels')
        .set(authedHeaders())
        .send({
          stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
          occupancies: [{ rooms: 1, adults: 2 }],
          hotels: ['999999'],
        });
      expect([500, 502]).toContain(errRes.status);
      expect(errRes.body.success).toBe(false);
    });

    test('F1-T2-06: DELETE /api/hotels/bookings/:bookingId handles non-JSON HTML 502 from HBX without SyntaxError [APP_BUG_BASELINE]', async () => {
      const { user, token } = createUserJwt();
      await models.Booking.create({
        user: user._id,
        bookingReference: 'HB-502-HTML',
      });

      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(502, '<html><body>502 Bad Gateway</body></html>')
      );

      const res = await request(app)
        .delete('/api/hotels/bookings/HB-502-HTML')
        .set(authedHeaders({ token }));

      // [APP_BUG_BASELINE]: hotel.route.js calls JSON.parse(responseText) unguarded -> returns 500 SyntaxError instead of 502
      expect(res.status).toBe(502);
      expect(res.body.success).toBe(false);
    });

    test('F1-T2-07: GET /api/hotels/bookings requires admin role and /reconfirmations is not shadowed [APP_BUG_BASELINE]', async () => {
      const { token: userToken } = createUserJwt();
      const { token: adminToken } = createAdminJwt();

      nodeFetchMock.mockResolvedValue(makeFetchResponse(200, { bookings: { bookings: [] } }));

      const nonAdminList = await request(app)
        .get('/api/hotels/bookings')
        .set(authedHeaders({ token: userToken }));
      // [APP_BUG_BASELINE]: route uses authUser only instead of requireAdmin -> returns 200 instead of 403
      expect(nonAdminList.status).toBe(403);

      const reconfRes = await request(app)
        .get('/api/hotels/bookings/reconfirmations')
        .set(authedHeaders({ token: adminToken }));
      expect(reconfRes.status).toBe(200);
      // [APP_BUG_BASELINE]: /hotels/bookings/:bookingId shadows /hotels/bookings/reconfirmations
      const calledUrl = String(nodeFetchMock.mock.calls[nodeFetchMock.mock.calls.length - 1]?.[0] || '');
      expect(calledUrl).toContain('/hotel-api/1.0/bookings/reconfirmations');
    });

    test('F1-T2-08: GET /api/hotels/bookings/reconfirmations validates date rules and forwards valid CHECKIN range', async () => {
      const { token: adminToken } = createAdminJwt();
      const fmtUtc = (offsetDays) => {
        const dt = new Date();
        dt.setUTCDate(dt.getUTCDate() + offsetDays);
        return dt.toISOString().split('T')[0];
      };

      nodeFetchMock.mockClear();
      nodeFetchMock.mockResolvedValue(makeFetchResponse(200, { bookings: [], from: 1, to: 100, total: 0 }));

      // Past start date with CHECKIN -> 400 without calling Hotelbeds
      const pastStartRes = await request(app)
        .get(`/api/hotels/bookings/reconfirmations?from=1&to=100&start=${fmtUtc(-10)}&end=${fmtUtc(5)}&filterType=CHECKIN`)
        .set(authedHeaders({ token: adminToken }));
      expect(pastStartRes.status).toBe(400);
      expect(pastStartRes.body.success).toBe(false);
      expect(pastStartRes.body.error).toMatch(/future|Reconfirmation Date/i);
      expect(nodeFetchMock).not.toHaveBeenCalled();

      // Date range > 30 days -> 400 without calling Hotelbeds
      const rangeTooWideRes = await request(app)
        .get(`/api/hotels/bookings/reconfirmations?from=1&to=100&start=${fmtUtc(0)}&end=${fmtUtc(45)}&filterType=CHECKIN`)
        .set(authedHeaders({ token: adminToken }));
      expect(rangeTooWideRes.status).toBe(400);
      expect(rangeTooWideRes.body.success).toBe(false);
      expect(rangeTooWideRes.body.error).toMatch(/30 days/i);
      expect(nodeFetchMock).not.toHaveBeenCalled();

      // Valid CHECKIN future range (<= 30 days) -> 200 and forwards to Hotelbeds
      const validRes = await request(app)
        .get(`/api/hotels/bookings/reconfirmations?from=1&to=100&start=${fmtUtc(0)}&end=${fmtUtc(30)}&filterType=CHECKIN`)
        .set(authedHeaders({ token: adminToken }));
      expect(validRes.status).toBe(200);
      expect(validRes.body.success).toBe(true);
      expect(nodeFetchMock).toHaveBeenCalledTimes(1);
      const calledUrl = String(nodeFetchMock.mock.calls[0]?.[0] || '');
      expect(calledUrl).toContain('/hotel-api/1.0/bookings/reconfirmations');
    });
  });
});
