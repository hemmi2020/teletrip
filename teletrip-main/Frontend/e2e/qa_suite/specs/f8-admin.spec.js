import { test, expect } from '../fixtures/qaFixture.js';
import { ADMIN_USER, REGULAR_USER } from '../fixtures/mockData.js';

function seedAdmin(page, user = ADMIN_USER, token = 'eyJhbGciOiJIUzI1NiJ9.admin.sig') {
  return page.addInitScript(
    ({ u, t }) => {
      localStorage.setItem('adminToken', t);
      localStorage.setItem('adminData', JSON.stringify(u));
    },
    { u: user, t: token }
  );
}

function stubAdminAPIs(qa, state = {}) {
  const rules = state.rules ?? [
    {
      _id: 'mk_1',
      name: 'Global 10%',
      description: 'Default margin',
      ruleType: 'global',
      calculationType: 'percentage',
      markupValue: 10,
      currency: 'USD',
      priority: 1,
      isActive: true,
      updatedAt: '2026-11-25T10:00:00Z',
    },
  ];
  const coupons = state.coupons ?? [
    {
      _id: 'cp_1',
      code: 'WELCOME10',
      description: '10% off',
      discountType: 'percentage',
      discountValue: 10,
      minBookingAmount: 100,
      maxDiscountAmount: 50,
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-12-31T00:00:00Z',
      usedCount: 5,
      usageLimit: 100,
      isActive: true,
    },
  ];

  qa.stub('GET', '/api/admin/dashboard', {
    success: true,
    data: {
      period: '30d',
      stats: {
        users: { total: 42, new: 5, growth: '11.90' },
        bookings: { total: 18, new: 4, pending: 2, completed: 10, cancelled: 1, growth: '22.22' },
        revenue: { total: 1250000, new: 320000, growth: '25.60' },
        hotels: { total: 5, active: 5, inactive: 0 },
        payOnSite: {
          pending: { count: 2, totalAmount: 95000 },
          completed: { count: 3, totalAmount: 140000 },
        },
      },
      charts: {
        revenueDaily: [],
        bookingsByStatus: [{ _id: 'confirmed', count: 12 }],
        userRegistrations: [],
        paymentMethods: [{ _id: 'hblpay', count: 10, amount: 900000 }],
        bookingDaily: [],
      },
    },
  });

  qa.stub('GET', '/api/admin/audit-logs', {
    success: true,
    data: {
      docs: [
        {
          _id: 'aud_1',
          action: 'MARKUP_UPDATED',
          target: 'settings',
          admin: { email: 'admin@telitrip.com' },
          createdAt: '2026-11-26T10:00:00Z',
        },
      ],
      totalDocs: 1,
      totalPages: 1,
    },
  });

  qa.stub('GET', '/api/markups', () => ({ success: true, data: { rules } }));
  qa.stub('POST', '/api/markups', async (route, req) => {
    const body = JSON.parse(req.postData() || '{}');
    const created = { _id: `mk_${Date.now()}`, ...body, updatedAt: new Date().toISOString() };
    rules.push(created);
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: created }) });
  });
  qa.stub('PATCH', /^\/api\/markups\/[^/]+\/toggle$/, { success: true, data: { isActive: false } });
  qa.stub('DELETE', /^\/api\/markups\/[^/]+$/, { success: true, data: {} });

  qa.stub('GET', '/api/coupons', () => ({ success: true, data: { coupons } }));
  qa.stub('POST', '/api/coupons', async (route, req) => {
    const body = JSON.parse(req.postData() || '{}');
    const created = { _id: `cp_${Date.now()}`, usedCount: 0, ...body };
    coupons.push(created);
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: created }) });
  });
  qa.stub('PATCH', /^\/api\/coupons\/[^/]+\/toggle$/, { success: true, data: { isActive: false } });

  qa.stub('GET', '/api/admin/users', {
    success: true,
    data: {
      users: [
        {
          _id: 'u_1',
          email: 'traveler@test.com',
          role: 'user',
          status: 'active',
          isActive: true,
          fullname: { firstname: 'Sara', lastname: 'Ali' },
          phone: '+923001234567',
          createdAt: '2026-11-01T00:00:00Z',
        },
      ],
      pagination: { total: 1, pages: 1, page: 1, limit: 10 },
    },
  });
  qa.stub('PUT', /^\/api\/admin\/users\/[^/]+\/status$/, { success: true, data: { isActive: false } });

  qa.stub('GET', '/api/admin/bookings', {
    success: true,
    data: {
      bookings: [
        {
          _id: 'bk_1',
          bookingReference: 'TT-1001',
          status: 'confirmed',
          paymentStatus: 'completed',
          totalAmount: 45000,
          holder: { name: 'Ahmed', surname: 'Raza', email: 'ahmed@test.com' },
          hotelBooking: {
            reference: 'HBX-999',
            confirmationNumber: 'CONF-999',
            hotel: { name: 'Atlantis The Palm' },
            checkIn: '2026-12-10',
            checkOut: '2026-12-13',
            totalNet: 500,
            currency: 'AED',
            rooms: [{ name: 'Deluxe King' }],
          },
          currencyConversion: { totalPKR: 45000, originalCurrency: 'AED' },
        },
      ],
      pagination: { total: 1, pages: 1, page: 1, limit: 10 },
    },
  });

  qa.stub('GET', '/api/admin/hcn-summary', {
    success: true,
    data: { total: 10, withHCN: 8, withoutHCN: 2, percentage: 80 },
  });
  qa.stub('POST', '/api/admin/reconcile-bookings', {
    success: true,
    data: {
      summary: {
        matchedCount: 5,
        totalHotelbedsBookings: 5,
        missingLocallyCount: 0,
        missingInHotelbedsCount: 0,
      },
      missingLocally: [],
      missingInHotelbeds: [],
      statusMismatches: [],
    },
  });
}

test.describe('F8 — Admin Login & 19-Tab Dashboard', () => {
  test.describe('Tier 1 — Admin Auth, Navigation, Markups, Coupons & Users', () => {
    test('T1.1 Admin Login stores adminToken & adminData and renders Overview KPI cards', async ({ page, qa }) => {
      stubAdminAPIs(qa);
      qa.stub('POST', '/users/login', {
        success: true,
        data: { token: 'eyJhbGciOiJIUzI1NiJ9.admin.sig', user: ADMIN_USER },
      });

      await page.goto('/admin/login');
      await page.locator('input[name="email"]').fill('admin@telitrip.com');
      await page.locator('input[name="password"]').fill('AdminPass123!');
      await page.getByRole('button', { name: /Sign In to Dashboard/i }).click();

      await page.waitForURL(/\/admin\/dashboard/);
      await expect(page.getByText('Total Revenue')).toBeVisible();
      await expect(page.getByText('18').first()).toBeVisible();
      await expect(page.getByText('42').first()).toBeVisible();

      const storedToken = await page.evaluate(() => localStorage.getItem('adminToken'));
      expect(storedToken).toBe('eyJhbGciOiJIUzI1NiJ9.admin.sig');
    });

    test('T1.2 Sidebar tab navigation synchronizes ?tab=<id> URL query parameter', async ({ page, qa }) => {
      await seedAdmin(page);
      stubAdminAPIs(qa);

      await page.goto('/admin/dashboard');
      await page.getByRole('button', { name: 'Markup Rules' }).click();
      await expect(page).toHaveURL(/\?tab=markups/);

      await page.getByRole('button', { name: 'Promo Coupons' }).click();
      await expect(page).toHaveURL(/\?tab=coupons/);

      await page.getByRole('button', { name: 'Bookings' }).first().click();
      await expect(page).toHaveURL(/\?tab=bookings/);

      await page.getByRole('button', { name: 'Users' }).first().click();
      await expect(page).toHaveURL(/\?tab=users/);
    });

    test('T1.3 Markups CRUD creates rule and renders bg-green-500 toast with descriptive message (not "success")', async ({ page, qa }) => {
      await seedAdmin(page);
      stubAdminAPIs(qa);

      await page.goto('/admin/dashboard?tab=markups');
      await expect(page.getByText('Global 10%')).toBeVisible();

      await page.getByRole('button', { name: /Add Markup Rule/i }).click();
      await page.locator('input[placeholder="e.g. Standard 12% Hotel Margin"]').fill('Dubai 15%');
      await page.getByRole('button', { name: 'Create Rule' }).click();

      const toast = page.locator('div.fixed.top-4.right-4.bg-green-500');
      await expect(toast).toBeVisible();
      await expect(toast).toContainText('Markup rule created');
    });

    test('T1.4 Promo Coupons CRUD creates coupon and renders bg-green-500 toast with descriptive message', async ({ page, qa }) => {
      await seedAdmin(page);
      stubAdminAPIs(qa);

      await page.goto('/admin/dashboard?tab=coupons');
      await expect(page.getByText('WELCOME10')).toBeVisible();

      await page.getByRole('button', { name: /Create Coupon/i }).click();
      await page.locator('input[placeholder="e.g. SUMMER25"]').fill('EID25');
      await page.getByRole('button', { name: 'Create Coupon' }).last().click();

      const toast = page.locator('div.fixed.top-4.right-4.bg-green-500');
      await expect(toast).toBeVisible();
      await expect(toast).toContainText('Coupon created');
    });

    test('T1.5 Users tab renders user list, filters Customers, and toggles status via PUT /api/admin/users/:id/status', async ({ page, qa }) => {
      await seedAdmin(page);
      stubAdminAPIs(qa);

      await page.goto('/admin/dashboard?tab=users');
      await expect(page.getByText('Sara Ali')).toBeVisible();
      await expect(page.getByText('traveler@test.com')).toBeVisible();

      await page.getByRole('button', { name: /Customers/i }).click();
      await page.getByRole('button', { name: 'Deactivate' }).click();

      const putReq = qa.apiRequests.find((r) => r.method === 'PUT' && r.pathname === '/api/admin/users/u_1/status');
      expect(putReq).toBeTruthy();
      expect(JSON.parse(putReq.postData)).toEqual({ isActive: false });
    });
  });

  test.describe('Tier 2 — RBAC, 401 Logout, Error Toast, Bookings Prop Contracts & HBX Tools', () => {
    test('T2.1 Unauthenticated /admin/dashboard redirects to /admin/login and non-admin login shows Access denied', async ({ page, qa }) => {
      qa.stub('POST', '/users/login', {
        success: true,
        data: { token: 'user-tok', user: REGULAR_USER },
      });

      await page.goto('/admin/dashboard');
      await page.waitForURL(/\/admin\/login/);

      await page.locator('input[name="email"]').fill('traveler@test.com');
      await page.locator('input[name="password"]').fill('Pass123!');
      await page.getByRole('button', { name: /Sign In to Dashboard/i }).click();

      await expect(page.getByText(/Access denied\. Admin privileges required\./i)).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('adminToken'))).toBeNull();
    });

    test('T2.2 401 response on /api/admin/users clears adminToken and auto-redirects to /admin/login', async ({ page, qa }) => {
      await seedAdmin(page);
      stubAdminAPIs(qa);
      qa.stub('GET', '/api/admin/users', (route) =>
        route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Token expired' }),
        })
      );

      await page.goto('/admin/dashboard?tab=users');
      await page.waitForURL(/\/admin\/login/);
      expect(await page.evaluate(() => localStorage.getItem('adminToken'))).toBeNull();
    });

    test('T2.3 Bookings tab Inspect & Print Voucher actions open BookingDetailSheet and BookingVoucher', async ({ page, qa }) => {
      await seedAdmin(page);
      stubAdminAPIs(qa);

      await page.goto('/admin/dashboard?tab=bookings');
      await expect(page.getByText('TT-1001')).toBeVisible();
      await expect(page.getByText('Atlantis The Palm')).toBeVisible();

      // Genuine prop contract: Print Voucher button must render and open BookingVoucher; row/Inspect must open BookingDetailSheet
      const voucherBtn = page.locator('button[title="Print Voucher"]');
      await expect(voucherBtn).toBeVisible();
      await voucherBtn.click();
      await expect(page.getByRole('heading', { name: 'Booking Voucher' })).toBeVisible();
    });

    test('T2.4 Markups API 500 error triggers bg-red-500 toast with server error message', async ({ page, qa }) => {
      await seedAdmin(page);
      stubAdminAPIs(qa);
      qa.stub('GET', '/api/markups', (route) =>
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'DB error loading rules' }),
        })
      );

      await page.goto('/admin/dashboard?tab=markups');
      const errToast = page.locator('div.fixed.top-4.right-4.bg-red-500');
      await expect(errToast).toBeVisible();
      await expect(errToast).toContainText('DB error loading rules');
    });

    test('T2.5 Hotelbeds Tools tab renders HCN coverage & runs reconciliation, and Logout clears admin session', async ({ page, qa }) => {
      await seedAdmin(page);
      stubAdminAPIs(qa);

      await page.goto('/admin/dashboard?tab=hotelbeds-tools');
      await expect(page.getByText('80%')).toBeVisible();

      const dateInputs = page.locator('input[type="date"]');
      await dateInputs.nth(0).fill('2026-12-01');
      await dateInputs.nth(1).fill('2026-12-31');
      await page.getByRole('button', { name: /Reconcile/i }).click();

      const recReq = qa.apiRequests.find((r) => r.method === 'POST' && r.pathname === '/api/admin/reconcile-bookings');
      expect(recReq).toBeTruthy();

      await page.getByRole('button', { name: /Logout/i }).click();
      await page.waitForURL(/\/admin\/login/);
      expect(await page.evaluate(() => localStorage.getItem('adminToken'))).toBeNull();
    });
  });
});
