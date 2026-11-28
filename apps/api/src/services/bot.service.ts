import { fmcgStore } from './fmcg-store.service.js';
import { FMCGItem } from '@ai-assistant/shared';

export interface BotProcessResult {
  reply: string;
  actionTaken?: string;
  orderId?: string;
  jobId?: string;
  optedOut?: boolean;
  handoff?: boolean;
}

export interface ExtractedOrderItem {
  item: FMCGItem;
  quantity: number | null; // null if customer did not state explicit quantity
  unit: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class FMCGBotService {
  /**
   * Main entry point to process an incoming customer message.
   */
  public static async processMessage(
    tenantId: string,
    customerId: string,
    conversationId: string,
    messageText: string,
  ): Promise<BotProcessResult> {
    const text = messageText.trim();
    const lower = text.toLowerCase();
    const customer = fmcgStore.getCustomerById(tenantId, customerId);
    const settings = fmcgStore.getSettings(tenantId);
    const items = fmcgStore.listItems(tenantId);

    // 1. Check Opt-Out Triggers
    if (this.isOptOutMessage(lower)) {
      fmcgStore.optOutCustomer(tenantId, customerId);
      const reply =
        'Aapka opt-out request confirm ho gaya hai. Aapko aage se koi automatic message ya call nahi aayega. Agar dobara service chahiye to "START" likh kar bhejein.';
      fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
      return { reply, actionTaken: 'CUSTOMER_OPT_OUT', optedOut: true };
    }

    // If already opted out, do not process
    if (customer?.optedOut) {
      const reply =
        'Aapne pehle unsubscribe kiya hua hai. Messages dobara shuru karne ke liye "START" likhein.';
      return { reply, optedOut: true };
    }

    // 2. Check Human Handoff / Manager Request
    if (this.isHandoffMessage(lower)) {
      fmcgStore.setConversationStatus(tenantId, conversationId, 'human');
      const reply =
        'Ji bilkul, main owner aur dispatch manager ko notify kar raha hoon. Wo agle 10-15 minute mein aapse direct connect karenge.';
      fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
      return { reply, actionTaken: 'HUMAN_HANDOFF', handoff: true };
    }

    // 3. Check Payment Promise ("1 ghante baad", "5 minute baad", "kal shaam", etc.)
    const promise = this.parsePaymentPromise(lower, settings.timeScale, settings.demoSpeedEnabled);
    if (promise) {
      // Find latest unpaid receivable or outstanding amount
      const receivables = fmcgStore.listReceivables(tenantId);
      const custRec = receivables.find((r) => r.customerId === customerId && r.status !== 'paid');

      if (custRec) {
        custRec.promiseAt = promise.promiseAtIso;
        custRec.status = 'promised';
        custRec.updatedAt = new Date().toISOString();
      }

      // Schedule follow-up reminder job
      const job = fmcgStore.scheduleJob(
        tenantId,
        customerId,
        'send_whatsapp_reminder',
        promise.scheduledRunAtIso,
        {
          promiseText: text,
          promiseAt: promise.promiseAtIso,
          receivableId: custRec?.id,
          amount: customer?.outstandingAmount || custRec?.remainingAmount || 0,
        },
      );

      const speedNote = settings.demoSpeedEnabled
        ? ` (Demo Speed ON: ${promise.description} ka reminder ~${promise.realDelayMinutes} minute mein trigger hoga)`
        : '';
      const reply = `Ji dhanyawad! Humne note kar liya hai ki aap ${promise.description} payment karenge. Payment time par aapko UPI payment link aur QR code bhej diya jayega.${speedNote}`;
      fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
      return { reply, actionTaken: 'SCHEDULE_PAYMENT_PROMISE', jobId: job.id };
    }

    // 4. Check Payment Confirmation Choice ("Udhaar par", "Credit", "Cash")
    if (lower.includes('udhaar') || lower.includes('credit') || lower.includes('cash')) {
      const isCredit = lower.includes('udhaar') || lower.includes('credit');
      const orders = fmcgStore.listOrders(tenantId);
      const pendingDraft = orders.find(
        (o) => o.customerId === customerId && o.status === 'pending_owner_approval',
      );

      if (pendingDraft) {
        pendingDraft.paymentType = isCredit ? 'credit' : 'cash';
        pendingDraft.updatedAt = new Date().toISOString();

        const paymentLabel = isCredit ? 'Udhaar (Credit 7 din)' : 'Cash on Delivery (COD)';
        const reply = `Aapka order (${pendingDraft.orderNumber}) ₹${pendingDraft.totalAmount.toLocaleString('en-IN')} ${paymentLabel} par owner ke approval ke liye bhej diya gaya hai. Owner ke "Haan" bolte hi stock reserve ho jayega aur final GST invoice mil jayega.\n\nPayment kab tak kar denge? (e.g. "1 ghante baad" ya "kal shaam")`;
        fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
        return { reply, actionTaken: 'ORDER_APPROVAL_REQUESTED', orderId: pendingDraft.id };
      }
    }

    // 5. Rate / Price / Stock Enquiries (Evaluated strictly BEFORE any Order Drafting!)
    // A rate/price/stock question must ONLY answer using the active workspace's database data. It must NEVER create an order draft.
    const isRateOrStock = this.isRateOrStockInquiry(lower);
    const hasOrderDirective = this.hasExplicitOrderDirective(lower);

    if (isRateOrStock && !hasOrderDirective) {
      const matched = this.findMatchingItem(lower, items);

      if (matched) {
        const reply = `${matched.name}:\n• Wholesale Rate: ₹${matched.rate.toLocaleString('en-IN')} per ${matched.unit} (excl. GST ${matched.gstPct}%)\n• MRP: ₹${matched.mrp}\n• Current Stock: ${matched.stockQty} ${matched.unit} available hai.\n\nAapko kitne ${matched.unit} chahiye? (e.g. "${matched.name.split(' ')[0]} 10 ${matched.unit} order karna hai")`;
        fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
        return { reply, actionTaken: 'RATE_STOCK_ANSWER' };
      }

      // Check general catalog or rate list request
      if (
        lower.includes('rate list') ||
        lower.includes('price list') ||
        lower.includes('catalog') ||
        lower.includes('catalogue') ||
        lower.includes('list bhejo')
      ) {
        const topItems = items.slice(0, 5);
        const listLines = topItems.map(
          (it) => `• ${it.name}: ₹${it.rate.toLocaleString('en-IN')}/${it.unit} (Stock: ${it.stockQty} ${it.unit})`,
        );
        const reply = `Hamare paas wholesale catalogue mein ${items.length} items listed hain:\n\n${listLines.join('\n')}\n\n...aur bhi products available hain. Kisi bhi product ka rate, discount ya stock poochhein!`;
        fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
        return { reply, actionTaken: 'RATE_STOCK_ANSWER' };
      }

      const reply =
        'Maafi chahenge, yeh product hamare inventory mein nahi mila. Please kisi standard FMCG item ka naam batayein (e.g. "Parle-G ka rate" ya "Surf Excel ka stock").';
      fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
      return { reply, actionTaken: 'RATE_STOCK_ANSWER' };
    }

    // 6. Natural Language Order Requests (Explicit Order Intent with Strict Validation)
    if (this.isOrderIntent(lower)) {
      const extracted = this.extractOrderItems(text, tenantId);

      // 6a. Order intent present, but no product matched from inventory
      if (extracted.length === 0) {
        const reply =
          'Aap kaunsa product order karna chahte hain? Please product ka naam aur quantity batayein (e.g. "Parle-G 10 carton order karna hai").';
        fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
        return { reply, actionTaken: 'PRODUCT_CLARIFICATION' };
      }

      // 6b. Missing or ambiguous quantity (Never invent or default quantity!)
      const missingQty = extracted.find((e) => e.quantity === null || e.quantity <= 0);
      if (missingQty) {
        const reply = `${missingQty.item.name} ke kitne ${missingQty.item.unit} order karne hain? Available stock: ${missingQty.item.stockQty} ${missingQty.item.unit} hai. (e.g. "${missingQty.item.name.split(' ')[0]} 10 ${missingQty.item.unit} order karna hai")`;
        fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
        return { reply, actionTaken: 'QUANTITY_CLARIFICATION' };
      }

      // 6c. Stock validation: check if requested quantity exceeds available stock
      const stockExceeded = extracted.find((e) => (e.quantity as number) > e.item.stockQty);
      if (stockExceeded) {
        const reply = `Maafi chahenge, ${stockExceeded.item.name} ka available stock sirf ${stockExceeded.item.stockQty} ${stockExceeded.item.unit} hai (aapne ${stockExceeded.quantity} ${stockExceeded.item.unit} request kiye). Kya aap ${stockExceeded.item.stockQty} ${stockExceeded.item.unit} ya kam order karna chahenge?`;
        fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
        return { reply, actionTaken: 'INSUFFICIENT_STOCK' };
      }

      // 6d. Valid explicit quantities and sufficient stock: create order draft pending owner approval
      try {
        const orderRequests = extracted.map((e) => ({
          itemId: e.item.id,
          quantity: e.quantity as number,
        }));

        const draft = fmcgStore.createOrderDraft(tenantId, customerId, orderRequests, 'credit');
        const summaryLines = draft.items.map(
          (oi, i) =>
            `${i + 1}. ${oi.itemName}: ${oi.quantity} ${oi.unit} @ ₹${oi.rateSnapshot} = ₹${oi.lineTotal.toLocaleString('en-IN')}`,
        );

        let creditWarning = '';
        if (draft.creditLimitExceeded) {
          creditWarning = `\n⚠️ Note: Aapka total credit limit (₹${customer?.creditLimit.toLocaleString('en-IN')}) exceed ho raha hai. Owner special review karega.`;
        }

        const reply = `Aapka order request prepare ho gaya hai:\n\n${summaryLines.join('\n')}\n\nSubtotal: ₹${draft.subtotal.toLocaleString('en-IN')}\nGST: ₹${draft.taxAmount.toLocaleString('en-IN')}\nTotal: ₹${draft.totalAmount.toLocaleString('en-IN')}${creditWarning}\n\nOrder confirm karein? Ye order Cash par karna hai ya Udhaar par?`;
        fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'order_summary', true);
        return { reply, actionTaken: 'ORDER_DRAFT_CREATED', orderId: draft.id };
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : 'Order request processing error';
        const reply = `Order note karne mein dikkat aayi: ${errorMsg}. Please quantity dobara batayein.`;
        fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
        return { reply, actionTaken: 'ORDER_DRAFT_FAILED' };
      }
    }

    // 7. Check Knowledge Base FAQs
    const kbEntries = fmcgStore.listKBEntries(tenantId);
    const matchedFaq = kbEntries.find(
      (k) =>
        lower.includes(k.question.toLowerCase()) ||
        k.tags.some((t) => lower.includes(t.toLowerCase())) ||
        k.question.toLowerCase().split(' ').filter((w) => w.length > 3).some((w) => lower.includes(w)),
    );

    if (matchedFaq) {
      const reply = matchedFaq.answer;
      fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
      return { reply, actionTaken: 'FAQ_ANSWER' };
    }

    // 8. Default Friendly Greeting / Fallback
    const isGreeting =
      lower.includes('namaste') ||
      lower.includes('hello') ||
      lower.includes('hi') ||
      lower.includes('radhe radhe') ||
      lower.includes('pranam') ||
      lower.length < 5;

    if (isGreeting) {
      const reply = `Namaste ${customer?.name || 'Retailer'} ji! ${settings.businessName} mein aapka swagat hai.\n\nMain aapki kya madad kar sakta hoon?\n1. Kisi item ka live rate aur stock poochhein (e.g. "Parle-G ka rate?")\n2. Order dein (e.g. "Parle-G 10 carton aur Surf Excel 5 box chahiye")\n3. Delivery timings, GST ya udhaar terms poochhein`;
      fmcgStore.addMessage(tenantId, conversationId, 'outbound', reply, 'text', true);
      return { reply, actionTaken: 'GREETING' };
    }

    // Fallback: don't hallucinate; refer to owner
    const fallbackReply =
      'Main aapka sawal poori tarah samajh nahi paya. Galat jankari na mile, isliye maine ye note owner ko bhej diya hai. Aap chahein to seedha product ka naam likhkar rate ya order pooch sakte hain.';
    fmcgStore.addMessage(tenantId, conversationId, 'outbound', fallbackReply, 'text', true);
    return { reply: fallbackReply, actionTaken: 'FALLBACK_CLARIFICATION' };
  }

  // --- Helper Parsers & Intent Classifiers ---

  private static isOptOutMessage(text: string): boolean {
    const triggers = ['stop', 'mat bhejo', 'mat call karo', 'unsubscribe', 'band karo', 'hata do'];
    return triggers.some((t) => text.includes(t));
  }

  private static isHandoffMessage(text: string): boolean {
    const triggers = [
      'owner se baat',
      'manager se baat',
      'insaan se baat',
      'call back karo',
      'shikayat',
      'talk to owner',
      'talk to human',
      'gussa',
    ];
    return triggers.some((t) => text.includes(t));
  }

  /**
   * Identifies whether the customer is inquiring about product rates, prices, or stock levels.
   */
  public static isRateOrStockInquiry(lower: string): boolean {
    const inquiryWords = [
      'rate',
      'price',
      'pricing',
      'bhav',
      'bhaav',
      'daam',
      'dam',
      'keemat',
      'kimat',
      'cost',
      'mrp',
      'wholesale rate',
      'stock',
      'stocks',
      'available',
      'availability',
      'maal hai',
      'kitna bacha',
      'bacha hai',
      'catalog',
      'catalogue',
      'rate list',
      'price list',
      'kya rate',
      'rate kya',
      'kya bhav',
      'bhav kya',
      'kitne ka',
      'kitne mein',
      'stock kitna',
      'kitna stock',
      'hai kya',
    ];

    return inquiryWords.some((w) => lower.includes(w));
  }

  /**
   * Checks for explicit ordering action directives.
   */
  public static hasExplicitOrderDirective(lower: string): boolean {
    // If it's explicitly asking for rate/price/stock, e.g. "order ka rate kya hai" or "wholesale rate"
    if (
      (lower.includes('rate') || lower.includes('bhav') || lower.includes('price') || lower.includes('stock')) &&
      (lower.includes('kya') || lower.includes('kitna') || lower.includes('?') || lower.includes('batao') || lower.includes('bataiye')) &&
      !lower.includes('bhej') && !lower.includes('pack') && !lower.includes('dispatch')
    ) {
      return false;
    }

    const directives = [
      'order karna',
      'order lagao',
      'order book',
      'order dena',
      'order le lo',
      'bhejo',
      'bhej do',
      'bhej dena',
      'pack karo',
      'pack kar do',
      'book karo',
      'book kar do',
      'rawana karo',
      'dispatch karo',
      'mangwana hai',
      'mangwa do',
      'kharidna hai',
      'khareedna hai',
    ];
    return directives.some((d) => lower.includes(d));
  }

  /**
   * Checks if message exhibits order intent.
   */
  public static isOrderIntent(lower: string): boolean {
    if (this.hasExplicitOrderDirective(lower)) {
      return true;
    }

    if (/\border\b/i.test(lower)) {
      return true;
    }

    if (lower.includes('chahiye')) {
      const isRateWant =
        lower.includes('rate') ||
        lower.includes('price') ||
        lower.includes('bhav') ||
        lower.includes('stock') ||
        lower.includes('list') ||
        lower.includes('catalog');
      if (!isRateWant) {
        return true;
      }
    }

    return false;
  }

  /**
   * Sanitizes product specification numbers (weights like "250g", pack counts like "(Case of 48)")
   * so they are never mistakenly parsed as order quantities.
   */
  public static sanitizeProductSpecs(text: string): string {
    return text
      // Strip weights/volumes e.g. "250g", "250 gm", "1kg", "500ml", "1.5L", "10kg"
      .replace(/\b\d+(?:\.\d+)?\s*(?:g|gm|gms|gram|grams|kg|kgs|kilo|ml|l|ltr|litre|litres|liter|liters)\b/gi, ' ')
      // Strip pack/case counts e.g. "(Case of 48)", "Case of 48", "(Pack of 24)", "Box of 12"
      .replace(/\(?\b(?:case|pack|box|pkt|ctn|bag)\s+of\s+\d+\b\)?/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Deterministic brand/product keyword mapping for FMCG catalog matching.
   */
  public static getProductAliases(item: FMCGItem): string[] {
    const brand = item.brand.toLowerCase();
    const name = item.name.toLowerCase();
    const aliases: string[] = [];

    if (name.includes('parle') || brand.includes('parle')) {
      aliases.push('parle-g', 'parle g', 'parleg', 'parle');
    }
    if (name.includes('surf')) {
      aliases.push('surf excel', 'surf');
    }
    if (name.includes('tata salt')) {
      aliases.push('tata salt', 'tata namak', 'salt');
    }
    if (name.includes('atta') || name.includes('aashirvaad')) {
      aliases.push('aashirvaad', 'chakki atta', 'atta', 'aata');
    }
    if (name.includes('maggi')) {
      aliases.push('maggi', 'noodles');
    }
    if (name.includes('dettol')) {
      aliases.push('dettol');
    }
    if (name.includes('fortune')) {
      aliases.push('fortune sunflower oil', 'sunflower oil', 'fortune oil', 'fortune');
    }
    if (name.includes('colgate')) {
      aliases.push('colgate', 'toothpaste');
    }
    if (name.includes('good day')) {
      aliases.push('good day', 'goodday');
    }
    if (name.includes('lifebuoy')) {
      aliases.push('lifebuoy');
    }
    if (name.includes('red label')) {
      aliases.push('red label', 'chai', 'tea');
    }
    if (name.includes('amul')) {
      aliases.push('amul butter', 'amul');
    }
    if (name.includes('vim')) {
      aliases.push('vim bar', 'vim');
    }
    if (name.includes('haldiram')) {
      aliases.push('haldiram', 'bhujia');
    }
    if (name.includes('tata tea')) {
      aliases.push('tata tea');
    }
    if (name.includes('kissan')) {
      aliases.push('kissan', 'ketchup');
    }
    if (name.includes('clinic')) {
      aliases.push('clinic plus', 'shampoo');
    }
    if (name.includes('dairy milk') || name.includes('cadbury')) {
      aliases.push('dairy milk', 'cadbury');
    }
    if (name.includes('ariel')) {
      aliases.push('ariel');
    }
    if (name.includes('dabur')) {
      aliases.push('dabur honey', 'dabur');
    }
    if (name.includes('kurkure')) {
      aliases.push('kurkure');
    }
    if (name.includes('coca-cola') || name.includes('coke')) {
      aliases.push('coca-cola', 'coke', 'coca cola');
    }
    if (name.includes('tide')) {
      aliases.push('tide');
    }

    return aliases;
  }

  /**
   * Scored product matching against FMCG inventory items.
   */
  public static findMatchingItem(text: string, items: FMCGItem[]): FMCGItem | null {
    const cleanText = text.toLowerCase();
    let bestItem: FMCGItem | null = null;
    let highestScore = 0;

    for (const item of items) {
      let score = 0;
      const itemName = item.name.toLowerCase();
      const brand = item.brand.toLowerCase();
      const sku = item.sku.toLowerCase();

      // Cleaned base name without specs e.g. "parle-g biscuit"
      const baseName = itemName
        .replace(/\b\d+(?:\.\d+)?\s*(?:g|gm|kg|ml|l|ltr)\b/gi, '')
        .replace(/\([^)]*\)/gi, '')
        .trim();

      if (cleanText.includes(itemName)) {
        score += 100;
      } else if (baseName.length > 3 && cleanText.includes(baseName)) {
        score += 80;
      }

      if (cleanText.includes(sku)) {
        score += 90;
      }

      const aliases = this.getProductAliases(item);
      for (const alias of aliases) {
        if (cleanText.includes(alias)) {
          score += 40 + alias.length;
        }
      }

      if (brand.length > 2 && cleanText.includes(brand)) {
        score += 20;
      }

      if (score > highestScore && score >= 30) {
        highestScore = score;
        bestItem = item;
      }
    }

    return bestItem;
  }

  /**
   * Extracts products and explicit quantities from customer message.
   * Isolates product weights and pack counts from order counts.
   */
  public static extractOrderItems(text: string, tenantId: string): ExtractedOrderItem[] {
    const items = fmcgStore.listItems(tenantId);
    const sanitized = this.sanitizeProductSpecs(text);
    const results: ExtractedOrderItem[] = [];

    // Split by conjunctions or separators (aur, and, +, comma, newline)
    const rawSegments = sanitized
      .split(/\s*(?:aur|and|,|\+|\n|;)\s*/i)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const segments = rawSegments.length > 0 ? rawSegments : [sanitized];

    for (const seg of segments) {
      const matched = this.findMatchingItem(seg, items);
      if (!matched) continue;

      if (results.some((r) => r.item.id === matched.id)) continue;

      // Extract explicit quantity associated with this product
      let qty: number | null = null;

      const aliases = this.getProductAliases(matched);
      const aliasPattern = aliases.map(escapeRegExp).join('|');

      const patBefore = new RegExp(
        `\\b([0-9]+)\\s*(?:carton|cartons|peti|case|cases|box|boxes|pack|packs|pkt|bag|bags|piece|pieces|unit|units|nag)?\\s*(?:of\\s+)?(?:${aliasPattern})\\b`,
        'i',
      );
      const patAfter = new RegExp(
        `(?:${aliasPattern})[^0-9]*?\\b([0-9]+)\\s*(?:carton|cartons|peti|case|cases|box|boxes|pack|packs|pkt|bag|bags|piece|pieces|unit|units|nag)?\\b`,
        'i',
      );

      const mBefore = seg.match(patBefore);
      const mAfter = seg.match(patAfter);

      if (mBefore && mBefore[1]) {
        qty = parseInt(mBefore[1], 10);
      } else if (mAfter && mAfter[1]) {
        qty = parseInt(mAfter[1], 10);
      } else {
        // Fallback: any standalone integer in this item's segment
        const numMatch = seg.match(/\b([0-9]+)\b/);
        if (numMatch && numMatch[1]) {
          qty = parseInt(numMatch[1], 10);
        }
      }

      results.push({
        item: matched,
        quantity: qty !== null && qty > 0 ? qty : null,
        unit: matched.unit,
      });
    }

    // If no segments yielded a matched item, check entire sanitized string
    if (results.length === 0) {
      const matched = this.findMatchingItem(sanitized, items);
      if (matched) {
        let qty: number | null = null;
        const aliases = this.getProductAliases(matched);
        const aliasPattern = aliases.map(escapeRegExp).join('|');

        const patBefore = new RegExp(
          `\\b([0-9]+)\\s*(?:carton|cartons|peti|case|cases|box|boxes|pack|packs|pkt|bag|bags|piece|pieces|unit|units|nag)?\\s*(?:of\\s+)?(?:${aliasPattern})\\b`,
          'i',
        );
        const patAfter = new RegExp(
          `(?:${aliasPattern})[^0-9]*?\\b([0-9]+)\\s*(?:carton|cartons|peti|case|cases|box|boxes|pack|packs|pkt|bag|bags|piece|pieces|unit|units|nag)?\\b`,
          'i',
        );

        const mBefore = sanitized.match(patBefore);
        const mAfter = sanitized.match(patAfter);

        if (mBefore && mBefore[1]) {
          qty = parseInt(mBefore[1], 10);
        } else if (mAfter && mAfter[1]) {
          qty = parseInt(mAfter[1], 10);
        } else {
          const numMatch = sanitized.match(/\b([0-9]+)\b/);
          if (numMatch && numMatch[1]) {
            qty = parseInt(numMatch[1], 10);
          }
        }

        results.push({
          item: matched,
          quantity: qty !== null && qty > 0 ? qty : null,
          unit: matched.unit,
        });
      }
    }

    return results;
  }

  /**
   * Backwards compatible helper returning only valid, positive parsed order items.
   */
  public static parseOrderItems(
    text: string,
    tenantId: string,
  ): Array<{ itemId: string; quantity: number }> {
    const lower = text.toLowerCase();
    if (this.isRateOrStockInquiry(lower) && !this.hasExplicitOrderDirective(lower)) {
      return [];
    }
    if (!this.isOrderIntent(lower)) {
      return [];
    }
    const extracted = this.extractOrderItems(text, tenantId);
    return extracted
      .filter((e): e is { item: FMCGItem; quantity: number; unit: string } => e.quantity !== null && e.quantity > 0)
      .map((e) => ({ itemId: e.item.id, quantity: e.quantity }));
  }

  /**
   * Code-based parsing for payment promises in Asia/Kolkata timezone.
   * Handles "5 minute baad", "1 ghante baad", "kal", "kal shaam", "parso".
   */
  public static parsePaymentPromise(
    text: string,
    timeScale = 60,
    demoSpeed = true,
  ): {
    promiseAtIso: string;
    scheduledRunAtIso: string;
    realDelayMinutes: number;
    description: string;
  } | null {
    const now = new Date();
    let virtualDelayMinutes = 0;
    let description = '';

    if (text.includes('5 minute') || text.includes('5 min')) {
      virtualDelayMinutes = 5;
      description = '5 minute baad';
    } else if (
      text.includes('1 ghante') ||
      text.includes('1 ghanta') ||
      text.includes('ek ghante') ||
      text.includes('1 hour')
    ) {
      virtualDelayMinutes = 60;
      description = '1 ghante baad';
    } else if (text.includes('2 ghante') || text.includes('2 hour')) {
      virtualDelayMinutes = 120;
      description = '2 ghante baad';
    } else if (text.includes('kal shaam')) {
      virtualDelayMinutes = 24 * 60;
      description = 'kal shaam';
    } else if (text.includes('kal') || text.includes('tomorrow')) {
      virtualDelayMinutes = 18 * 60;
      description = 'kal subah';
    } else if (text.includes('parso')) {
      virtualDelayMinutes = 48 * 60;
      description = 'parso';
    } else {
      return null;
    }

    const promisedTime = new Date(now.getTime() + virtualDelayMinutes * 60 * 1000);

    let realDelayMinutes = virtualDelayMinutes;
    if (demoSpeed && timeScale > 1) {
      realDelayMinutes = Math.max(0.5, virtualDelayMinutes / timeScale);
    }

    const scheduledRunTime = new Date(now.getTime() + realDelayMinutes * 60 * 1000);

    return {
      promiseAtIso: promisedTime.toISOString(),
      scheduledRunAtIso: scheduledRunTime.toISOString(),
      realDelayMinutes: Math.round(realDelayMinutes * 10) / 10,
      description,
    };
  }
}
