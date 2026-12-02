const request = require('supertest');
const mongoose = require('mongoose');
const {
  app,
  models,
  PricingEngine,
  MarkupEngine,
  createAdminJwt,
  authedHeaders,
  resetSandboxState,
} = require('./_helpers/sandbox');

describe('F4 — PricingEngine, MarkupEngine & Currency PKR Parity', () => {
  beforeEach(() => {
    resetSandboxState();
  });

  // ==========================================================================
  // Tier 1: Functional & Partition Coverage (6 cases)
  // ==========================================================================
  describe('Tier 1 — Functional & Partition Coverage', () => {
    test('F4-T1-01: MarkupEngine.matchRule enforces precedence hotel > destination > star_rating > global', async () => {
      const rules = [
        { name: 'Global 5%', ruleType: 'global', calculationType: 'percentage', markupValue: 5, priority: 1, isActive: true },
        { name: 'Star 5 10%', ruleType: 'star_rating', targetStarRating: 5, calculationType: 'percentage', markupValue: 10, priority: 2, isActive: true },
        { name: 'Dubai 15%', ruleType: 'destination', targetDestination: 'Dubai', calculationType: 'percentage', markupValue: 15, priority: 3, isActive: true },
        { name: 'Hotel 101 25%', ruleType: 'hotel', targetHotelId: '101', calculationType: 'percentage', markupValue: 25, priority: 4, isActive: true },
      ];

      expect(MarkupEngine.matchRule(rules, 101, 'Dubai Marina', 5).name).toBe('Hotel 101 25%');
      expect(MarkupEngine.matchRule(rules, 999, 'dubai marina', 5).name).toBe('Dubai 15%');
      expect(MarkupEngine.matchRule(rules, 999, 'Abu Dhabi', 5).name).toBe('Star 5 10%');
      expect(MarkupEngine.matchRule(rules, 999, 'London', 3).name).toBe('Global 5%');
    });

    test('F4-T1-02: PricingEngine.calculatePkrPrice applies percentage/fixed markup, serviceChargePct, 1.02 FX spread, and Math.ceil', () => {
      const pctRes = PricingEngine.calculatePkrPrice(
        100,
        { calculationType: 'percentage', markupValue: 10 },
        75.39,
        2,
        1.02
      );
      // 100 * 1.10 = 110; 110 * 1.02 = 112.2; 112.2 * 75.39 * 1.02 = 8627.93 -> Math.ceil = 8628
      expect(pctRes.markedUpNetSupplier).toBe(110);
      expect(pctRes.totalPkr).toBe(Math.ceil(100 * 1.1 * 1.02 * 75.39 * 1.02));
      expect(pctRes.totalPkr).toBe(8628);

      const fixedRes = PricingEngine.calculatePkrPrice(
        100,
        { calculationType: 'fixed_amount', markupValue: 15 },
        75.39,
        1,
        1.02
      );
      expect(fixedRes.markedUpNetSupplier).toBe(115);
      expect(fixedRes.totalPkr).toBe(Math.ceil(115 * 1.01 * 75.39 * 1.02));
    });

    test('F4-T1-03: PricingEngine.processRate strips all wholesale fields and splits baseFarePkr + taxesAndFeesPkr', () => {
      const rate = {
        rateKey: 'RK_PR_1',
        net: '100.00',
        sellingRate: '125.00',
        wholesaleNet: '90.00',
        markupApplied: { pct: 10 },
        commission: '12.00',
        supplierNet: '88.00',
        wholesalePrice: '90.00',
        agencyCommission: '5.00',
      };

      const out = PricingEngine.processRate(rate, null, 75.39, 1, 1.02);

      expect(rate.net).toBeUndefined();
      expect(rate.sellingRate).toBeUndefined();
      expect(rate.wholesaleNet).toBeUndefined();
      expect(rate.markupApplied).toBeUndefined();
      expect(rate.commission).toBeUndefined();
      expect(rate.supplierNet).toBeUndefined();
      expect(rate.wholesalePrice).toBeUndefined();
      expect(rate.agencyCommission).toBeUndefined();

      expect(rate.displayCurrency).toBe('PKR');
      expect(rate.pricePkr).toBe(out.totalPkr);
      expect(rate.baseFarePkr + rate.taxesAndFeesPkr).toBe(rate.pricePkr);
    });

    test('F4-T1-04: excludedTaxes (included === false) stay separate in native currency and are excluded from totalPkr', () => {
      const rateWithTax = {
        rateKey: 'RK_TAX_1',
        net: '100.00',
        currency: 'AED',
        taxes: {
          taxes: [
            { amount: '20.00', currency: 'AED', included: false, type: 'MUNICIPALITY_FEE' },
            { amount: '10.00', currency: 'AED', included: true, type: 'VAT' },
          ],
        },
      };
      const rateWithoutTax = { rateKey: 'RK_TAX_2', net: '100.00', currency: 'AED' };

      const resWith = PricingEngine.processRate(rateWithTax, null, 75.39, 1, 1.02);
      const resWithout = PricingEngine.processRate(rateWithoutTax, null, 75.39, 1, 1.02);

      expect(resWith.totalPkr).toBe(resWithout.totalPkr);
      expect(rateWithTax.excludedTaxes).toHaveLength(1);
      expect(rateWithTax.excludedTaxes[0]).toMatchObject({
        amount: '20.00',
        currency: 'AED',
        included: false,
        type: 'MUNICIPALITY_FEE',
      });
    });

    test('F4-T1-05: processCheckRateAndCreateQuote persists server-only supplier fields while getVerifiedAmount returns quote', async () => {
      const checkRatePayload = {
        hotel: {
          code: 404,
          name: 'Quote Hotel',
          currency: 'AED',
          checkIn: '2026-12-10',
          checkOut: '2026-12-12',
          rooms: [
            {
              code: 'STD',
              rates: [{ rateKey: 'RK_QT_404', net: '150.00' }],
            },
          ],
        },
      };

      const { quote } = await PricingEngine.processCheckRateAndCreateQuote(checkRatePayload, 'Dubai');
      expect(quote).toBeTruthy();
      expect(quote.quoteId).toMatch(/^QT_/);
      expect(quote.supplierNet).toBe(150);
      expect(quote.fxSpreadBufferUsed).toBe(1.02);

      const verifiedById = await PricingEngine.getVerifiedAmount(quote.quoteId, null);
      expect(verifiedById.valid).toBe(true);
      expect(verifiedById.amountPkr).toBe(quote.totalPkr);

      const verifiedByKey = await PricingEngine.getVerifiedAmount(null, 'RK_QT_404');
      expect(verifiedByKey.valid).toBe(true);
      expect(verifiedByKey.amountPkr).toBe(quote.totalPkr);
    });

    test('F4-T1-06: GET /api/currency/rate is whitelisted past siteAccessGuard and returns PKR/AED/EUR/USD/GBP rates', async () => {
      // No x-site-access-token header
      const res = await request(app).get('/api/currency/rate');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.rates).toMatchObject({
        PKR: 1,
        AED: expect.any(Number),
        EUR: expect.any(Number),
        USD: expect.any(Number),
        GBP: expect.any(Number),
      });
    });
  });

  // ==========================================================================
  // Tier 2: Boundary, Parity & Edge-Case Coverage (6 cases)
  // ==========================================================================
  describe('Tier 2 — Boundary, Parity & Edge-Case Coverage', () => {
    test('F4-T2-01: rawNet <= 0 and NaN return structured zero object without NaN/undefined in processRate', () => {
      for (const bad of [0, -50, NaN, null, undefined]) {
        const calc = PricingEngine.calculatePkrPrice(bad, null, 75.39, 1, 1.02);
        expect(calc).toEqual({
          markedUpNetSupplier: 0,
          totalPkr: 0,
          effectiveFx: 0,
        });
      }

      const rate = { rateKey: 'RK_ZERO', net: '0' };
      const out = PricingEngine.processRate(rate, null, 75.39, 1, 1.02);
      expect(out).toEqual({ totalPkr: 0, baseFarePkr: 0, taxesAndFeesPkr: 0 });
      expect(rate.pricePkr).toBe(0);
      expect(Number.isNaN(rate.baseFarePkr)).toBe(false);
    });

    test('F4-T2-02: Multi-room CheckRate Quote sums all rooms rather than only rooms[0] [APP_BUG_BASELINE]', async () => {
      const multiRoomPayload = {
        hotel: {
          code: 505,
          name: 'Multi Room Hotel',
          currency: 'AED',
          checkIn: '2026-12-10',
          checkOut: '2026-12-12',
          rooms: [
            { code: 'R1', rates: [{ rateKey: 'RK_M1', net: '100.00' }] },
            { code: 'R2', rates: [{ rateKey: 'RK_M2', net: '150.00' }] },
          ],
        },
      };

      const { quote } = await PricingEngine.processCheckRateAndCreateQuote(multiRoomPayload, 'Dubai');
      const r1Total = PricingEngine.calculatePkrPrice(100, null, 75.39, 1, 1.02).totalPkr;
      const r2Total = PricingEngine.calculatePkrPrice(150, null, 75.39, 1, 1.02).totalPkr;

      // [APP_BUG_BASELINE]: processCheckRateAndCreateQuote currently sets totalPkr to rooms[0].rates[0].pricePkr only
      expect(quote.totalPkr).toBe(r1Total + r2Total);
    });

    test('F4-T2-03: POST /api/currency/convert matches PricingEngine 1.02 FX spread buffer and Math.ceil parity [APP_BUG_BASELINE]', async () => {
      await models.CurrencySettings.create({
        commissionPercentage: 0,
        serviceChargePercentage: 2,
        transactionFeePercentage: 2,
        manualRates: { AED: 75.39, EUR: null, USD: null, GBP: null },
        isActive: true,
      });

      const res = await request(app)
        .post('/api/currency/convert')
        .send({ amount: 100, currency: 'AED', applyCommission: false });

      expect(res.status).toBe(200);
      const expected = PricingEngine.calculatePkrPrice(100, null, 75.39, 2, 1.02).totalPkr;

      // [APP_BUG_BASELINE]: currency.service.js convertCurrency omits 1.02 FX spread buffer and Math.ceil
      expect(res.body.data.totalPKR).toBe(expected);
    });

    test('F4-T2-04: Cancellation policy penalties convert to PKR and cap at room totalPkr when penalty >= rawNet', () => {
      const rate = {
        rateKey: 'RK_CP',
        net: '100.00',
        cancellationPolicies: [
          { amount: '50.00', from: '2026-12-01T00:00:00Z' },
          { amount: '120.00', from: '2026-12-09T00:00:00Z' },
        ],
      };

      const out = PricingEngine.processRate(rate, null, 75.39, 1, 1.02);
      const expectedHalf = PricingEngine.calculatePkrPrice(50, null, 75.39, 1, 1.02).totalPkr;

      expect(rate.cancellationPolicies[0].amountPkr).toBe(expectedHalf);
      expect(rate.cancellationPolicies[1].amountPkr).toBe(out.totalPkr);
    });

    test('F4-T2-05: POST /api/currency/convert rejects invalid amounts (400) and Admin manualRates overrides live EUR rate', async () => {
      const negRes = await request(app)
        .post('/api/currency/convert')
        .send({ amount: -10, currency: 'EUR' });
      expect(negRes.status).toBe(400);

      const nanRes = await request(app)
        .post('/api/currency/convert')
        .send({ amount: 'abc', currency: 'EUR' });
      expect(nanRes.status).toBe(400);

      const { token: adminToken } = createAdminJwt();
      const putRes = await request(app)
        .put('/api/currency/settings')
        .set(authedHeaders({ token: adminToken }))
        .send({
          manualRates: { EUR: 320 },
          serviceChargePercentage: 1,
          commissionPercentage: 0,
        });
      expect(putRes.status).toBe(200);
      expect(putRes.body.data.rates.EUR).toBe(320);

      const hotels = [
        {
          code: 808,
          name: 'Euro Hotel',
          currency: 'EUR',
          rooms: [{ rates: [{ rateKey: 'RK_EUR', net: '100.00' }] }],
        },
      ];
      await PricingEngine.processHotelsList(hotels, 'Paris');
      expect(hotels[0].minRatePkr).toBe(PricingEngine.calculatePkrPrice(100, null, 320, 1, 1.02).totalPkr);
    });

    test('F4-T2-06: MarkupEngine.invalidateCache forces fresh DB query and processHotelsList([]) handles empty array', async () => {
      await models.MarkupRule.create({
        name: 'Initial 10%',
        ruleType: 'global',
        calculationType: 'percentage',
        markupValue: 10,
        isActive: true,
        priority: 1,
      });

      const first = await MarkupEngine.getActiveRules();
      expect(first).toHaveLength(1);
      // Cached second call should not hit DB again
      await MarkupEngine.getActiveRules();
      expect(models.MarkupRule.find).toHaveBeenCalledTimes(1);

      MarkupEngine.invalidateCache();
      await MarkupEngine.getActiveRules();
      expect(models.MarkupRule.find).toHaveBeenCalledTimes(2);

      // Empty hotel list returns [] safely
      const empty = await PricingEngine.processHotelsList([]);
      expect(empty).toEqual([]);
      expect(mongoose.connection.readyState).toBe(1);
    });
  });
});
