import crypto from 'crypto';

export interface PaymentLinkResult {
  success: boolean;
  paymentLinkId: string;
  paymentUrl: string;
  upiQrData: string;
  isSimulated: boolean;
  provider: string;
  error?: string;
}

export interface IPaymentProvider {
  name: string;
  isLiveConfigured(): boolean;
  verifyWebhookSignature(rawBody: string, signatureHeader?: string): boolean;
  createPaymentLink(
    amount: number,
    description: string,
    customerPhone: string,
    customerName: string,
    referenceId: string,
    tenantId: string,
  ): Promise<PaymentLinkResult>;
}

export class RazorpayPaymentProvider implements IPaymentProvider {
  public readonly name = 'razorpay';

  public isLiveConfigured(): boolean {
    return Boolean(
      process.env.RAZORPAY_LIVE_ENABLED === 'true' &&
        process.env.RAZORPAY_KEY_ID &&
        process.env.RAZORPAY_KEY_SECRET &&
        process.env.RAZORPAY_WEBHOOK_SECRET,
    );
  }

  public verifyWebhookSignature(rawBody: string, signatureHeader?: string): boolean {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signatureHeader) return false;

    const computed = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(signatureHeader, 'hex'), Buffer.from(computed, 'hex'));
    } catch {
      return false;
    }
  }

  public async createPaymentLink(
    amount: number,
    description: string,
    customerPhone: string,
    customerName: string,
    referenceId: string,
    tenantId: string,
  ): Promise<PaymentLinkResult> {
    if (!this.isLiveConfigured()) {
      return {
        success: false,
        paymentLinkId: '',
        paymentUrl: '',
        upiQrData: '',
        isSimulated: true,
        provider: this.name,
        error: 'Razorpay credentials not configured in environment',
      };
    }

    try {
      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

      const response = await fetch('https://api.razorpay.com/v1/payment_links', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${authHeader}`,
        },
        body: JSON.stringify({
          amount: Math.round(amount * 100), // in paise
          currency: 'INR',
          accept_partial: false,
          description,
          customer: {
            name: customerName,
            contact: customerPhone,
          },
          reference_id: referenceId,
          notes: {
            tenantId,
            referenceId,
          },
        }),
      });

      const json = await response.json() as any;
      if (!response.ok) {
        return {
          success: false,
          paymentLinkId: '',
          paymentUrl: '',
          upiQrData: '',
          isSimulated: false,
          provider: this.name,
          error: json?.error?.description || 'Razorpay payment link creation failed',
        };
      }

      return {
        success: true,
        paymentLinkId: json.id,
        paymentUrl: json.short_url,
        upiQrData: `upi://pay?pa=distributor@hdfcbank&pn=Distributor&am=${amount}&cu=INR`,
        isSimulated: false,
        provider: this.name,
      };
    } catch (err: any) {
      return {
        success: false,
        paymentLinkId: '',
        paymentUrl: '',
        upiQrData: '',
        isSimulated: false,
        provider: this.name,
        error: err.message,
      };
    }
  }
}

export class SimulatedPaymentProvider implements IPaymentProvider {
  public readonly name = 'simulator';

  public isLiveConfigured(): boolean {
    return true;
  }

  public verifyWebhookSignature(): boolean {
    return true;
  }

  public async createPaymentLink(
    amount: number,
    description: string,
    _customerPhone: string,
    _customerName: string,
    _referenceId: string,
    tenantId: string,
  ): Promise<PaymentLinkResult> {
    const id = `plink_sim_${tenantId}_${Date.now()}`;
    return {
      success: true,
      paymentLinkId: id,
      paymentUrl: `https://pay.demo.ai-assistant.local/${id}`,
      upiQrData: `upi://pay?pa=distributor@hdfcbank&pn=FMCGDistributor&am=${amount}&cu=INR&tn=${encodeURIComponent(description)}`,
      isSimulated: true,
      provider: 'simulator',
    };
  }
}

export function getPaymentProvider(): IPaymentProvider {
  const razorpay = new RazorpayPaymentProvider();
  if (razorpay.isLiveConfigured()) {
    return razorpay;
  }
  return new SimulatedPaymentProvider();
}
