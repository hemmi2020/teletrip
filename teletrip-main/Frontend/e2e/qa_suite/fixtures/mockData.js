export const DEFAULT_CURRENCY_RATES = {
  success: true,
  data: {
    primaryCurrency: 'AED',
    rates: {
      AED: 75.39,
      EUR: 309.84,
      USD: 276.69,
      GBP: 370.9,
      PKR: 1,
    },
    commissionPercentage: 10,
    serviceChargePercentage: 1,
    exchangeRate: 75.39,
  },
};

export function makeHotelSearchPayload(overrides = {}) {
  const futureCancelDate = '2027-12-01T23:59:00Z';
  const defaultHotels = [
    {
      code: 103294,
      name: 'Atlantis The Palm',
      categoryCode: '5EST',
      categoryName: '5 STARS',
      destinationCode: 'DXB',
      destinationName: 'Dubai',
      zoneCode: 10,
      zoneName: 'Palm Jumeirah',
      latitude: '25.1304',
      longitude: '55.1171',
      minRatePkr: 85000,
      minRate: 85000,
      minRateTaxesPkr: 4500,
      currency: 'PKR',
      displayCurrency: 'PKR',
      thumbnail: '/images/slider1.jpg',
      images: ['/images/slider1.jpg', '/images/1.jpg', '/images/2.jpg'],
      amenities: ['WiFi', 'Pool', 'Spa', 'Breakfast'],
      facilities: [
        { code: 100, description: 'Free WiFi', indFee: false },
        { code: 200, description: 'Private Beach Access', indFee: false },
        { code: 300, description: 'Airport Shuttle', indFee: true },
      ],
      accommodationTypeCode: 'H',
      chainCode: 'ATL',
      segmentCodes: [{ segmentCode: '119' }],
      luxury: true,
      rooms: [
        {
          code: 'DLX-K',
          name: 'Deluxe King Room',
          rates: [
            {
              rateKey: 'RK_ATL_DLX_BB',
              boardCode: 'BB',
              boardName: 'BED AND BREAKFAST',
              rateClass: 'NOR',
              paymentType: 'AT_WEB',
              allotment: 4,
              packaging: false,
              pricePkr: 85000,
              totalAmountPkr: 85000,
              baseFarePkr: 78000,
              taxesAndFeesPkr: 7000,
              price: 85000,
              displayCurrency: 'PKR',
              cancellationPolicies: [{ amountPkr: 0, amount: 0, from: futureCancelDate }],
              excludedTaxes: [
                { type: 'TOURISM_FEE', subType: 'Tourism Dirham', currency: 'AED', amount: '20.00', included: false },
              ],
              promotions: [{ code: 'EARLY', name: 'Early Bird Offer' }],
              offers: [],
              rateComments: 'Tourism Dirham fee payable locally at hotel check-in.',
            },
            {
              rateKey: 'RK_ATL_DLX_NRF',
              boardCode: 'RO',
              boardName: 'ROOM ONLY',
              rateClass: 'NRF',
              paymentType: 'AT_WEB',
              allotment: 2,
              packaging: true,
              pricePkr: 92000,
              totalAmountPkr: 92000,
              baseFarePkr: 85000,
              taxesAndFeesPkr: 7000,
              price: 92000,
              displayCurrency: 'PKR',
              cancellationPolicies: [{ amountPkr: 92000, amount: 92000, from: '2025-01-01T00:00:00Z' }],
              excludedTaxes: [],
              promotions: [],
              offers: [],
              rateComments: 'Non-refundable promotional rate.',
            },
          ],
        },
        {
          code: 'SUI-O',
          name: 'Ocean Suite',
          rates: [
            {
              rateKey: 'RK_ATL_SUI_FB',
              boardCode: 'FB',
              boardName: 'FULL BOARD',
              rateClass: 'NOR',
              paymentType: 'AT_WEB',
              allotment: 2,
              packaging: false,
              pricePkr: 145000,
              totalAmountPkr: 145000,
              baseFarePkr: 135000,
              taxesAndFeesPkr: 10000,
              price: 145000,
              displayCurrency: 'PKR',
              cancellationPolicies: [{ amountPkr: 0, amount: 0, from: futureCancelDate }],
              excludedTaxes: [],
              promotions: [],
              offers: [],
            },
          ],
        },
      ],
    },
    {
      code: 204501,
      name: 'Rove Downtown Dubai',
      categoryCode: '3EST',
      categoryName: '3 STARS',
      destinationCode: 'DXB',
      destinationName: 'Dubai',
      zoneCode: 20,
      zoneName: 'Downtown Dubai',
      latitude: '25.2005',
      longitude: '55.2812',
      minRatePkr: 35000,
      minRate: 35000,
      minRateTaxesPkr: 2500,
      currency: 'PKR',
      displayCurrency: 'PKR',
      thumbnail: '/images/1.jpg',
      images: ['/images/1.jpg', '/images/2.jpg'],
      amenities: ['WiFi', 'Pool', 'Gym'],
      facilities: [{ code: 100, description: 'Free WiFi', indFee: false }],
      accommodationTypeCode: 'H',
      chainCode: 'ROVE',
      segmentCodes: [{ segmentCode: '33' }],
      luxury: false,
      rooms: [
        {
          code: 'STD-RO',
          name: 'Rover Room',
          rates: [
            {
              rateKey: 'RK_ROVE_STD_NRF',
              boardCode: 'RO',
              boardName: 'ROOM ONLY',
              rateClass: 'NRF',
              paymentType: 'AT_WEB',
              allotment: 6,
              packaging: false,
              pricePkr: 45000,
              totalAmountPkr: 45000,
              price: 45000,
              displayCurrency: 'PKR',
              cancellationPolicies: [{ amountPkr: 45000, amount: 45000, from: '2025-01-01T00:00:00Z' }],
              excludedTaxes: [],
            },
            {
              rateKey: 'RK_ROVE_STD_FREE',
              boardCode: 'BB',
              boardName: 'BED AND BREAKFAST',
              rateClass: 'NOR',
              paymentType: 'AT_WEB',
              allotment: 5,
              packaging: false,
              pricePkr: 35000,
              totalAmountPkr: 35000,
              price: 35000,
              displayCurrency: 'PKR',
              cancellationPolicies: [{ amountPkr: 0, amount: 0, from: futureCancelDate }],
              excludedTaxes: [],
            },
          ],
        },
      ],
    },
    {
      code: 309900,
      name: 'Jumeirah Beach Resort',
      categoryCode: '4EST',
      categoryName: '4 STARS',
      destinationCode: 'DXB',
      destinationName: 'Dubai',
      zoneCode: 30,
      zoneName: 'Jumeirah',
      latitude: '25.1413',
      longitude: '55.1853',
      minRatePkr: 58000,
      minRate: 58000,
      minRateTaxesPkr: 3200,
      currency: 'PKR',
      displayCurrency: 'PKR',
      thumbnail: '/images/2.jpg',
      images: ['/images/2.jpg'],
      amenities: ['WiFi', 'Pool', 'Parking'],
      facilities: [{ code: 100, description: 'Free WiFi', indFee: false }],
      accommodationTypeCode: 'R',
      chainCode: 'JUM',
      segmentCodes: [{ segmentCode: '37' }],
      luxury: false,
      rooms: [
        {
          code: 'STD-BB',
          name: 'Standard Sea View',
          rates: [
            {
              rateKey: 'RK_JUM_STD_BB',
              boardCode: 'BB',
              boardName: 'BED AND BREAKFAST',
              rateClass: 'NOR',
              paymentType: 'AT_WEB',
              allotment: 3,
              packaging: true,
              pricePkr: 58000,
              totalAmountPkr: 58000,
              price: 58000,
              displayCurrency: 'PKR',
              cancellationPolicies: [{ amountPkr: 0, amount: 0, from: futureCancelDate }],
              excludedTaxes: [],
            },
          ],
        },
      ],
    },
  ];

  const hotels = overrides.hotels ?? defaultHotels;
  return {
    success: true,
    data: {
      hotels: {
        hotels,
        total: hotels.length,
      },
    },
    ...overrides.extra,
  };
}

export function makeHotelContentPayload(hotelCode = 103294) {
  return {
    success: true,
    data: {
      code: Number(hotelCode),
      name: 'Atlantis The Palm',
      description: 'Iconic beachfront resort on Palm Jumeirah featuring Aquaventure waterpark access and world-class dining.',
      address: { content: 'Crescent Road, Palm Jumeirah', street: 'Crescent Road', number: '1' },
      city: { content: 'Dubai' },
      phones: [{ phoneNumber: '+97144262000', phoneType: 'PHONEHOTEL' }],
      categoryCode: '5EST',
      accommodationType: { code: 'H', typeDescription: 'Hotel' },
      email: 'reservations@atlantis-test.example',
      web: 'https://example.invalid',
      coordinates: { latitude: 25.1304, longitude: 55.1171 },
      facilities: [
        { code: 100, groupCode: 10, description: 'High-speed WiFi', indFee: false },
        { code: 200, groupCode: 60, description: 'Infinity Pool', indFee: false },
        { code: 300, groupCode: 70, description: 'Valet Parking', indFee: true },
        { code: 400, groupCode: 70, description: 'Spa & Hammam Treatments', indFee: true },
      ],
      paidFacilities: [
        { code: 300, description: 'Valet Parking', indFee: true },
        { code: 400, description: 'Spa & Hammam Treatments', indFee: true },
      ],
      freeFacilities: [
        { code: 100, description: 'High-speed WiFi', indFee: false },
        { code: 200, description: 'Infinity Pool', indFee: false },
      ],
      rooms: [
        { roomCode: 'DLX-K', roomName: 'Deluxe King Room', facilities: [] },
        { roomCode: 'SUI-O', roomName: 'Ocean Suite', facilities: [] },
      ],
      images: [
        { path: '/images/slider1.jpg', imageTypeCode: 'HAB', typeCode: 'HAB', roomCode: 'DLX-K', roomType: 'Rooms' },
        { path: '/images/1.jpg', imageTypeCode: 'GEN', typeCode: 'GEN' },
        { path: '/images/2.jpg', imageTypeCode: 'RES', typeCode: 'RES' },
        { path: '/images/3.jpg', imageTypeCode: 'PIS', typeCode: 'PIS' },
      ].map((img) => ({
        ...img,
        // Keep path clean for buildImageAlbums while overriding URL resolution in tests if needed
        url: img.path,
      })),
    },
  };
}

export function makeTransfersSearchPayload(overrides = {}) {
  return {
    success: true,
    data: {
      transfers: overrides.transfers ?? [
        {
          id: 'tr-1',
          rateKey: 'TRK_SEDAN_1',
          transferType: 'PRIVATE',
          category: 'Standard Sedan',
          vehicle: 'Toyota Camry',
          direction: 'ARRIVAL',
          minPaxCapacity: 1,
          maxPaxCapacity: 3,
          price: { amount: 50, currency: 'EUR' },
          cancellationPolicies: [{ amount: 0 }],
          images: [],
          transferDetails: [{ name: 'Duration 45 min' }, { name: '2 Suitcases' }],
          remarks: [{ description: 'Driver meets at Arrivals Hall', mandatory: false }],
        },
        {
          id: 'tr-2',
          rateKey: 'TRK_VAN_2',
          transferType: 'SHARED',
          category: 'Executive Van',
          vehicle: 'Mercedes V-Class',
          direction: 'ARRIVAL',
          minPaxCapacity: 1,
          maxPaxCapacity: 7,
          price: { amount: 120, currency: 'EUR' },
          cancellationPolicies: [{ amount: 25 }],
          images: [],
          transferDetails: [{ name: 'Duration 45 min' }, { name: '7 Suitcases' }],
          remarks: [{ description: 'Flight number mandatory 24h prior', mandatory: true }],
        },
      ],
    },
  };
}

export function makeActivitiesSearchPayload(overrides = {}) {
  return {
    success: true,
    data: {
      activities: overrides.activities ?? [
        {
          code: 'ACT-SAFARI',
          name: 'Premium Desert Safari',
          activityFactsheetType: 'Tours',
          destination: 'Dubai',
          country: 'AE',
          supplier: 'Arabian Adventures',
          voucherType: 'MOBILE',
          services: ['Hotel Pickup', 'BBQ Dinner'],
          pricing: { amount: 100, currency: 'EUR' },
          scheduling: {
            duration: { value: 6, metric: 'HOURS' },
            opened: [
              { openingTime: '15:00', closeTime: '21:00' },
              { openingTime: '16:00', closeTime: '22:00' },
            ],
          },
          summary: '<p>Dune bashing and sunset camp experience.</p>',
          description: '<p>Includes 4x4 pickup, camel ride, and live entertainment.</p>',
          images: ['/images/1.jpg', '/images/2.jpg', '/images/3.jpg'],
          segmentationGroups: [{ name: 'Adventure', segments: [{ name: 'Afternoon' }] }],
        },
        {
          code: 'ACT-BURJ',
          name: 'Burj Khalifa At The Top',
          activityFactsheetType: 'Tickets',
          destination: 'Dubai',
          country: 'AE',
          supplier: 'Emaar',
          voucherType: 'PRINTED',
          services: ['Skip the line'],
          pricing: { amount: 60, currency: 'EUR' },
          scheduling: {
            duration: { value: 2, metric: 'HOURS' },
            opened: [],
          },
          summary: '<p>Observation deck Levels 124 & 125.</p>',
          description: '<p>Panoramic skyline views from the tallest tower.</p>',
          images: ['/images/slider1.jpg'],
          segmentationGroups: [{ name: 'City', segments: [{ name: 'Morning' }] }],
        },
      ],
    },
  };
}

export function makeActivityDetailPayload(code = 'ACT-SAFARI', overrides = {}) {
  return {
    success: true,
    data: {
      code,
      name: overrides.name ?? 'Premium Desert Safari',
      summary: overrides.summary ?? '<p>Dune bashing and sunset camp experience.</p>',
      description: overrides.description ?? '<p>Includes 4x4 pickup, camel ride, and live entertainment.</p>',
      duration: '6 hours',
      modalities: overrides.modalities ?? [
        {
          code: 'MOD-STD',
          name: 'Standard Safari',
          duration: '6 hours',
          pricing: [
            { amount: 100, currency: 'EUR', paxType: 'ADULT' },
            { amount: 75, currency: 'EUR', paxType: 'CHILD' },
          ],
        },
        {
          code: 'MOD-VIP',
          name: 'VIP Private Camp',
          duration: '7 hours',
          pricing: [{ amount: 180, currency: 'EUR', paxType: 'ADULT' }],
        },
      ],
      fullDescription: [
        { title: 'Inclusions', included: ['4x4 transfers', 'Dinner'], excluded: ['Quad bike'] },
      ],
      cancellationPolicies: [{ dateFrom: '2026-12-01', amount: 0 }],
    },
  };
}

export const ADMIN_USER = {
  _id: 'adm_1',
  email: 'admin@telitrip.com',
  role: 'admin',
  status: 'active',
  fullname: { firstname: 'Zeeshan', lastname: 'Admin' },
};

export const REGULAR_USER = {
  _id: 'usr_1',
  email: 'traveler@test.com',
  role: 'user',
  status: 'active',
  fullname: { firstname: 'Sara', lastname: 'Ali' },
  phone: '+923001234567',
};
