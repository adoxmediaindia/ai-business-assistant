'use client';

import React from 'react';
import { X, Printer, CheckCircle2, Building2, User } from 'lucide-react';
import { FMCGOrderDetail } from '@ai-assistant/shared';

interface InvoiceModalProps {
  order: FMCGOrderDetail | null;
  onClose: () => void;
  distributorName?: string;
  city?: string;
  ownerPhone?: string;
}

export function InvoiceModal({
  order,
  onClose,
  distributorName = 'Metro FMCG Distributorship',
  city = 'Delhi NCR',
  ownerPhone = '+91 98765 43210',
}: InvoiceModalProps) {
  if (!order) return null;

  const invoiceNo = `INV-${new Date().getFullYear()}-${order.orderNumber.replace('ORD-', '')}`;
  const invoiceDate = new Date(order.approvedAt || order.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-2xl w-full border border-slate-200 overflow-hidden print:m-0 print:p-0 print:border-none print:shadow-none">
        {/* Modal Top Bar */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold">
              TAX INVOICE
            </span>
            <span className="text-sm font-semibold text-slate-300">{invoiceNo}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow-sm"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Download PDF</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Canvas */}
        <div className="p-8 space-y-6">
          {/* Header */}
          <div className="flex justify-between items-start border-b border-slate-200 pb-6">
            <div>
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-sm">
                  FMCG
                </div>
                <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                  {distributorName}
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                <Building2 className="h-3 w-3" /> Authorized Wholesale FMCG Distributor &bull; {city}
              </p>
              <p className="text-xs text-slate-500">Phone: {ownerPhone} &bull; GSTIN: 07AAAAA1234A1Z5</p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black text-slate-800 tracking-tight">INVOICE</span>
              <p className="text-xs font-mono text-slate-600 mt-1 font-semibold">{invoiceNo}</p>
              <p className="text-xs text-slate-500">Date: {invoiceDate}</p>
              <div className="mt-1">
                <span className="inline-block text-[11px] px-2 py-0.5 rounded font-bold uppercase bg-emerald-100 text-emerald-800">
                  {order.paymentType === 'credit' ? 'CREDIT (UDHAAR)' : 'CASH ON DELIVERY'}
                </span>
              </div>
            </div>
          </div>

          {/* Bill To */}
          <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100 text-xs">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                BILL TO (BUYER)
              </span>
              <p className="font-bold text-slate-900 text-sm">
                {order.customerStore || order.customerName || 'Retail Customer'}
              </p>
              <p className="text-slate-600 mt-0.5 flex items-center gap-1">
                <User className="h-3 w-3 text-slate-400" /> Contact: {order.customerName}
              </p>
              <p className="text-slate-600">Phone: {order.customerPhone || 'N/A'}</p>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                ORDER DETAILS
              </span>
              <p className="text-slate-700">Order Ref: <span className="font-mono font-semibold">{order.orderNumber}</span></p>
              <p className="text-slate-700">Status: <span className="font-bold text-emerald-700 uppercase">{order.status}</span></p>
              {order.approvedBy && (
                <p className="text-slate-500 text-[11px]">Approved by: {order.approvedBy}</p>
              )}
            </div>
          </div>

          {/* Itemized Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-200 text-slate-600 uppercase text-[10px] font-bold">
                  <th className="py-2.5 px-2">#</th>
                  <th className="py-2.5 px-2">Product Description</th>
                  <th className="py-2.5 px-2">SKU</th>
                  <th className="py-2.5 px-2 text-right">Qty</th>
                  <th className="py-2.5 px-2 text-right">Rate</th>
                  <th className="py-2.5 px-2 text-right">GST%</th>
                  <th className="py-2.5 px-2 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {order.items.map((it, idx) => (
                  <tr key={it.id || idx}>
                    <td className="py-2.5 px-2 text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-2 font-medium text-slate-900">{it.itemName}</td>
                    <td className="py-2.5 px-2 text-slate-500 font-mono text-[11px]">{it.sku}</td>
                    <td className="py-2.5 px-2 text-right font-semibold">
                      {it.quantity} {it.unit}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono">₹{it.rateSnapshot.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-2 text-right text-slate-600">{it.gstPctSnapshot}%</td>
                    <td className="py-2.5 px-2 text-right font-bold text-slate-900 font-mono">
                      ₹{it.lineTotal.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Summary Totals */}
          <div className="flex justify-between items-start pt-4 border-t border-slate-200">
            <div className="text-[11px] text-slate-500 max-w-xs space-y-1">
              <p className="font-semibold text-slate-700">Terms & Conditions:</p>
              <p>1. Payment due within 7 days of invoice issuance.</p>
              <p>2. Goods once delivered in sound condition cannot be returned.</p>
              <p>3. Disputes subject to local jurisdiction only.</p>
            </div>
            <div className="w-56 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal (Excl. Tax):</span>
                <span className="font-mono font-medium">₹{order.subtotal.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Total GST Output:</span>
                <span className="font-mono font-medium">₹{order.taxAmount.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                <span>Grand Total:</span>
                <span className="font-mono text-emerald-700">₹{order.totalAmount.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          {/* Signoff */}
          <div className="pt-6 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <div className="flex items-center gap-1.5 text-emerald-700 font-semibold text-[11px]">
              <CheckCircle2 className="h-4 w-4" /> System Verified &bull; Stock Reserved
            </div>
            <div className="text-right">
              <div className="h-8 border-b border-dashed border-slate-300 w-36 mb-1"></div>
              <p className="text-[10px] uppercase font-bold text-slate-400">Authorized Signatory</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
