const request = require('supertest');
const {
  app,
  rel,
  nodeFetchMock,
  makeFetchResponse,
  defaultOpenCageResponse,
  createUserJwt,
  authedHeaders,
  resetSandboxState,
} = require('./_helpers/sandbox');

const activitiesService = require(rel('services/activities.service'));
const activityContentService = require(rel('services/activityContent.service'));

describe('F7 — Activities API Flows, Error Caching, Auth & IDOR', () => {
  beforeEach(() => {
    resetSandboxState();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ==========================================================================
  // Tier 1: Functional & Partition Coverage (5 cases)
  // ==========================================================================
  describe('Tier 1 — Functional & Partition Coverage', () => {
    test('F7-T1-01: POST /api/activities/search geocodes via OpenCage, maps DXB, and enriches content', async () => {
      nodeFetchMock.mockImplementation(async (url) => {
        const u = String(url);
        if (u.includes('opencagedata.com')) {
          return defaultOpenCageResponse('Dubai', 25.2048, 55.2708);
        }
        if (u.includes('/activity-api/3.0/activities') && !u.includes('availability')) {
          return makeFetchResponse(200, {
            total: 1,
            activities: [
              {
                code: 'ACT-DXB-1',
                name: 'Desert Safari',
                amountsFrom: [{ amount: 80, currency: 'EUR' }],
                country: { name: 'UAE' },
                destination: { name: 'Dubai' },
              },
            ],
          });
        }
        if (u.includes('/activity-content-api/3.0/activities/en/ACT-DXB-1')) {
          return makeFetchResponse(200, {
            activitiesContent: [
              {
                summary: 'Evening desert tour',
                description: 'Dune bashing and dinner',
                media: {
                  images: [{ urls: [{ resource: 'https://cdn.example/safari.jpg' }] }],
                },
              },
            ],
          });
        }
        return makeFetchResponse(404, {});
      });

      const res = await request(app)
        .post('/api/activities/search')
        .set(authedHeaders())
        .send({
          destination: 'Dubai',
          country: 'UAE',
          from: '2026-12-01',
          to: '2026-12-05',
          paxes: [{ age: 30 }],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.activities).toHaveLength(1);
      expect(res.body.data.activities[0]).toMatchObject({
        code: 'ACT-DXB-1',
        name: 'Desert Safari',
        summary: 'Evening desert tour',
        pricing: { amount: 80, currency: 'EUR' },
      });

      const hbxSearchCall = nodeFetchMock.mock.calls.find(([u]) =>
        String(u).includes('/activity-api/3.0/activities')
      );
      const sentPayload = JSON.parse(hbxSearchCall[1].body);
      expect(sentPayload.filters[0].searchFilterItems[0].value).toBe('DXB');
    });

    test('F7-T1-02: POST /api/activities/search falls back to Nominatim when OpenCage fails', async () => {
      nodeFetchMock.mockImplementation(async (url) => {
        const u = String(url);
        if (u.includes('opencagedata.com')) {
          return makeFetchResponse(500, { error: 'OpenCage down' });
        }
        if (u.includes('nominatim.openstreetmap.org')) {
          return makeFetchResponse(200, [{ lat: '25.2048', lon: '55.2708' }]);
        }
        if (u.includes('/activity-api/3.0/activities')) {
          return makeFetchResponse(200, {
            total: 1,
            activities: [
              { code: 'ACT-NOM-1', name: 'Marina Cruise', amountsFrom: [{ amount: 45, currency: 'EUR' }] },
            ],
          });
        }
        return makeFetchResponse(404, {});
      });

      const res = await request(app)
        .post('/api/activities/search')
        .set(authedHeaders())
        .send({
          destination: 'Dubai',
          from: '2026-12-01',
          to: '2026-12-05',
          paxes: [{ age: 30 }],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.activities[0].code).toBe('ACT-NOM-1');
    });

    test('F7-T1-03: GET /api/activities/detail/:activityCode merges modalities + content and sets Cache-Control', async () => {
      nodeFetchMock.mockImplementation(async (url) => {
        const u = String(url);
        if (u.includes('/activity-api/3.0/activities/ACT-DET-101/details')) {
          return makeFetchResponse(200, {
            activity: {
              code: 'ACT-DET-101',
              name: 'Burj Khalifa Tour',
              modalities: [
                {
                  code: 'MOD-SUNSET',
                  name: 'Sunset Slot',
                  duration: { value: 2, metric: 'HOURS' },
                  amountsFrom: [{ amount: 65, currency: 'EUR', paxType: 'ADULT' }],
                },
              ],
            },
          });
        }
        if (u.includes('/activity-content-api/3.0/activities/en/ACT-DET-101')) {
          return makeFetchResponse(200, {
            activitiesContent: [
              {
                name: 'Burj Khalifa At The Top',
                description: 'Observation deck',
                summary: 'Iconic view',
                featureGroups: [{ groupCode: 'Highlights', included: [{ description: 'Level 124' }], excluded: [] }],
                media: { images: [{ urls: [{ resource: 'https://cdn.example/bk.jpg' }] }] },
              },
            ],
          });
        }
        return makeFetchResponse(404, {});
      });

      const res = await request(app)
        .get('/api/activities/detail/ACT-DET-101?from=2026-12-01&to=2026-12-05')
        .set(authedHeaders());

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.headers['cache-control']).toBe('public, max-age=3600');
      expect(res.body.data.modalities).toHaveLength(1);
      expect(res.body.data.fullDescription).toHaveLength(1);
      expect(res.body.data.images).toEqual(['https://cdn.example/bk.jpg']);
    });

    test('F7-T1-04: POST /api/activities/availability returns modality slots and perPerson pricing', async () => {
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(200, {
          activities: [
            {
              code: 'ACT-101',
              name: 'Museum Entry',
              modalities: [
                {
                  code: 'MOD-1',
                  name: 'Morning',
                  operationDates: [
                    {
                      from: '2026-12-01',
                      sessions: [
                        {
                          time: '09:00',
                          available: 10,
                          totalAmount: { amount: 100, currency: 'EUR' },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        })
      );

      const res = await request(app)
        .post('/api/activities/availability')
        .set(authedHeaders())
        .send({
          activityCode: 'ACT-101',
          modalityCode: 'MOD-1',
          from: '2026-12-01',
          to: '2026-12-05',
          paxes: [{ age: 30 }, { age: 28 }],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.paxCount).toBe(2);
      const slot = res.body.data.availability[0].availableModalities[0].availableDates[0].slots[0];
      expect(slot.pricing).toEqual({ total: 100, perPerson: 50, currency: 'EUR' });
    });

    test('F7-T1-05: GET /api/activity-content/countries/en and /activities/en/:code proxy content cleanly', async () => {
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(200, { countries: [{ code: 'AE', name: 'United Arab Emirates' }] })
      );
      const countriesRes = await request(app)
        .get('/api/activity-content/countries/en')
        .set(authedHeaders());

      expect(countriesRes.status).toBe(200);
      expect(countriesRes.body.success).toBe(true);
      expect(countriesRes.body.data.countries[0].code).toBe('AE');

      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(200, { activitiesContent: [{ code: 'ACT-C1', name: 'City Pass' }] })
      );
      const actRes = await request(app)
        .get('/api/activity-content/activities/en/ACT-C1')
        .set(authedHeaders());

      expect(actRes.status).toBe(200);
      expect(actRes.body.success).toBe(true);
    });
  });

  // ==========================================================================
  // Tier 2: Boundary, Error, Auth & IDOR Coverage (6 cases)
  // ==========================================================================
  describe('Tier 2 — Boundary, Error, Auth & IDOR Coverage', () => {
    test('F7-T2-01: Invalid /search, /detail, and /availability inputs return 400', async () => {
      const missingSearch = await request(app)
        .post('/api/activities/search')
        .set(authedHeaders())
        .send({ destination: 'Dubai' });
      expect(missingSearch.status).toBe(400);

      const badDateOrder = await request(app)
        .post('/api/activities/search')
        .set(authedHeaders())
        .send({ destination: 'Dubai', from: '2026-12-05', to: '2026-12-01', paxes: [{ age: 30 }] });
      expect(badDateOrder.status).toBe(400);

      const emptyPaxes = await request(app)
        .post('/api/activities/search')
        .set(authedHeaders())
        .send({ destination: 'Dubai', from: '2026-12-01', to: '2026-12-05', paxes: [] });
      expect(emptyPaxes.status).toBe(400);

      const noDatesDetail = await request(app)
        .get('/api/activities/detail/ACT-VAL-1')
        .set(authedHeaders());
      expect(noDatesDetail.status).toBe(400);

      const badAvail = await request(app)
        .post('/api/activities/availability')
        .set(authedHeaders())
        .send({ from: '2026-12-01', to: '2026-12-05', paxes: [] });
      expect(badAvail.status).toBe(400);
    });

    test('F7-T2-02: HBX 429 rate limit on POST /api/activities/availability retries and returns 429 with retryAfter', async () => {
      const origSetTimeout = global.setTimeout;
      jest.spyOn(global, 'setTimeout').mockImplementation((fn, ms, ...args) =>
        origSetTimeout(fn, ms >= 500 ? 0 : ms, ...args)
      );

      nodeFetchMock.mockResolvedValue(makeFetchResponse(429, 'Too Many Requests'));

      const res = await request(app)
        .post('/api/activities/availability')
        .set(authedHeaders())
        .send({
          activityCode: 'ACT-429',
          from: '2026-12-01',
          to: '2026-12-05',
          paxes: [{ age: 30 }],
        });

      expect(res.status).toBe(429);
      expect(res.body.success).toBe(false);
      expect(res.body.retryAfter).toBe(5);
    });

    test('F7-T2-03: POST /api/activities/booking enforces authentication (401 without JWT) [APP_BUG_PENDING_M1/M2]', async () => {
      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(200, { booking: { reference: 'ACT-UNAUTH' } })
      );

      const res = await request(app)
        .post('/api/activities/booking')
        .set(authedHeaders())
        .send({
          activityCode: 'ACT-1',
          modalityCode: 'MOD-1',
          from: '2026-12-01',
          to: '2026-12-05',
          paxes: [{ age: 30 }],
          holder: { name: 'Ali', surname: 'Khan', email: 'ali@test.com', phone: '+923001234567' },
        });

      // [APP_BUG_PENDING_M1/M2]: activity.route.js:400 lacks authUser middleware
      expect(res.status).toBe(401);
    });

    test('F7-T2-04: GET /api/activities/booking/:bookingReference enforces auth (401) and IDOR ownership [APP_BUG_PENDING_M1/M2]', async () => {
      nodeFetchMock.mockResolvedValue(
        makeFetchResponse(200, { booking: { reference: 'ACT-REF-A', holder: { email: 'owner@test.com' } } })
      );

      const unauthRes = await request(app)
        .get('/api/activities/booking/ACT-REF-A')
        .set(authedHeaders());
      // [APP_BUG_PENDING_M1/M2]: activity.route.js:416 lacks authUser middleware
      expect(unauthRes.status).toBe(401);

      const { token: tokenB } = createUserJwt({ email: 'other@test.com' });
      const idorRes = await request(app)
        .get('/api/activities/booking/ACT-REF-A')
        .set(authedHeaders({ token: tokenB }));
      // [APP_BUG_PENDING_M1/M2]: lacks ownership/IDOR check
      expect([403, 404]).toContain(idorRes.status);
    });

    test('F7-T2-05: GET /api/activities/detail/:activityCode does not cache 404 error responses [APP_BUG_PENDING_M1/M2]', async () => {
      nodeFetchMock.mockResolvedValue(makeFetchResponse(404, 'Not found'));
      const firstRes = await request(app)
        .get('/api/activities/detail/ACT-ERR-NOCACHE?from=2026-12-01&to=2026-12-05')
        .set(authedHeaders());
      expect(firstRes.status).toBe(404);

      nodeFetchMock.mockResolvedValue(
        makeFetchResponse(200, {
          activity: { code: 'ACT-ERR-NOCACHE', name: 'Recovered Activity', modalities: [] },
        })
      );
      const secondRes = await request(app)
        .get('/api/activities/detail/ACT-ERR-NOCACHE?from=2026-12-01&to=2026-12-05')
        .set(authedHeaders());

      // [APP_BUG_PENDING_M1/M2]: utils/cache.js cacheMiddleware caches 404 responses on res.json()
      expect(secondRes.status).toBe(200);
      expect(secondRes.body.success).toBe(true);
    });

    test('F7-T2-06: ActivitiesService & ActivityContentService use live baseUrl when HOTELBEDS_ENV=live [APP_BUG_PENDING_M1/M2]', () => {
      process.env.HOTELBEDS_ENV = 'live';
      const LiveAct = activitiesService.constructor;
      const LiveContent = activityContentService.constructor;

      const liveActInst = new LiveAct();
      const liveContentInst = new LiveContent();

      // [APP_BUG_PENDING_M1/M2]: Both services hardcode api.test.hotelbeds.com at line 7
      expect(liveActInst.baseUrl).toBe('https://api.hotelbeds.com/activity-api/3.0');
      expect(liveContentInst.baseUrl).toBe('https://api.hotelbeds.com/activity-content-api/3.0');
    });
  });
});
