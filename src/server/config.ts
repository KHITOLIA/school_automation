import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'edupulse-dev-secret-change-in-prod-2026',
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
