/**
 * Single source of truth for Telitrip editorial HTML email templates.
 * Used as both MongoDB CMS seed definitions and live runtime fallbacks.
 */

function wrapInBrand(bodyHtml, badgeText = 'Telitrip Concierge') {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#172554 55%,#1d4ed8 100%);padding:26px 32px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#bfdbfe;margin-bottom:4px;">${badgeText}</div>
              <div style="font-size:24px;font-weight:800;letter-spacing:-0.03em;color:#ffffff;">Telitrip</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;background-color:#ffffff;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 32px;text-align:center;">
              <p style="margin:0 0 6px 0;color:#475569;font-size:12px;">&copy; ${new Date().getFullYear()} Telitrip. All rights reserved.</p>
              <p style="margin:0;color:#64748b;font-size:11px;">
                24/7 Concierge: <a href="mailto:customer@telitrip.com" style="color:#1d4ed8;text-decoration:none;">customer@telitrip.com</a> &nbsp;&middot;&nbsp; WhatsApp: +92 300 0347881 &nbsp;&middot;&nbsp; www.telitrip.com
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function ctaButton(text, url, bgColor = '#1d4ed8') {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;">
  <tr>
    <td align="center" style="background-color:${bgColor};border-radius:10px;">
      <a href="${url}" target="_blank" style="display:inline-block;padding:12px 26px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">${text}</a>
    </td>
  </tr>
</table>`;
}

function kvTable(rowsHtml) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin:16px 0;border-collapse:collapse;font-size:13px;">
  ${rowsHtml}
</table>`;
}

function kvRow(label, value, highlight = false) {
  return `<tr>
  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:40%;vertical-align:top;">${label}</td>
  <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:${highlight ? '800' : '600'};color:${highlight ? '#1d4ed8' : '#0f172a'};">${value}</td>
</tr>`;
}

const defaultTemplateDefinitions = [
  // ─── ACCOUNT TEMPLATES ───
  {
    name: 'Welcome',
    slug: 'welcome',
    category: 'account',
    subject: 'Welcome to Telitrip, {{firstName}}!',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Welcome aboard, {{firstName}}!</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;line-height:1.65;">Thank you for joining Telitrip. Your account is active and ready to book hotels, transfers, and curated activities worldwide in PKR.</p>
      ${ctaButton('Explore Stays & Deals', '{{exploreUrl}}')}
      <p style="margin:0;color:#64748b;font-size:13px;">Warm regards,<br>The Telitrip Team</p>
    `),
    textContent: 'Welcome to Telitrip, {{firstName}}! Start exploring destinations: {{exploreUrl}}',
    variables: [
      { key: 'firstName', description: 'User first name', required: true, defaultValue: 'Traveler' },
      { key: 'exploreUrl', description: 'URL to explore destinations', required: false, defaultValue: 'https://telitrip.com/destinations' }
    ],
    sampleData: { firstName: 'Ahmed', exploreUrl: 'https://telitrip.com/destinations' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Password Reset',
    slug: 'password_reset',
    category: 'account',
    subject: 'Reset Your Telitrip Password',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Password Reset Request</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;line-height:1.65;">Hi {{firstName}}, we received a request to reset your Telitrip account password. Click below to set a new password:</p>
      ${ctaButton('Reset Password', '{{resetLink}}')}
      <p style="margin:0 0 8px 0;color:#64748b;font-size:13px;">This link will expire in <strong>{{expiryTime}}</strong>.</p>
      <p style="margin:0;color:#64748b;font-size:12px;">If you did not request a reset, you can safely ignore this email.</p>
    `, 'Account Security'),
    textContent: 'Hi {{firstName}}, reset your password here (expires in {{expiryTime}}): {{resetLink}}',
    variables: [
      { key: 'firstName', description: 'User first name', required: true, defaultValue: 'User' },
      { key: 'resetLink', description: 'Password reset URL', required: true, defaultValue: '' },
      { key: 'expiryTime', description: 'Link expiry duration', required: false, defaultValue: '10 minutes' }
    ],
    sampleData: { firstName: 'Ahmed', resetLink: 'https://telitrip.com/reset-password/sample', expiryTime: '10 minutes' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Password Changed',
    slug: 'password_changed',
    category: 'account',
    subject: 'Your Telitrip Password Has Been Changed',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Password Updated</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;line-height:1.65;">Hi {{firstName}}, your Telitrip account password was changed on {{changedAt}}.</p>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;line-height:1.65;">If you did not authorize this change, please contact our team immediately.</p>
      ${ctaButton('Contact Support', '{{supportUrl}}')}
    `, 'Account Security'),
    textContent: 'Hi {{firstName}}, your Telitrip password was changed on {{changedAt}}. Contact customer@telitrip.com if unauthorized.',
    variables: [
      { key: 'firstName', description: 'User first name', required: true, defaultValue: 'User' },
      { key: 'changedAt', description: 'Date of change', required: false, defaultValue: 'Today' },
      { key: 'supportUrl', description: 'Contact page URL', required: false, defaultValue: 'https://telitrip.com/contact' }
    ],
    sampleData: { firstName: 'Ahmed', changedAt: '18 December 2026', supportUrl: 'https://telitrip.com/contact' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Account Suspended',
    slug: 'account_suspended',
    category: 'account',
    subject: 'Notice: Your Telitrip Account Has Been Suspended',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#b91c1c;font-size:21px;font-weight:800;">Account Suspended</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;line-height:1.65;">Your Telitrip account has been suspended for the following reason:</p>
      <div style="background-color:#fef2f2;border-left:4px solid #dc2626;padding:12px 16px;margin:0 0 16px 0;font-size:13px;color:#7f1d1d;">{{reason}}</div>
      ${ctaButton('Contact Support', '{{supportUrl}}')}
    `, 'Account Notice'),
    textContent: 'Your Telitrip account has been suspended. Reason: {{reason}}',
    variables: [
      { key: 'reason', description: 'Suspension reason', required: true, defaultValue: 'Policy review' },
      { key: 'supportUrl', description: 'Support page URL', required: false, defaultValue: 'https://telitrip.com/contact' }
    ],
    sampleData: { reason: 'Account security verification required', supportUrl: 'https://telitrip.com/contact' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Account Reactivated',
    slug: 'account_reactivated',
    category: 'account',
    subject: 'Your Telitrip Account Is Active Again',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#15803d;font-size:21px;font-weight:800;">Account Reactivated</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;line-height:1.65;">Your Telitrip account has been reactivated. You can sign in and manage your bookings normally.</p>
      ${ctaButton('Sign In to Telitrip', '{{loginUrl}}')}
    `),
    textContent: 'Your Telitrip account has been reactivated. Log in at {{loginUrl}}',
    variables: [
      { key: 'loginUrl', description: 'Login URL', required: false, defaultValue: 'https://telitrip.com/login' }
    ],
    sampleData: { loginUrl: 'https://telitrip.com/login' },
    isDefault: true,
    isActive: true
  },

  // ─── HOTEL, TRANSFER & ACTIVITY BOOKING TEMPLATES ───
  {
    name: 'Paid Hotel Booking Confirmation & Voucher Summary',
    slug: 'booking_confirmation',
    category: 'booking',
    subject: 'Confirmed Hotel Booking — {{bookingReference}} ({{hotelName}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 8px 0;color:#0f172a;font-size:21px;font-weight:800;">Your Stay Is Confirmed</h2>
      <p style="margin:0 0 16px 0;color:#334155;font-size:14px;line-height:1.6;">Hi {{userName}}, your payment is verified and your Telitrip booking voucher is ready.</p>
      ${kvTable(
        kvRow('Telitrip Booking Ref', '{{bookingReference}}', true) +
        kvRow('Hotel', '{{hotelName}}') +
        kvRow('Address', '{{hotelAddress}}') +
        kvRow('Room(s) & Board', '{{roomName}}') +
        kvRow('Guests / Pax', '{{paxSummary}}') +
        kvRow('Check-in', '{{checkInDate}}') +
        kvRow('Check-out', '{{checkOutDate}}') +
        kvRow('Total Paid (Retail)', '{{totalAmount}}', true)
      )}
      <div style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px 14px;margin:14px 0;font-size:12px;color:#1e3a8a;line-height:1.55;">
        <strong>Fast-Track Check-In Note:</strong> Your personal Hotel Confirmation Number (HCN) is shared separately by our concierge team via email before check-in.
      </div>
      <div style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px 14px;margin:12px 0;font-size:12px;color:#78350f;line-height:1.55;">
        <strong>Local Taxes &amp; Property Charges:</strong> {{excludedTaxesNotice}}<br/>
        <strong>Facilities Notice:</strong> {{paidFacilitiesNotice}}
      </div>
      ${ctaButton('View & Download PDF Voucher', '{{voucherUrl}}')}
      <p style="margin:16px 0 0 0;padding-top:12px;border-top:1px solid #e2e8f0;color:#64748b;font-size:11px;line-height:1.5;">{{legalFooter}}</p>
    `, 'Confirmed Booking Voucher'),
    textContent: 'Confirmed Hotel Booking {{bookingReference}} at {{hotelName}}. Check-in: {{checkInDate}}, Check-out: {{checkOutDate}}. Guests: {{paxSummary}}. Total Paid: {{totalAmount}}. View voucher: {{voucherUrl}}. {{legalFooter}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Traveler' },
      { key: 'bookingReference', description: 'Telitrip booking reference', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'hotelAddress', description: 'Hotel address', required: false, defaultValue: '' },
      { key: 'roomName', description: 'Room & board summary', required: false, defaultValue: '' },
      { key: 'paxSummary', description: 'Adults, children & child ages', required: false, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Total retail PKR paid', required: true, defaultValue: '' },
      { key: 'excludedTaxesNotice', description: 'Excluded city taxes payable at hotel', required: false, defaultValue: '' },
      { key: 'paidFacilitiesNotice', description: 'Paid property facilities notice', required: false, defaultValue: '' },
      { key: 'legalFooter', description: 'Mandatory Bedsonline supplier legal text', required: false, defaultValue: '' },
      { key: 'voucherUrl', description: 'Link to view/download PDF voucher', required: false, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: {
      userName: 'Ahmed',
      bookingReference: 'H17950012ABCD',
      hotelName: 'Landmark Grand Hotel',
      hotelAddress: 'Al Riqqa Street, Dubai',
      roomName: 'Double Standard (Room Only)',
      paxSummary: '2 Adults, 1 Child (Ages: 4)',
      checkInDate: '20 December 2026',
      checkOutDate: '23 December 2026',
      totalAmount: 'PKR 45,000',
      excludedTaxesNotice: 'Tourism Dirham AED 30 payable at reception.',
      paidFacilitiesNotice: 'Spa access incurs local charge.',
      legalFooter: 'Payable through HOTELBEDS DMCC, acting as agent for the service operating company. VAT: 100035906500003 Reference: 148-6174394',
      voucherUrl: 'https://telitrip.com/account'
    },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Personal HCN Fast-Track Check-In Email',
    slug: 'hotel_hcn_fasttrack',
    category: 'booking',
    subject: 'Your Hotel Confirmation Number (HCN) — {{hotelName}} ({{bookingReference}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Your Hotel Confirmation Number (HCN)</h2>
      <p style="margin:0 0 12px 0;color:#334155;font-size:14px;">Dear {{guestName}},</p>
      <p style="margin:0 0 20px 0;color:#334155;font-size:14px;line-height:1.65;">{{customMessage}}</p>
      <div style="background:#eff6ff;border:2px solid #2563eb;border-radius:14px;padding:18px;text-align:center;margin-bottom:20px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.14em;color:#1d4ed8;">Hotel Confirmation Number (HCN)</div>
        <div style="font-size:26px;font-weight:800;letter-spacing:0.06em;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:6px;">{{hcn}}</div>
        <div style="font-size:12px;color:#475569;margin-top:4px;">Present this number at hotel reception upon arrival</div>
      </div>
      ${kvTable(
        kvRow('Telitrip Reference', '{{bookingReference}}', true) +
        kvRow('Hotel', '{{hotelName}}') +
        kvRow('Room', '{{roomName}}') +
        kvRow('Check-in', '{{checkInDate}}') +
        kvRow('Check-out', '{{checkOutDate}}')
      )}
    `, 'Telitrip VIP Check-In'),
    textContent: 'Dear {{guestName}}, {{customMessage}} Hotel Confirmation Number (HCN): {{hcn}}. Ref: {{bookingReference}}. Hotel: {{hotelName}} ({{checkInDate}} - {{checkOutDate}}).',
    variables: [
      { key: 'guestName', description: 'Lead guest full name', required: true, defaultValue: 'Valued Guest' },
      { key: 'hcn', description: 'Hotel Confirmation Number', required: true, defaultValue: '' },
      { key: 'customMessage', description: 'Personal message from concierge', required: false, defaultValue: 'Please show this Hotel Confirmation Number (HCN) at the hotel reception to fast-track your check-in.' },
      { key: 'bookingReference', description: 'Telitrip reference', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'roomName', description: 'Room name', required: false, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: false, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: false, defaultValue: '' }
    ],
    sampleData: {
      guestName: 'Ahmed Khan',
      hcn: 'HTL-998124',
      customMessage: 'Please show this Hotel Confirmation Number (HCN) at the hotel reception upon arrival to fast-track your check-in.',
      bookingReference: 'H17950012ABCD',
      hotelName: 'Landmark Grand Hotel',
      roomName: 'Double Standard',
      checkInDate: '20 December 2026',
      checkOutDate: '23 December 2026'
    },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Pay Later / Reserved Booking (Locked Until Payment)',
    slug: 'pay_on_site_confirmation',
    category: 'payment',
    subject: 'Booking Reserved — Complete Payment to Unlock Voucher ({{bookingReference}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Booking Reserved — Payment Required</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;line-height:1.6;">Hi {{userName}}, your booking has been reserved. Please complete your online payment to unlock full booking details and your Telitrip voucher.</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Check-in', '{{checkInDate}}') +
        kvRow('Check-out', '{{checkOutDate}}') +
        kvRow('Amount Due', '{{totalAmount}}', true) +
        kvRow('Status', 'Reserved · Payment Pending')
      )}
      <div style="background-color:#fffbeb;border-left:4px solid #f59e0b;padding:12px 14px;margin:14px 0;font-size:12px;color:#78350f;line-height:1.55;">
        <strong>Voucher &amp; Hotel Details Locked:</strong> Full property details, room confirmation, and downloadable PDF voucher will be unlocked immediately after payment. Live availability and pricing are verified when paying.
      </div>
      ${ctaButton('Pay Now to Get Voucher & Details', '{{payNowUrl}}')}
    `, 'Reservation Hold'),
    textContent: 'Hi {{userName}}, booking {{bookingReference}} is reserved ({{checkInDate}} - {{checkOutDate}}). Amount due: {{totalAmount}}. Complete payment to unlock your voucher: {{payNowUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Total amount due', required: true, defaultValue: '' },
      { key: 'payNowUrl', description: 'Direct Pay Now checkout URL', required: true, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: {
      userName: 'Ahmed',
      bookingReference: 'H17950012ABCD',
      checkInDate: '20 December 2026',
      checkOutDate: '23 December 2026',
      totalAmount: 'PKR 45,000',
      payNowUrl: 'https://telitrip.com/checkout?bookingId=sample'
    },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Booking Cancellation',
    slug: 'booking_cancellation',
    category: 'booking',
    subject: 'Booking Cancelled — {{bookingReference}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#b91c1c;font-size:21px;font-weight:800;">Booking Cancelled</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your reservation has been cancelled. Here is the summary:</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Property / Service', '{{hotelName}}') +
        kvRow('Original Amount', '{{totalAmount}}') +
        kvRow('Cancellation Fee', '{{cancellationFee}}') +
        kvRow('Refund Amount', '{{refundAmount}}', true)
      )}
      <p style="margin:0;color:#475569;font-size:13px;">Any eligible refund is processed within 5–7 business days to your original payment method.</p>
    `, 'Cancellation Notice'),
    textContent: 'Booking {{bookingReference}} cancelled. Original: {{totalAmount}}, Fee: {{cancellationFee}}, Refund: {{refundAmount}}.',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Original amount', required: true, defaultValue: '' },
      { key: 'cancellationFee', description: 'Cancellation fee', required: false, defaultValue: 'PKR 0' },
      { key: 'refundAmount', description: 'Refund amount', required: true, defaultValue: 'PKR 0' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', hotelName: 'Landmark Grand Hotel', totalAmount: 'PKR 45,000', cancellationFee: 'PKR 0', refundAmount: 'PKR 45,000' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Booking Status Update',
    slug: 'booking_status_update',
    category: 'booking',
    subject: 'Booking Status Update — {{bookingReference}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Booking Status Update</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your booking <strong>{{bookingReference}}</strong> ({{hotelName}}) has been updated:</p>
      ${kvTable(kvRow('Current Status', '{{status}}', true) + kvRow('Operations Note', '{{adminNotes}}'))}
    `),
    textContent: 'Booking {{bookingReference}} ({{hotelName}}) status: {{status}}. Note: {{adminNotes}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'status', description: 'New booking status', required: true, defaultValue: 'confirmed' },
      { key: 'adminNotes', description: 'Operations notes', required: false, defaultValue: '' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', hotelName: 'Landmark Grand Hotel', status: 'confirmed', adminNotes: 'Verified with hotel' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Transfer Booking Confirmation',
    slug: 'transfer_confirmation',
    category: 'booking',
    subject: 'Transfer Confirmed — {{bookingReference}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Transfer Booking Confirmed</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your transfer reservation is confirmed.</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Vehicle / Service', '{{vehicle}}') +
        kvRow('Pickup', '{{pickupLocation}}') +
        kvRow('Drop-off', '{{dropoffLocation}}') +
        kvRow('Pickup Date & Time', '{{pickupDate}} at {{pickupTime}}') +
        kvRow('Total Paid', '{{totalAmount}}', true)
      )}
      <p style="margin:12px 0;font-size:12px;color:#475569;">Please verify exact pickup instructions at <strong>checkpickup.com</strong> 24–48 hours before departure.</p>
      ${ctaButton('View Booking Voucher', '{{voucherUrl}}')}
    `, 'Transfer Voucher'),
    textContent: 'Transfer {{bookingReference}} confirmed: {{vehicle}} from {{pickupLocation}} to {{dropoffLocation}} on {{pickupDate}} at {{pickupTime}}. Total: {{totalAmount}}.',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'vehicle', description: 'Vehicle type', required: true, defaultValue: '' },
      { key: 'pickupLocation', description: 'Pickup point', required: true, defaultValue: '' },
      { key: 'dropoffLocation', description: 'Drop-off point', required: true, defaultValue: '' },
      { key: 'pickupDate', description: 'Pickup date', required: true, defaultValue: '' },
      { key: 'pickupTime', description: 'Pickup time', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Total PKR paid', required: true, defaultValue: '' },
      { key: 'voucherUrl', description: 'Dashboard link', required: false, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'T17950012ABCD', vehicle: 'Private Sedan', pickupLocation: 'Dubai Intl Airport (DXB)', dropoffLocation: 'Downtown Dubai', pickupDate: '20 December 2026', pickupTime: '14:30', totalAmount: 'PKR 12,500', voucherUrl: 'https://telitrip.com/account' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Transfer Cancellation',
    slug: 'transfer_cancellation',
    category: 'booking',
    subject: 'Transfer Cancelled — {{bookingReference}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#b91c1c;font-size:21px;font-weight:800;">Transfer Cancelled</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your transfer reservation has been cancelled.</p>
      ${kvTable(kvRow('Booking Reference', '{{bookingReference}}', true) + kvRow('Service', '{{vehicle}}') + kvRow('Pickup Date', '{{pickupDate}}') + kvRow('Refund Amount', '{{refundAmount}}', true))}
    `, 'Transfer Cancellation'),
    textContent: 'Transfer booking {{bookingReference}} ({{vehicle}}) cancelled. Refund: {{refundAmount}}.',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'vehicle', description: 'Vehicle/service', required: true, defaultValue: '' },
      { key: 'pickupDate', description: 'Pickup date', required: false, defaultValue: '' },
      { key: 'refundAmount', description: 'Refund amount', required: false, defaultValue: 'PKR 0' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'T17950012ABCD', vehicle: 'Private Sedan', pickupDate: '20 December 2026', refundAmount: 'PKR 12,500' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Activity / Tour Confirmation',
    slug: 'activity_confirmation',
    category: 'booking',
    subject: 'Experience Confirmed — {{bookingReference}} ({{activityName}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Experience Confirmed</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your tour/activity reservation is confirmed.</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Activity', '{{activityName}}') +
        kvRow('Option / Modality', '{{modality}}') +
        kvRow('Date', '{{activityDate}}') +
        kvRow('Total Paid', '{{totalAmount}}', true)
      )}
      ${ctaButton('Open Activity Voucher', '{{voucherUrl}}')}
    `, 'Activity Voucher'),
    textContent: 'Activity {{bookingReference}} ({{activityName}}) confirmed for {{activityDate}}. Total: {{totalAmount}}. Voucher: {{voucherUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'activityName', description: 'Activity name', required: true, defaultValue: '' },
      { key: 'modality', description: 'Selected option', required: false, defaultValue: 'Standard' },
      { key: 'activityDate', description: 'Scheduled date', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Total PKR paid', required: true, defaultValue: '' },
      { key: 'voucherUrl', description: 'Supplier/voucher URL', required: false, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'A17950012ABCD', activityName: 'Desert Safari Premium', modality: 'Evening with BBQ Dinner', activityDate: '21 December 2026', totalAmount: 'PKR 18,000', voucherUrl: 'https://telitrip.com/account' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Activity Cancellation',
    slug: 'activity_cancellation',
    category: 'booking',
    subject: 'Activity Cancelled — {{bookingReference}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#b91c1c;font-size:21px;font-weight:800;">Activity Cancelled</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your activity booking has been cancelled.</p>
      ${kvTable(kvRow('Booking Reference', '{{bookingReference}}', true) + kvRow('Activity', '{{activityName}}') + kvRow('Original Total', '{{totalAmount}}') + kvRow('Refund Amount', '{{refundAmount}}', true))}
    `, 'Activity Cancellation'),
    textContent: 'Activity booking {{bookingReference}} ({{activityName}}) cancelled. Refund: {{refundAmount}}.',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'activityName', description: 'Activity name', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Original total', required: false, defaultValue: '' },
      { key: 'refundAmount', description: 'Refund amount', required: false, defaultValue: 'PKR 0' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'A17950012ABCD', activityName: 'Desert Safari', totalAmount: 'PKR 18,000', refundAmount: 'PKR 18,000' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Check-In Reminder',
    slug: 'checkin_reminder',
    category: 'booking',
    subject: 'Upcoming Stay Reminder — {{hotelName}} ({{checkInDate}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Your Stay Starts Soon</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your upcoming stay begins in less than 48 hours:</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Hotel', '{{hotelName}}') +
        kvRow('Check-in', '{{checkInDate}}') +
        kvRow('Check-out', '{{checkOutDate}}') +
        kvRow('Address', '{{hotelAddress}}')
      )}
      ${ctaButton('View Booking & Download Voucher', '{{bookingUrl}}')}
    `, 'Trip Reminder'),
    textContent: 'Reminder: Your stay at {{hotelName}} checks in on {{checkInDate}} (Ref: {{bookingReference}}). View voucher: {{bookingUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'hotelAddress', description: 'Hotel address', required: false, defaultValue: '' },
      { key: 'bookingUrl', description: 'Account/Voucher link', required: false, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', hotelName: 'Landmark Grand Hotel', checkInDate: '20 December 2026', checkOutDate: '23 December 2026', hotelAddress: 'Al Riqqa Street, Dubai', bookingUrl: 'https://telitrip.com/account' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Pay-Later Payment Deadline Reminder',
    slug: 'pay_later_deadline_reminder',
    category: 'payment',
    subject: 'Action Required: Complete Payment Before {{deadlineDate}} ({{bookingReference}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#b45309;font-size:21px;font-weight:800;">Payment Deadline Approaching</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your reserved booking requires payment before <strong>{{deadlineDate}}</strong> to remain active and unlock your Telitrip voucher.</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Check-in', '{{checkInDate}}') +
        kvRow('Check-out', '{{checkOutDate}}') +
        kvRow('Amount Due', '{{totalAmount}}', true)
      )}
      ${ctaButton('Complete Payment Now', '{{payNowUrl}}', '#d97706')}
    `, 'Payment Reminder'),
    textContent: 'Action Required: Complete payment of {{totalAmount}} for reserved booking {{bookingReference}} before {{deadlineDate}}. Pay now: {{payNowUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Amount due', required: true, defaultValue: '' },
      { key: 'deadlineDate', description: 'Payment cutoff date', required: true, defaultValue: '' },
      { key: 'payNowUrl', description: 'Direct Pay Now checkout URL', required: true, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', checkInDate: '20 December 2026', checkOutDate: '23 December 2026', totalAmount: 'PKR 45,000', deadlineDate: '19 December 2026', payNowUrl: 'https://telitrip.com/checkout?bookingId=sample' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Post-Stay Feedback Request',
    slug: 'feedback_request',
    category: 'booking',
    subject: 'How Was Your Stay at {{hotelName}}?',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">We Value Your Feedback</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, we hope you enjoyed your stay at <strong>{{hotelName}}</strong> ({{checkInDate}} – {{checkOutDate}}). Let us know how everything went!</p>
      ${ctaButton('Share Your Review', '{{reviewUrl}}')}
    `, 'Telitrip Feedback'),
    textContent: 'Hi {{userName}}, how was your stay at {{hotelName}} ({{checkInDate}} - {{checkOutDate}})? Share feedback at {{reviewUrl}}.',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'reviewUrl', description: 'Review page URL', required: false, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', hotelName: 'Landmark Grand Hotel', checkInDate: '10 December 2026', checkOutDate: '13 December 2026', reviewUrl: 'https://telitrip.com/account' },
    isDefault: true,
    isActive: true
  },

  // ─── PAYMENT TEMPLATES ───
  {
    name: 'Payment Receipt / Confirmation',
    slug: 'payment_confirmation',
    category: 'payment',
    subject: 'Payment Receipt — {{bookingReference}} ({{amount}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#15803d;font-size:21px;font-weight:800;">Payment Received</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, thank you for your payment.</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment ID', '{{paymentId}}') +
        kvRow('Service', '{{hotelName}}') +
        kvRow('Amount Paid', '{{amount}}', true)
      )}
    `, 'Payment Receipt'),
    textContent: 'Payment received for {{bookingReference}}: {{amount}} (Payment ID: {{paymentId}}).',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'paymentId', description: 'Payment ID', required: false, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel/service name', required: false, defaultValue: '' },
      { key: 'amount', description: 'Formatted amount', required: true, defaultValue: 'PKR 0' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', paymentId: 'PAY-123456', hotelName: 'Landmark Grand Hotel', amount: 'PKR 45,000' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Payment Failure Notice',
    slug: 'payment_failure',
    category: 'payment',
    subject: 'Payment Could Not Be Completed — {{bookingReference}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#b91c1c;font-size:21px;font-weight:800;">Payment Unsuccessful</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, we could not process your payment for booking <strong>{{bookingReference}}</strong>.</p>
      ${kvTable(
        kvRow('Amount', '{{amount}}') +
        kvRow('Payment Method', '{{paymentMethod}}') +
        kvRow('Reason', '{{errorMessage}}')
      )}
      ${ctaButton('Retry Payment', '{{retryUrl}}')}
    `, 'Payment Alert'),
    textContent: 'Payment failed for {{bookingReference}} ({{amount}}). Reason: {{errorMessage}}. Retry: {{retryUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'amount', description: 'Payment amount', required: true, defaultValue: '' },
      { key: 'paymentMethod', description: 'Gateway/method', required: false, defaultValue: 'HBLPay' },
      { key: 'errorMessage', description: 'Gateway error detail', required: false, defaultValue: 'Declined by bank' },
      { key: 'retryUrl', description: 'Retry URL', required: false, defaultValue: 'https://telitrip.com/checkout' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', amount: 'PKR 45,000', paymentMethod: 'HBLPay', errorMessage: 'Card declined', retryUrl: 'https://telitrip.com/checkout' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Refund Processed',
    slug: 'refund_processed',
    category: 'payment',
    subject: 'Refund Processed — {{refundAmount}} ({{bookingReference}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#15803d;font-size:21px;font-weight:800;">Refund Issued</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{userName}}, your refund has been processed by Telitrip Finance.</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment ID', '{{paymentId}}') +
        kvRow('Refunded Amount', '{{refundAmount}}', true) +
        kvRow('Reason', '{{reason}}')
      )}
      <p style="margin:0;color:#475569;font-size:13px;">Funds typically reflect in your card/bank statement within 5–7 business days.</p>
    `, 'Refund Confirmation'),
    textContent: 'Refund of {{refundAmount}} processed for booking {{bookingReference}} (Payment: {{paymentId}}). Reason: {{reason}}.',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'paymentId', description: 'Payment ID', required: false, defaultValue: '' },
      { key: 'refundAmount', description: 'Refund amount', required: true, defaultValue: '' },
      { key: 'reason', description: 'Refund reason', required: false, defaultValue: '' }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', paymentId: 'PAY-123456', refundAmount: 'PKR 45,000', reason: 'Free cancellation refund' },
    isDefault: true,
    isActive: true
  },

  // ─── SUPPORT & SYSTEM ADMIN ALERT TEMPLATES ───
  {
    name: 'Support Ticket Created',
    slug: 'support_ticket_created',
    category: 'support',
    subject: 'New Support Ticket #{{ticketNumber}} — {{subject}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">New Support Ticket</h2>
      ${kvTable(
        kvRow('Ticket #', '{{ticketNumber}}', true) +
        kvRow('Customer', '{{userName}} ({{userEmail}})') +
        kvRow('Category / Priority', '{{category}} · {{priority}}') +
        kvRow('Subject', '{{subject}}')
      )}
      <p style="margin:0;color:#334155;font-size:13px;line-height:1.6;">{{description}}</p>
    `, 'Support Operations'),
    textContent: 'Ticket #{{ticketNumber}} from {{userName}} ({{userEmail}}): {{subject}} — {{description}}',
    variables: [
      { key: 'ticketNumber', description: 'Ticket number', required: true, defaultValue: '' },
      { key: 'userName', description: 'Customer name', required: true, defaultValue: '' },
      { key: 'userEmail', description: 'Customer email', required: true, defaultValue: '' },
      { key: 'subject', description: 'Ticket subject', required: true, defaultValue: '' },
      { key: 'category', description: 'Category', required: false, defaultValue: 'general' },
      { key: 'priority', description: 'Priority', required: false, defaultValue: 'medium' },
      { key: 'description', description: 'Ticket message', required: false, defaultValue: '' }
    ],
    sampleData: { ticketNumber: 'TKT-1042', userName: 'Ahmed', userEmail: 'ahmed@example.com', subject: 'Date amendment request', category: 'booking', priority: 'high', description: 'Please advise on extending check-out.' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Support Ticket Response',
    slug: 'support_ticket_response',
    category: 'support',
    subject: 'Update on Support Ticket #{{ticketNumber}} — {{subject}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Support Team Reply</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{firstName}}, our support team has responded to your ticket <strong>#{{ticketNumber}}</strong> regarding <em>{{subject}}</em>. Please sign in to your Telitrip account to view the reply.</p>
    `, 'Support Update'),
    textContent: 'Hi {{firstName}}, we replied to ticket #{{ticketNumber}} ({{subject}}). Please sign in to your account to read it.',
    variables: [
      { key: 'firstName', description: 'Customer first name', required: true, defaultValue: 'Customer' },
      { key: 'ticketNumber', description: 'Ticket number', required: true, defaultValue: '' },
      { key: 'subject', description: 'Ticket subject', required: true, defaultValue: '' }
    ],
    sampleData: { firstName: 'Ahmed', ticketNumber: 'TKT-1042', subject: 'Date amendment request' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Support Ticket Assigned',
    slug: 'support_ticket_assigned',
    category: 'support',
    subject: 'Ticket #{{ticketNumber}} Assigned to You ({{priority}})',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Ticket Assigned</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Hi {{assigneeName}}, a support ticket has been assigned to you:</p>
      ${kvTable(kvRow('Ticket #', '{{ticketNumber}}', true) + kvRow('Customer', '{{customerName}}') + kvRow('Priority', '{{priority}}') + kvRow('Subject', '{{subject}}'))}
    `, 'Support Assignment'),
    textContent: 'Ticket #{{ticketNumber}} ({{priority}}) from {{customerName}} assigned to {{assigneeName}}: {{subject}}',
    variables: [
      { key: 'assigneeName', description: 'Agent name', required: true, defaultValue: 'Support Agent' },
      { key: 'ticketNumber', description: 'Ticket #', required: true, defaultValue: '' },
      { key: 'customerName', description: 'Customer name', required: false, defaultValue: '' },
      { key: 'priority', description: 'Priority', required: false, defaultValue: 'medium' },
      { key: 'subject', description: 'Subject', required: true, defaultValue: '' }
    ],
    sampleData: { assigneeName: 'Support Agent', ticketNumber: 'TKT-1042', customerName: 'Ahmed', priority: 'high', subject: 'Date amendment' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Contact Form Acknowledgement',
    slug: 'contact_acknowledgement',
    category: 'support',
    subject: 'We Received Your Message — {{subject}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">Thanks for Reaching Out</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;line-height:1.6;">Hi {{name}}, we have received your inquiry regarding <strong>{{subject}}</strong>. A Telitrip concierge representative will get back to you shortly.</p>
    `, 'Telitrip Support'),
    textContent: 'Hi {{name}}, thank you for contacting Telitrip regarding "{{subject}}". We will reply shortly.',
    variables: [
      { key: 'name', description: 'Sender name', required: true, defaultValue: 'Traveler' },
      { key: 'subject', description: 'Inquiry subject', required: true, defaultValue: 'Your inquiry' }
    ],
    sampleData: { name: 'Ahmed', subject: 'Group Booking Inquiry' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Admin Contact Inquiry Alert',
    slug: 'admin_contact_inquiry',
    category: 'system',
    subject: 'Contact Form Inquiry: {{subject}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#0f172a;font-size:21px;font-weight:800;">New Website Contact Message</h2>
      ${kvTable(kvRow('Name', '{{name}}') + kvRow('Email', '{{email}}') + kvRow('Phone', '{{phone}}') + kvRow('Subject', '{{subject}}'))}
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;font-size:13px;color:#334155;line-height:1.6;">{{message}}</div>
    `, 'Admin Alert'),
    textContent: 'Contact Inquiry from {{name}} ({{email}} / {{phone}}) — {{subject}}: {{message}}',
    variables: [
      { key: 'name', description: 'Sender name', required: true, defaultValue: '' },
      { key: 'email', description: 'Sender email', required: true, defaultValue: '' },
      { key: 'phone', description: 'Sender phone', required: false, defaultValue: 'N/A' },
      { key: 'subject', description: 'Subject', required: true, defaultValue: '' },
      { key: 'message', description: 'Message body', required: true, defaultValue: '' }
    ],
    sampleData: { name: 'Ahmed', email: 'ahmed@example.com', phone: '+92 300 0000000', subject: 'Corporate stay', message: 'Looking for 5 rooms in Dubai.' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Admin New Booking Alert',
    slug: 'admin_new_booking',
    category: 'system',
    subject: 'New Booking: {{bookingReference}} — {{hotelName}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#1d4ed8;font-size:21px;font-weight:800;">New Platform Booking</h2>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Customer', '{{customerName}} ({{customerEmail}})') +
        kvRow('Type / Service', '{{bookingType}} · {{hotelName}}') +
        kvRow('Dates', '{{checkInDate}} – {{checkOutDate}}') +
        kvRow('Total Retail', '{{totalAmount}}', true)
      )}
    `, 'Operations Alert'),
    textContent: 'New {{bookingType}} booking {{bookingReference}} by {{customerName}} ({{customerEmail}}): {{hotelName}} ({{checkInDate}} - {{checkOutDate}}), Total: {{totalAmount}}.',
    variables: [
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'customerName', description: 'Customer name', required: true, defaultValue: '' },
      { key: 'customerEmail', description: 'Customer email', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Service name', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Start date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'End date', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Total retail amount', required: true, defaultValue: '' },
      { key: 'bookingType', description: 'Booking type', required: false, defaultValue: 'hotel' }
    ],
    sampleData: { bookingReference: 'H17950012ABCD', customerName: 'Ahmed', customerEmail: 'ahmed@example.com', hotelName: 'Landmark Grand Hotel', checkInDate: '20 December 2026', checkOutDate: '23 December 2026', totalAmount: 'PKR 45,000', bookingType: 'hotel' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Admin Booking Cancellation Alert',
    slug: 'admin_booking_cancellation',
    category: 'system',
    subject: 'Cancelled Booking: {{bookingReference}} — {{hotelName}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#b91c1c;font-size:21px;font-weight:800;">Booking Cancellation Alert</h2>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Customer', '{{customerName}} ({{customerEmail}})') +
        kvRow('Property / Service', '{{hotelName}}') +
        kvRow('Original Total', '{{totalAmount}}') +
        kvRow('Fee / Refund', '{{cancellationFee}} / {{refundAmount}}') +
        kvRow('Reason', '{{cancellationReason}}')
      )}
    `, 'Operations Alert'),
    textContent: 'Booking {{bookingReference}} cancelled by {{customerName}} ({{customerEmail}}). Refund: {{refundAmount}}. Reason: {{cancellationReason}}.',
    variables: [
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'customerName', description: 'Customer name', required: true, defaultValue: '' },
      { key: 'customerEmail', description: 'Customer email', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Property/service', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Original amount', required: true, defaultValue: '' },
      { key: 'cancellationFee', description: 'Fee', required: false, defaultValue: 'PKR 0' },
      { key: 'refundAmount', description: 'Refund amount', required: true, defaultValue: 'PKR 0' },
      { key: 'cancellationReason', description: 'Reason', required: false, defaultValue: 'Customer requested' }
    ],
    sampleData: { bookingReference: 'H17950012ABCD', customerName: 'Ahmed', customerEmail: 'ahmed@example.com', hotelName: 'Landmark Grand Hotel', totalAmount: 'PKR 45,000', cancellationFee: 'PKR 0', refundAmount: 'PKR 45,000', cancellationReason: 'Plan change' },
    isDefault: true,
    isActive: true
  },
  {
    name: 'URGENT Admin Alert: Paid Booking On Hold',
    slug: 'admin_urgent_on_hold',
    category: 'system',
    subject: 'URGENT ACTION REQUIRED: Paid Booking {{bookingReference}} On Hold',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 12px 0;color:#b91c1c;font-size:21px;font-weight:800;">Urgent Manual Confirmation Required</h2>
      <p style="margin:0 0 14px 0;color:#334155;font-size:14px;">Customer payment was captured via HBLPay, but supplier confirmation failed and the booking was placed <strong>ON HOLD</strong>.</p>
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment ID', '{{paymentId}}') +
        kvRow('Customer Email', '{{customerEmail}}') +
        kvRow('Hotel / Service', '{{hotelName}}') +
        kvRow('Captured Amount', '{{totalAmount}}', true) +
        kvRow('Supplier Error', '{{errorMessage}}')
      )}
      <p style="margin:0;color:#b91c1c;font-size:13px;font-weight:700;">Please inspect immediately in Admin Dashboard and either confirm manually or process a refund.</p>
    `, 'Urgent Operations Alert'),
    textContent: 'URGENT: Payment {{paymentId}} captured for {{bookingReference}} ({{totalAmount}}, {{customerEmail}}) but supplier confirmation failed: {{errorMessage}}.',
    variables: [
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'paymentId', description: 'Payment ID', required: true, defaultValue: '' },
      { key: 'customerEmail', description: 'Customer email', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel/service', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Captured amount', required: true, defaultValue: '' },
      { key: 'errorMessage', description: 'Failure detail', required: true, defaultValue: '' }
    ],
    sampleData: { bookingReference: 'H17950012ABCD', paymentId: 'PAY-999111', customerEmail: 'ahmed@example.com', hotelName: 'Landmark Grand Hotel', totalAmount: 'PKR 45,000', errorMessage: 'Rate allotment timeout during confirmation' },
    isDefault: true,
    isActive: true
  },
  {
    slug: 'email_verification_otp',
    name: 'Email Verification OTP',
    category: 'security',
    subject: '{{otp}} is your Telitrip email verification code',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 10px;color:#0f172a;font-size:20px;">Verify your email address</h2>
      <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.5;">
        Hi {{firstName}}, use the 6-digit verification code below to verify your Telitrip account and unlock Pay-on-Site / free-cancellation reservations.
      </p>
      <div style="text-align:center;padding:18px;background:#f1f5f9;border-radius:12px;margin-bottom:18px;">
        <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#042770;font-family:monospace;">{{otp}}</span>
      </div>
      <p style="margin:0;color:#64748b;font-size:12px;line-height:1.5;">
        This code expires in <strong>10 minutes</strong>. If you did not request this code, you can safely ignore this email.
      </p>
    `, 'Account Verification'),
    textContent: 'Hi {{firstName}}, your Telitrip email verification code is {{otp}}. It expires in 10 minutes.',
    variables: [
      { key: 'firstName', description: 'User first name', required: false, defaultValue: 'Traveler' },
      { key: 'otp', description: '6-digit verification code', required: true, defaultValue: '123456' }
    ],
    sampleData: { firstName: 'Ahmed', otp: '482910' },
    isDefault: true,
    isActive: true
  },
  {
    slug: 'auto_cancel_warning',
    name: 'Unpaid Booking Expiry Warning (24h)',
    category: 'booking',
    subject: 'Action Required: Booking {{bookingReference}} will auto-cancel on {{autoCancelAt}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 10px;color:#b91c1c;font-size:20px;">Payment Deadline Approaching</h2>
      <p style="margin:0 0 14px;color:#334155;font-size:14px;line-height:1.5;">
        Hi {{guestName}}, your unpaid reservation for <strong>{{hotelName}}</strong> (Ref: <strong>{{bookingReference}}</strong>) is approaching its cancellation deadline. If payment is not completed in time, it will be <strong>cancelled automatically</strong>.
      </p>
      <div style="background:#fef2f2;border:1px solid #fee2e2;border-radius:10px;padding:14px;font-size:13px;color:#7f1d1d;margin-bottom:16px;">
        <div><strong>Telitrip Auto-Cancel Time:</strong> {{autoCancelAt}}</div>
        <div style="margin-top:4px;"><strong>Hotelbeds Real Cancellation Deadline:</strong> {{hotelbedsDeadline}}</div>
      </div>
      ${ctaButton('Pay Now in Dashboard', '{{dashboardUrl}}')}
    `, 'Payment Reminder'),
    textContent: 'Action Required: Booking {{bookingReference}} ({{hotelName}}) will auto-cancel on {{autoCancelAt}}. Hotelbeds deadline: {{hotelbedsDeadline}}.',
    variables: [
      { key: 'guestName', description: 'Guest full name', required: false, defaultValue: 'Traveler' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'autoCancelAt', description: 'Telitrip auto-cancel timestamp', required: true, defaultValue: '' },
      { key: 'hotelbedsDeadline', description: 'Real Hotelbeds free-cancellation deadline', required: false, defaultValue: 'Not specified' },
      { key: 'dashboardUrl', description: 'Account dashboard link', required: false, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: { guestName: 'Ahmed Khan', bookingReference: '220-1234567', hotelName: 'Landmark Grand Hotel', autoCancelAt: '24 Dec 2026, 02:00 PM PKT', hotelbedsDeadline: '24 Dec 2026, 04:00 PM PKT', dashboardUrl: 'https://telitrip.com/account' },
    isDefault: true,
    isActive: true
  },
  {
    slug: 'auto_cancel_warning_urgent',
    name: 'Unpaid Booking Final Warning (2h)',
    category: 'booking',
    subject: 'FINAL WARNING (2h left): Booking {{bookingReference}} will auto-cancel on {{autoCancelAt}}',
    htmlContent: wrapInBrand(`
      <h2 style="margin:0 0 10px;color:#b91c1c;font-size:20px;">Final Reminder: Payment Due in ~2 Hours</h2>
      <p style="margin:0 0 14px;color:#334155;font-size:14px;line-height:1.5;">
        Hi {{guestName}}, your unpaid reservation for <strong>{{hotelName}}</strong> (Ref: <strong>{{bookingReference}}</strong>) will be <strong>automatically cancelled in about 2 hours</strong> if payment is not received.
      </p>
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:14px;font-size:13px;color:#7f1d1d;margin-bottom:16px;">
        <div><strong>Telitrip Auto-Cancel Time:</strong> {{autoCancelAt}}</div>
        <div style="margin-top:4px;"><strong>Hotelbeds Real Cancellation Deadline:</strong> {{hotelbedsDeadline}}</div>
      </div>
      ${ctaButton('Complete Payment Now', '{{dashboardUrl}}')}
    `, 'Urgent Payment Reminder'),
    textContent: 'FINAL WARNING: Booking {{bookingReference}} ({{hotelName}}) will auto-cancel on {{autoCancelAt}}. Hotelbeds deadline: {{hotelbedsDeadline}}.',
    variables: [
      { key: 'guestName', description: 'Guest full name', required: false, defaultValue: 'Traveler' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'autoCancelAt', description: 'Telitrip auto-cancel timestamp', required: true, defaultValue: '' },
      { key: 'hotelbedsDeadline', description: 'Real Hotelbeds free-cancellation deadline', required: false, defaultValue: 'Not specified' },
      { key: 'dashboardUrl', description: 'Account dashboard link', required: false, defaultValue: 'https://telitrip.com/account' }
    ],
    sampleData: { guestName: 'Ahmed Khan', bookingReference: '220-1234567', hotelName: 'Landmark Grand Hotel', autoCancelAt: '24 Dec 2026, 02:00 PM PKT', hotelbedsDeadline: '24 Dec 2026, 04:00 PM PKT', dashboardUrl: 'https://telitrip.com/account' },
    isDefault: true,
    isActive: true
  }
];

const emailTemplates = {};
for (const def of defaultTemplateDefinitions) {
  emailTemplates[def.slug] = {
    name: def.name,
    subject: def.subject,
    htmlContent: def.htmlContent,
    textContent: def.textContent
  };
}

Object.defineProperty(emailTemplates, 'defaultTemplateDefinitions', {
  value: defaultTemplateDefinitions,
  enumerable: false
});
Object.defineProperty(emailTemplates, 'wrapInBrand', {
  value: wrapInBrand,
  enumerable: false
});
Object.defineProperty(emailTemplates, 'ctaButton', {
  value: ctaButton,
  enumerable: false
});

module.exports = emailTemplates;
