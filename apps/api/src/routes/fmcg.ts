import { Router, Request, Response } from 'express';
import { requireAuth, requireTenant, requireRole } from '../middleware/auth.js';

export const fmcgRouter = Router();

// In-memory demo products partitioned by tenantId
const demoCatalog: Record<
  string,
  Array<{ sku: string; name: string; category: string; price: number }>
> = {
  'tenant-metro-001': [
    {
      sku: 'BEV-COCA-330ML',
      name: 'Coca Cola 330ml Can (Case of 24)',
      category: 'Beverages',
      price: 14.5,
    },
    {
      sku: 'SNK-LAYS-CL50G',
      name: 'Lays Classic Potato Chips 50g (Case of 48)',
      category: 'Snacks',
      price: 22.0,
    },
    {
      sku: 'DAI-NEST-MILK1L',
      name: 'Nestle UHT Full Cream Milk 1L (Case of 12)',
      category: 'Dairy',
      price: 18.2,
    },
  ],
  'tenant-apex-002': [
    {
      sku: 'CL-TIDE-PWD-2KG',
      name: 'Tide Laundry Detergent Powder 2kg (Case of 6)',
      category: 'Cleaning',
      price: 29.0,
    },
    {
      sku: 'PC-DOVE-SOAP100',
      name: 'Dove Beauty Bar Soap 100g (Pack of 72)',
      category: 'Personal Care',
      price: 45.0,
    },
  ],
};

// GET /api/v1/fmcg/status (Public or authenticated)
fmcgRouter.get('/status', (req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      niche: 'FMCG Distributor',
      capabilities: [
        'Automated Order Intake (WhatsApp/Web)',
        'Inventory & Stock Out Alerts',
        'Retailer Credit Limit Enforcement',
        'Sales Representative Beat Routing',
        'AI Assisted Re-ordering',
      ],
      authenticated: Boolean(req.auth),
      tenantContextActive: Boolean(req.tenantContext),
      activeTenantId: req.tenantContext?.tenantId || null,
      userRole: req.tenantContext?.role || null,
    },
    meta: { timestamp: new Date().toISOString() },
  });
});

// GET /api/v1/fmcg/catalog (Protected by verified tenant context)
// Guarantees Tenant A cannot see Tenant B's catalog items!
fmcgRouter.get('/catalog', requireAuth, requireTenant, (req: Request, res: Response) => {
  const tenantId = req.tenantContext!.tenantId;
  const items = demoCatalog[tenantId] || [];

  res.json({
    success: true,
    data: {
      tenantId,
      items,
      count: items.length,
    },
    meta: { timestamp: new Date().toISOString() },
  });
});

// POST /api/v1/fmcg/orders (Protected: Staff and Owners can create orders for their tenant)
fmcgRouter.post('/orders', requireAuth, requireTenant, (req: Request, res: Response) => {
  const tenantId = req.tenantContext!.tenantId;
  const { retailerId, items, notes } = req.body;

  const orderNumber = `ORD-${Date.now().toString().slice(-6)}`;
  res.status(201).json({
    success: true,
    data: {
      orderNumber,
      tenantId, // Proven tenant ownership
      retailerId: retailerId || 'ret-demo-001',
      items: items || [],
      notes,
      status: 'CONFIRMED',
      createdBy: req.auth!.user.id,
      creatorRole: req.tenantContext!.role,
    },
    meta: { timestamp: new Date().toISOString() },
  });
});

// PATCH /api/v1/fmcg/catalog/pricing (Protected: Owner ONLY operation)
// Proves staff attempting owner-only operation is rejected!
fmcgRouter.patch(
  '/catalog/pricing',
  requireAuth,
  requireTenant,
  requireRole(['BUSINESS_OWNER']),
  (req: Request, res: Response) => {
    const tenantId = req.tenantContext!.tenantId;
    const { sku, newPrice } = req.body;

    res.json({
      success: true,
      data: {
        tenantId,
        sku,
        newPrice,
        updatedBy: req.auth!.user.id,
        role: req.tenantContext!.role,
        message: 'Wholesale pricing tier updated successfully.',
      },
      meta: { timestamp: new Date().toISOString() },
    });
  },
);
