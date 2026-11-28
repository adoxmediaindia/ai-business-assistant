import crypto from 'crypto';

export interface WhatsAppSendResult {
  success: boolean;
  messageId: string;
  isSimulated: boolean;
  provider: 'meta' | 'simulator';
  error?: string;
}

export interface IWhatsAppProvider {
  name: string;
  isLiveConfigured(): boolean;
  verifyWebhookSignature(rawBody: string, signatureHeader?: string): boolean;
  verifySubscriptionToken(mode?: string, token?: string): boolean;
  sendTextMessage(toPhone: string, text: string, tenantId: string): Promise<WhatsAppSendResult>;
  sendTemplateMessage(
    toPhone: string,
    templateName: string,
    languageCode: string,
    components: any[],
    tenantId: string,
  ): Promise<WhatsAppSendResult>;
}

export class MetaWhatsAppProvider implements IWhatsAppProvider {
  public readonly name = 'meta';

  public isLiveConfigured(): boolean {
    return Boolean(
      process.env.META_WA_PHONE_NUMBER_ID &&
        process.env.META_WA_ACCESS_TOKEN &&
        process.env.META_WA_WEBHOOK_SECRET,
    );
  }

  public verifySubscriptionToken(mode?: string, token?: string): boolean {
    const expectedToken = process.env.META_WA_WEBHOOK_VERIFY_TOKEN;
    return mode === 'subscribe' && Boolean(expectedToken) && token === expectedToken;
  }

  public verifyWebhookSignature(rawBody: string, signatureHeader?: string): boolean {
    const secret = process.env.META_WA_WEBHOOK_SECRET;
    if (!secret || !signatureHeader) return false;

    // Meta sends signature as "sha256=<hex>"
    const parts = signatureHeader.split('=');
    if (parts.length !== 2 || parts[0] !== 'sha256' || !parts[1]) return false;

    const expectedHash = parts[1];
    const computedHash = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    try {
      return crypto.timingSafeEqual(Buffer.from(expectedHash, 'hex'), Buffer.from(computedHash, 'hex'));
    } catch {
      return false;
    }
  }

  public async sendTextMessage(toPhone: string, text: string, _tenantId: string): Promise<WhatsAppSendResult> {
    if (!this.isLiveConfigured()) {
      return {
        success: false,
        messageId: '',
        isSimulated: true,
        provider: 'meta',
        error: 'Meta WhatsApp Cloud API credentials not configured in environment',
      };
    }

    try {
      const phoneId = process.env.META_WA_PHONE_NUMBER_ID;
      const token = process.env.META_WA_ACCESS_TOKEN;
      const cleanPhone = toPhone.replace(/[^0-9]/g, '');

      const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'text',
          text: { preview_url: false, body: text },
        }),
      });

      const json = await response.json() as any;
      if (!response.ok) {
        return {
          success: false,
          messageId: '',
          isSimulated: false,
          provider: 'meta',
          error: json?.error?.message || 'Meta API error',
        };
      }

      const msgId = json?.messages?.[0]?.id || `wa-${Date.now()}`;
      return {
        success: true,
        messageId: msgId,
        isSimulated: false,
        provider: 'meta',
      };
    } catch (err: any) {
      return {
        success: false,
        messageId: '',
        isSimulated: false,
        provider: 'meta',
        error: err.message || 'Network error calling Meta Cloud API',
      };
    }
  }

  public async sendTemplateMessage(
    toPhone: string,
    templateName: string,
    languageCode: string,
    components: any[],
    _tenantId: string,
  ): Promise<WhatsAppSendResult> {
    if (!this.isLiveConfigured()) {
      return {
        success: false,
        messageId: '',
        isSimulated: true,
        provider: 'meta',
        error: 'Meta WhatsApp Cloud API credentials not configured in environment',
      };
    }

    try {
      const phoneId = process.env.META_WA_PHONE_NUMBER_ID;
      const token = process.env.META_WA_ACCESS_TOKEN;
      const cleanPhone = toPhone.replace(/[^0-9]/g, '');

      const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: cleanPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: languageCode || 'hi' },
            components,
          },
        }),
      });

      const json = await response.json() as any;
      if (!response.ok) {
        return {
          success: false,
          messageId: '',
          isSimulated: false,
          provider: 'meta',
          error: json?.error?.message || 'Meta template dispatch failed',
        };
      }

      return {
        success: true,
        messageId: json?.messages?.[0]?.id || `wa-${Date.now()}`,
        isSimulated: false,
        provider: 'meta',
      };
    } catch (err: any) {
      return {
        success: false,
        messageId: '',
        isSimulated: false,
        provider: 'meta',
        error: err.message,
      };
    }
  }
}

export class SimulatedWhatsAppProvider implements IWhatsAppProvider {
  public readonly name = 'simulator';

  public isLiveConfigured(): boolean {
    return true;
  }

  public verifySubscriptionToken(): boolean {
    return true;
  }

  public verifyWebhookSignature(): boolean {
    return true;
  }

  public async sendTextMessage(_toPhone: string, _text: string, tenantId: string): Promise<WhatsAppSendResult> {
    const messageId = `sim-msg-${tenantId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    return {
      success: true,
      messageId,
      isSimulated: true,
      provider: 'simulator',
    };
  }

  public async sendTemplateMessage(
    _toPhone: string,
    templateName: string,
    _languageCode: string,
    _components: any[],
    tenantId: string,
  ): Promise<WhatsAppSendResult> {
    const messageId = `sim-tpl-${tenantId}-${templateName}-${Date.now()}`;
    return {
      success: true,
      messageId,
      isSimulated: true,
      provider: 'simulator',
    };
  }
}

export function getWhatsAppProvider(): IWhatsAppProvider {
  const meta = new MetaWhatsAppProvider();
  if (meta.isLiveConfigured() && process.env.WHATSAPP_LIVE_ENABLED === 'true') {
    return meta;
  }
  return new SimulatedWhatsAppProvider();
}
