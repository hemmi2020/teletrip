import { test, expect } from '@playwright/test';

const ADMIN_USER = {
  _id: 'admin-001',
  email: 'admin@telitrip.com',
  role: 'super_admin',
  fullname: { firstname: 'Super', lastname: 'Admin' },
};

const CUSTOMER_A = {
  _id: 'user-aaa',
  email: 'alice@example.com',
  phone: '+923001111111',
  fullname: { firstname: 'Alice', lastname: 'Khan' },
  isEmailVerified: true,
};

const CUSTOMER_B = {
  _id: 'user-bbb',
  email: 'bob@example.com',
  phone: '+923002222222',
  fullname: { firstname: 'Bob', lastname: 'Malik' },
  isEmailVerified: true,
};

function makeInitialBookings() {
  return [
    {
      _id: 'bk-hotel-1',
      bookingReference: 'TT-HTL-1001',
      bookingType: 'hotel',
      bookingSource: 'admin_manual',
      status: 'confirmed',
      isFreeCancellation: true,
      user: CUSTOMER_A,
      createdAt: '2026-12-20T10:00:00.000Z',
      pricing: { totalAmount: 95000, currency: 'PKR' },
      payment: { method: 'pay_on_site', status: 'pending', paidAmount: 0 },
      hotelBooking: {
        hotelName: 'Atlantis The Palm',
        destinationName: 'Dubai',
        checkIn: '2027-02-10T00:00:00.000Z',
        checkOut: '2027-02-13T00:00:00.000Z',
        nights: 3,
        rooms: [{ roomName: 'Ocean King', boardName: 'Bed & Breakfast', adults: 2, children: 0, rateClass: 'NOR' }],
      },
      guestInfo: {
        primaryGuest: { firstName: 'Alice', lastName: 'Khan', email: 'alice@example.com', phone: '+923001111111' },
        totalGuests: { adults: 2, children: 0, infants: 0 },
      },
      transferHistory: [],
    },
    {
      _id: 'bk-nrf-hidden',
      bookingReference: 'H-NRF-9999',
      bookingType: 'hotel',
      bookingSource: 'customer_web',
      status: 'cancelled',
      isFreeCancellation: false,
      hideFromCustomerDashboard: true,
      paymentCancelledAt: '2026-12-28T11:30:00.000Z',
      user: CUSTOMER_A,
      createdAt: '2026-12-28T11:25:00.000Z',
      pricing: { totalAmount: 142500, basePrice: 142500, currency: 'PKR' },
      payment: { method: 'HBLPay', status: 'cancelled', paidAmount: 0 },
      hotelBooking: {
        hotelName: 'Burj Al Arab Jumeirah',
        destinationName: 'Dubai',
        checkIn: '2027-01-15T00:00:00.000Z',
        checkOut: '2027-01-18T00:00:00.000Z',
        nights: 3,
        rooms: [{ roomName: 'Deluxe Suite', boardName: 'Room Only', adults: 2, children: 1, rateClass: 'NRF' }],
      },
      guestInfo: {
        primaryGuest: { firstName: 'Alice', lastName: 'Khan', email: 'alice@example.com', phone: '+923001111111' },
        totalGuests: { adults: 2, children: 1, infants: 0 },
      },
      transferHistory: [],
    },
  ];
}

async function setupAdminMocks(page, bookingsRef, capturedRef) {
  await page.addInitScript((admin) => {
    localStorage.setItem('adminToken', 'fake-admin-jwt');
    localStorage.setItem('adminData', JSON.stringify(admin));
    localStorage.setItem('adminUser', JSON.stringify(admin));
  }, ADMIN_USER);

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.includes('/admin/bookings/manual') && method === 'POST') {
      const body = req.postDataJSON();
      capturedRef.manualPayloads.push(body);
      const newBk = {
        _id: `bk-new-${capturedRef.manualPayloads.length}`,
        bookingReference:
          body.bookingType === 'activity'
            ? `TT-ACT-200${capturedRef.manualPayloads.length}`
            : body.bookingType === 'transfer'
              ? `TT-TRF-300${capturedRef.manualPayloads.length}`
              : `TT-MNL-100${capturedRef.manualPayloads.length}`,
        bookingType: body.bookingType,
        bookingSource: 'admin_manual',
        status: body.paymentStatus === 'paid' ? 'confirmed' : 'pending',
        user: CUSTOMER_A,
        createdAt: new Date().toISOString(),
        pricing: { totalAmount: body.totalAmountPKR, currency: 'PKR' },
        payment: { method: 'pay_on_site', status: body.paymentStatus === 'paid' ? 'completed' : 'pending' },
        guestInfo: {
          primaryGuest: { firstName: 'Alice', lastName: 'Khan', email: 'alice@example.com', phone: '+923001111111' },
          totalGuests: { adults: body.adults || 1, children: body.children || 0, infants: body.infants || 0 },
        },
        transferHistory: [],
        ...(body.bookingType === 'activity'
          ? {
              activityBooking: {
                activityName: body.hotelName,
                modalityName: body.modalityName,
                destination: body.destination,
                fromDate: body.activityDate,
                toDate: body.activityDate,
              },
            }
          : body.bookingType === 'transfer'
            ? {
                transferBooking: {
                  transfers: [{
                    transferType: body.transferType,
                    vehicle: body.vehicleName || body.hotelName,
                    pickupDate: body.pickupDate,
                    pickupTime: body.pickupTime,
                    pickupLocation: { description: body.pickupLocation },
                    dropoffLocation: { description: body.dropoffLocation },
                  }],
                },
              }
            : {
                hotelBooking: {
                  hotelName: body.hotelName,
                  destinationName: body.destination,
                  checkIn: body.checkIn,
                  checkOut: body.checkOut,
                  rooms: [{ roomName: body.roomName, boardName: body.boardName, adults: body.adults, children: body.children }],
                },
              }),
      };
      bookingsRef.unshift(newBk);
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: newBk }) });
    }

    if (url.match(/\/admin\/bookings\/[^/]+\/assign-user$/) && (method === 'PATCH' || method === 'PUT')) {
      const body = req.postDataJSON();
      capturedRef.assignPayloads.push(body);
      const bkId = url.split('/admin/bookings/')[1].split('/assign-user')[0];
      const bk = bookingsRef.find((b) => b._id === bkId);
      if (bk) {
        bk.user = CUSTOMER_B;
        bk.transferHistory = [
          ...(bk.transferHistory || []),
          {
            fromUser: CUSTOMER_A._id,
            fromUserName: 'Alice Khan',
            fromUserEmail: 'alice@example.com',
            toUser: CUSTOMER_B._id,
            toUserName: 'Bob Malik',
            toUserEmail: 'bob@example.com',
            transferredByName: 'Super Admin',
            transferredByEmail: 'admin@telitrip.com',
            note: body.note || '',
            notifiedCustomer: body.sendEmail !== false,
            transferredAt: new Date().toISOString(),
          },
        ];
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: bk }) });
    }

    if (url.includes('/admin/bookings')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            bookings: bookingsRef,
            docs: bookingsRef,
            pagination: {
              total: bookingsRef.length,
              page: 1,
              limit: 10,
              pages: 1,
            },
            counts: { all: bookingsRef.length, confirmed: 1, pending: 0, pay_later: 1, cancellation_requested: 0, cancelled: 1, completed: 0 },
          },
        }),
      });
    }

    if (url.includes('/admin/users')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            users: [CUSTOMER_A, CUSTOMER_B],
            docs: [CUSTOMER_A, CUSTOMER_B],
            pagination: { total: 2, page: 1, limit: 10, pages: 1 },
          },
        }),
      });
    }

    if (url.includes('/currency/settings') || url.includes('/currency/rates')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { rates: { AED: 75.5, EUR: 300, USD: 278, GBP: 355 }, primaryCurrency: 'AED' } }),
      });
    }

    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) });
  });
}

test.describe('Admin booking workflows', () => {
  test('create hotel/activity/transfer on behalf, live storefront launch, transfer tracking, and unpaid NRF visibility', async ({ page }) => {
    const bookings = makeInitialBookings();
    const captured = { manualPayloads: [], assignPayloads: [] };
    await setupAdminMocks(page, bookings, captured);

    await page.goto('/admin/dashboard?tab=bookings');
    await expect(page.getByText('TT-HTL-1001')).toBeVisible();
    await expect(page.getByText('H-NRF-9999')).toBeVisible();

    // 0. Verify Booking Type Filter pills exist and work
    await expect(page.getByRole('button', { name: /All Types/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Hotels/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Activities/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Transfers/i })).toBeVisible();

    // 1. Verify unpaid NRF booking cancelled on payment shows full badge & details in Admin CMS
    await expect(page.getByText('Hidden (Unpaid NRF)')).toBeVisible();
    await page.getByText('H-NRF-9999').click();
    const nrfDialog = page.getByRole('dialog');
    await expect(nrfDialog.getByText(/Unpaid NRF · Cancelled on Payment/i)).toBeVisible();
    await expect(nrfDialog.getByRole('heading', { name: 'Burj Al Arab Jumeirah' })).toBeVisible();
    await expect(nrfDialog.getByText(/Room Breakdown/i)).toBeVisible();
    await expect(nrfDialog.getByText(/PKR 142,500/).first()).toBeVisible();
    // Verify Supplier & Policy tab opens cleanly
    await nrfDialog.getByRole('button', { name: /Supplier & Policy/i }).click();
    await expect(nrfDialog.getByText(/Supplier Raw Policy/i)).toBeVisible();
    await page.keyboard.press('Escape');

    // 2. Reassign/transfer booking with note on Ownership & Audit tab and verify Transferred badge + Transfer History
    await page.getByText('TT-HTL-1001').click();
    const txDialog = page.getByRole('dialog');
    await txDialog.getByRole('button', { name: /Ownership & Audit/i }).click();
    await expect(txDialog.getByText('Assign / Reassign Customer Account')).toBeVisible();
    await txDialog.getByPlaceholder('Search user email or name...').fill('bob');
    await expect(txDialog.locator('select option', { hasText: 'bob@example.com' })).toBeAttached();
    await txDialog.locator('select').filter({ has: page.locator('option', { hasText: 'Select target user...' }) }).selectOption(CUSTOMER_B._id);
    await txDialog.getByPlaceholder(/Optional transfer note/i).fill('Customer requested ownership change');
    await txDialog.getByRole('button', { name: 'Reassign Booking' }).click();

    await expect.poll(() => captured.assignPayloads.length).toBe(1);
    expect(captured.assignPayloads[0].userId).toBe(CUSTOMER_B._id);
    expect(captured.assignPayloads[0].note).toBe('Customer requested ownership change');
    await expect(txDialog.getByText('Transfer / Ownership History')).toBeVisible();
    await expect(txDialog.getByText(/Alice Khan.*Bob Malik/)).toBeVisible();
    await expect(txDialog.getByText(/Customer requested ownership change/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Transferred').first()).toBeVisible();

    // 3. Create manual Activity & Transfer bookings on behalf of Customer A using visual type selector buttons
    await page.getByRole('button', { name: /New Booking/i }).click();
    await expect(page.getByText('Create Booking on Behalf of Customer')).toBeVisible();
    await page.getByRole('button', { name: /Alice Khan/i }).first().click();

    // Switch to Manual Entry and create Activity
    await page.getByRole('button', { name: 'Manual / Concierge Entry' }).click();
    const modal = page.getByRole('dialog');
    await modal.getByRole('button', { name: /^Activity$/i }).click();
    await modal.getByPlaceholder('e.g. Desert Safari Dubai').fill('Evening Desert Safari');
    await modal.getByPlaceholder('e.g. Evening Tour with BBQ Dinner').fill('VIP Camp + Dune Bashing');
    await modal.getByPlaceholder('e.g. 85000').fill('25000');
    await expect(modal.getByText(/Summary:/i)).toBeVisible();
    await modal.getByRole('button', { name: 'Create & Assign Booking' }).click();
    await expect.poll(() => captured.manualPayloads.length).toBe(1);
    expect(captured.manualPayloads[0].bookingType).toBe('activity');
    expect(captured.manualPayloads[0].modalityName).toBe('VIP Camp + Dune Bashing');

    // Create Transfer
    await page.getByRole('button', { name: /New Booking/i }).click();
    const modal2 = page.getByRole('dialog');
    await expect(modal2.getByText('Alice Khan')).toBeVisible();
    await modal2.getByRole('button', { name: 'Manual / Concierge Entry' }).click();
    await modal2.getByRole('button', { name: /^Transfer$/i }).click();
    await modal2.getByPlaceholder('e.g. Private Sedan / Executive Van').fill('Mercedes Vito Van');
    await modal2.getByPlaceholder('e.g. DXB Airport Terminal 3').fill('DXB Airport');
    await modal2.getByPlaceholder('e.g. Atlantis, The Palm').fill('Atlantis The Palm');
    await modal2.getByPlaceholder('e.g. 85000').fill('32000');
    await modal2.getByRole('button', { name: 'Create & Assign Booking' }).click();
    await expect.poll(() => captured.manualPayloads.length).toBe(2);
    expect(captured.manualPayloads[1].bookingType).toBe('transfer');
    expect(captured.manualPayloads[1].pickupLocation).toBe('DXB Airport');
    expect(captured.manualPayloads[1].dropoffLocation).toBe('Atlantis The Palm');

    // Filter table to Transfers only and verify Mercedes Vito Van is visible with route card in modal
    await page.getByRole('button', { name: /^Transfers/i }).click();
    await expect(page.getByText('Mercedes Vito Van')).toBeVisible();
    await expect(page.getByText('Evening Desert Safari')).toHaveCount(0);
    await page.getByText('Mercedes Vito Van').click();
    const trDialog = page.getByRole('dialog');
    await expect(trDialog.getByText(/Transfer Route & Vehicle/i)).toBeVisible();
    await expect(trDialog.getByText('DXB Airport', { exact: true })).toBeVisible();
    await expect(trDialog.getByText('Atlantis The Palm', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /All Types/i }).click();

    // 4. Launch Live Storefront Search on behalf of Customer A
    await page.getByRole('button', { name: /New Booking/i }).click();
    const modal3 = page.getByRole('dialog');
    await modal3.getByRole('button', { name: 'Live Storefront Search' }).click();
    await expect(modal3.getByText('Alice Khan')).toBeVisible();
    await modal3.getByRole('button', { name: 'Launch Live Search for Customer' }).click();
    await expect(page).toHaveURL(/\/home/);
    await expect(page.getByText(/Booking on behalf of:/i)).toBeVisible();
  });
});
