/**
 * Single source of truth for Telitrip corporate HTML email templates
 * (Variant A — Booking.com Classic Corporate design system).
 * Used as both MongoDB CMS seed definitions and live runtime fallbacks.
 */

const LOGO_URL = 'https://www.telitrip.com/images/Telitrip-Logo.png';
const WHATSAPP_URL = 'https://wa.me/923000347881';
const ACCOUNT_URL = 'https://telitrip.com/account';
const CURRENT_YEAR = new Date().getFullYear();

const STATUS_THEMES = {
  confirmed: {
    pillBg: '#DCFCE7',
    pillText: '#065F46',
    softBg: '#ECFDF5',
    border: '#A7F3D0',
    solid: '#059669',
    icon: '&#10003;',
  },
  warning: {
    pillBg: '#FEF3C7',
    pillText: '#92400E',
    softBg: '#FFFBEB',
    border: '#FDE68A',
    solid: '#D97706',
    icon: '&#9888;',
  },
  cancelled: {
    pillBg: '#FEE2E2',
    pillText: '#991B1B',
    softBg: '#FEF2F2',
    border: '#FECACA',
    solid: '#DC2626',
    icon: '&#10005;',
  },
  security: {
    pillBg: '#DBEAFE',
    pillText: '#1E40AF',
    softBg: '#EFF6FF',
    border: '#BFDBFE',
    solid: '#1D4ED8',
    icon: '&#128274;',
  },
  info: {
    pillBg: '#DBEAFE',
    pillText: '#1E40AF',
    softBg: '#EFF6FF',
    border: '#BFDBFE',
    solid: '#1D4ED8',
    icon: '&#9432;',
  },
};

function getTheme(statusKey = 'info') {
  return STATUS_THEMES[statusKey] || STATUS_THEMES.info;
}

/**
 * Wraps body HTML in the Variant A Booking.com Classic Corporate shell.
 * Backwards-compatible: `options` may be a plain badge string or config object.
 */
function wrapInBrand(bodyHtml, options = 'Telitrip Concierge') {
  const opts = typeof options === 'string' ? { badgeText: options } : (options || {});
  const statusKey = opts.status || 'info';
  const theme = getTheme(statusKey);
  const pillText = (opts.statusText || opts.badgeText || 'TELITRIP').toUpperCase();
  const refLine = opts.refText ? `<div style="font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#BFDBFE;margin-bottom:4px;">${opts.refText}</div>` : '';

  const bannerHtml = opts.headline
    ? `<tr>
        <td style="background-color:${theme.softBg};border-bottom:1px solid ${theme.border};padding:20px 26px;">
          ${opts.greeting ? `<div style="font-size:12px;font-weight:700;color:${theme.pillText};margin-bottom:4px;">${opts.greeting}</div>` : ''}
          <h2 style="margin:0 0 ${opts.subtext ? '6px' : '0'} 0;font-size:21px;font-weight:800;color:#0F172A;letter-spacing:-0.02em;line-height:1.25;">${opts.headline}</h2>
          ${opts.subtext ? `<p style="margin:0;font-size:13px;line-height:1.55;color:#334155;">${opts.subtext}</p>` : ''}
        </td>
      </tr>`
    : '';

  const legalBlock = opts.legalText
    ? `<p style="margin:0 0 8px 0;font-size:10px;color:#64748B;line-height:1.5;">${opts.legalText}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1F5F9;">
    <tr>
      <td align="center" style="padding:20px 12px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;border-collapse:separate;">
          <!-- Booking.com-style Navy Brand Header -->
          <tr>
            <td style="background-color:#042770;padding:18px 26px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td valign="middle">
                    <div style="display:inline-block;background-color:#FFFFFF;border-radius:8px;padding:6px 12px;line-height:0;">
                      <img src="${LOGO_URL}" alt="Telitrip" style="height:26px;width:auto;display:block;border:0;" />
                    </div>
                  </td>
                  <td align="right" valign="middle">
                    ${refLine}
                    <span style="display:inline-block;background-color:${theme.pillBg};color:${theme.pillText};font-size:10px;font-weight:800;letter-spacing:0.06em;padding:4px 10px;border-radius:999px;white-space:nowrap;">${theme.icon} &nbsp;${pillText}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          ${bannerHtml}
          <!-- Body Content -->
          <tr>
            <td style="padding:22px 26px;background-color:#FFFFFF;">
              ${bodyHtml}
            </td>
          </tr>
          <!-- Corporate Concierge Footer -->
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:18px 26px;text-align:center;">
              <p style="margin:0 0 6px 0;font-size:12px;color:#334155;font-weight:600;">
                24/7 Concierge &nbsp;&middot;&nbsp;
                <a href="mailto:customer@telitrip.com" style="color:#1D4ED8;text-decoration:none;">customer@telitrip.com</a>
                &nbsp;&middot;&nbsp;
                <a href="${WHATSAPP_URL}" target="_blank" style="color:#059669;text-decoration:none;">WhatsApp +92 300 0347881</a>
              </p>
              ${legalBlock}
              <p style="margin:0;font-size:11px;color:#94A3B8;">&copy; ${CURRENT_YEAR} Telitrip &middot; www.telitrip.com &middot; Transparent PKR Pricing</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function ctaButton(text, url, bgColor = '#1D4ED8') {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 8px 0;">
  <tr>
    <td align="center" style="background-color:${bgColor};border-radius:8px;">
      <a href="${url}" target="_blank" style="display:inline-block;padding:12px 24px;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:700;">${text}</a>
    </td>
  </tr>
</table>`;
}

function actionBar(primary, secondary = null, whatsapp = true) {
  const cols = [];
  if (primary) {
    cols.push(`<td style="padding-right:${secondary || whatsapp ? '5px' : '0'};">
      <a href="${primary.url}" target="_blank" style="display:block;text-align:center;background-color:${primary.bg || '#1D4ED8'};color:#FFFFFF;text-decoration:none;font-size:12px;font-weight:700;padding:11px 12px;border-radius:8px;">${primary.label}</a>
    </td>`);
  }
  if (secondary) {
    cols.push(`<td style="padding:0 ${whatsapp ? '4px' : '0'} 0 4px;">
      <a href="${secondary.url}" target="_blank" style="display:block;text-align:center;background-color:#F1F5F9;color:#0F172A;border:1px solid #CBD5E1;text-decoration:none;font-size:12px;font-weight:700;padding:10px 12px;border-radius:8px;">${secondary.label}</a>
    </td>`);
  }
  if (whatsapp) {
    cols.push(`<td style="padding-left:5px;">
      <a href="${WHATSAPP_URL}" target="_blank" style="display:block;text-align:center;background-color:#ECFDF5;color:#065F46;border:1px solid #A7F3D0;text-decoration:none;font-size:12px;font-weight:700;padding:10px 12px;border-radius:8px;">WhatsApp Help</a>
    </td>`);
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 10px 0;">
  <tr>${cols.join('')}</tr>
</table>`;
}

function dateStrip(leftLabel, leftValue, badgeText, rightLabel, rightValue, leftSub = '', rightSub = '') {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;margin:14px 0 16px 0;">
  <tr>
    <td width="38%" style="padding:14px 16px;vertical-align:top;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;">${leftLabel}</div>
      <div style="font-size:14px;font-weight:800;color:#0F172A;margin-top:3px;">${leftValue}</div>
      ${leftSub ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${leftSub}</div>` : ''}
    </td>
    <td width="24%" align="center" valign="middle" style="padding:10px 6px;">
      <span style="display:inline-block;background-color:#042770;color:#FFFFFF;font-size:10px;font-weight:700;padding:4px 10px;border-radius:999px;white-space:nowrap;">${badgeText}</span>
    </td>
    <td width="38%" align="right" style="padding:14px 16px;vertical-align:top;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;">${rightLabel}</div>
      <div style="font-size:14px;font-weight:800;color:#0F172A;margin-top:3px;">${rightValue}</div>
      ${rightSub ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${rightSub}</div>` : ''}
    </td>
  </tr>
</table>`;
}

function propertyCard(categoryLabel, title, subtitle = '') {
  return `<div style="padding-bottom:14px;border-bottom:1px solid #E2E8F0;margin-bottom:14px;">
  <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#1D4ED8;margin-bottom:3px;">${categoryLabel}</div>
  <div style="font-size:17px;font-weight:800;color:#0F172A;margin-bottom:3px;">${title}</div>
  ${subtitle ? `<div style="font-size:12px;color:#475569;line-height:1.5;">${subtitle}</div>` : ''}
</div>`;
}

function kvTable(rowsHtml, headerText = '') {
  const header = headerText
    ? `<tr style="background-color:#F8FAFC;"><td colspan="2" style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-weight:700;font-size:12px;color:#0F172A;">${headerText}</td></tr>`
    : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;border-collapse:separate;margin:14px 0 16px 0;font-size:12px;">
  ${header}
  ${rowsHtml}
</table>`;
}

function kvRow(label, value, highlight = false) {
  return `<tr>
  <td style="padding:9px 14px;border-bottom:1px solid #F1F5F9;color:#475569;width:42%;vertical-align:top;">${label}</td>
  <td align="right" style="padding:9px 14px;border-bottom:1px solid #F1F5F9;font-weight:${highlight ? '800' : '600'};color:${highlight ? '#042770' : '#0F172A'};">${value}</td>
</tr>`;
}

function totalRow(label, amount, sublabel = '', statusKey = 'confirmed') {
  const theme = getTheme(statusKey);
  return `<tr style="background-color:${theme.softBg};">
  <td style="padding:12px 14px;font-weight:800;font-size:13px;color:#0F172A;">
    ${label}
    ${sublabel ? `<div style="font-size:10px;font-weight:700;color:${theme.pillText};margin-top:2px;">${sublabel}</div>` : ''}
  </td>
  <td align="right" style="padding:12px 14px;font-weight:800;font-size:17px;color:${theme.solid};white-space:nowrap;">${amount}</td>
</tr>`;
}

function policyBox(title, body, statusKey = 'info') {
  const theme = getTheme(statusKey);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${theme.softBg};border-left:4px solid ${theme.solid};border-radius:6px;margin:14px 0;">
  <tr>
    <td style="padding:12px 14px;">
      <div style="font-size:12px;font-weight:800;color:${theme.pillText};margin-bottom:3px;">${title}</div>
      <div style="font-size:12px;color:#334155;line-height:1.5;">${body}</div>
    </td>
  </tr>
</table>`;
}

function codeHighlightBox(label, codeValue, subNote = '') {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;background-color:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;">
  <tr>
    <td align="center" style="padding:24px 18px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#1E40AF;margin-bottom:8px;">${label}</div>
      <div style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:800;letter-spacing:6px;color:#042770;background-color:#FFFFFF;display:inline-block;padding:12px 22px;border-radius:10px;border:1px dashed #93C5FD;">${codeValue}</div>
      ${subNote ? `<div style="font-size:12px;color:#475569;margin-top:10px;font-weight:600;">${subNote}</div>` : ''}
    </td>
  </tr>
</table>`;
}

const defaultTemplateDefinitions = [
  // ─── ACCOUNT TEMPLATES ───
  {
    name: 'Welcome',
    slug: 'welcome',
    category: 'account',
    subject: 'Welcome to Telitrip, {{firstName}}!',
    htmlContent: wrapInBrand(`
      <p style="margin:0 0 14px 0;color:#334155;font-size:13px;line-height:1.6;">Your Telitrip account is active and ready for instant hotel bookings, airport transfers, and curated activities worldwide with transparent PKR pricing.</p>
      ${actionBar({ label: 'Explore Stays & Deals', url: '{{exploreUrl}}' }, { label: 'My Account', url: ACCOUNT_URL }, true)}
      <p style="margin:12px 0 0 0;color:#64748B;font-size:12px;">Warm regards,<br/><strong style="color:#0F172A;">The Telitrip Team</strong></p>
    `, {
      status: 'confirmed',
      statusText: 'ACCOUNT ACTIVE',
      greeting: 'Hi {{firstName}},',
      headline: 'Welcome aboard to Telitrip!',
      subtext: 'Book curated stays, transfers, and tours worldwide with transparent live PKR pricing.'
    }),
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
      <p style="margin:0 0 14px 0;color:#334155;font-size:13px;line-height:1.6;">We received a request to reset the password for your Telitrip account. Click the button below to choose a new secure password.</p>
      ${ctaButton('Reset Password', '{{resetLink}}', '#042770')}
      ${policyBox('Link Expiry & Security', 'This reset link expires in <strong>{{expiryTime}}</strong>. If you did not request a password reset, you can safely ignore this email — your password will remain unchanged.', 'security')}
    `, {
      status: 'security',
      statusText: 'PASSWORD RESET',
      greeting: 'Hi {{firstName}},',
      headline: 'Password Reset Request',
      subtext: 'Use the secure button below to update your account password.'
    }),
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
      ${kvTable(kvRow('Changed On', '{{changedAt}}') + kvRow('Account Status', 'Protected & Active', true))}
      ${policyBox('Didn’t make this change?', 'Please contact our security & concierge team immediately so we can lock and recover your account.', 'warning')}
      ${actionBar({ label: 'Contact Support', url: '{{supportUrl}}' }, { label: 'Account Security', url: ACCOUNT_URL }, true)}
    `, {
      status: 'confirmed',
      statusText: 'PASSWORD UPDATED',
      greeting: 'Hi {{firstName}},',
      headline: 'Your password was updated',
      subtext: 'For your security, we send this notice whenever your account password changes.'
    }),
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
      ${policyBox('Reason for Suspension', '{{reason}}', 'cancelled')}
      <p style="margin:0 0 10px 0;color:#475569;font-size:13px;line-height:1.55;">If you believe this was a mistake or would like to complete verification, please reach out to our support team.</p>
      ${actionBar({ label: 'Contact Support', url: '{{supportUrl}}', bg: '#DC2626' }, null, true)}
    `, {
      status: 'cancelled',
      statusText: 'ACCOUNT SUSPENDED',
      headline: 'Account access temporarily suspended',
      subtext: 'Your Telitrip account requires review before new bookings can be made.'
    }),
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
      <p style="margin:0 0 14px 0;color:#334155;font-size:13px;line-height:1.6;">Good news — your Telitrip account has been reactivated. You can sign in and resume managing reservations normally.</p>
      ${actionBar({ label: 'Sign In to Telitrip', url: '{{loginUrl}}' }, null, true)}
    `, {
      status: 'confirmed',
      statusText: 'REACTIVATED',
      headline: 'Your account is active again',
      subtext: 'Full access to bookings, vouchers, and support has been restored.'
    }),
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
      ${propertyCard('Hotel Reservation', '{{hotelName}}', '{{hotelAddress}}')}
      ${dateStrip('Check-in', '{{checkInDate}}', 'STAY', 'Check-out', '{{checkOutDate}}')}
      ${kvTable(
        kvRow('Telitrip Booking Ref', '{{bookingReference}}', true) +
        kvRow('Room(s) & Board', '{{roomName}}') +
        kvRow('Guests / Pax', '{{paxSummary}}') +
        totalRow('Total Paid (Retail)', '{{totalAmount}}', 'PAYMENT VERIFIED · VOUCHER READY', 'confirmed'),
        'Reservation & Fare Summary'
      )}
      ${policyBox('Fast-Track Check-In Note', 'Your personal Hotel Confirmation Number (HCN) is shared separately by our concierge team via email before check-in.', 'info')}
      ${policyBox('Local Taxes & Property Charges', '{{excludedTaxesNotice}}<br/><strong>Facilities Notice:</strong> {{paidFacilitiesNotice}}', 'warning')}
      ${actionBar({ label: 'Download PDF Voucher', url: '{{voucherUrl}}' }, { label: 'Manage Booking', url: ACCOUNT_URL }, true)}
      <p style="margin:12px 0 0 0;font-size:11px;color:#64748B;line-height:1.5;">Please present your official Telitrip voucher and a valid passport/photo ID at reception during check-in.</p>
    `, {
      status: 'confirmed',
      statusText: 'CONFIRMED',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your booking is confirmed',
      subtext: 'Thank you for booking with Telitrip. Your payment is verified and your official hotel voucher is ready.',
      legalText: '{{legalFooter}}'
    }),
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
      { key: 'voucherUrl', description: 'Link to view/download PDF voucher', required: false, defaultValue: ACCOUNT_URL }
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
      voucherUrl: ACCOUNT_URL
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
      <p style="margin:0 0 12px 0;color:#334155;font-size:13px;line-height:1.6;">{{customMessage}}</p>
      ${codeHighlightBox('Hotel Confirmation Number (HCN)', '{{hcn}}', 'Present this number at hotel reception upon arrival')}
      ${dateStrip('Check-in', '{{checkInDate}}', 'VIP', 'Check-out', '{{checkOutDate}}')}
      ${kvTable(
        kvRow('Telitrip Reference', '{{bookingReference}}', true) +
        kvRow('Hotel', '{{hotelName}}') +
        kvRow('Room', '{{roomName}}'),
        'Stay Details'
      )}
      ${actionBar({ label: 'Open My Bookings', url: ACCOUNT_URL }, null, true)}
    `, {
      status: 'confirmed',
      statusText: 'HCN READY',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Dear {{guestName}},',
      headline: 'Your Hotel Confirmation Number is ready',
      subtext: 'Use this direct property confirmation number to fast-track your check-in.'
    }),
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
      ${dateStrip('Check-in', '{{checkInDate}}', 'HELD', 'Check-out', '{{checkOutDate}}')}
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment Status', 'Reserved · Payment Pending') +
        totalRow('Amount Due', '{{totalAmount}}', 'VOUCHER LOCKED UNTIL PAID', 'warning'),
        'Reservation Hold Summary'
      )}
      ${policyBox('Voucher & Property Details Locked', 'Full property details, room confirmation, and downloadable PDF voucher will unlock immediately after payment is completed. Live availability and pricing are verified at payment.', 'warning')}
      ${actionBar({ label: 'Complete Payment Now', url: '{{payNowUrl}}', bg: '#D97706' }, { label: 'View Reservation', url: ACCOUNT_URL }, true)}
    `, {
      status: 'warning',
      statusText: 'RESERVED · UNPAID',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your booking is reserved — payment pending',
      subtext: 'Complete payment before the deadline to confirm your voucher and prevent automatic cancellation.'
    }),
    textContent: 'Hi {{userName}}, booking {{bookingReference}} is reserved ({{checkInDate}} - {{checkOutDate}}). Amount due: {{totalAmount}}. Complete payment to unlock your voucher: {{payNowUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Total amount due', required: true, defaultValue: '' },
      { key: 'payNowUrl', description: 'Direct Pay Now checkout URL', required: true, defaultValue: ACCOUNT_URL }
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
      ${propertyCard('Cancelled Reservation', '{{hotelName}}', 'Booking Reference: {{bookingReference}}')}
      ${kvTable(
        kvRow('Original Amount', '{{totalAmount}}') +
        kvRow('Cancellation Fee', '{{cancellationFee}}') +
        totalRow('Refund Amount', '{{refundAmount}}', 'PROCESSED WITHIN 5–7 BUSINESS DAYS', 'cancelled'),
        'Cancellation & Refund Summary'
      )}
      ${policyBox('Refund Processing', 'Any eligible refund is returned automatically to your original payment method within 5–7 business days depending on your bank.', 'cancelled')}
      ${actionBar({ label: 'Book Another Stay', url: 'https://telitrip.com/destinations' }, { label: 'View My Bookings', url: ACCOUNT_URL }, true)}
    `, {
      status: 'cancelled',
      statusText: 'CANCELLED',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your booking has been cancelled',
      subtext: 'Keep this receipt for your financial records. No further action is required.'
    }),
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
      ${propertyCard('Reservation Update', '{{hotelName}}', 'Reference: {{bookingReference}}')}
      ${kvTable(
        kvRow('Current Status', '{{status}}', true) +
        kvRow('Operations Note', '{{adminNotes}}')
      )}
      ${actionBar({ label: 'View Booking Details', url: ACCOUNT_URL }, null, true)}
    `, {
      status: 'info',
      statusText: 'STATUS UPDATE',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your booking status has been updated',
      subtext: 'Review the latest status and operations note below.'
    }),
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
      ${propertyCard('Airport / Private Transfer', '{{vehicle}}', '{{pickupLocation}} &rarr; {{dropoffLocation}}')}
      ${dateStrip('Pickup Date', '{{pickupDate}}', 'TRANSFER', 'Pickup Time', '{{pickupTime}}')}
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Pickup Location', '{{pickupLocation}}') +
        kvRow('Drop-off Location', '{{dropoffLocation}}') +
        totalRow('Total Paid', '{{totalAmount}}', 'PAYMENT VERIFIED · VOUCHER READY', 'confirmed'),
        'Transfer Itinerary & Fare'
      )}
      ${policyBox('Important Pickup Instructions', 'Please verify exact meeting point instructions at <strong>checkpickup.com</strong> 24–48 hours before departure and keep your voucher handy.', 'info')}
      ${actionBar({ label: 'View Transfer Voucher', url: '{{voucherUrl}}' }, { label: 'Manage Booking', url: ACCOUNT_URL }, true)}
    `, {
      status: 'confirmed',
      statusText: 'CONFIRMED',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your transfer is confirmed',
      subtext: 'Your vehicle and pickup schedule are locked in. Have a smooth journey!'
    }),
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
      { key: 'voucherUrl', description: 'Dashboard link', required: false, defaultValue: ACCOUNT_URL }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'T17950012ABCD', vehicle: 'Private Sedan', pickupLocation: 'Dubai Intl Airport (DXB)', dropoffLocation: 'Downtown Dubai', pickupDate: '20 December 2026', pickupTime: '14:30', totalAmount: 'PKR 12,500', voucherUrl: ACCOUNT_URL },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Transfer Cancellation',
    slug: 'transfer_cancellation',
    category: 'booking',
    subject: 'Transfer Cancelled — {{bookingReference}}',
    htmlContent: wrapInBrand(`
      ${propertyCard('Cancelled Transfer', '{{vehicle}}', 'Scheduled Date: {{pickupDate}}')}
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Pickup Date', '{{pickupDate}}') +
        totalRow('Refund Amount', '{{refundAmount}}', 'CANCELLED', 'cancelled')
      )}
      ${actionBar({ label: 'Book New Transfer', url: 'https://telitrip.com/transfers' }, { label: 'My Bookings', url: ACCOUNT_URL }, true)}
    `, {
      status: 'cancelled',
      statusText: 'CANCELLED',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your transfer booking has been cancelled',
      subtext: 'Any eligible refund will be processed to your original payment method.'
    }),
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
      ${propertyCard('Confirmed Experience', '{{activityName}}', '{{modality}}')}
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Option / Modality', '{{modality}}') +
        kvRow('Scheduled Date', '{{activityDate}}') +
        totalRow('Total Paid', '{{totalAmount}}', 'VOUCHER READY', 'confirmed'),
        'Experience Details & Fare'
      )}
      ${actionBar({ label: 'Open Activity Voucher', url: '{{voucherUrl}}' }, { label: 'Manage Booking', url: ACCOUNT_URL }, true)}
    `, {
      status: 'confirmed',
      statusText: 'CONFIRMED',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your activity is confirmed',
      subtext: 'Your tour reservation and official voucher are ready to use.'
    }),
    textContent: 'Activity {{bookingReference}} ({{activityName}}) confirmed for {{activityDate}}. Total: {{totalAmount}}. Voucher: {{voucherUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'activityName', description: 'Activity name', required: true, defaultValue: '' },
      { key: 'modality', description: 'Selected option', required: false, defaultValue: 'Standard' },
      { key: 'activityDate', description: 'Scheduled date', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Total PKR paid', required: true, defaultValue: '' },
      { key: 'voucherUrl', description: 'Supplier/voucher URL', required: false, defaultValue: ACCOUNT_URL }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'A17950012ABCD', activityName: 'Desert Safari Premium', modality: 'Evening with BBQ Dinner', activityDate: '21 December 2026', totalAmount: 'PKR 18,000', voucherUrl: ACCOUNT_URL },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Activity Cancellation',
    slug: 'activity_cancellation',
    category: 'booking',
    subject: 'Activity Cancelled — {{bookingReference}}',
    htmlContent: wrapInBrand(`
      ${propertyCard('Cancelled Experience', '{{activityName}}', 'Booking Reference: {{bookingReference}}')}
      ${kvTable(
        kvRow('Original Total', '{{totalAmount}}') +
        totalRow('Refund Amount', '{{refundAmount}}', 'CANCELLED', 'cancelled')
      )}
      ${actionBar({ label: 'Explore Activities', url: 'https://telitrip.com/activities' }, { label: 'My Bookings', url: ACCOUNT_URL }, true)}
    `, {
      status: 'cancelled',
      statusText: 'CANCELLED',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your activity booking has been cancelled',
      subtext: 'Keep this email for your records. Any eligible refund will be processed promptly.'
    }),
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
      ${propertyCard('Upcoming Stay', '{{hotelName}}', '{{hotelAddress}}')}
      ${dateStrip('Check-in', '{{checkInDate}}', 'SOON', 'Check-out', '{{checkOutDate}}')}
      ${kvTable(kvRow('Booking Reference', '{{bookingReference}}', true) + kvRow('Address', '{{hotelAddress}}'))}
      ${actionBar({ label: 'Download Voucher', url: '{{bookingUrl}}' }, null, true)}
    `, {
      status: 'confirmed',
      statusText: 'UPCOMING STAY',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your stay starts in less than 48 hours!',
      subtext: 'Double-check your travel documents and keep your official voucher ready for check-in.'
    }),
    textContent: 'Reminder: Your stay at {{hotelName}} checks in on {{checkInDate}} (Ref: {{bookingReference}}). View voucher: {{bookingUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'hotelAddress', description: 'Hotel address', required: false, defaultValue: '' },
      { key: 'bookingUrl', description: 'Account/Voucher link', required: false, defaultValue: ACCOUNT_URL }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', hotelName: 'Landmark Grand Hotel', checkInDate: '20 December 2026', checkOutDate: '23 December 2026', hotelAddress: 'Al Riqqa Street, Dubai', bookingUrl: ACCOUNT_URL },
    isDefault: true,
    isActive: true
  },
  {
    name: 'Pay-Later Payment Deadline Reminder',
    slug: 'pay_later_deadline_reminder',
    category: 'payment',
    subject: 'Action Required: Complete Payment Before {{deadlineDate}} ({{bookingReference}})',
    htmlContent: wrapInBrand(`
      ${dateStrip('Check-in', '{{checkInDate}}', 'DUE', 'Check-out', '{{checkOutDate}}')}
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment Deadline', '{{deadlineDate}}') +
        totalRow('Amount Due', '{{totalAmount}}', 'PAY TO KEEP RESERVATION ACTIVE', 'warning')
      )}
      ${policyBox('Important Deadline Notice', 'Please complete payment before <strong>{{deadlineDate}}</strong> to unlock your official voucher and prevent automatic cancellation.', 'warning')}
      ${actionBar({ label: 'Complete Payment Now', url: '{{payNowUrl}}', bg: '#D97706' }, null, true)}
    `, {
      status: 'warning',
      statusText: 'PAYMENT DUE',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Payment deadline approaching',
      subtext: 'Action required to secure your reserved booking and unlock your voucher.'
    }),
    textContent: 'Action Required: Complete payment of {{totalAmount}} for reserved booking {{bookingReference}} before {{deadlineDate}}. Pay now: {{payNowUrl}}',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'totalAmount', description: 'Amount due', required: true, defaultValue: '' },
      { key: 'deadlineDate', description: 'Payment cutoff date', required: true, defaultValue: '' },
      { key: 'payNowUrl', description: 'Direct Pay Now checkout URL', required: true, defaultValue: ACCOUNT_URL }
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
      ${propertyCard('Completed Stay', '{{hotelName}}', '{{checkInDate}} &ndash; {{checkOutDate}} · Ref: {{bookingReference}}')}
      <p style="margin:0 0 14px 0;color:#334155;font-size:13px;line-height:1.6;">We hope you had a wonderful trip! Your review helps fellow travelers pick the best stays and helps us keep improving.</p>
      ${actionBar({ label: 'Share Your Review', url: '{{reviewUrl}}' }, null, true)}
    `, {
      status: 'info',
      statusText: 'FEEDBACK',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'How was your stay?',
      subtext: 'Take 30 seconds to rate your experience with {{hotelName}}.'
    }),
    textContent: 'Hi {{userName}}, how was your stay at {{hotelName}} ({{checkInDate}} - {{checkOutDate}})? Share feedback at {{reviewUrl}}.',
    variables: [
      { key: 'userName', description: 'Customer name', required: true, defaultValue: 'Customer' },
      { key: 'bookingReference', description: 'Booking ref', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'checkInDate', description: 'Check-in date', required: true, defaultValue: '' },
      { key: 'checkOutDate', description: 'Check-out date', required: true, defaultValue: '' },
      { key: 'reviewUrl', description: 'Review page URL', required: false, defaultValue: ACCOUNT_URL }
    ],
    sampleData: { userName: 'Ahmed', bookingReference: 'H17950012ABCD', hotelName: 'Landmark Grand Hotel', checkInDate: '10 December 2026', checkOutDate: '13 December 2026', reviewUrl: ACCOUNT_URL },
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
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment ID', '{{paymentId}}') +
        kvRow('Service', '{{hotelName}}') +
        totalRow('Amount Paid', '{{amount}}', 'PAYMENT RECEIVED IN FULL', 'confirmed'),
        'Official Payment Receipt'
      )}
      ${actionBar({ label: 'View Booking & Voucher', url: ACCOUNT_URL }, null, true)}
    `, {
      status: 'confirmed',
      statusText: 'PAID RECEIPT',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Payment received — thank you!',
      subtext: 'Keep this receipt for your personal or corporate accounting records.'
    }),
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
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment Method', '{{paymentMethod}}') +
        kvRow('Reason', '{{errorMessage}}') +
        totalRow('Attempted Amount', '{{amount}}', 'TRANSACTION DECLINED', 'cancelled'),
        'Transaction Details'
      )}
      ${policyBox('No Charges Completed', 'You can retry payment securely using the button below or contact your bank if the issue persists.', 'warning')}
      ${actionBar({ label: 'Retry Payment', url: '{{retryUrl}}', bg: '#DC2626' }, null, true)}
    `, {
      status: 'cancelled',
      statusText: 'PAYMENT FAILED',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your payment could not be completed',
      subtext: 'Please retry payment to secure your booking.'
    }),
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
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment ID', '{{paymentId}}') +
        kvRow('Reason', '{{reason}}') +
        totalRow('Refunded Amount', '{{refundAmount}}', 'ISSUED TO ORIGINAL PAYMENT METHOD', 'confirmed'),
        'Refund Confirmation'
      )}
      <p style="margin:0 0 10px 0;color:#475569;font-size:12px;line-height:1.5;">Funds typically reflect in your card or bank statement within 5–7 business days depending on your bank.</p>
      ${actionBar({ label: 'View My Bookings', url: ACCOUNT_URL }, null, true)}
    `, {
      status: 'confirmed',
      statusText: 'REFUND ISSUED',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{userName}},',
      headline: 'Your refund has been issued',
      subtext: 'Telitrip Finance has completed processing your refund.'
    }),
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
      ${kvTable(
        kvRow('Ticket #', '{{ticketNumber}}', true) +
        kvRow('Customer', '{{userName}} ({{userEmail}})') +
        kvRow('Category / Priority', '{{category}} &middot; {{priority}}') +
        kvRow('Subject', '{{subject}}'),
        'Ticket Overview'
      )}
      <div style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px;font-size:13px;color:#334155;line-height:1.6;">{{description}}</div>
      ${ctaButton('Open Support Desk', 'https://telitrip.com/admin/dashboard?tab=support', '#042770')}
    `, {
      status: 'info',
      statusText: 'NEW TICKET',
      refText: 'Ticket #{{ticketNumber}}',
      headline: 'New Support Ticket Received',
      subtext: 'Submitted via Telitrip Customer Support.'
    }),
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
      ${kvTable(kvRow('Ticket #', '{{ticketNumber}}', true) + kvRow('Subject', '{{subject}}'))}
      <p style="margin:0 0 12px 0;color:#334155;font-size:13px;line-height:1.6;">Our support team has posted a new reply to your ticket. Sign in to your Telitrip account to view the full message and respond.</p>
      ${actionBar({ label: 'View Ticket Reply', url: ACCOUNT_URL }, null, true)}
    `, {
      status: 'info',
      statusText: 'SUPPORT REPLY',
      refText: 'Ticket #{{ticketNumber}}',
      greeting: 'Hi {{firstName}},',
      headline: 'New reply from Telitrip Support',
      subtext: 'Regarding: {{subject}}'
    }),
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
      ${kvTable(
        kvRow('Ticket #', '{{ticketNumber}}', true) +
        kvRow('Customer', '{{customerName}}') +
        kvRow('Priority', '{{priority}}') +
        kvRow('Subject', '{{subject}}')
      )}
      ${ctaButton('Open Ticket in Admin', 'https://telitrip.com/admin/dashboard?tab=support', '#042770')}
    `, {
      status: 'warning',
      statusText: 'ASSIGNED',
      refText: 'Ticket #{{ticketNumber}}',
      greeting: 'Hi {{assigneeName}},',
      headline: 'A support ticket has been assigned to you',
      subtext: 'Please review and respond based on priority level.'
    }),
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
      <p style="margin:0 0 14px 0;color:#334155;font-size:13px;line-height:1.6;">Thank you for contacting Telitrip regarding <strong>{{subject}}</strong>. A concierge representative will respond to your inquiry shortly.</p>
      ${actionBar({ label: 'Explore Destinations', url: 'https://telitrip.com/destinations' }, null, true)}
    `, {
      status: 'confirmed',
      statusText: 'MESSAGE RECEIVED',
      greeting: 'Hi {{name}},',
      headline: 'Thanks for reaching out',
      subtext: 'We have logged your message with our 24/7 concierge team.'
    }),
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
      ${kvTable(kvRow('Name', '{{name}}') + kvRow('Email', '{{email}}') + kvRow('Phone', '{{phone}}') + kvRow('Subject', '{{subject}}'), 'Sender Details')}
      <div style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px;font-size:13px;color:#334155;line-height:1.6;">{{message}}</div>
    `, {
      status: 'info',
      statusText: 'CONTACT ALERT',
      headline: 'New Website Contact Message',
      subtext: 'Submitted from the Telitrip Contact Us page.'
    }),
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
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Customer', '{{customerName}} ({{customerEmail}})') +
        kvRow('Service / Type', '{{bookingType}} &middot; {{hotelName}}') +
        kvRow('Dates', '{{checkInDate}} &ndash; {{checkOutDate}}') +
        totalRow('Total Retail', '{{totalAmount}}', 'OPERATIONS ALERT', 'confirmed'),
        'New Platform Booking'
      )}
      ${ctaButton('Open Bookings Manager', 'https://telitrip.com/admin/dashboard?tab=bookings', '#042770')}
    `, {
      status: 'confirmed',
      statusText: 'NEW BOOKING',
      refText: 'Ref: {{bookingReference}}',
      headline: 'New Booking Created',
      subtext: '{{bookingType}} booking by {{customerName}}.'
    }),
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
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Customer', '{{customerName}} ({{customerEmail}})') +
        kvRow('Property / Service', '{{hotelName}}') +
        kvRow('Original Total', '{{totalAmount}}') +
        kvRow('Fee / Refund', '{{cancellationFee}} / {{refundAmount}}') +
        kvRow('Reason', '{{cancellationReason}}')
      )}
      ${ctaButton('Review in Admin Dashboard', 'https://telitrip.com/admin/dashboard?tab=bookings', '#DC2626')}
    `, {
      status: 'cancelled',
      statusText: 'ADMIN ALERT',
      refText: 'Ref: {{bookingReference}}',
      headline: 'Booking Cancelled',
      subtext: 'Verify supplier cancellation and refund status.'
    }),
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
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Payment ID', '{{paymentId}}') +
        kvRow('Customer Email', '{{customerEmail}}') +
        kvRow('Hotel / Service', '{{hotelName}}') +
        kvRow('Supplier Error', '{{errorMessage}}') +
        totalRow('Captured Amount', '{{totalAmount}}', 'PAYMENT CAPTURED · SUPPLIER FAILED', 'cancelled'),
        'Urgent Incident Summary'
      )}
      ${policyBox('Immediate Action Required', 'Customer payment was captured via HBLPay, but supplier confirmation failed. Confirm manually or issue a full refund immediately.', 'cancelled')}
      ${ctaButton('Open Admin Bookings Now', 'https://telitrip.com/admin/dashboard?tab=bookings', '#DC2626')}
    `, {
      status: 'cancelled',
      statusText: 'URGENT HOLD',
      refText: 'Ref: {{bookingReference}}',
      headline: 'Paid booking placed ON HOLD',
      subtext: 'Manual intervention required immediately.'
    }),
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
      ${codeHighlightBox('One-Time Verification Code', '{{otp}}', 'Expires in 10 minutes')}
      ${policyBox('Security Notice', 'Never share this code with anyone. Telitrip staff will never ask for your verification code or password over phone or WhatsApp.', 'security')}
      <p style="margin:10px 0 0 0;color:#64748B;font-size:12px;line-height:1.5;">If you did not request this code, you can safely ignore this email.</p>
    `, {
      status: 'security',
      statusText: 'SECURITY CODE',
      greeting: 'Hi {{firstName}},',
      headline: 'Verify your email address',
      subtext: 'Enter the 6-digit code below to verify your account and unlock Pay-Later reservations.'
    }),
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
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Property / Service', '{{hotelName}}') +
        kvRow('Payment Deadline', '{{autoCancelAt}}', true)
      )}
      ${policyBox('Auto-Cancel Warning', 'If payment is not completed before <strong>{{autoCancelAt}}</strong>, this unpaid reservation will be cancelled automatically with zero penalty.', 'warning')}
      ${actionBar({ label: 'Pay Now in Dashboard', url: '{{dashboardUrl}}', bg: '#D97706' }, null, true)}
    `, {
      status: 'warning',
      statusText: 'EXPIRING SOON',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{guestName}},',
      headline: 'Payment deadline approaching',
      subtext: 'Complete payment before the deadline below to keep your reservation and unlock your voucher.'
    }),
    textContent: 'Action Required: Booking {{bookingReference}} ({{hotelName}}) will auto-cancel on {{autoCancelAt}}. Complete payment in your dashboard: {{dashboardUrl}}',
    variables: [
      { key: 'guestName', description: 'Guest full name', required: false, defaultValue: 'Traveler' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'autoCancelAt', description: 'Telitrip payment/auto-cancel timestamp', required: true, defaultValue: '' },
      { key: 'dashboardUrl', description: 'Account dashboard link', required: false, defaultValue: ACCOUNT_URL }
    ],
    sampleData: { guestName: 'Ahmed Khan', bookingReference: '220-1234567', hotelName: 'Landmark Grand Hotel', autoCancelAt: '24 Dec 2026, 02:00 PM PKT', dashboardUrl: ACCOUNT_URL },
    isDefault: true,
    isActive: true
  },
  {
    slug: 'auto_cancel_warning_urgent',
    name: 'Unpaid Booking Final Warning (2h)',
    category: 'booking',
    subject: 'FINAL WARNING (2h left): Booking {{bookingReference}} will auto-cancel on {{autoCancelAt}}',
    htmlContent: wrapInBrand(`
      ${kvTable(
        kvRow('Booking Reference', '{{bookingReference}}', true) +
        kvRow('Property / Service', '{{hotelName}}') +
        kvRow('Final Payment Cutoff', '{{autoCancelAt}}', true)
      )}
      ${policyBox('Final 2-Hour Warning', 'Your reservation will be <strong>automatically cancelled in about 2 hours</strong> unless payment is received before <strong>{{autoCancelAt}}</strong>.', 'cancelled')}
      ${actionBar({ label: 'Complete Payment Now', url: '{{dashboardUrl}}', bg: '#DC2626' }, null, true)}
    `, {
      status: 'cancelled',
      statusText: 'FINAL WARNING',
      refText: 'Ref: {{bookingReference}}',
      greeting: 'Hi {{guestName}},',
      headline: 'Final reminder: payment due in ~2 hours',
      subtext: 'Act now to prevent automatic cancellation of your reserved stay.'
    }),
    textContent: 'FINAL WARNING: Booking {{bookingReference}} ({{hotelName}}) will auto-cancel on {{autoCancelAt}}. Complete payment now: {{dashboardUrl}}',
    variables: [
      { key: 'guestName', description: 'Guest full name', required: false, defaultValue: 'Traveler' },
      { key: 'bookingReference', description: 'Booking reference', required: true, defaultValue: '' },
      { key: 'hotelName', description: 'Hotel name', required: true, defaultValue: '' },
      { key: 'autoCancelAt', description: 'Telitrip payment/auto-cancel timestamp', required: true, defaultValue: '' },
      { key: 'dashboardUrl', description: 'Account dashboard link', required: false, defaultValue: ACCOUNT_URL }
    ],
    sampleData: { guestName: 'Ahmed Khan', bookingReference: '220-1234567', hotelName: 'Landmark Grand Hotel', autoCancelAt: '24 Dec 2026, 02:00 PM PKT', dashboardUrl: ACCOUNT_URL },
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
Object.defineProperty(emailTemplates, 'TEMPLATE_DESIGN_VERSION', {
  value: 'v2-booking-com-corporate',
  enumerable: false
});

module.exports = emailTemplates;
