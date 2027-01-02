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
  if (cleaned.startsWith('00')) return `+${cleaned.slice(2)}`;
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

export function formatTwilioError(code?: string | number | null, rawMessage?: string | null): string {
  const c = code !== undefined && code !== null ? String(code).trim() : '';
  const msg = (rawMessage || '').trim();
  const hints: Record<string, string> = {
    '63007': "Invalid Twilio WhatsApp From number. Register your own/school number under Twilio Console → Messaging → Senders → WhatsApp Senders, or click 'Use Sandbox (+14155238886)' for testing.",
    '63015': "Parent WhatsApp number has NOT joined Twilio Sandbox yet. Ask the parent to send your Sandbox 'join <keyword>' message to +1 415 523 8886 on WhatsApp, OR use an approved Twilio Production WhatsApp Sender.",
    '63016': 'Outside 24-hour WhatsApp session window. Add an approved Twilio Content Template SID (HX...) in School & API Setup → WhatsApp & Automation, or ask the parent to reply once on WhatsApp.',
    '63027': '[Template] Twilio Content Template parameter mismatch — verify your template uses {{1}} and is WhatsApp-approved.',
    '63028': '[Template] Twilio Content Template format error — verify variable count ({{1}}) and approved status in Twilio Content Template Builder.',
    '21656': 'Invalid ContentVariables JSON for Twilio Content Template.',
    '20003': 'Invalid Twilio Account SID or Auth Token. Re-check credentials in School & API Setup.',
    '21211': 'Invalid recipient WhatsApp number format. Include country code (e.g. +919876543210).',
    '63003': 'Invalid recipient WhatsApp number format. Include country code (e.g. +919876543210).',
  };
  if (c && hints[c]) {
    return `[Twilio ${c}] ${hints[c]}`;
  }
  if (c) return `[Twilio ${c}] ${msg || 'WhatsApp delivery rejected by Twilio'}`;
  return msg || 'WhatsApp delivery failed via Twilio';
}

export function formatMetaError(code?: string | number | null, rawMessage?: string | null): string {
  const c = code !== undefined && code !== null ? String(code).trim() : '';
  const msg = (rawMessage || '').trim();
  if (c === '131047') {
    return '[Meta 131047] 24-hour WhatsApp window closed for this parent. Set an Approved Template Name in Settings or have parent send a message first.';
  }
  if (c === '190') {
    return '[Meta 190] Meta Access Token expired or invalid. Update permanent token in School & API Setup.';
  }
  if (c) return `[Meta ${c}] ${msg || 'Meta Cloud API rejected message'}`;
  return msg || 'Meta Cloud API delivery failed';
}

export interface DispatchBatchSummary {
  attempted: number;
  sentCount: number;
  simulatorCount: number;
  failedCount: number;
  provider: string;
  errors: string[];
  warning: string | null;
}

export function isRealWhatsAppDispatch(msg: Pick<WhatsAppMessageRow, 'provider' | 'delivery_status'>): boolean {
  return msg.delivery_status !== 'failed' && msg.provider !== 'simulator';
}

export function summarizeDispatches(
  messages: WhatsAppMessageRow[],
  configuredProvider: string,
  emptyWarning?: string
): DispatchBatchSummary {
  const attempted = messages.length;
  const failed = messages.filter((m) => m.delivery_status === 'failed');
  const simulated = messages.filter((m) => m.delivery_status !== 'failed' && m.provider === 'simulator');
  const sent = messages.filter(isRealWhatsAppDispatch);
  const errors = Array.from(new Set(failed.map((m) => m.error_message || 'Delivery failed')));

  let warning: string | null = null;
  if (attempted === 0) {
    warning =
      emptyWarning ||
      'No active student WhatsApp recipients matched this action, so no parent WhatsApp messages were sent.';
  } else if (failed.length > 0) {
    warning = `${failed.length} of ${attempted} WhatsApp message(s) FAILED: ${errors[0]}`;
  } else if (simulated.length > 0 && sent.length === 0) {
    warning =
      'Saved in portal, but WhatsApp is in SIMULATOR MODE (not sent to real parent WhatsApp). Ask School Admin to connect Twilio or Meta in School & API Setup → WhatsApp & Automation.';
  }

  return {
    attempted,
    sentCount: sent.length,
    simulatorCount: simulated.length,
    failedCount: failed.length,
    provider: messages[0]?.provider || configuredProvider,
    errors,
    warning,
  };
}

export interface SendWhatsAppParams {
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

export async function getWhatsAppConfig() {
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
    twilio_content_sid: string | null;
  }>(
    `SELECT whatsapp_provider, whatsapp_verify_token, whatsapp_phone_number_id, whatsapp_access_token,
            whatsapp_template_name, whatsapp_template_lang,
            twilio_account_sid, twilio_auth_token, twilio_whatsapp_number, twilio_content_sid
     FROM school_settings WHERE id = 1`
  );

  const provider = (config.whatsapp.provider || row?.whatsapp_provider || 'simulator').trim();
  return {
    provider,
    verifyToken: (config.whatsapp.verifyToken || row?.whatsapp_verify_token || 'edupulse-verify-2026').trim(),
    phoneNumberId: (config.whatsapp.phoneNumberId || row?.whatsapp_phone_number_id || '').trim(),
    accessToken: (config.whatsapp.accessToken || row?.whatsapp_access_token || '').trim(),
    templateName: (row?.whatsapp_template_name || '').trim(),
    templateLang: (row?.whatsapp_template_lang || 'en').trim(),
    twilioSid: (config.whatsapp.twilioSid || row?.twilio_account_sid || '').trim(),
    twilioAuthToken: (config.whatsapp.twilioAuthToken || row?.twilio_auth_token || '').trim(),
    twilioNumber: (config.whatsapp.twilioNumber || row?.twilio_whatsapp_number || '').trim(),
    twilioContentSid: (config.whatsapp.twilioContentSid || row?.twilio_content_sid || '').trim(),
  };
}

export async function sendWhatsAppMessage(params: SendWhatsAppParams): Promise<WhatsAppMessageRow> {
  const phone = normalizePhone(params.phone);
  const waConfig = await getWhatsAppConfig();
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

  if (!phone) {
    deliveryStatus = 'failed';
    errorMessage = 'Invalid or missing parent WhatsApp phone number.';
  } else if (activeProvider === 'meta') {
    if (!waConfig.phoneNumberId || !waConfig.accessToken) {
      deliveryStatus = 'failed';
      errorMessage = 'Meta WhatsApp mode is selected, but Phone Number ID or Access Token is missing in Settings → WhatsApp & Automation.';
    } else {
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
          errorMessage = formatMetaError(data?.error?.code, data?.error?.message || `Meta API HTTP ${response.status}`);
        } else {
          deliveryStatus = 'sent';
          providerMessageId = data?.messages?.[0]?.id || null;
        }
      } catch (err: any) {
        deliveryStatus = 'failed';
        errorMessage = err?.message || 'Network error calling Meta Cloud API';
      }
    }
  } else if (activeProvider === 'twilio') {
    if (!waConfig.twilioSid || !waConfig.twilioAuthToken || !waConfig.twilioNumber) {
      deliveryStatus = 'failed';
      errorMessage = 'Twilio mode is selected, but Account SID, Auth Token, or WhatsApp Sender Number is missing in Settings → WhatsApp & Automation.';
    } else {
      try {
        const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${waConfig.twilioSid}/Messages.json`;
        const bodyParams = new URLSearchParams();
        const fromNormalized = normalizePhone(waConfig.twilioNumber);
        const fromNumber = `whatsapp:${fromNormalized}`;
        const fullBody = absoluteMediaUrl ? `${params.body}\n\nAttachment: ${absoluteMediaUrl}` : params.body;
        const isProactiveBroadcast = !params.isInSessionReply && !['admission_bot', 'manual_reply'].includes(params.category);
        const useContentTemplate = Boolean(waConfig.twilioContentSid && isProactiveBroadcast);

        bodyParams.set('From', fromNumber);
        bodyParams.set('To', `whatsapp:${phone}`);

        if (useContentTemplate) {
          // Twilio requires omitting Body/MediaUrl when ContentSid is provided.
          const compactBody = fullBody
            .replace(/[\r\n\t]+/g, ' | ')
            .replace(/ {2,}/g, ' ')
            .trim()
            .slice(0, 1000);
          bodyParams.set('ContentSid', waConfig.twilioContentSid);
          bodyParams.set('ContentVariables', JSON.stringify({ '1': compactBody }));
        } else {
          const safeBody = fullBody.length > 1580 ? `${fullBody.slice(0, 1575)}...` : fullBody;
          bodyParams.set('Body', safeBody);
          if (absoluteMediaUrl && absoluteMediaUrl.startsWith('https://')) {
            bodyParams.set('MediaUrl', absoluteMediaUrl);
          }
        }

        if (baseUrl.startsWith('https://')) {
          bodyParams.set('StatusCallback', `${baseUrl}/api/webhooks/whatsapp`);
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
          errorMessage = formatTwilioError(data?.code, data?.message || `Twilio HTTP ${response.status}`);
        } else {
          deliveryStatus = 'sent';
          providerMessageId = data?.sid || null;
        }
      } catch (err: any) {
        deliveryStatus = 'failed';
        errorMessage = err?.message || 'Network error calling Twilio API';
      }
    }
  } else {
    activeProvider = 'simulator';
    deliveryStatus = 'delivered';
    providerMessageId = `sim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  const inserted = await db.queryOne<WhatsAppMessageRow>(
    `INSERT INTO whatsapp_messages (
      phone, contact_name, direction, category, body, media_url, media_name,
      provider, provider_message_id, delivery_status, error_message, student_id
    ) VALUES ($1, $2, 'outbound', $3, $4, $5, $6, $7, $8, $9, $10, $11)
    RETURNING *`,
    [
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
