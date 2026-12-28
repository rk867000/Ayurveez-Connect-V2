import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  LayoutGrid,
  List,
  Package,
  RefreshCw,
  Search,
} from 'lucide-react';
import { getSyncedCatalogForAdmin, syncGatewayNow } from '../lib/firestoreService';
import {
  AYURVEEZ_PAY_CONFIG,
  buildAyurveezPayCheckoutUrl,
  computeFlooredEmiSchedule,
  formatInr,
  formatTimestampDisplay,
  isCatalogItemOutOfStock,
  validateHttpUrl,
  type SyncedCatalogItem,
} from '../lib/types';

interface AdminCatalogSyncPanelProps {
  gatewayBaseUrl?: string;
}

export const AdminCatalogSyncPanel: React.FC<AdminCatalogSyncPanelProps> = ({
  gatewayBaseUrl,
}) => {
  const [items, setItems] = useState<SyncedCatalogItem[]>([]);
  const [updatedAtMs, setUpdatedAtMs] = useState(0);
  const [secretConfigured, setSecretConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'price_asc' | 'price_desc'>('name');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadSynced = async () => {
    setLoading(true);
    const data = await getSyncedCatalogForAdmin();
    setItems(data.items);
    setUpdatedAtMs(data.updatedAtMs);
    setSecretConfigured(data.secretConfigured);
    setLoading(false);
  };

  useEffect(() => {
    void loadSynced();
  }, []);

  const handleSyncCatalog = async () => {
    setSyncing(true);
    setFeedback(null);
    const res = await syncGatewayNow();
    setSyncing(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error || 'Could not sync catalog from AYURVEEZ PAY.' });
      return;
    }
    if (res.items) setItems(res.items);
    if (res.updatedAtMs) setUpdatedAtMs(res.updatedAtMs);
    setSecretConfigured(true);
    setFeedback({
      ok: true,
      text: `Synced ${res.count ?? res.items?.length ?? 0} product(s) from AYURVEEZ PAY.`,
    });
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.category) set.add(i.category.toLowerCase());
    });
    return Array.from(set).sort();
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      const oos = isCatalogItemOutOfStock(item);
      if (categoryFilter !== 'all' && (item.category || '').toLowerCase() !== categoryFilter) {
        return false;
      }
      if (statusFilter === 'in_stock' && oos) return false;
      if (statusFilter === 'out_of_stock' && !oos) return false;
      if (!q) return true;
      return `${item.name} ${item.id} ${item.externalId || ''} ${item.category} ${item.description || ''}`
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.amount - b.amount;
      if (sortBy === 'price_desc') return b.amount - a.amount;
      return a.name.localeCompare(b.name);
    });
  }, [items, search, categoryFilter, statusFilter, sortBy]);

  const copyCheckoutLink = (item: SyncedCatalogItem) => {
    const url = buildAyurveezPayCheckoutUrl({
      product: item.id,
      gatewayBaseUrl: gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl,
    });
    navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopiedId(item.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
  };

  const renderPriceBreakdown = (item: SyncedCatalogItem) => {
    const baseRupees =
      item.baseAmountPaise !== undefined ? item.baseAmountPaise / 100 : item.amount;
    const chargesRupees =
      item.totalChargesPaise !== undefined ? item.totalChargesPaise / 100 : 0;
    const emi =
      item.category !== 'physical' && item.allowEmi && item.emiInstallments
        ? computeFlooredEmiSchedule(item.amount, item.emiInstallments)
        : null;
    return (
      <div className="space-y-0.5 text-[10px] sm:text-[11px] text-[#4A645B]">
        <div className="font-mono text-xs sm:text-sm font-bold text-[#0D3B2E] tabular-nums">
          {formatInr(item.amount)}
        </div>
        {chargesRupees > 0 && (
          <div>
            MRP {formatInr(baseRupees)} + {formatInr(chargesRupees)} charges
          </div>
        )}
        <div className="flex flex-wrap gap-1 pt-0.5">
          {item.category === 'physical' && item.allowCod && (
            <span className="px-1.5 py-0.5 rounded bg-[#FAF6EE] border border-[#E4D9BE] text-[9px] font-semibold text-[#0D3B2E]">
              COD
            </span>
          )}
          {emi && (
            <span className="px-1.5 py-0.5 rounded bg-[#E3EFEA] border border-[#1B6650]/20 text-[9px] font-semibold text-[#0D3B2E]">
              {emi.installments} EMIs × ₹{emi.perInstallmentRupees}
              {item.durationMonths ? ` (${item.durationMonths}m)` : ''}
            </span>
          )}
          {typeof item.stockQuantity === 'number' && (
            <span className="text-[10px] text-[#5A736A]">Qty: {item.stockQuantity}</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-3 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] p-3.5 sm:p-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#0D3B2E]">
              Synced from AYURVEEZ PAY ({items.length})
            </h2>
            <span
              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                secretConfigured
                  ? 'bg-[#E3EFEA] text-[#0D3B2E] border-[#1B6650]/30'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {secretConfigured ? 'Secret configured' : 'Needs YOUPI_WEBHOOK_SECRET'}
            </span>
          </div>
          <p className="text-xs text-[#4A645B]">
            Click any product title to open its AYURVEEZ PAY checkout page.
            {updatedAtMs > 0 ? ` Last synced ${formatTimestampDisplay(updatedAtMs)}.` : ''}
          </p>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={() => void handleSyncCatalog()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#D8B45F] ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing...' : 'Sync Catalog'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-2.5 rounded-xl border text-xs font-medium ${
            feedback.ok
              ? 'bg-[#E3EFEA] border-[#1B6650]/30 text-[#0D3B2E]'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search, Filters, Sort & View Toggle */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search synced products..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs text-[#0D3B2E] focus:outline-none focus:border-[#0D3B2E]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs font-medium text-[#0D3B2E]"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'in_stock' | 'out_of_stock')}
            className="px-2.5 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs font-medium text-[#0D3B2E]"
          >
            <option value="all">All Status</option>
            <option value="in_stock">In Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'price_asc' | 'price_desc')}
            className="px-2.5 py-2 rounded-xl bg-white border border-[#E4D9BE] text-xs font-medium text-[#0D3B2E]"
          >
            <option value="name">Sort: Name</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
          <div className="inline-flex rounded-xl border border-[#E4D9BE] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`px-2 py-2 cursor-pointer ${
                viewMode === 'list' ? 'bg-[#0D3B2E] text-[#FAF6EE]' : 'text-[#0D3B2E]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`px-2 py-2 cursor-pointer ${
                viewMode === 'grid' ? 'bg-[#0D3B2E] text-[#FAF6EE]' : 'text-[#0D3B2E]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-[#5A736A]">Loading synced catalog...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl bg-white border border-[#E4D9BE] p-6 text-center space-y-1.5">
          <Package className="w-7 h-7 text-[#9E7420]/70 mx-auto" />
          <p className="text-xs font-semibold text-[#0D3B2E]">No synced gateway products yet</p>
          <p className="text-[11px] text-[#5A736A]">
            Click &ldquo;Sync Catalog&rdquo; above or send a <span className="font-mono">CATALOG_UPDATED</span> webhook from AYURVEEZ PAY.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {filtered.map((item) => {
            const oos = isCatalogItemOutOfStock(item);
            const checkoutUrl = buildAyurveezPayCheckoutUrl({
              product: item.id,
              gatewayBaseUrl: gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl,
            });
            const safeImg = validateHttpUrl(item.imageUrl);
            return (
              <div
                key={item.id}
                className="rounded-xl bg-white border border-[#E4D9BE] p-2 sm:p-3 flex flex-col justify-between gap-2 min-w-0"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="relative rounded-lg bg-[#FAF6EE] border border-[#ECE6D8] aspect-square overflow-hidden flex items-center justify-center">
                    {safeImg ? (
                      <img
                        src={safeImg}
                        alt={item.name}
                        className={`w-full h-full object-cover ${oos ? 'opacity-40 grayscale' : ''}`}
                      />
                    ) : (
                      <Package
                        className={`w-6 h-6 text-[#9E7420] ${oos ? 'opacity-40 grayscale' : ''}`}
                      />
                    )}
                    {oos && (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold uppercase shadow-xs">
                        Out of Stock
                      </span>
                    )}
                  </div>

                  <a
                    href={oos ? undefined : checkoutUrl}
                    target={oos ? undefined : '_blank'}
                    rel={oos ? undefined : 'noopener noreferrer'}
                    className={`block text-[11px] sm:text-xs font-semibold leading-snug line-clamp-2 ${
                      oos
                        ? 'text-[#7B8F87] pointer-events-none'
                        : 'text-[#0D3B2E] hover:underline'
                    }`}
                  >
                    {item.name}
                  </a>
                  {renderPriceBreakdown(item)}
                </div>

                <div className="flex flex-col gap-1 pt-1 border-t border-[#ECE6D8]">
                  <button
                    type="button"
                    disabled={oos}
                    onClick={() => {
                      if (!oos) window.location.assign(checkoutUrl);
                    }}
                    className={`w-full py-1.5 px-2 rounded-lg text-[10px] font-semibold ${
                      oos
                        ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                        : 'bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] cursor-pointer'
                    }`}
                  >
                    {oos ? 'Out of Stock' : 'Buy / Pay'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyCheckoutLink(item)}
                    className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded-lg border border-[#E4D9BE] text-[#0D3B2E] text-[10px] font-semibold cursor-pointer hover:bg-[#FAF6EE]"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3 h-3 text-[#1B6650]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === item.id ? 'Copied' : 'Copy Link'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl bg-white border border-[#E4D9BE] overflow-hidden divide-y divide-[#ECE6D8]">
          {filtered.map((item) => {
            const oos = isCatalogItemOutOfStock(item);
            const checkoutUrl = buildAyurveezPayCheckoutUrl({
              product: item.id,
              gatewayBaseUrl: gatewayBaseUrl || AYURVEEZ_PAY_CONFIG.baseUrl,
            });
            const safeImg = validateHttpUrl(item.imageUrl);
            return (
              <div
                key={item.id}
                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="relative w-14 h-14 rounded-lg bg-[#FAF6EE] border border-[#ECE6D8] overflow-hidden flex items-center justify-center shrink-0">
                    {safeImg ? (
                      <img
                        src={safeImg}
                        alt={item.name}
                        className={`w-full h-full object-cover ${oos ? 'opacity-40 grayscale' : ''}`}
                      />
                    ) : (
                      <Package
                        className={`w-5 h-5 text-[#9E7420] ${oos ? 'opacity-40 grayscale' : ''}`}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={oos ? undefined : checkoutUrl}
                        target={oos ? undefined : '_blank'}
                        rel={oos ? undefined : 'noopener noreferrer'}
                        className={`text-sm font-semibold ${
                          oos
                            ? 'text-[#7B8F87] pointer-events-none'
                            : 'text-[#0D3B2E] hover:underline'
                        }`}
                      >
                        {item.name}
                      </a>
                      {oos && (
                        <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase">
                          Out of Stock
                        </span>
                      )}
                      <span className="text-[10px] text-[#5A736A] capitalize">{item.category}</span>
                    </div>
                    {renderPriceBreakdown(item)}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyCheckoutLink(item)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E4D9BE] text-[#0D3B2E] text-xs font-semibold cursor-pointer hover:bg-[#FAF6EE]"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-[#1B6650]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === item.id ? 'Copied' : 'Copy Checkout Link'}</span>
                  </button>
                  {oos ? (
                    <button
                      type="button"
                      disabled
                      className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-500 text-xs font-semibold cursor-not-allowed"
                    >
                      Out of Stock
                    </button>
                  ) : (
                    <a
                      href={checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold"
                    >
                      <span>Pay Now</span>
                      <ExternalLink className="w-3.5 h-3.5 text-[#D8B45F]" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
