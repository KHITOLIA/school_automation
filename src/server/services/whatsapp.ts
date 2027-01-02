import type { Request } from 'express';
import { db } from '../db/client.js';
import { config } from '../config.js';

let runtimeBaseUrl = '';

export function captureBaseUrlFromRequest(req: Request): void {
  if (config.appBaseUrl) return;
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host');
  if (host) {
    runtimeBaseUrl = `${proto}://${host}`;
  }
}

export function getPublicBaseUrl(): string {
  if (config.appBaseUrl) {
    return config.appBaseUrl.replace(/\/+$/, '');
  }
  if (process.env.RENDER_EXTERNAL_URL) {
    return process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, '');
  }
  if (process.env.RAILWAY_PUBLIC_DOMAIN) {
    return `https://${process.env.RAILWAY_PUBLIC_DOMAIN.replace(/\/+$/, '')}`;
  }
  if (runtimeBaseUrl) {
    return runtimeBaseUrl.replace(/\/+$/, '');
  }
  return `http://localhost:${config.port}`;
}

export function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/^whatsapp:/i, '').replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.length === 10 && /^[6-9]/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (cleaned.length === 11 && cleaned.startsWith('0') && /^0[6-9]/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  if (cleaned.length === 12 && cleaned.startsWith('91')) {
    return `+${cleaned}`;
  }
  return `+${cleaned}`;
}

export interface SendWhatsAppParams {
  schoolId: number;
  phone: string;
  contactName?: string | null;
  category: string;
  body: string;
  mediaUrl?: string | null;
  mediaName?: string | null;
  studentId?: number | null;
  forceSimulator?: boolean;
  isInSessionReply?: boolean;
}

export interface WhatsAppMessageRow {
  id: number;
  school_id: number;
  phone: string;
  contact_name: string | null;
  direction: 'inbound' | 'outbound';
  category: string;
  body: string;
  media_url: string | null;
  media_name: string | null;
  provider: string;
  provider_message_id: string | null;
  delivery_status: string;
  error_message: string | null;
  student_id: number | null;
  created_at: string;
}

export async function getWhatsAppConfig(schoolId: number) {
  const row = await db.queryOne<{
    whatsapp_provider: string;
    whatsapp_verify_token: string;
    whatsapp_phone_number_id: string | null;
    whatsapp_access_token: string | null;
    whatsapp_template_name: string | null;
    whatsapp_template_lang: string | null;
    twilio_account_sid: string | null;
    twilio_auth_token: string | null;
    twilio_whatsapp_number: string | null;
    slug: string;
  }>(
    `SELECT ss.whatsapp_provider, ss.whatsapp_verify_token, ss.whatsapp_phone_number_id, ss.whatsapp_access_token,
            ss.whatsapp_template_name, ss.whatsapp_template_lang,
            ss.twilio_account_sid, ss.twilio_auth_token, ss.twilio_whatsapp_number, s.slug
     FROM school_settings ss
     JOIN schools s ON s.id = ss.school_id
     WHERE ss.school_id = $1`,
    [schoolId]
  );

  const provider = (row?.whatsapp_provider || config.whatsapp.provider || 'simulator').trim();
  return {
    slug: row?.slug || '',
    provider,
    verifyToken: (row?.whatsapp_verify_token || config.whatsapp.verifyToken || 'edupulse-verify-2026').trim(),
    phoneNumberId: (row?.whatsapp_phone_number_id || config.whatsapp.phoneNumberId || '').trim(),
    accessToken: (row?.whatsapp_access_token || config.whatsapp.accessToken || '').trim(),
    templateName: (row?.whatsapp_template_name || '').trim(),
    templateLang: (row?.whatsapp_template_lang || 'en').trim(),
    twilioSid: (row?.twilio_account_sid || config.whatsapp.twilioSid || '').trim(),
    twilioAuthToken: (row?.twilio_auth_token || config.whatsapp.twilioAuthToken || '').trim(),
    twilioNumber: (row?.twilio_whatsapp_number || config.whatsapp.twilioNumber || '').trim(),
  };
}

export async function sendWhatsAppMessage(params: SendWhatsAppParams): Promise<WhatsAppMessageRow> {
  const phone = normalizePhone(params.phone);
  const waConfig = await getWhatsAppConfig(params.schoolId);
  const baseUrl = getPublicBaseUrl();
  const absoluteMediaUrl = params.mediaUrl
    ? params.mediaUrl.startsWith('http')
      ? params.mediaUrl
      : `${baseUrl}${params.mediaUrl.startsWith('/') ? '' : '/'}${params.mediaUrl}`
    : null;

  let activeProvider = params.forceSimulator ? 'simulator' : waConfig.provider;
  let providerMessageId: string | null = null;
  let deliveryStatus = 'delivered';
  let errorMessage: string | null = null;

  if (activeProvider === 'meta' && waConfig.phoneNumberId && waConfig.accessToken) {
    try {
      const toDigits = phone.replace(/^\+/, '');
      const endpoint = `https://graph.facebook.com/v21.0/${waConfig.phoneNumberId}/messages`;
      const isPublicHttpsMedia = Boolean(absoluteMediaUrl && absoluteMediaUrl.startsWith('https://'));
      const isImage = Boolean(params.mediaName && /\.(png|jpe?g|webp)$/i.test(params.mediaName));

      let payload: Record<string, unknown>;
      const isProactiveBroadcast = !params.isInSessionReply && !['admission_bot', 'manual_reply'].includes(params.category);

      if (waConfig.templateName && isProactiveBroadcast) {
        const compactBody = (absoluteMediaUrl ? `${params.body} | Link: ${absoluteMediaUrl}` : params.body)
          .replace(/[\r\n]+/g, ' | ')
          .slice(0, 1000);
        payload = {
          messaging_product: 'whatsapp',
          to: toDigits,
          type: 'template',
          template: {
            name: waConfig.templateName,
            language: { code: waConfig.templateLang || 'en' },
            ...(waConfig.templateName === 'hello_world'
              ? {}
              : {
                  components: [
                    {
                      type: 'body',
                      parameters: [{ type: 'text', text: compactBody }],
                    },
                  ],
                }),
          },
        };
      } else if (isPublicHttpsMedia && absoluteMediaUrl) {
        if (isImage) {
          payload = {
            messaging_product: 'whatsapp',
            to: toDigits,
            type: 'image',
            image: { link: absoluteMediaUrl, caption: params.body.slice(0, 1024) },
          };
        } else {
          payload = {
            messaging_product: 'whatsapp',
            to: toDigits,
            type: 'document',
            document: {
              link: absoluteMediaUrl,
              filename: params.mediaName || 'document.pdf',
              caption: params.body.slice(0, 1024),
            },
          };
        }
      } else {
        const textWithLink = absoluteMediaUrl ? `${params.body}\n\nAttachment: ${absoluteMediaUrl}` : params.body;
        payload = {
          messaging_product: 'whatsapp',
          to: toDigits,
          type: 'text',
          text: { preview_url: true, body: textWithLink },
        };
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${waConfig.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as any;
      if (!response.ok) {
        deliveryStatus = 'failed';
        errorMessage = data?.error?.message || `Meta API HTTP ${response.status}`;
      } else {
        deliveryStatus = 'sent';
        providerMessageId = data?.messages?.[0]?.id || null;
      }
    } catch (err: any) {
      deliveryStatus = 'failed';
      errorMessage = err?.message || 'Network error calling Meta Cloud API';
    }
  } else if (activeProvider === 'twilio' && waConfig.twilioSid && waConfig.twilioAuthToken && waConfig.twilioNumber) {
    try {
      const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${waConfig.twilioSid}/Messages.json`;
      const bodyParams = new URLSearchParams();
      const fromNumber = `whatsapp:${normalizePhone(waConfig.twilioNumber)}`;
      const fullBody = absoluteMediaUrl ? `${params.body}\n\nAttachment: ${absoluteMediaUrl}` : params.body;
      const safeBody = fullBody.length > 1580 ? `${fullBody.slice(0, 1575)}...` : fullBody;

      bodyParams.set('From', fromNumber);
      bodyParams.set('To', `whatsapp:${phone}`);
      bodyParams.set('Body', safeBody);
      if (absoluteMediaUrl && absoluteMediaUrl.startsWith('https://')) {
        bodyParams.set('MediaUrl', absoluteMediaUrl);
      }
      if (baseUrl.startsWith('https://')) {
        const suffix = waConfig.slug ? `/${waConfig.slug}` : '';
        bodyParams.set('StatusCallback', `${baseUrl}/api/webhooks/whatsapp${suffix}`);
      }

      const basicAuth = Buffer.from(`${waConfig.twilioSid}:${waConfig.twilioAuthToken}`).toString('base64');
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
      });

      const data = (await response.json()) as any;
      if (!response.ok) {
        deliveryStatus = 'failed';
        const codePrefix = data?.code ? `[Twilio ${data.code}] ` : '';
        errorMessage = `${codePrefix}${data?.message || `Twilio HTTP ${response.status}`}`;
      } else {
        deliveryStatus = 'sent';
        providerMessageId = data?.sid || null;
      }
    } catch (err: any) {
      deliveryStatus = 'failed';
      errorMessage = err?.message || 'Network error calling Twilio API';
    }
  } else {
    activeProvider = 'simulator';
    deliveryStatus = 'delivered';
    providerMessageId = `sim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  const inserted = await db.queryOne<WhatsAppMessageRow>(
    `INSERT INTO whatsapp_messages (
      school_id, phone, contact_name, direction, category, body, media_url, media_name,
      provider, provider_message_id, delivery_status, error_message, student_id
    ) VALUES ($1, $2, $3, 'outbound', $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *`,
    [
      params.schoolId,
      phone,
      params.contactName || null,
      params.category,
      params.body,
      params.mediaUrl || null,
      params.mediaName || null,
      activeProvider,
      providerMessageId,
      deliveryStatus,
      errorMessage,
      params.studentId ?? null,
    ]
  );

  return inserted!;
}

export interface DispatchBatchSummary {
  attempted: number;
  sentCount: number;
  simulatorCount: number;
  failedCount: number;
  provider: string;
  errors: Array<{ phone: string; error: string }>;
  warning: string | null;
}

export function summarizeDispatches(
  messages: WhatsAppMessageRow[],
  provider: string,
  emptyWarning?: string
): DispatchBatchSummary {
  const sentCount = messages.filter((m) => m.delivery_status === 'sent' && m.provider !== 'simulator').length;
  const simulatorCount = messages.filter((m) => m.provider === 'simulator').length;
  const failed = messages.filter((m) => m.delivery_status === 'failed');
  const errors = failed.map((m) => ({
    phone: m.phone,
    error: m.error_message || 'Delivery failed',
  }));

  let warning: string | null = null;
  if (messages.length === 0) {
    warning = emptyWarning || null;
  } else if (failed.length > 0 && sentCount === 0) {
    warning = `WhatsApp delivery FAILED for ${failed.length} parent(s): ${errors[0].error}`;
  } else if (failed.length > 0) {
    warning = `${sentCount} sent, ${failed.length} FAILED (${errors[0].error})`;
  } else if (simulatorCount > 0 && sentCount === 0) {
    warning = 'SIMULATOR MODE: Messages were saved only inside the EduPulse portal (not sent to real WhatsApp). Go to School & API Setup and save Meta or Twilio credentials.';
  }

  return {
    attempted: messages.length,
    sentCount,
    simulatorCount,
    failedCount: failed.length,
    provider,
    errors,
    warning,
  };
}
