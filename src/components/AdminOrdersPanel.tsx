import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  LayoutGrid,
  List,
  MessageCircle,
  Package,
  Search,
  Truck,
  X,
} from 'lucide-react';
import {
  updateOrderFulfillmentForAdmin,
  type GatewayEventItem,
} from '../lib/firestoreService';
import {
  AYURVEEZ_PAY_CONFIG,
  FULFILLMENT_STATUS_OPTIONS,
  buildPayNextEmiUrl,
  buildOrderTrackingWhatsAppUrl,
  formatInr,
  formatTimestampDisplay,
  validateHttpUrl,
  type Appointment,
  type DeliveryAddress,
} from '../lib/types';

interface AdminOrdersPanelProps {
  gatewayEvents: GatewayEventItem[];
  appointments: Appointment[];
  gatewayBaseUrl?: string;
  onOrderUpdated: (updated: GatewayEventItem) => void;
}

function formatAddressOneLine(addr?: DeliveryAddress): string {
  if (!addr) return '';
  return [
    addr.name,
    addr.addressLine,
    addr.landmark ? `Near ${addr.landmark}` : '',
    [addr.city, addr.state].filter(Boolean).join(', '),
    addr.pincode,
    addr.phone ? `Ph: ${addr.phone}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

function parseEmiExpiryMs(val?: number | string): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const asNum = Number(val);
    if (Number.isFinite(asNum)) return asNum;
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

function getFulfillmentBadgeClass(status?: string): string {
  const s = (status || 'PLACED').toUpperCase();
  if (s === 'DELIVERED') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (s === 'SHIPPED' || s === 'OUT_FOR_DELIVERY') return 'bg-sky-50 text-sky-800 border-sky-200';
  if (s === 'PACKED') return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  if (s === 'CANCELLED') return 'bg-rose-50 text-rose-800 border-rose-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

function getPaymentBadgeClass(ev: GatewayEventItem): string {
  if (ev.amountMismatch) return 'bg-rose-50 text-rose-800 border-rose-200';
  if (ev.isPaid) return 'bg-[#E3EFEA] text-[#0D3B2E] border-[#1B6650]/30';
  const s = (ev.status || '').toUpperCase();
  if (s === 'REFUNDED' || s === 'FAILED' || s === 'REJECTED' || s === 'CANCELLED' || s === 'EXPIRED') {
    return 'bg-rose-50 text-rose-800 border-rose-200';
  }
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

export const AdminOrdersPanel: React.FC<AdminOrdersPanelProps> = ({
  gatewayEvents,
  appointments,
  gatewayBaseUrl,
  onOrderUpdated,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editing, setEditing] = useState<GatewayEventItem | null>(null);
  const [formFulfillment, setFormFulfillment] = useState('PLACED');
  const [formCourier, setFormCourier] = useState('');
  const [formTrackingNo, setFormTrackingNo] = useState('');
  const [formTrackingUrl, setFormTrackingUrl] = useState('');
  const [formExpectedDelivery, setFormExpectedDelivery] = useState('');
  const [saveBusy, setSaveBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const realOrderEvents = useMemo(
    () =>
      gatewayEvents.filter(
        (ev) => ev.event !== 'WEBHOOK_TEST' && ev.event !== 'CATALOG_UPDATED'
      ),
    [gatewayEvents]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return realOrderEvents.filter((ev) => {
      if (statusFilter === 'paid' && !ev.isPaid) return false;
      if (statusFilter === 'cod' && (ev.method || '').toUpperCase() !== 'COD') return false;
      if (statusFilter === 'pending' && ev.isPaid) return false;
      if (statusFilter === 'emi' && !ev.isEmi) return false;
      if (!q) return true;
      return [
        ev.orderNumber,
        ev.orderId,
        ev.bookingId,
        ev.customerName,
        ev.customerEmail,
        ev.customerWhatsapp,
        ev.productName,
        ev.utr,
        ev.courierName,
        ev.trackingNumber,
        ev.method,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [realOrderEvents, search, statusFilter]);

  const paidCount = realOrderEvents.filter((e) => e.isPaid).length;
  const codCount = realOrderEvents.filter((e) => (e.method || '').toUpperCase() === 'COD').length;
  const shippedCount = realOrderEvents.filter((e) =>
    ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes((e.fulfillmentStatus || '').toUpperCase())
  ).length;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const openEditModal = (ev: GatewayEventItem) => {
    setEditing(ev);
    setFormFulfillment((ev.fulfillmentStatus || 'PLACED').toUpperCase());
    setFormCourier(ev.courierName || '');
    setFormTrackingNo(ev.trackingNumber || '');
    setFormTrackingUrl(ev.trackingUrl || '');
    setFormExpectedDelivery(ev.expectedDelivery || '5–7 business days');
    setFormError(null);
  };

  const handleSaveFulfillment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (formTrackingUrl.trim() && !validateHttpUrl(formTrackingUrl.trim())) {
      setFormError('Tracking URL must start with http:// or https://.');
      return;
    }
    setSaveBusy(true);
    setFormError(null);
    const result = await updateOrderFulfillmentForAdmin({
      bookingId: editing.bookingId,
      fulfillmentStatus: formFulfillment,
      courierName: formCourier.trim(),
      trackingNumber: formTrackingNo.trim(),
      trackingUrl: formTrackingUrl.trim(),
      expectedDelivery: formExpectedDelivery.trim(),
    });
    setSaveBusy(false);
    if (!result.ok || !result.event) {
      setFormError(result.error || 'Could not save shipping details.');
      return;
    }
    onOrderUpdated(result.event);
    setEditing(null);
  };

  const renderEmiControl = (ev: GatewayEventItem) => {
    if (!ev.isEmi) return null;
    const expiryMs = parseEmiExpiryMs(ev.emiAccessUntil);
    const expired = expiryMs !== null && Date.now() > expiryMs;
    const nextNo = (ev.emiInstallmentNumber || 1) + 1;
    const payNextUrl =
      expired && ev.productId
        ? buildPayNextEmiUrl({
            productId: ev.productId,
            emiTotalInstallments: ev.emiTotalInstallments,
            emiDurationMonths: ev.emiDurationMonths,
            nextEmiNumber: nextNo,
            gatewayBaseUrl: gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl,
          })
        : null;
    return (
      <div className="space-y-1 text-[11px]">
        <div className="text-[#4A645B]">
          EMI {ev.emiInstallmentNumber || 1}/{ev.emiTotalInstallments || 3}
          {ev.emiDurationMonths ? ` · ${ev.emiDurationMonths}m` : ''}
          {expiryMs ? (
            <span className={expired ? ' text-rose-700 font-semibold' : ' text-[#0D3B2E]'}>
              {' '}
              · Access {expired ? 'paused' : 'until'}{' '}
              {new Date(expiryMs).toLocaleDateString('en-IN')}
            </span>
          ) : null}
        </div>
        {payNextUrl && (
          <a
            href={payNextUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-700 hover:bg-rose-800 text-white text-[10px] font-semibold"
          >
            <span>Pay Next EMI</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact 3-Column KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-[#FDFBF6] border border-[#E4D9BE] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A736A]">
            Orders
          </div>
          <div className="font-mono text-xl font-bold text-[#0D3B2E] tabular-nums">
            {realOrderEvents.length}
          </div>
          <div className="text-[10px] text-[#5A736A]">{paidCount} paid</div>
        </div>
        <div className="rounded-xl bg-[#FDFBF6] border border-[#E4D9BE] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A736A]">
            COD Orders
          </div>
          <div className="font-mono text-xl font-bold text-[#9E7420] tabular-nums">{codCount}</div>
          <div className="text-[10px] text-[#5A736A]">Pay on delivery</div>
        </div>
        <div className="rounded-xl bg-[#FDFBF6] border border-[#E4D9BE] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5A736A]">
            Shipped / Done
          </div>
          <div className="font-mono text-xl font-bold text-[#1B6650] tabular-nums">
            {shippedCount}
          </div>
          <div className="text-[10px] text-[#5A736A]">
            {appointments.length} bookings
          </div>
        </div>
      </div>

      {/* Controls: Search, Filter, List/Grid Toggle */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ID, customer, phone, product, courier, AWB..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-xs sm:text-sm text-[#0D3B2E] focus:outline-none focus:border-[#0D3B2E]"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-xs font-semibold text-[#0D3B2E] focus:outline-none focus:border-[#0D3B2E]"
          >
            <option value="all">All Orders</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending / COD</option>
            <option value="cod">COD Only</option>
            <option value="emi">EMI Orders</option>
          </select>
          <div className="inline-flex rounded-xl border border-[#E4D9BE] bg-white overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`px-2.5 py-2 cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                  : 'text-[#0D3B2E] hover:bg-[#FAF6EE]'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`px-2.5 py-2 cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                  : 'text-[#0D3B2E] hover:bg-[#FAF6EE]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-8 text-center space-y-2">
          <Package className="w-8 h-8 text-[#9E7420]/70 mx-auto" />
          <p className="text-sm font-semibold text-[#0D3B2E]">No gateway orders yet</p>
          <p className="text-xs text-[#5A736A] max-w-md mx-auto">
            Live physical product orders (including COD), EMI installments, and payment webhooks from{' '}
            <span className="font-mono">ayurveez-pg.vercel.app</span> will appear here automatically.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        /* 3-Column Mobile Card Grid */
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {filtered.map((ev) => {
            const safeTrack = validateHttpUrl(ev.trackingUrl);
            const displayAmount =
              ev.amount !== undefined
                ? ev.amount
                : ev.amountPaise !== undefined
                  ? ev.amountPaise / 100
                  : undefined;
            const waUrl = buildOrderTrackingWhatsAppUrl({
              phone: ev.customerWhatsapp || ev.deliveryAddress?.phone,
              customerName: ev.customerName || ev.deliveryAddress?.name,
              orderNumber: ev.orderNumber || ev.orderId || ev.bookingId,
              productName: ev.productName,
              fulfillmentStatus: ev.fulfillmentStatus || 'PLACED',
              courierName: ev.courierName,
              trackingNumber: ev.trackingNumber,
              trackingUrl: safeTrack,
              expectedDelivery: ev.expectedDelivery || '5–7 business days',
            });
            return (
              <div
                key={`${ev.bookingId}_${ev.updatedAtMs}`}
                className="rounded-xl bg-white border border-[#E4D9BE] p-2 sm:p-3 flex flex-col justify-between gap-2 min-w-0"
              >
                <div className="space-y-1 min-w-0">
                  <div className="font-mono text-[10px] sm:text-xs font-bold text-[#0D3B2E] truncate">
                    #{ev.orderNumber || ev.bookingId}
                  </div>
                  <div className="text-[11px] sm:text-xs font-semibold text-[#102A22] truncate">
                    {ev.productName || ev.event || 'Order'}
                  </div>
                  <div className="text-[10px] text-[#5A736A] truncate">
                    {ev.customerName || ev.deliveryAddress?.name || 'Customer'}
                  </div>
                  {displayAmount !== undefined && (
                    <div className="font-mono text-[11px] font-bold text-[#0D3B2E] tabular-nums">
                      {formatInr(displayAmount)}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase ${getPaymentBadgeClass(ev)}`}
                    >
                      {ev.isPaid ? 'PAID' : ev.method === 'COD' ? 'COD' : ev.status}
                    </span>
                    {ev.fulfillmentStatus && (
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase ${getFulfillmentBadgeClass(ev.fulfillmentStatus)}`}
                      >
                        {ev.fulfillmentStatus.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>
                  {renderEmiControl(ev)}
                </div>
                <div className="flex flex-wrap gap-1 pt-1 border-t border-[#ECE6D8]">
                  <button
                    type="button"
                    onClick={() => openEditModal(ev)}
                    className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-[#0D3B2E] text-[#FAF6EE] text-[10px] font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-2.5 h-2.5" />
                    <span>Ship</span>
                  </button>
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-[#1B6650] text-white text-[10px] font-semibold"
                    >
                      <MessageCircle className="w-2.5 h-2.5" />
                      <span>WA</span>
                    </a>
                  )}
                  {safeTrack && (
                    <a
                      href={safeTrack}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md border border-[#E4D9BE] text-[#0D3B2E] text-[10px] font-semibold"
                    >
                      <Truck className="w-2.5 h-2.5" />
                      <span>Track</span>
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* List / Desktop Table View */
        <div className="rounded-2xl bg-white border border-[#E4D9BE] overflow-hidden divide-y divide-[#ECE6D8]">
          {filtered.map((ev) => {
            const addrLine = formatAddressOneLine(ev.deliveryAddress);
            const safeTrack = validateHttpUrl(ev.trackingUrl);
            const displayAmount =
              ev.amount !== undefined
                ? ev.amount
                : ev.amountPaise !== undefined
                  ? ev.amountPaise / 100
                  : undefined;
            const waUrl = buildOrderTrackingWhatsAppUrl({
              phone: ev.customerWhatsapp || ev.deliveryAddress?.phone,
              customerName: ev.customerName || ev.deliveryAddress?.name,
              orderNumber: ev.orderNumber || ev.orderId || ev.bookingId,
              productName: ev.productName,
              fulfillmentStatus: ev.fulfillmentStatus || 'PLACED',
              courierName: ev.courierName,
              trackingNumber: ev.trackingNumber,
              trackingUrl: safeTrack,
              expectedDelivery: ev.expectedDelivery || '5–7 business days',
            });
            return (
              <div
                key={`${ev.bookingId}_${ev.updatedAtMs}`}
                className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sm text-[#0D3B2E]">
                      #{ev.orderNumber || ev.orderId || ev.bookingId}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase ${getPaymentBadgeClass(ev)}`}
                    >
                      {ev.amountMismatch ? 'AMOUNT MISMATCH' : ev.isPaid ? 'PAID' : ev.status}
                    </span>
                    {(ev.method || ev.paymentMethod) && (
                      <span className="px-2 py-0.5 rounded-md bg-[#FAF6EE] border border-[#E4D9BE] text-[10px] font-semibold text-[#0D3B2E] uppercase">
                        {ev.paymentMethod || ev.method}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase ${getFulfillmentBadgeClass(ev.fulfillmentStatus)}`}
                    >
                      {(ev.fulfillmentStatus || 'PLACED').replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="text-[#102A22] font-medium">
                    {ev.productName || ev.event || 'Order transaction'}
                    {ev.productCategory ? (
                      <span className="text-[#5A736A] font-normal capitalize">
                        {' '}
                        · {ev.productCategory}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#4A645B]">
                    <span>
                      Customer:{' '}
                      <strong className="text-[#0D3B2E]">
                        {ev.customerName || ev.deliveryAddress?.name || '—'}
                      </strong>
                    </span>
                    {(ev.customerWhatsapp || ev.deliveryAddress?.phone) && (
                      <span className="font-mono">
                        {ev.customerWhatsapp || ev.deliveryAddress?.phone}
                      </span>
                    )}
                    {ev.utr && <span className="font-mono">UTR: {ev.utr}</span>}
                    <span>Expected: {ev.expectedDelivery || '5–7 business days'}</span>
                  </div>

                  {addrLine && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4A645B] bg-[#FAF6EE] border border-[#ECE6D8] rounded-lg px-2.5 py-1.5">
                      <span className="min-w-0 flex-1 break-words">{addrLine}</span>
                      <button
                        type="button"
                        onClick={() => copyText(`addr_${ev.bookingId}`, addrLine)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#E4D9BE] text-[#0D3B2E] font-semibold cursor-pointer shrink-0"
                      >
                        {copiedKey === `addr_${ev.bookingId}` ? (
                          <Check className="w-3 h-3 text-[#1B6650]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedKey === `addr_${ev.bookingId}` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}

                  {(ev.courierName || ev.trackingNumber || safeTrack) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#0D3B2E]">
                      {ev.courierName && (
                        <span>
                          Courier: <strong>{ev.courierName}</strong>
                        </span>
                      )}
                      {ev.trackingNumber && (
                        <span className="font-mono">AWB: {ev.trackingNumber}</span>
                      )}
                      {safeTrack && (
                        <a
                          href={safeTrack}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#1B6650] underline font-semibold"
                        >
                          <span>Track Shipment</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {renderEmiControl(ev)}
                </div>

                <div className="flex flex-col lg:items-end gap-2 shrink-0">
                  <div className="text-left lg:text-right">
                    {displayAmount !== undefined && (
                      <div className="font-mono text-base font-bold text-[#0D3B2E] tabular-nums">
                        {formatInr(displayAmount)}
                      </div>
                    )}
                    <div className="text-[10px] text-[#5A736A]">
                      {formatTimestampDisplay(ev.updatedAtMs)}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(ev)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-[11px] font-semibold cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5 text-[#D8B45F]" />
                      <span>Update Shipping</span>
                    </button>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1B6650] hover:bg-[#134E3C] text-white text-[11px] font-semibold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Send Tracking on WhatsApp</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Fulfillment Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#09261E]/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveFulfillment}
            className="w-full max-w-md rounded-2xl bg-[#FAF6EE] border border-[#E4D9BE] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-[#D8B45F] font-semibold">
                  Order Fulfillment
                </div>
                <div className="font-mono text-sm font-bold truncate">
                  #{editing.orderNumber || editing.orderId || editing.bookingId}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                  {formError}
                </div>
              )}
              <div>
                <label className="block font-semibold text-[#0D3B2E] mb-1">
                  Fulfillment Status
                </label>
                <select
                  value={formFulfillment}
                  onChange={(e) => setFormFulfillment(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-[#0D3B2E]"
                >
                  {FULFILLMENT_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#0D3B2E] mb-1">Courier Name</label>
                <input
                  type="text"
                  value={formCourier}
                  onChange={(e) => setFormCourier(e.target.value)}
                  placeholder="e.g. Delhivery, BlueDart, India Post"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-[#0D3B2E]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0D3B2E] mb-1">
                  AWB / Tracking Number
                </label>
                <input
                  type="text"
                  value={formTrackingNo}
                  onChange={(e) => setFormTrackingNo(e.target.value)}
                  placeholder="Tracking number"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-[#0D3B2E]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0D3B2E] mb-1">
                  Tracking URL (https:// only)
                </label>
                <input
                  type="url"
                  value={formTrackingUrl}
                  onChange={(e) => setFormTrackingUrl(e.target.value)}
                  placeholder="https://www.delhivery.com/track/..."
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-[#0D3B2E]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0D3B2E] mb-1">
                  Expected Delivery
                </label>
                <input
                  type="text"
                  value={formExpectedDelivery}
                  onChange={(e) => setFormExpectedDelivery(e.target.value)}
                  placeholder="5–7 business days"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-[#0D3B2E]"
                />
              </div>
              <p className="text-[11px] text-[#5A736A]">
                Updating shipping details will never change the order&apos;s payment status.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-[#E4D9BE] text-[#0D3B2E] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveBusy}
                  className="px-4 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {saveBusy ? 'Saving...' : 'Save Shipping'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
