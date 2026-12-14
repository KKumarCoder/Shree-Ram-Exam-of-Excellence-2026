import crypto from 'node:crypto';
import { WhatsAppOtpChallenge, WhatsAppMessage } from '../../models/index.js';
import {
  formatWhatsAppPhone,
  sendWhatsAppMessage,
  sendSmsOtp,
  getProjectRefIdForTemplate,
} from './apiClient.js';
import { resolveOtpParams } from './templateService.js';
import { logSafeError } from './errorHandler.js';

const OTP_PEPPER = process.env.OTP_PEPPER || process.env.JWT_SECRET || 'shree-olympiad-otp-pepper-2027';
const OTP_EXPIRY_SECONDS = Number(process.env.WHATSAPP_OTP_EXPIRY) || 300; // 5 minutes
const RESEND_COOLDOWN_SECONDS = Number(process.env.WHATSAPP_OTP_RESEND_COOLDOWN) || 60; // 60s
const MAX_ATTEMPTS = Number(process.env.WHATSAPP_OTP_MAX_ATTEMPTS) || 5;

/**
 * Computes timing-safe HMAC-SHA256 for the 6-digit OTP code.
 */
function hashOtp(code, salt) {
  return crypto
    .createHmac('sha256', OTP_PEPPER)
    .update(`${code}|${salt}`)
    .digest('hex');
}

/**
 * Generates cryptographically secure 6-digit OTP code.
 */
function generate6DigitCode() {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * Generates an opaque verification token after successful OTP verification.
 */
function generateVerificationToken() {
  return `wa_v_${crypto.randomBytes(24).toString('hex')}`;
}

/**
 * Dispatches OTP across APITxT channels with automatic fallback:
 * 1) APITxT /api/sendOTP (configured channel, default whatsapp)
 * 2) Approved Meta Auth template via /api/sendWA (if primary whatsapp failed and project ref configured)
 * 3) APITxT SMS /api/sendOTP (channel: sms) if WhatsApp fails and SMS fallback is not disabled
 */
export async function dispatchOtpWithFallback({ mobile, otp, deps = {} }) {
  const sendOtpFn = deps.sendSmsOtp || sendSmsOtp;
  const sendWaFn = deps.sendWhatsAppMessage || sendWhatsAppMessage;
  const resolveParamsFn = deps.resolveOtpParams || resolveOtpParams;
  const getProjectRefFn = deps.getProjectRefIdForTemplate || getProjectRefIdForTemplate;
  const logFn = deps.logAttempt || (async () => {});

  const configuredChannel = (
    deps.configuredChannel ||
    process.env.APITXT_OTP_CHANNEL ||
    'whatsapp'
  ).toLowerCase();
  const smsFallbackEnabled =
    deps.smsFallbackEnabled ?? process.env.APITXT_OTP_SMS_FALLBACK !== 'false';

  const recordOutcome = async (result, { templateName, channel }) => {
    const isWa = channel === 'whatsapp';
    await logFn({
      recipientPhone: mobile,
      templateName,
      messageType: isWa ? 'otp' : 'sms_otp',
      providerName: isWa ? 'apitxt_whatsapp' : 'apitxt_sms',
      providerRequestId: result.requestId || '',
      bodyParams: ['******'],
      buttonParams: [],
      status: result.success ? 'SENT' : 'FAILED',
      sentAt: result.success ? new Date() : null,
      failedAt: result.success ? null : new Date(),
      errorCode: result.success ? '' : 'OTP_SEND_FAILED',
      errorMessage: result.success ? '' : (result.error || 'Failed to dispatch OTP'),
      rawResponse: result.rawResponse || null,
    });
  };

  // Attempt 1: Primary configured /api/sendOTP channel (whatsapp or sms)
  const primaryResult = await sendOtpFn({ mobile, otp, channel: configuredChannel });
  await recordOutcome(primaryResult, {
    templateName:
      configuredChannel === 'whatsapp' ? 'whatsapp_otp_verification' : 'sms_otp_verification',
    channel: configuredChannel,
  });
  if (primaryResult.success) {
    return { ...primaryResult, channel: configuredChannel };
  }

  let lastError = primaryResult.error;

  // Attempt 2: Approved Meta Auth template via /api/sendWA (e.g., shree_otp_verification)
  if (configuredChannel !== 'sms') {
    const tpl = resolveParamsFn({ otp });
    if (getProjectRefFn(tpl.templateName)) {
      const waTplResult = await sendWaFn({
        templateName: tpl.templateName,
        mobile,
        bodyParams: tpl.bodyParams,
        buttonParams: tpl.buttonParams,
        language: tpl.language,
      });
      await recordOutcome(waTplResult, {
        templateName: tpl.templateName,
        channel: 'whatsapp',
      });
      if (waTplResult.success) {
        return { ...waTplResult, channel: 'whatsapp' };
      }
      lastError = waTplResult.error || lastError;
    }

    // Attempt 3: SMS fallback via /api/sendOTP (channel: sms)
    if (smsFallbackEnabled) {
      const smsResult = await sendOtpFn({ mobile, otp, channel: 'sms' });
      await recordOutcome(smsResult, {
        templateName: 'sms_otp_verification',
        channel: 'sms',
      });
      if (smsResult.success) {
        return { ...smsResult, channel: 'sms' };
      }
      lastError = smsResult.error || lastError;
    }
  }

  return {
    success: false,
    channel: configuredChannel,
    error: lastError || 'Failed to dispatch OTP',
  };
}

/**
 * Initiates or resends WhatsApp OTP for a given mobile number.
 */
export async function sendWhatsAppOtp({ mobile, ipAddress = '' }) {
  const normPhone = formatWhatsAppPhone(mobile);
  if (!normPhone || normPhone.length < 11) {
    throw Object.assign(new Error('Invalid 10-digit Indian mobile number'), { status: 400 });
  }

  const now = new Date();

  // 1. Check rate limit: Maximum 3 OTP requests per 15 minutes
  const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);
  const recentCount = await WhatsAppOtpChallenge.countDocuments({
    mobile: normPhone,
    createdAt: { $gte: fifteenMinutesAgo },
  });
  if (recentCount >= 3) {
    throw Object.assign(
      new Error('Too many OTP requests. Please wait 15 minutes before trying again.'),
      { status: 429 },
    );
  }

  // 2. Check 60-second resend cooldown on existing active challenge
  const active = await WhatsAppOtpChallenge.findOne({
    mobile: normPhone,
    verified: false,
    expiresAt: { $gt: now },
  }).sort({ createdAt: -1 });

  if (active && active.resendAvailableAt > now) {
    const waitSeconds = Math.ceil((active.resendAvailableAt.getTime() - now.getTime()) / 1000);
    throw Object.assign(
      new Error(`Please wait ${waitSeconds} seconds before requesting a new OTP.`),
      { status: 429, waitSeconds },
    );
  }

  // 3. Invalidate all previous unverified challenges for this number
  await WhatsAppOtpChallenge.updateMany(
    { mobile: normPhone, verified: false },
    { $set: { expiresAt: now } },
  );

  // 4. Generate new OTP and cryptographic hash
  const rawOtp = generate6DigitCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashOtp(rawOtp, salt);

  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_SECONDS * 1000);
  const resendAvailableAt = new Date(now.getTime() + RESEND_COOLDOWN_SECONDS * 1000);

  const challenge = await WhatsAppOtpChallenge.create({
    mobile: normPhone,
    codeHash,
    salt,
    attempts: 0,
    expiresAt,
    resendAvailableAt,
    verified: false,
    ipAddress,
  });

  // 5. Send OTP via APITxT with WhatsApp template & SMS fallbacks
  const sendResult = await dispatchOtpWithFallback({
    mobile: normPhone,
    otp: rawOtp,
    deps: {
      logAttempt: (entry) => WhatsAppMessage.create(entry),
    },
  });

  const channelUsed = sendResult.channel || 'whatsapp';
  const isWhatsApp = channelUsed === 'whatsapp';

  if (!sendResult.success) {
    // Do not penalize rate-limit / cooldown quota when provider delivery fails across all channels.
    await WhatsAppOtpChallenge.deleteOne({ _id: challenge._id }).catch(() => {});
    logSafeError('OTP send failed', sendResult.error);
    throw Object.assign(
      new Error(`Unable to send OTP via ${isWhatsApp ? 'WhatsApp' : 'SMS'} right now. Please verify your phone number and retry.`),
      { status: 502 },
    );
  }

  challenge.providerRequestId = sendResult.requestId || '';
  await challenge.save();

  return {
    success: true,
    channel: channelUsed,
    message: isWhatsApp
      ? 'OTP has been sent to your WhatsApp number.'
      : 'OTP has been sent to your mobile number via SMS.',
    resendAvailableIn: RESEND_COOLDOWN_SECONDS,
    expiresIn: OTP_EXPIRY_SECONDS,
  };
}

/**
 * Validates entered OTP code for a given mobile number.
 */
export async function verifyWhatsAppOtp({ mobile, otp }) {
  const normPhone = formatWhatsAppPhone(mobile);
  if (!normPhone) {
    throw Object.assign(new Error('Mobile number is required'), { status: 400 });
  }

  const cleanOtp = String(otp || '').replace(/\D/g, '').trim();
  if (cleanOtp.length !== 6) {
    throw Object.assign(new Error('Please enter a valid 6-digit OTP'), { status: 400 });
  }

  const now = new Date();

  // Find most recent unverified challenge that has not expired
  const challenge = await WhatsAppOtpChallenge.findOne({
    mobile: normPhone,
    verified: false,
    expiresAt: { $gt: now },
  }).select('+codeHash').sort({ createdAt: -1 });

  if (!challenge) {
    throw Object.assign(
      new Error('OTP has expired or no active OTP request found. Please request a new OTP.'),
      { status: 400 },
    );
  }

  // Check attempt limit
  if (challenge.attempts >= MAX_ATTEMPTS) {
    challenge.expiresAt = now; // Expire immediately
    await challenge.save();
    throw Object.assign(
      new Error('Maximum OTP verification attempts exceeded. Please request a new OTP.'),
      { status: 429 },
    );
  }

  // Increment attempts counter
  challenge.attempts += 1;

  // Compute expected hash and perform timing-safe comparison
  const expectedHash = hashOtp(cleanOtp, challenge.salt);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  const actualBuf = Buffer.from(challenge.codeHash, 'hex');

  const isMatch =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!isMatch) {
    await challenge.save();
    const remaining = MAX_ATTEMPTS - challenge.attempts;
    throw Object.assign(
      new Error(
        `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      ),
      { status: 400, remainingAttempts: remaining },
    );
  }

  // Success: Issue verification token and mark verified
  const verificationToken = generateVerificationToken();
  challenge.verified = true;
  challenge.verifiedAt = now;
  challenge.verificationToken = verificationToken;
  await challenge.save();

  return {
    success: true,
    verified: true,
    verificationToken,
    message: 'WhatsApp mobile number verified successfully.',
  };
}

/**
 * Validates a verification token during final registration submission.
 */
export async function assertMobileVerified(mobile, verificationToken) {
  const normPhone = formatWhatsAppPhone(mobile);
  if (!normPhone || !verificationToken) {
    return false;
  }

  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
  const challenge = await WhatsAppOtpChallenge.findOne({
    mobile: normPhone,
    verificationToken,
    verified: true,
    verifiedAt: { $gte: thirtyMinutesAgo },
  });

  return !!challenge;
}

export const sendMobileOtp = sendWhatsAppOtp;
export const verifyMobileOtp = verifyWhatsAppOtp;

