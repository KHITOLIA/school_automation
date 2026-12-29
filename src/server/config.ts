import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

let runtimeJwtSecret = (process.env.JWT_SECRET || '').trim();

export function setRuntimeJwtSecret(secret: string): void {
  runtimeJwtSecret = secret.trim();
}

export function getJwtSecret(): string {
  if (!runtimeJwtSecret) {
    // Ephemeral fallback before DB bootstrap completes; bootstrap replaces with DB-persisted secret
    runtimeJwtSecret = crypto.randomBytes(48).toString('hex');
  }
  return runtimeJwtSecret;
}

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  appBaseUrl: (process.env.APP_BASE_URL || '').trim(),
  whatsapp: {
    provider: (process.env.WHATSAPP_PROVIDER || '').trim(),
    verifyToken: (process.env.WHATSAPP_VERIFY_TOKEN || 'edupulse-verify-2026').trim(),
    phoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    accessToken: (process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    twilioSid: (process.env.TWILIO_ACCOUNT_SID || '').trim(),
    twilioAuthToken: (process.env.TWILIO_AUTH_TOKEN || '').trim(),
    twilioNumber: (process.env.TWILIO_WHATSAPP_NUMBER || '').trim(),
    twilioContentSid: (process.env.TWILIO_CONTENT_SID || '').trim(),
  },
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
};
