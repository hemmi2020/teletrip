const crypto = require('crypto');
const emailService = require('../services/email.service');

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
}

function generateNumericOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

async function issueAndSendEmailOtp(user, { bypassCooldown = false } = {}) {
  if (!user || !user.email) {
    const err = new Error('User email is missing');
    err.statusCode = 400;
    throw err;
  }
  if (user.isEmailVerified) {
    return { alreadyVerified: true, message: 'Email is already verified.' };
  }

  const now = Date.now();
  if (!bypassCooldown && user.emailVerificationOtpLastSentAt) {
    const elapsed = now - new Date(user.emailVerificationOtpLastSentAt).getTime();
    if (elapsed < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
      const err = new Error(`Please wait ${waitSec} seconds before requesting another OTP.`);
      err.statusCode = 429;
      throw err;
    }
  }

  const otp = generateNumericOtp();
  user.emailVerificationOtpHash = hashOtp(otp);
  user.emailVerificationOtpExpires = new Date(now + OTP_EXPIRY_MS);
  user.emailVerificationOtpAttempts = 0;
  user.emailVerificationOtpLastSentAt = new Date(now);
  await user.save();

  const firstName = user.fullname?.firstname || 'Traveler';
  const subject = `${otp} is your Telitrip email verification code`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
      <h2 style="margin: 0 0 8px; color: #0f172a; font-size: 20px;">Verify your email address</h2>
      <p style="margin: 0 0 20px; color: #475569; font-size: 14px; line-height: 1.5;">
        Hi ${firstName}, use the 6-digit verification code below to verify your Telitrip account and unlock Pay-on-Site / free-cancellation reservations.
      </p>
      <div style="text-align: center; padding: 18px; background: #f1f5f9; border-radius: 12px; margin-bottom: 20px;">
        <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #042770; font-family: monospace;">${otp}</span>
      </div>
      <p style="margin: 0; color: #64748b; font-size: 12px; line-height: 1.5;">
        This code expires in <strong>10 minutes</strong>. If you did not request this verification code, you can safely ignore this email.
      </p>
    </div>
  `;
  const text = `Hi ${firstName},\n\nYour Telitrip email verification code is: ${otp}\n\nThis code expires in 10 minutes.`;

  await emailService.sendEmail({
    to: user.email,
    skipAdminBcc: true,
    subject,
    html,
    text,
    logMeta: { templateKey: 'email_verification_otp', userId: user._id },
  });

  return {
    alreadyVerified: false,
    expiresAt: user.emailVerificationOtpExpires,
    message: `Verification code sent to ${user.email}`,
  };
}

async function verifyEmailOtpForUser(user, rawOtp) {
  if (!user) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }
  if (user.isEmailVerified) {
    return { alreadyVerified: true, user };
  }
  const otp = String(rawOtp || '').trim();
  if (!/^\d{6}$/.test(otp)) {
    const err = new Error('Please enter a valid 6-digit verification code.');
    err.statusCode = 400;
    throw err;
  }
  if (!user.emailVerificationOtpHash || !user.emailVerificationOtpExpires) {
    const err = new Error('No active verification code found. Please request a new OTP.');
    err.statusCode = 400;
    throw err;
  }
  if (new Date(user.emailVerificationOtpExpires).getTime() < Date.now()) {
    user.emailVerificationOtpHash = undefined;
    user.emailVerificationOtpExpires = undefined;
    user.emailVerificationOtpAttempts = 0;
    await user.save();
    const err = new Error('Verification code has expired. Please request a new OTP.');
    err.statusCode = 400;
    throw err;
  }
  if ((user.emailVerificationOtpAttempts || 0) >= OTP_MAX_ATTEMPTS) {
    user.emailVerificationOtpHash = undefined;
    user.emailVerificationOtpExpires = undefined;
    await user.save();
    const err = new Error('Too many failed attempts. Please request a new OTP.');
    err.statusCode = 429;
    throw err;
  }

  const expected = user.emailVerificationOtpHash;
  const actual = hashOtp(otp);
  const matches = expected.length === actual.length &&
    crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'));

  if (!matches) {
    user.emailVerificationOtpAttempts = (user.emailVerificationOtpAttempts || 0) + 1;
    await user.save();
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - user.emailVerificationOtpAttempts);
    const err = new Error(`Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`);
    err.statusCode = 400;
    throw err;
  }

  user.isEmailVerified = true;
  user.emailVerificationOtpHash = undefined;
  user.emailVerificationOtpExpires = undefined;
  user.emailVerificationOtpAttempts = 0;
  await user.save();

  return { alreadyVerified: false, user };
}

module.exports = {
  issueAndSendEmailOtp,
  verifyEmailOtpForUser,
};
