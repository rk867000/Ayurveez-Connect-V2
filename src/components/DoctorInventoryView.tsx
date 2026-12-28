import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarDays,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  Package,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  adjustDoctorInventoryStock,
  createDoctorInventorySlip,
  deleteDoctorInventoryItem,
  listDoctorInventoryItems,
  listDoctorInventoryMovements,
  listDoctorInventorySlips,
  saveDoctorInventoryItem,
} from '../lib/firestoreService';
import {
  daysUntilDate,
  formatDisplayDate,
  formatInr,
  getTodayIso,
  INVENTORY_CATEGORIES,
  INVENTORY_UNITS,
  type DoctorPublic,
  type InventoryItem,
  type InventoryMovement,
  type InventoryMovementType,
  type InventorySlip,
  type SlipPaymentMode,
} from '../lib/types';

type InventoryTab = 'stock' | 'new_bill' | 'slips' | 'reports';
type StockFilter = 'all' | 'low' | 'out' | 'healthy';
type ExpiryFilter = 'all' | 'expired' | '30' | '60' | '90';
type ReportType = 'current_stock' | 'stock_in' | 'stock_out' | 'slips';

interface DoctorInventoryViewProps {
  doctor: DoctorPublic;
}

interface ItemFormState {
  itemId?: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  quantity: string;
  reorderLevel: string;
  purchasePrice: string;
  sellingPrice: string;
  gstPct: string;
  expiryDate: string;
  batchNumber: string;
  supplier: string;
  rackLocation: string;
  tagsText: string;
  notes: string;
}

interface BillDraftLine {
  itemId: string;
  name: string;
  batchNumber: string;
  unit: string;
  maxQty: number;
  qty: string;
  unitPrice: string;
  gstPct: string;
}

const EMPTY_ITEM_FORM: ItemFormState = {
  name: '',
  sku: '',
  category: INVENTORY_CATEGORIES[0],
  unit: INVENTORY_UNITS[0],
  quantity: '0',
  reorderLevel: '5',
  purchasePrice: '0',
  sellingPrice: '0',
  gstPct: '0',
  expiryDate: '',
  batchNumber: '',
  supplier: '',
  rackLocation: '',
  tagsText: '',
  notes: '',
};

const PAYMENT_MODE_LABELS: Record<SlipPaymentMode, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  credit: 'Credit / Due',
};

function getMonthStartIso(todayIso: string): string {
  return `${todayIso.slice(0, 7)}-01`;
}

function pdfCurrency(amount: number): string {
  return `Rs. ${(Number(amount) || 0).toFixed(2)}`;
}

export const DoctorInventoryView: React.FC<DoctorInventoryViewProps> = ({ doctor }) => {
  const [activeTab, setActiveTab] = useState<InventoryTab>('stock');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [slips, setSlips] = useState<InventorySlip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Stock filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>('all');

  // Item add/edit modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemForm, setItemForm] = useState<ItemFormState>(EMPTY_ITEM_FORM);
  const [savingItem, setSavingItem] = useState(false);

  // Adjust stock modal
  const [adjustModal, setAdjustModal] = useState<{
    item: InventoryItem;
    type: InventoryMovementType;
    qty: string;
    unitCost: string;
    reason: string;
    date: string;
  } | null>(null);
  const [adjusting, setAdjusting] = useState(false);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Billing state
  const [billPatientName, setBillPatientName] = useState('');
  const [billPatientPhone, setBillPatientPhone] = useState('');
  const [billDate, setBillDate] = useState(() => getTodayIso());
  const [billPaymentMode, setBillPaymentMode] = useState<SlipPaymentMode>('cash');
  const [billDiscount, setBillDiscount] = useState('0');
  const [billNotes, setBillNotes] = useState('');
  const [billItemSearch, setBillItemSearch] = useState('');
  const [billLines, setBillLines] = useState<BillDraftLine[]>([]);
  const [generatingBill, setGeneratingBill] = useState(false);

  // Slips list filters & preview modal
  const [slipSearch, setSlipSearch] = useState('');
  const [slipDateFilter, setSlipDateFilter] = useState('');
  const [previewSlip, setPreviewSlip] = useState<InventorySlip | null>(null);
  const [downloadingImage, setDownloadingImage] = useState(false);
  const slipCardRef = useRef<HTMLDivElement | null>(null);

  // Reports state
  const [reportType, setReportType] = useState<ReportType>('current_stock');
  const [reportFrom, setReportFrom] = useState(() => getMonthStartIso(getTodayIso()));
  const [reportTo, setReportTo] = useState(() => getTodayIso());

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3500);
  };

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [itemList, movList, slipList] = await Promise.all([
        listDoctorInventoryItems(doctor.doctorId),
        listDoctorInventoryMovements(doctor.doctorId),
        listDoctorInventorySlips(doctor.doctorId),
      ]);
      setItems(itemList);
      setMovements(movList);
      setSlips(slipList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load clinic inventory right now. Please retry.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [doctor.doctorId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewSlip) setPreviewSlip(null);
        else if (deleteTarget) setDeleteTarget(null);
        else if (adjustModal) setAdjustModal(null);
        else if (itemModalOpen) setItemModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewSlip, deleteTarget, adjustModal, itemModalOpen]);

  const todayIso = getTodayIso();
  const monthPrefix = todayIso.slice(0, 7);

  // Live KPI metrics
  const kpis = useMemo(() => {
    const totalItems = items.length;
    let totalUnits = 0;
    let stockPurchaseValue = 0;
    let stockSellingValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let expiring30 = 0;
    let expiring60 = 0;
    let expiring90 = 0;
    let expiredCount = 0;

    for (const item of items) {
      const qty = Number(item.quantity) || 0;
      const reorder = Number(item.reorderLevel) || 0;
      totalUnits += qty;
      stockPurchaseValue += qty * (Number(item.purchasePrice) || 0);
      stockSellingValue += qty * (Number(item.sellingPrice) || 0);
      if (qty <= 0) {
        outOfStockCount += 1;
        lowStockCount += 1;
      } else if (qty <= reorder) {
        lowStockCount += 1;
      }
      const d = daysUntilDate(item.expiryDate);
      if (d !== null) {
        if (d < 0) {
          expiredCount += 1;
        } else {
          if (d <= 30) expiring30 += 1;
          if (d <= 60) expiring60 += 1;
          if (d <= 90) expiring90 += 1;
        }
      }
    }

    let todaySlipCount = 0;
    let todaySlipTotal = 0;
    let monthSlipCount = 0;
    let monthSlipTotal = 0;
    for (const s of slips) {
      const total = Number(s.grandTotal) || 0;
      if (s.date === todayIso) {
        todaySlipCount += 1;
        todaySlipTotal += total;
      }
      if ((s.date || '').startsWith(monthPrefix)) {
        monthSlipCount += 1;
        monthSlipTotal += total;
      }
    }

    return {
      totalItems,
      totalUnits,
      stockPurchaseValue,
      stockSellingValue,
      lowStockCount,
      outOfStockCount,
      expiredCount,
      expiring30,
      expiring60,
      expiring90,
      todaySlipCount,
      todaySlipTotal,
      monthSlipCount,
      monthSlipTotal,
    };
  }, [items, slips, todayIso, monthPrefix]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      const qty = Number(item.quantity) || 0;
      const reorder = Number(item.reorderLevel) || 0;
      if (stockFilter === 'low' && qty > reorder) return false;
      if (stockFilter === 'out' && qty > 0) return false;
      if (stockFilter === 'healthy' && qty <= reorder) return false;

      if (expiryFilter !== 'all') {
        const d = daysUntilDate(item.expiryDate);
        if (d === null) return false;
        if (expiryFilter === 'expired' && d >= 0) return false;
        if (expiryFilter === '30' && (d < 0 || d > 30)) return false;
        if (expiryFilter === '60' && (d < 0 || d > 60)) return false;
        if (expiryFilter === '90' && (d < 0 || d > 90)) return false;
      }

      if (!q) return true;
      const tagsMatch = (item.tags || []).some((t) => t.toLowerCase().includes(q));
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.batchNumber || '').toLowerCase().includes(q) ||
        (item.supplier || '').toLowerCase().includes(q) ||
        (item.rackLocation || '').toLowerCase().includes(q) ||
        tagsMatch
      );
    });
  }, [items, searchQuery, categoryFilter, stockFilter, expiryFilter]);

  const availableBillItems = useMemo(() => {
    const q = billItemSearch.trim().toLowerCase();
    return items
      .filter((it) => (Number(it.quantity) || 0) > 0)
      .filter((it) => {
        if (!q) return true;
        return (
          it.name.toLowerCase().includes(q) ||
          (it.sku || '').toLowerCase().includes(q) ||
          (it.batchNumber || '').toLowerCase().includes(q) ||
          (it.category || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [items, billItemSearch]);

  const filteredSlips = useMemo(() => {
    const q = slipSearch.trim().toLowerCase();
    return slips.filter((s) => {
      if (slipDateFilter && s.date !== slipDateFilter) return false;
      if (!q) return true;
      return (
        s.slipNumber.toLowerCase().includes(q) ||
        (s.patientName || '').toLowerCase().includes(q) ||
        (s.patientPhone || '').toLowerCase().includes(q) ||
        s.paymentMode.toLowerCase().includes(q) ||
        s.items.some((li) => li.name.toLowerCase().includes(q))
      );
    });
  }, [slips, slipSearch, slipDateFilter]);

  const billTotals = useMemo(() => {
    let subtotal = 0;
    let taxAmount = 0;
    for (const line of billLines) {
      const qty = Math.max(0, Number(line.qty) || 0);
      const price = Math.max(0, Number(line.unitPrice) || 0);
      const gst = Math.max(0, Math.min(28, Number(line.gstPct) || 0));
      const lineSub = qty * price;
      subtotal += lineSub;
      taxAmount += lineSub * (gst / 100);
    }
    subtotal = Math.round(subtotal * 100) / 100;
    taxAmount = Math.round(taxAmount * 100) / 100;
    const rawDiscount = Math.max(0, Number(billDiscount) || 0);
    const discountAmount = Math.min(subtotal + taxAmount, Math.round(rawDiscount * 100) / 100);
    const grandTotal = Math.max(0, Math.round((subtotal + taxAmount - discountAmount) * 100) / 100);
    return { subtotal, taxAmount, discountAmount, grandTotal };
  }, [billLines, billDiscount]);

  const reportMovements = useMemo(() => {
    const targetType: InventoryMovementType | null =
      reportType === 'stock_in' ? 'stock_in' : reportType === 'stock_out' ? 'stock_out' : null;
    if (!targetType) return [];
    return movements.filter((m) => {
      if (m.type !== targetType) return false;
      if (reportFrom && m.date < reportFrom) return false;
      if (reportTo && m.date > reportTo) return false;
      return true;
    });
  }, [movements, reportType, reportFrom, reportTo]);

  const reportSlips = useMemo(() => {
    return slips.filter((s) => {
      if (reportFrom && s.date < reportFrom) return false;
      if (reportTo && s.date > reportTo) return false;
      return true;
    });
  }, [slips, reportFrom, reportTo]);

  const openAddItem = () => {
    setItemForm(EMPTY_ITEM_FORM);
    setItemModalOpen(true);
  };

  const openEditItem = (item: InventoryItem) => {
    setItemForm({
      itemId: item.itemId,
      name: item.name,
      sku: item.sku || '',
      category: item.category || INVENTORY_CATEGORIES[0],
      unit: item.unit || INVENTORY_UNITS[0],
      quantity: String(item.quantity ?? 0),
      reorderLevel: String(item.reorderLevel ?? 0),
      purchasePrice: String(item.purchasePrice ?? 0),
      sellingPrice: String(item.sellingPrice ?? 0),
      gstPct: String(item.gstPct ?? 0),
      expiryDate: item.expiryDate || '',
      batchNumber: item.batchNumber || '',
      supplier: item.supplier || '',
      rackLocation: item.rackLocation || '',
      tagsText: (item.tags || []).join(', '),
      notes: item.notes || '',
    });
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.name.trim()) {
      setError('Please enter an item / medicine name.');
      return;
    }
    setSavingItem(true);
    setError(null);
    try {
      const tags = itemForm.tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await saveDoctorInventoryItem(doctor.doctorId, {
        itemId: itemForm.itemId,
        name: itemForm.name,
        sku: itemForm.sku,
        category: itemForm.category,
        unit: itemForm.unit,
        quantity: Number(itemForm.quantity) || 0,
        reorderLevel: Number(itemForm.reorderLevel) || 0,
        purchasePrice: Number(itemForm.purchasePrice) || 0,
        sellingPrice: Number(itemForm.sellingPrice) || 0,
        gstPct: Number(itemForm.gstPct) || 0,
        expiryDate: itemForm.expiryDate,
        batchNumber: itemForm.batchNumber,
        supplier: itemForm.supplier,
        rackLocation: itemForm.rackLocation,
        tags,
        notes: itemForm.notes,
      });
      setItemModalOpen(false);
      await loadAll();
      flashNotice(itemForm.itemId ? 'Inventory item updated.' : 'New item added to inventory.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save inventory item.');
    } finally {
      setSavingItem(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteDoctorInventoryItem(doctor.doctorId, deleteTarget.itemId);
      setDeleteTarget(null);
      await loadAll();
      flashNotice(`Deleted "${deleteTarget.name}" from inventory.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete item.');
    } finally {
      setDeleting(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModal) return;
    const qty = Number(adjustModal.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Adjustment quantity must be greater than zero.');
      return;
    }
    setAdjusting(true);
    setError(null);
    try {
      await adjustDoctorInventoryStock(doctor.doctorId, {
        itemId: adjustModal.item.itemId,
        type: adjustModal.type,
        quantity: qty,
        unitCost: Number(adjustModal.unitCost) || 0,
        reason: adjustModal.reason,
        date: adjustModal.date,
      });
      const label = adjustModal.type === 'stock_in' ? 'Added' : 'Deducted';
      const itemName = adjustModal.item.name;
      setAdjustModal(null);
      await loadAll();
      flashNotice(`${label} ${qty} ${adjustModal.item.unit} for ${itemName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock adjustment failed.');
    } finally {
      setAdjusting(false);
    }
  };

  const addItemToBill = (item: InventoryItem) => {
    setError(null);
    setBillLines((prev) => {
      const existing = prev.find((l) => l.itemId === item.itemId);
      if (existing) {
        const nextQty = Math.min(item.quantity, (Number(existing.qty) || 0) + 1);
        return prev.map((l) => (l.itemId === item.itemId ? { ...l, qty: String(nextQty) } : l));
      }
      return [
        ...prev,
        {
          itemId: item.itemId,
          name: item.name,
          batchNumber: item.batchNumber || '',
          unit: item.unit,
          maxQty: item.quantity,
          qty: '1',
          unitPrice: String(item.sellingPrice ?? 0),
          gstPct: String(item.gstPct ?? 0),
        },
      ];
    });
    setBillItemSearch('');
  };

  const updateBillLine = (itemId: string, patch: Partial<BillDraftLine>) => {
    setBillLines((prev) => prev.map((l) => (l.itemId === itemId ? { ...l, ...patch } : l)));
  };

  const removeBillLine = (itemId: string) => {
    setBillLines((prev) => prev.filter((l) => l.itemId !== itemId));
  };

  const handleGenerateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billLines.length) {
      setError('Add at least one medicine or product to generate a bill.');
      return;
    }
    for (const line of billLines) {
      const qty = Number(line.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError(`Enter a valid quantity for ${line.name}.`);
        return;
      }
      if (qty > line.maxQty) {
        setError(`Quantity for "${line.name}" exceeds available stock (${line.maxQty} ${line.unit}).`);
        return;
      }
    }
    setGeneratingBill(true);
    setError(null);
    try {
      const slip = await createDoctorInventorySlip(doctor, {
        patientName: billPatientName.trim(),
        patientPhone: billPatientPhone.replace(/\D/g, '').slice(0, 12),
        paymentMode: billPaymentMode,
        discountAmount: Number(billDiscount) || 0,
        notes: billNotes.trim(),
        date: billDate,
        lines: billLines.map((l) => ({
          itemId: l.itemId,
          qty: Number(l.qty) || 1,
          unitPrice: Number(l.unitPrice) || 0,
          gstPct: Number(l.gstPct) || 0,
        })),
      });
      setBillLines([]);
      setBillPatientName('');
      setBillPatientPhone('');
      setBillDiscount('0');
      setBillNotes('');
      setBillDate(getTodayIso());
      await loadAll();
      setPreviewSlip(slip);
      flashNotice(`Bill ${slip.slipNumber} generated and stock updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate bill.');
    } finally {
      setGeneratingBill(false);
    }
  };

  const handleDownloadSlipImage = async () => {
    if (!slipCardRef.current || !previewSlip) return;
    setDownloadingImage(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(slipCardRef.current, {
        scale: 2,
        backgroundColor: '#FFFFFF',
        useCORS: true,
        logging: false,
      });
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${previewSlip.slipNumber}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      setError('Could not export bill image. Please try Download PDF instead.');
    } finally {
      setDownloadingImage(false);
    }
  };

  const handleDownloadSlipPdf = async (slip: InventorySlip) => {
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    pdf.setFillColor(13, 59, 46);
    pdf.rect(0, 0, 210, 34, 'F');
    pdf.setTextColor(250, 246, 238);
    pdf.setFontSize(16);
    pdf.setFont('helvetica', 'bold');
    pdf.text(slip.clinicName || slip.doctorName || 'Ayurveez Clinic', 14, 15);
    pdf.setFontSize(9.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(216, 180, 95);
    pdf.text(
      `${slip.doctorName}${slip.doctorDegree ? ` · ${slip.doctorDegree}` : ''}${
        slip.doctorRegNumber ? ` · Reg: ${slip.doctorRegNumber}` : ''
      }`,
      14,
      22
    );
    if (slip.clinicAddress || slip.clinicPhone) {
      pdf.setTextColor(220, 232, 226);
      pdf.text(
        `${slip.clinicAddress || ''}${slip.clinicPhone ? ` | Ph: ${slip.clinicPhone}` : ''}`.slice(
          0,
          105
        ),
        14,
        28
      );
    }

    pdf.setTextColor(16, 42, 34);
    pdf.setFontSize(11);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`BILL / SLIP: ${slip.slipNumber}`, 14, 44);
    pdf.setFontSize(9.5);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`Date: ${formatDisplayDate(slip.date)}`, 14, 50);
    pdf.text(`Payment: ${PAYMENT_MODE_LABELS[slip.paymentMode] || slip.paymentMode}`, 14, 55);
    pdf.text(`Patient: ${slip.patientName || 'Walk-in Patient'}`, 120, 50);
    pdf.text(`Phone: ${slip.patientPhone || '—'}`, 120, 55);

    autoTable(pdf, {
      startY: 62,
      head: [['Item', 'Batch', 'Qty', 'Rate', 'GST %', 'Total']],
      body: slip.items.map((li) => [
        li.name,
        li.batchNumber || '—',
        `${li.qty} ${li.unit}`,
        pdfCurrency(li.unitPrice),
        `${li.gstPct}%`,
        pdfCurrency(li.lineTotal),
      ]),
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [13, 59, 46], textColor: [250, 246, 238] },
      alternateRowStyles: { fillColor: [250, 246, 238] },
    });

    const finalY = ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 110) + 8;
    pdf.setFontSize(9.5);
    pdf.text(`Subtotal: ${pdfCurrency(slip.subtotal)}`, 196, finalY, { align: 'right' });
    pdf.text(`Tax (GST): ${pdfCurrency(slip.taxAmount)}`, 196, finalY + 5, { align: 'right' });
    if (slip.discountAmount > 0) {
      pdf.text(`Discount: -${pdfCurrency(slip.discountAmount)}`, 196, finalY + 10, { align: 'right' });
    }
    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(13, 59, 46);
    pdf.text(
      `Grand Total: ${pdfCurrency(slip.grandTotal)}`,
      196,
      finalY + (slip.discountAmount > 0 ? 18 : 13),
      { align: 'right' }
    );

    if (slip.notes) {
      pdf.setFontSize(8.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(74, 100, 91);
      pdf.text(`Note: ${slip.notes}`, 14, finalY + 24);
    }

      pdf.save(`${slip.slipNumber}.pdf`);
    } catch {
      setError('Could not generate PDF bill right now. Please try again.');
    }
  };

  const getReportRows = (): {
    title: string;
    fileBase: string;
    headers: string[];
    rows: Array<Array<string | number>>;
    jsonRows: Array<Record<string, string | number>>;
  } => {
    if (reportType === 'current_stock') {
      const headers = [
        'Name',
        'SKU',
        'Category',
        'Qty',
        'Unit',
        'Reorder Level',
        'Purchase Price',
        'Selling Price',
        'GST %',
        'Stock Value',
        'Expiry Date',
        'Batch #',
        'Rack',
        'Supplier',
        'Tags',
      ];
      const rows = items.map((it) => [
        it.name,
        it.sku || '',
        it.category,
        it.quantity,
        it.unit,
        it.reorderLevel,
        it.purchasePrice,
        it.sellingPrice,
        it.gstPct,
        Math.round(it.quantity * it.purchasePrice * 100) / 100,
        it.expiryDate || '',
        it.batchNumber || '',
        it.rackLocation || '',
        it.supplier || '',
        (it.tags || []).join(', '),
      ]);
      const jsonRows = items.map((it) => ({
        Name: it.name,
        SKU: it.sku || '',
        Category: it.category,
        Quantity: it.quantity,
        Unit: it.unit,
        'Reorder Level': it.reorderLevel,
        'Purchase Price (INR)': it.purchasePrice,
        'Selling Price (INR)': it.sellingPrice,
        'GST %': it.gstPct,
        'Stock Value (INR)': Math.round(it.quantity * it.purchasePrice * 100) / 100,
        'Expiry Date': it.expiryDate || '',
        'Batch No.': it.batchNumber || '',
        Rack: it.rackLocation || '',
        Supplier: it.supplier || '',
        Tags: (it.tags || []).join(', '),
      }));
      return {
        title: `Current Stock Report — ${todayIso}`,
        fileBase: `current-stock-${todayIso}`,
        headers,
        rows,
        jsonRows,
      };
    }

    if (reportType === 'stock_in' || reportType === 'stock_out') {
      const label = reportType === 'stock_in' ? 'Stock In' : 'Stock Out';
      const headers = ['Date', 'Item', 'Qty', 'Prev Qty', 'New Qty', 'Unit Rate', 'Total', 'Reason', 'Slip #'];
      const rows = reportMovements.map((m) => [
        m.date,
        m.itemName,
        m.quantity,
        m.previousQty,
        m.newQty,
        m.unitCost,
        m.totalValue,
        m.reason || '',
        m.slipNumber || '',
      ]);
      const jsonRows = reportMovements.map((m) => ({
        Date: m.date,
        Item: m.itemName,
        Quantity: m.quantity,
        'Previous Qty': m.previousQty,
        'New Qty': m.newQty,
        'Unit Rate (INR)': m.unitCost,
        'Total Value (INR)': m.totalValue,
        Reason: m.reason || '',
        'Slip No.': m.slipNumber || '',
      }));
      return {
        title: `${label} Report (${reportFrom || 'All'} to ${reportTo || 'All'})`,
        fileBase: `${reportType}-report-${todayIso}`,
        headers,
        rows,
        jsonRows,
      };
    }

    const headers = [
      'Slip #',
      'Date',
      'Patient',
      'Phone',
      'Payment',
      'Items',
      'Subtotal',
      'GST',
      'Discount',
      'Grand Total',
    ];
    const rows = reportSlips.map((s) => [
      s.slipNumber,
      s.date,
      s.patientName || 'Walk-in',
      s.patientPhone || '',
      PAYMENT_MODE_LABELS[s.paymentMode] || s.paymentMode,
      s.items.reduce((acc, li) => acc + li.qty, 0),
      s.subtotal,
      s.taxAmount,
      s.discountAmount,
      s.grandTotal,
    ]);
    const jsonRows = reportSlips.map((s) => ({
      'Slip No.': s.slipNumber,
      Date: s.date,
      Patient: s.patientName || 'Walk-in',
      Phone: s.patientPhone || '',
      'Payment Mode': PAYMENT_MODE_LABELS[s.paymentMode] || s.paymentMode,
      'Items Qty': s.items.reduce((acc, li) => acc + li.qty, 0),
      'Subtotal (INR)': s.subtotal,
      'GST (INR)': s.taxAmount,
      'Discount (INR)': s.discountAmount,
      'Grand Total (INR)': s.grandTotal,
    }));
    return {
      title: `Billing Slips Report (${reportFrom || 'All'} to ${reportTo || 'All'})`,
      fileBase: `slips-report-${todayIso}`,
      headers,
      rows,
      jsonRows,
    };
  };

  const exportReportExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const data = getReportRows();
      const ws = XLSX.utils.json_to_sheet(data.jsonRows.length ? data.jsonRows : [{ Notice: 'No records found' }]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Report');
      XLSX.writeFile(wb, `${data.fileBase}.xlsx`);
      flashNotice(`Exported ${data.fileBase}.xlsx`);
    } catch {
      setError('Could not export Excel report right now. Please try again.');
    }
  };

  const exportReportPdf = async () => {
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const data = getReportRows();
      const pdf = new jsPDF({
        orientation: data.headers.length > 9 ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      pdf.setFillColor(13, 59, 46);
      pdf.rect(0, 0, pdf.internal.pageSize.getWidth(), 22, 'F');
      pdf.setTextColor(250, 246, 238);
      pdf.setFontSize(13);
      pdf.setFont('helvetica', 'bold');
      pdf.text(data.title, 12, 11);
      pdf.setFontSize(8.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(216, 180, 95);
      pdf.text(`${doctor.name}${doctor.clinics[0]?.name ? ` · ${doctor.clinics[0].name}` : ''}`, 12, 17);

      autoTable(pdf, {
        startY: 27,
        head: [data.headers],
        body: data.rows.length ? data.rows : [data.headers.map((_, i) => (i === 0 ? 'No records' : ''))],
        styles: { fontSize: 7.5, cellPadding: 2 },
        headStyles: { fillColor: [13, 59, 46], textColor: [250, 246, 238] },
        alternateRowStyles: { fillColor: [250, 246, 238] },
      });
      pdf.save(`${data.fileBase}.pdf`);
      flashNotice(`Exported ${data.fileBase}.pdf`);
    } catch {
      setError('Could not export PDF report right now. Please try again.');
    }
  };

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E4D9BE] text-sm text-[#102A22] focus:outline-none focus:ring-2 focus:ring-[#C49A3B]/50 focus:border-[#0D3B2E]';
  const labelCls = 'block text-[11px] font-semibold uppercase tracking-wider text-[#355248] mb-1';

  const getExpiryBadge = (expiryDate?: string) => {
    const d = daysUntilDate(expiryDate);
    if (d === null) return null;
    if (d < 0) {
      return (
        <span className="px-2 py-0.5 rounded-md border border-rose-300 bg-rose-50 text-rose-800 text-[10px] font-bold uppercase tracking-wider">
          Expired
        </span>
      );
    }
    if (d <= 30) {
      return (
        <span className="px-2 py-0.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 text-[10px] font-bold uppercase tracking-wider">
          Exp in {d}d
        </span>
      );
    }
    if (d <= 60) {
      return (
        <span className="px-2 py-0.5 rounded-md border border-amber-300 bg-amber-50 text-amber-800 text-[10px] font-bold uppercase tracking-wider">
          Exp in {d}d
        </span>
      );
    }
    if (d <= 90) {
      return (
        <span className="px-2 py-0.5 rounded-md border border-[#C49A3B]/50 bg-[#FDF4DF] text-[#7A570F] text-[10px] font-bold uppercase tracking-wider">
          Exp in {d}d
        </span>
      );
    }
    return null;
  };

  const applyExpiryShortcut = (windowFilter: ExpiryFilter) => {
    setActiveTab('stock');
    setStockFilter('all');
    setExpiryFilter((prev) => (prev === windowFilter ? 'all' : windowFilter));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E4D9BE] pb-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E7420]">
            Clinic Management · {doctor.clinics[0]?.name || doctor.name}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#0D3B2E]">
            Inventory &amp; Billing
          </h1>
          <p className="text-xs sm:text-sm text-[#4A645B]">
            Track clinic stock, expiry windows, generate patient bills/slips, and export Excel/PDF reports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('new_bill')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-xs sm:text-sm font-bold cursor-pointer transition-colors"
          >
            <Receipt className="w-4 h-4" />
            <span>New Bill</span>
          </button>
          <button
            type="button"
            onClick={openAddItem}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 text-[#D8B45F]" />
            <span>Add Item</span>
          </button>
        </div>
      </div>

      {/* Notices & Errors */}
      {notice && (
        <div className="p-3.5 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-sm text-[#0D3B2E] font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#1B6650] shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="p-1 rounded-lg hover:bg-rose-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Summary Grid (Mobile-friendly) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setActiveTab('stock');
            setStockFilter('all');
            setExpiryFilter('all');
          }}
          className="text-left p-4 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] cursor-pointer hover:bg-[#134E3C] transition-colors"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#D8B45F]">
            Total Items
          </div>
          <div className="font-display text-3xl font-semibold tabular-nums mt-0.5">
            {kpis.totalItems}
          </div>
          <div className="text-[11px] text-[#D6E4DE] tabular-nums mt-0.5">
            {kpis.totalUnits} total units
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className="text-left p-4 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] cursor-pointer hover:border-[#0D3B2E] transition-colors"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#1B6650]">
            Stock Value
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#0D3B2E] tabular-nums mt-1">
            {formatInr(kpis.stockPurchaseValue)}
          </div>
          <div className="text-[11px] text-[#4A645B] tabular-nums mt-0.5">
            MRP: {formatInr(kpis.stockSellingValue)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('stock');
            setExpiryFilter('all');
            setStockFilter((prev) => (prev === 'low' ? 'all' : 'low'));
          }}
          className={`text-left p-4 rounded-2xl border cursor-pointer transition-colors ${
            stockFilter === 'low' && activeTab === 'stock'
              ? 'bg-[#FDF4DF] border-[#C49A3B]'
              : 'bg-[#FDFBF6] border-[#E4D9BE] hover:border-[#C49A3B]'
          }`}
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9E7420]">
            Low Stock
          </div>
          <div className="font-display text-3xl font-semibold text-[#0D3B2E] tabular-nums mt-0.5">
            {kpis.lowStockCount}
          </div>
          <div className="text-[11px] text-[#4A645B] tabular-nums mt-0.5">
            {kpis.outOfStockCount} out of stock
          </div>
        </button>

        <div className="p-4 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-800">
            Expiring Soon
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <button
              type="button"
              onClick={() => applyExpiryShortcut('30')}
              className={`rounded-lg py-1.5 border text-xs cursor-pointer transition-colors ${
                expiryFilter === '30' && activeTab === 'stock'
                  ? 'bg-rose-700 text-white border-rose-700'
                  : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
              }`}
            >
              <div className="font-bold tabular-nums">{kpis.expiring30}</div>
              <div className="text-[9px] uppercase">30d</div>
            </button>
            <button
              type="button"
              onClick={() => applyExpiryShortcut('60')}
              className={`rounded-lg py-1.5 border text-xs cursor-pointer transition-colors ${
                expiryFilter === '60' && activeTab === 'stock'
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <div className="font-bold tabular-nums">{kpis.expiring60}</div>
              <div className="text-[9px] uppercase">60d</div>
            </button>
            <button
              type="button"
              onClick={() => applyExpiryShortcut('90')}
              className={`rounded-lg py-1.5 border text-xs cursor-pointer transition-colors ${
                expiryFilter === '90' && activeTab === 'stock'
                  ? 'bg-[#9E7420] text-white border-[#9E7420]'
                  : 'bg-[#FDF4DF] text-[#7A570F] border-[#C49A3B]/40 hover:bg-[#F7E8C3]'
              }`}
            >
              <div className="font-bold tabular-nums">{kpis.expiring90}</div>
              <div className="text-[9px] uppercase">90d</div>
            </button>
          </div>
          {kpis.expiredCount > 0 && (
            <button
              type="button"
              onClick={() => applyExpiryShortcut('expired')}
              className="text-[10px] font-semibold text-rose-700 hover:underline cursor-pointer"
            >
              {kpis.expiredCount} already expired →
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab('slips');
            setSlipDateFilter(todayIso);
          }}
          className="text-left p-4 rounded-2xl bg-[#E3EFEA] border border-[#1B6650]/30 cursor-pointer hover:border-[#0D3B2E] transition-colors col-span-1 md:col-span-2"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#1B6650]">
            Today&apos;s Slip Total
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <span className="font-mono text-2xl font-bold text-[#0D3B2E] tabular-nums">
              {formatInr(kpis.todaySlipTotal)}
            </span>
            <span className="text-xs font-semibold text-[#1B6650] tabular-nums">
              {kpis.todaySlipCount} {kpis.todaySlipCount === 1 ? 'slip' : 'slips'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('slips');
            setSlipDateFilter('');
          }}
          className="text-left p-4 rounded-2xl bg-[#FDF4DF] border border-[#C49A3B]/40 cursor-pointer hover:border-[#9E7420] transition-colors col-span-1 md:col-span-2"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9E7420]">
            This Month&apos;s Slip Total
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <span className="font-mono text-2xl font-bold text-[#0D3B2E] tabular-nums">
              {formatInr(kpis.monthSlipTotal)}
            </span>
            <span className="text-xs font-semibold text-[#7A570F] tabular-nums">
              {kpis.monthSlipCount} {kpis.monthSlipCount === 1 ? 'slip' : 'slips'}
            </span>
          </div>
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'stock', label: `Stock (${items.length})`, icon: <Package className="w-4 h-4" /> },
            { id: 'new_bill', label: 'New Bill / Slip', icon: <ShoppingBag className="w-4 h-4" /> },
            { id: 'slips', label: `Slips (${slips.length})`, icon: <Receipt className="w-4 h-4" /> },
            { id: 'reports', label: 'Reports & Export', icon: <FileSpreadsheet className="w-4 h-4" /> },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === t.id
                ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                : 'bg-[#FDFBF6] border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
            }`}
          >
            <span className={activeTab === t.id ? 'text-[#D8B45F]' : 'text-[#1B6650]'}>
              {t.icon}
            </span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 rounded-2xl bg-[#F2EBD9] animate-pulse border border-[#E4D9BE]" />
          ))}
        </div>
      ) : activeTab === 'stock' ? (
        <section className="space-y-4">
          {/* Search & Filters Bar */}
          <div className="p-4 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Search className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search medicine, SKU, batch, tag..."
                className={`${inputCls} pl-9`}
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={inputCls}
              aria-label="Filter by category"
            >
              <option value="all">All Categories</option>
              {INVENTORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as StockFilter)}
              className={inputCls}
              aria-label="Filter by stock status"
            >
              <option value="all">All Stock Status</option>
              <option value="low">Low / Out of Stock</option>
              <option value="out">Out of Stock Only</option>
              <option value="healthy">In Stock (Healthy)</option>
            </select>

            <select
              value={expiryFilter}
              onChange={(e) => setExpiryFilter(e.target.value as ExpiryFilter)}
              className={inputCls}
              aria-label="Filter by expiry window"
            >
              <option value="all">Any Expiry Date</option>
              <option value="expired">Expired</option>
              <option value="30">Expiring in 30 days</option>
              <option value="60">Expiring in 60 days</option>
              <option value="90">Expiring in 90 days</option>
            </select>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-3">
              <Package className="w-8 h-8 text-[#1B6650] mx-auto" />
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  {items.length === 0 ? 'Your clinic inventory is empty' : 'No matching items found'}
                </h2>
                <p className="text-xs text-[#4A645B]">
                  {items.length === 0
                    ? 'Add your medicines, oils, and Panchkarma consumables to track stock, expiry dates, and generate patient bills.'
                    : 'Try clearing search text or switching the stock/expiry filters.'}
                </p>
              </div>
              {items.length === 0 && (
                <button
                  type="button"
                  onClick={openAddItem}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#D8B45F]" />
                  <span>Add First Item</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const qty = Number(item.quantity) || 0;
                const reorder = Number(item.reorderLevel) || 0;
                const isOut = qty <= 0;
                const isLow = !isOut && qty <= reorder;
                const expiryBadge = getExpiryBadge(item.expiryDate);

                return (
                  <article
                    key={item.itemId}
                    className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#C49A3B] transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-display text-xl sm:text-2xl font-semibold text-[#0D3B2E] truncate">
                          {item.name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-md bg-[#F2EBD9] text-[#0D3B2E] text-[10px] font-semibold uppercase tracking-wider">
                          {item.category}
                        </span>
                        {isOut ? (
                          <span className="px-2 py-0.5 rounded-md border border-rose-300 bg-rose-50 text-rose-800 text-[10px] font-bold uppercase tracking-wider">
                            Out of Stock
                          </span>
                        ) : isLow ? (
                          <span className="px-2 py-0.5 rounded-md border border-[#C49A3B]/50 bg-[#FDF4DF] text-[#7A570F] text-[10px] font-bold uppercase tracking-wider">
                            Low Stock
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md border border-[#1B6650]/30 bg-[#E3EFEA] text-[#1B6650] text-[10px] font-bold uppercase tracking-wider">
                            In Stock
                          </span>
                        )}
                        {expiryBadge}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#355248] tabular-nums">
                        <span>
                          Qty:{' '}
                          <strong className={isOut ? 'text-rose-700' : 'text-[#0D3B2E]'}>
                            {qty} {item.unit}
                          </strong>{' '}
                          <span className="text-[#5A736A]">(min {reorder})</span>
                        </span>
                        <span>
                          MRP: <strong className="font-mono text-[#0D3B2E]">{formatInr(item.sellingPrice)}</strong>
                        </span>
                        <span>
                          Cost: <span className="font-mono">{formatInr(item.purchasePrice)}</span>
                        </span>
                        {item.gstPct > 0 && <span>GST: {item.gstPct}%</span>}
                        {item.expiryDate && <span>Exp: {item.expiryDate}</span>}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5A736A]">
                        {item.sku && <span className="font-mono">SKU: {item.sku}</span>}
                        {item.batchNumber && <span className="font-mono">Batch: {item.batchNumber}</span>}
                        {item.rackLocation && (
                          <span className="inline-flex items-center gap-1">
                            <Layers className="w-3 h-3" />
                            Rack: {item.rackLocation}
                          </span>
                        )}
                        {item.supplier && <span>Supplier: {item.supplier}</span>}
                      </div>

                      {item.tags && item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {item.tags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#E4D9BE] text-[10px] font-medium text-[#355248]"
                            >
                              <Tag className="w-2.5 h-2.5 text-[#9E7420]" />
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustModal({
                            item,
                            type: 'stock_in',
                            qty: '',
                            unitCost: String(item.purchasePrice ?? 0),
                            reason: 'Restock purchase',
                            date: getTodayIso(),
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#E3EFEA] border border-[#1B6650]/30 text-[#0D3B2E] hover:bg-[#D2E7DF] text-xs font-semibold cursor-pointer"
                      >
                        <ArrowDownCircle className="w-3.5 h-3.5 text-[#1B6650]" />
                        <span>+ In</span>
                      </button>
                      <button
                        type="button"
                        disabled={qty <= 0}
                        onClick={() =>
                          setAdjustModal({
                            item,
                            type: 'stock_out',
                            qty: '',
                            unitCost: String(item.sellingPrice ?? 0),
                            reason: 'Dispensed at clinic',
                            date: getTodayIso(),
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#FDF4DF] border border-[#C49A3B]/40 text-[#7A570F] hover:bg-[#F7E8C3] text-xs font-semibold cursor-pointer disabled:opacity-40"
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5 text-[#9E7420]" />
                        <span>- Out</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditItem(item)}
                        aria-label={`Edit ${item.name}`}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#0D3B2E]/30 text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Delete ${item.name}`}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : activeTab === 'new_bill' ? (
        <form onSubmit={handleGenerateBill} className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 space-y-5">
            {/* Patient & Bill Info */}
            <div className="p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
              <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                Patient &amp; Bill Details
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Patient Name (optional)</label>
                  <input
                    type="text"
                    value={billPatientName}
                    onChange={(e) => setBillPatientName(e.target.value)}
                    placeholder="Walk-in patient name"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Phone Number (optional)</label>
                  <input
                    type="tel"
                    value={billPatientPhone}
                    onChange={(e) => setBillPatientPhone(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="9876543210"
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Bill Date</label>
                  <input
                    type="date"
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Payment Mode</label>
                  <select
                    value={billPaymentMode}
                    onChange={(e) => setBillPaymentMode(e.target.value as SlipPaymentMode)}
                    className={inputCls}
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="credit">Credit / Due</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Item Picker */}
            <div className="p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-3">
              <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                Add Items from Inventory
              </h2>
              <div className="relative">
                <Search className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={billItemSearch}
                  onChange={(e) => setBillItemSearch(e.target.value)}
                  placeholder="Search available stock to add..."
                  className={`${inputCls} pl-9`}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                {availableBillItems.length === 0 ? (
                  <p className="text-xs text-[#4A645B] sm:col-span-2 py-4 text-center">
                    No in-stock items match your search.
                  </p>
                ) : (
                  availableBillItems.map((it) => (
                    <button
                      key={it.itemId}
                      type="button"
                      onClick={() => addItemToBill(it)}
                      className="text-left p-3 rounded-xl bg-white border border-[#E4D9BE] hover:border-[#0D3B2E] cursor-pointer flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#0D3B2E] truncate">{it.name}</div>
                        <div className="text-[11px] text-[#5A736A] tabular-nums">
                          Stock: {it.quantity} {it.unit} · {formatInr(it.sellingPrice)}
                        </div>
                      </div>
                      <Plus className="w-4 h-4 text-[#1B6650] shrink-0" />
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Bill Line Items */}
            {billLines.length > 0 && (
              <div className="p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-3">
                <h2 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  Selected Items ({billLines.length})
                </h2>
                <div className="space-y-3">
                  {billLines.map((line) => {
                    const lineSub = (Number(line.qty) || 0) * (Number(line.unitPrice) || 0);
                    const lineTotal = lineSub * (1 + (Number(line.gstPct) || 0) / 100);
                    return (
                      <div
                        key={line.itemId}
                        className="p-3.5 rounded-xl bg-white border border-[#E4D9BE] space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-[#0D3B2E]">{line.name}</div>
                            <div className="text-[11px] text-[#5A736A] tabular-nums">
                              Max available: {line.maxQty} {line.unit}
                              {line.batchNumber ? ` · Batch ${line.batchNumber}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeBillLine(line.itemId)}
                            aria-label={`Remove ${line.name}`}
                            className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className={labelCls}>Qty</label>
                            <input
                              type="number"
                              min={0.1}
                              max={line.maxQty}
                              step="any"
                              value={line.qty}
                              onChange={(e) => updateBillLine(line.itemId, { qty: e.target.value })}
                              className={`${inputCls} tabular-nums py-2`}
                            />
                          </div>
                          <div>
                            <label className={labelCls}>Rate (₹)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={line.unitPrice}
                              onChange={(e) => updateBillLine(line.itemId, { unitPrice: e.target.value })}
                              className={`${inputCls} tabular-nums py-2`}
                            />
                          </div>
                          <div>
                            <label className={labelCls}>GST %</label>
                            <input
                              type="number"
                              min={0}
                              max={28}
                              step="0.5"
                              value={line.gstPct}
                              onChange={(e) => updateBillLine(line.itemId, { gstPct: e.target.value })}
                              className={`${inputCls} tabular-nums py-2`}
                            />
                          </div>
                        </div>
                        <div className="text-right text-xs font-mono font-bold text-[#0D3B2E] tabular-nums">
                          Line Total: {formatInr(lineTotal)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Bill Summary Sidebar */}
          <div className="lg:col-span-2">
            <div className="p-5 sm:p-6 rounded-2xl bg-[#0D3B2E] text-[#FAF6EE] space-y-4 lg:sticky lg:top-20">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-semibold">Bill Summary</h2>
                <span className="px-2.5 py-0.5 rounded-md bg-[#134E3C] border border-[#C49A3B]/40 text-[10px] font-bold uppercase tracking-wider text-[#D8B45F]">
                  {PAYMENT_MODE_LABELS[billPaymentMode]}
                </span>
              </div>

              <div className="space-y-2 text-sm text-[#D6E4DE]">
                <div className="flex justify-between gap-2">
                  <span>Items count</span>
                  <span className="font-mono font-semibold text-[#FAF6EE] tabular-nums">
                    {billLines.length}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Subtotal</span>
                  <span className="font-mono font-semibold text-[#FAF6EE] tabular-nums">
                    {formatInr(billTotals.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>GST / Tax</span>
                  <span className="font-mono font-semibold text-[#FAF6EE] tabular-nums">
                    {formatInr(billTotals.taxAmount)}
                  </span>
                </div>
                <div className="pt-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#D8B45F] mb-1">
                    Discount (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={billDiscount}
                    onChange={(e) => setBillDiscount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#134E3C] border border-[#FAF6EE]/20 text-sm text-[#FAF6EE] font-mono tabular-nums focus:outline-none focus:border-[#D8B45F]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#D8B45F] mb-1">
                    Slip Note (optional)
                  </label>
                  <input
                    type="text"
                    value={billNotes}
                    onChange={(e) => setBillNotes(e.target.value)}
                    placeholder="Dosage note or thank you message"
                    className="w-full px-3 py-2 rounded-xl bg-[#134E3C] border border-[#FAF6EE]/20 text-sm text-[#FAF6EE] focus:outline-none focus:border-[#D8B45F]"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-[#FAF6EE]/20 flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold uppercase tracking-wider text-[#D8B45F]">
                  Grand Total
                </span>
                <span className="font-mono text-2xl sm:text-3xl font-bold text-[#FAF6EE] tabular-nums">
                  {formatInr(billTotals.grandTotal)}
                </span>
              </div>

              <button
                type="submit"
                disabled={generatingBill || billLines.length === 0}
                className="w-full py-3.5 rounded-xl bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-sm font-bold cursor-pointer disabled:opacity-50 transition-colors"
              >
                {generatingBill ? 'Generating Bill...' : 'Generate Bill & Deduct Stock'}
              </button>
              <p className="text-[11px] text-[#B6CFC5] text-center">
                Automatically deducts billed items from inventory and opens a downloadable PNG/PDF slip.
              </p>
            </div>
          </div>
        </form>
      ) : activeTab === 'slips' ? (
        <section className="space-y-4">
          <div className="p-4 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-[#9E7420] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={slipSearch}
                onChange={(e) => setSlipSearch(e.target.value)}
                placeholder="Search slip number, patient name, phone, item..."
                className={`${inputCls} pl-9`}
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={slipDateFilter}
                onChange={(e) => setSlipDateFilter(e.target.value)}
                className={`${inputCls} tabular-nums`}
                aria-label="Filter slips by date"
              />
              {slipDateFilter && (
                <button
                  type="button"
                  onClick={() => setSlipDateFilter('')}
                  className="p-2.5 rounded-xl border border-[#E4D9BE] bg-white text-[#0D3B2E] cursor-pointer"
                  aria-label="Clear date filter"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {filteredSlips.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#FDFBF6] border border-dashed border-[#C49A3B]/60 text-center space-y-2">
              <Receipt className="w-8 h-8 text-[#1B6650] mx-auto" />
              <p className="font-display text-2xl font-semibold text-[#0D3B2E]">No slips found</p>
              <p className="text-xs text-[#4A645B]">
                Create a new bill from the &ldquo;New Bill / Slip&rdquo; tab to see saved receipts here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSlips.map((slip) => (
                <article
                  key={slip.slipId}
                  className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0D3B2E] bg-[#F2EBD9] px-2.5 py-0.5 rounded-md">
                        {slip.slipNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#E3EFEA] border border-[#1B6650]/30 text-[10px] font-bold uppercase tracking-wider text-[#1B6650]">
                        {PAYMENT_MODE_LABELS[slip.paymentMode] || slip.paymentMode}
                      </span>
                      <span className="text-xs text-[#5A736A] tabular-nums inline-flex items-center gap-1">
                        <CalendarDays className="w-3.5 h-3.5" />
                        {slip.date}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#0D3B2E]">
                      {slip.patientName || 'Walk-in Patient'}
                      {slip.patientPhone ? ` · ${slip.patientPhone}` : ''}
                    </div>
                    <div className="text-xs text-[#4A645B]">
                      {slip.items.length} item(s): {slip.items.map((i) => `${i.name} (${i.qty})`).join(', ')}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="font-mono text-lg font-bold text-[#0D3B2E] tabular-nums mr-2">
                      {formatInr(slip.grandTotal)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewSlip(slip)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#D8B45F]" />
                      <span>View / Image</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadSlipPdf(slip)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0D3B2E] text-[#0D3B2E] hover:bg-[#0D3B2E]/5 text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-4">
          {/* Report Selector & Export Buttons */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#FDFBF6] border border-[#E4D9BE] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'current_stock', label: 'Current Stock' },
                    { id: 'stock_in', label: 'Stock In' },
                    { id: 'stock_out', label: 'Stock Out' },
                    { id: 'slips', label: 'Slips' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setReportType(r.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                      reportType === r.id
                        ? 'bg-[#0D3B2E] text-[#FAF6EE]'
                        : 'bg-white border border-[#E4D9BE] text-[#0D3B2E] hover:bg-[#F2EBD9]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void exportReportExcel()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B6650] hover:bg-[#134E3C] text-white text-xs font-semibold cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => void exportReportPdf()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#D8B45F]" />
                  <span>Export PDF</span>
                </button>
              </div>
            </div>

            {reportType !== 'current_stock' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E4D9BE]">
                <div>
                  <label className={labelCls}>From Date</label>
                  <input
                    type="date"
                    value={reportFrom}
                    onChange={(e) => setReportFrom(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>To Date</label>
                  <input
                    type="date"
                    value={reportTo}
                    onChange={(e) => setReportTo(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Report Summary Bar */}
          {(() => {
            const reportData = getReportRows();
            const totalValue =
              reportType === 'current_stock'
                ? kpis.stockPurchaseValue
                : reportType === 'slips'
                  ? reportSlips.reduce((acc, s) => acc + (Number(s.grandTotal) || 0), 0)
                  : reportMovements.reduce((acc, m) => acc + (Number(m.totalValue) || 0), 0);

            return (
              <div className="rounded-2xl bg-white border border-[#E4D9BE] overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 bg-[#F2EBD9]/70 border-b border-[#E4D9BE] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#0D3B2E]">
                    {reportData.title} · {reportData.rows.length} rows
                  </span>
                  <span className="font-mono font-bold text-[#0D3B2E] tabular-nums">
                    Total Value: {formatInr(totalValue)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#0D3B2E] text-[#FAF6EE]">
                      <tr>
                        {reportData.headers.map((h) => (
                          <th key={h} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE9DA]">
                      {reportData.rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={reportData.headers.length}
                            className="px-4 py-8 text-center text-[#5A736A]"
                          >
                            No records found for this report filter.
                          </td>
                        </tr>
                      ) : (
                        reportData.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-[#FAF6EE]">
                            {row.map((cell, ci) => (
                              <td key={ci} className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* Add / Edit Item Modal */}
      {itemModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#09261E]/75 flex items-center justify-center p-3 sm:p-4"
          onClick={() => setItemModalOpen(false)}
        >
          <div
            className="bg-[#FAF6EE] rounded-2xl border border-[#E4D9BE] max-w-2xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold">
                {itemForm.itemId ? 'Edit Inventory Item' : 'Add Inventory Item'}
              </h2>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Item / Medicine Name *</label>
                  <input
                    type="text"
                    required
                    value={itemForm.name}
                    onChange={(e) => setItemForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g., Ashwagandha Churna 100g"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Category</label>
                  <select
                    value={itemForm.category}
                    onChange={(e) => setItemForm((p) => ({ ...p, category: e.target.value }))}
                    className={inputCls}
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Unit</label>
                  <select
                    value={itemForm.unit}
                    onChange={(e) => setItemForm((p) => ({ ...p, unit: e.target.value }))}
                    className={inputCls}
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Current Stock Qty *</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={itemForm.quantity}
                    onChange={(e) => setItemForm((p) => ({ ...p, quantity: e.target.value }))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Reorder / Low Stock Alert</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={itemForm.reorderLevel}
                    onChange={(e) => setItemForm((p) => ({ ...p, reorderLevel: e.target.value }))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Purchase Price (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={itemForm.purchasePrice}
                    onChange={(e) => setItemForm((p) => ({ ...p, purchasePrice: e.target.value }))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Selling Price / MRP (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={itemForm.sellingPrice}
                    onChange={(e) => setItemForm((p) => ({ ...p, sellingPrice: e.target.value }))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>GST %</label>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    step="0.5"
                    value={itemForm.gstPct}
                    onChange={(e) => setItemForm((p) => ({ ...p, gstPct: e.target.value }))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Expiry Date</label>
                  <input
                    type="date"
                    value={itemForm.expiryDate}
                    onChange={(e) => setItemForm((p) => ({ ...p, expiryDate: e.target.value }))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>SKU / Code</label>
                  <input
                    type="text"
                    value={itemForm.sku}
                    onChange={(e) => setItemForm((p) => ({ ...p, sku: e.target.value }))}
                    placeholder="AYU-001"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Batch Number</label>
                  <input
                    type="text"
                    value={itemForm.batchNumber}
                    onChange={(e) => setItemForm((p) => ({ ...p, batchNumber: e.target.value }))}
                    placeholder="B-2409"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Supplier</label>
                  <input
                    type="text"
                    value={itemForm.supplier}
                    onChange={(e) => setItemForm((p) => ({ ...p, supplier: e.target.value }))}
                    placeholder="Pharmacy / distributor"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Rack / Shelf Location</label>
                  <input
                    type="text"
                    value={itemForm.rackLocation}
                    onChange={(e) => setItemForm((p) => ({ ...p, rackLocation: e.target.value }))}
                    placeholder="Rack A-2"
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Tags (comma separated)</label>
                  <input
                    type="text"
                    value={itemForm.tagsText}
                    onChange={(e) => setItemForm((p) => ({ ...p, tagsText: e.target.value }))}
                    placeholder="Classical, Fast Moving, Panchkarma"
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Notes</label>
                  <textarea
                    rows={2}
                    value={itemForm.notes}
                    onChange={(e) => setItemForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Storage note or usage reminder..."
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E4D9BE]">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] text-[#0D3B2E] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-5 py-2.5 rounded-xl bg-[#0D3B2E] hover:bg-[#134E3C] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingItem ? 'Saving...' : itemForm.itemId ? 'Save Changes' : 'Add to Inventory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock In / Stock Out Modal */}
      {adjustModal && (
        <div
          className="fixed inset-0 z-50 bg-[#09261E]/75 flex items-center justify-center p-4"
          onClick={() => setAdjustModal(null)}
        >
          <div
            className="bg-[#FAF6EE] rounded-2xl border border-[#E4D9BE] max-w-md w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold">
                {adjustModal.type === 'stock_in' ? 'Stock In' : 'Stock Out'}
              </h2>
              <button
                type="button"
                onClick={() => setAdjustModal(null)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdjustStock} className="p-5 space-y-3">
              <div className="p-3 rounded-xl bg-white border border-[#E4D9BE] text-xs">
                <div className="font-semibold text-[#0D3B2E]">{adjustModal.item.name}</div>
                <div className="text-[#5A736A] tabular-nums">
                  Current Stock: {adjustModal.item.quantity} {adjustModal.item.unit}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Quantity *</label>
                  <input
                    type="number"
                    min={0.1}
                    max={adjustModal.type === 'stock_out' ? adjustModal.item.quantity : 100000}
                    step="any"
                    required
                    value={adjustModal.qty}
                    onChange={(e) => setAdjustModal((p) => (p ? { ...p, qty: e.target.value } : null))}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Rate (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={adjustModal.unitCost}
                    onChange={(e) =>
                      setAdjustModal((p) => (p ? { ...p, unitCost: e.target.value } : null))
                    }
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>Date</label>
                <input
                  type="date"
                  value={adjustModal.date}
                  onChange={(e) => setAdjustModal((p) => (p ? { ...p, date: e.target.value } : null))}
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <label className={labelCls}>Reason / Note</label>
                <input
                  type="text"
                  value={adjustModal.reason}
                  onChange={(e) =>
                    setAdjustModal((p) => (p ? { ...p, reason: e.target.value } : null))
                  }
                  placeholder={adjustModal.type === 'stock_in' ? 'Restock purchase' : 'Dispensed / damaged'}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustModal(null)}
                  className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] text-[#0D3B2E] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjusting}
                  className="px-5 py-2.5 rounded-xl bg-[#0D3B2E] text-[#FAF6EE] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {adjusting ? 'Updating...' : 'Confirm Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#09261E]/75 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-[#FDFBF6] rounded-2xl border border-[#E4D9BE] max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-2xl font-semibold text-[#0D3B2E]">
                  Delete inventory item?
                </h3>
                <p className="text-xs text-[#355248] mt-1">
                  This permanently removes <strong>{deleteTarget.name}</strong> from your stock list.
                  Past bills and stock history remain saved.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2.5 rounded-xl border border-[#E4D9BE] text-[#0D3B2E] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Item'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bill / Slip Preview Modal with PNG Image Download (html2canvas safe hex colors) */}
      {previewSlip && (
        <div
          className="fixed inset-0 z-50 bg-[#09261E]/80 flex items-center justify-center p-3 sm:p-4"
          onClick={() => setPreviewSlip(null)}
        >
          <div
            className="bg-[#FAF6EE] rounded-2xl border border-[#E4D9BE] max-w-2xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#0D3B2E] text-[#FAF6EE] flex items-center justify-between gap-2 no-print">
              <span className="font-mono text-sm font-bold text-[#D8B45F]">
                {previewSlip.slipNumber}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingImage}
                  onClick={() => void handleDownloadSlipImage()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C49A3B] hover:bg-[#D8B45F] text-[#09261E] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{downloadingImage ? 'Saving...' : 'Download Image'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadSlipPdf(previewSlip)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#134E3C] text-[#FAF6EE] border border-[#D8B45F]/40 text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSlip(null)}
                  aria-label="Close preview"
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#134E3C] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto bg-[#F2EBD9]">
              <div
                ref={slipCardRef}
                style={{
                  backgroundColor: '#FFFFFF',
                  color: '#000000',
                  border: '2px solid #000000',
                  borderRadius: '0px',
                  overflow: 'hidden',
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                }}
              >
                {/* Header */}
                <div
                  style={{
                    backgroundColor: '#FFFFFF',
                    color: '#000000',
                    padding: '20px 22px',
                    borderBottom: '2px solid #000000',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: '20px', fontWeight: 800, letterSpacing: '-0.01em', color: '#000000' }}>
                        {previewSlip.clinicName || previewSlip.doctorName}
                      </div>
                      <div style={{ fontSize: '12px', color: '#000000', fontWeight: 600, marginTop: '3px' }}>
                        {previewSlip.doctorName}
                        {previewSlip.doctorDegree ? ` · ${previewSlip.doctorDegree}` : ''}
                      </div>
                      {previewSlip.doctorRegNumber && (
                        <div style={{ fontSize: '11px', color: '#333333', marginTop: '2px' }}>
                          Reg. No.: {previewSlip.doctorRegNumber}
                        </div>
                      )}
                      {previewSlip.clinicAddress && (
                        <div style={{ fontSize: '11px', color: '#333333', marginTop: '2px' }}>
                          {previewSlip.clinicAddress}
                        </div>
                      )}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.16em', color: '#000000', fontWeight: 800 }}>
                        Clinic Bill / Receipt
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 700, fontFamily: 'monospace', color: '#000000', marginTop: '3px' }}>
                        {previewSlip.slipNumber}
                      </div>
                      <div style={{ fontSize: '11px', color: '#333333', marginTop: '2px' }}>
                        {formatDisplayDate(previewSlip.date)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Patient & Payment Meta */}
                <div
                  style={{
                    backgroundColor: '#FFFFFF',
                    padding: '12px 22px',
                    borderBottom: '1px solid #000000',
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '12px',
                    color: '#000000',
                  }}
                >
                  <div>
                    <span style={{ color: '#333333' }}>Patient: </span>
                    <strong style={{ color: '#000000' }}>{previewSlip.patientName || 'Walk-in Patient'}</strong>
                    {previewSlip.patientPhone ? (
                      <span style={{ color: '#333333' }}> · {previewSlip.patientPhone}</span>
                    ) : null}
                  </div>
                  <div>
                    <span
                      style={{
                        backgroundColor: '#FFFFFF',
                        color: '#000000',
                        border: '1px solid #000000',
                        borderRadius: '2px',
                        padding: '2px 8px',
                        fontSize: '10px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                      }}
                    >
                      Paid via {PAYMENT_MODE_LABELS[previewSlip.paymentMode] || previewSlip.paymentMode}
                    </span>
                  </div>
                </div>

                {/* Items Table */}
                <div style={{ padding: '16px 22px', backgroundColor: '#FFFFFF', color: '#000000' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #000000', color: '#000000', textAlign: 'left' }}>
                        <th style={{ padding: '6px 4px', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Item</th>
                        <th style={{ padding: '6px 4px', fontSize: '10px', textTransform: 'uppercase', textAlign: 'right' }}>Qty</th>
                        <th style={{ padding: '6px 4px', fontSize: '10px', textTransform: 'uppercase', textAlign: 'right' }}>Rate</th>
                        <th style={{ padding: '6px 4px', fontSize: '10px', textTransform: 'uppercase', textAlign: 'right' }}>GST</th>
                        <th style={{ padding: '6px 4px', fontSize: '10px', textTransform: 'uppercase', textAlign: 'right' }}>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewSlip.items.map((li, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #CCCCCC' }}>
                          <td style={{ padding: '8px 4px' }}>
                            <div style={{ fontWeight: 700, color: '#000000' }}>{li.name}</div>
                            {li.batchNumber && (
                              <div style={{ fontSize: '10px', color: '#333333' }}>Batch: {li.batchNumber}</div>
                            )}
                          </td>
                          <td style={{ padding: '8px 4px', textAlign: 'right', whiteSpace: 'nowrap', color: '#000000' }}>
                            {li.qty} {li.unit}
                          </td>
                          <td style={{ padding: '8px 4px', textAlign: 'right', fontFamily: 'monospace', whiteSpace: 'nowrap', color: '#000000' }}>
                            ₹{li.unitPrice.toFixed(2)}
                          </td>
                          <td style={{ padding: '8px 4px', textAlign: 'right', whiteSpace: 'nowrap', color: '#000000' }}>
                            {li.gstPct}%
                          </td>
                          <td style={{ padding: '8px 4px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, whiteSpace: 'nowrap', color: '#000000' }}>
                            ₹{li.lineTotal.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Totals */}
                  <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px dashed #000000', fontSize: '12px', color: '#000000' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ color: '#333333' }}>Subtotal</span>
                      <span style={{ fontFamily: 'monospace', color: '#000000' }}>₹{previewSlip.subtotal.toFixed(2)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ color: '#333333' }}>GST / Tax</span>
                      <span style={{ fontFamily: 'monospace', color: '#000000' }}>₹{previewSlip.taxAmount.toFixed(2)}</span>
                    </div>
                    {previewSlip.discountAmount > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', color: '#000000' }}>
                        <span>Discount</span>
                        <span style={{ fontFamily: 'monospace' }}>-₹{previewSlip.discountAmount.toFixed(2)}</span>
                      </div>
                    )}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        marginTop: '10px',
                        paddingTop: '10px',
                        borderTop: '2px solid #000000',
                      }}
                    >
                      <span style={{ fontSize: '13px', fontWeight: 800, color: '#000000', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Grand Total
                      </span>
                      <span style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'monospace', color: '#000000' }}>
                        ₹{previewSlip.grandTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {previewSlip.notes && (
                    <div
                      style={{
                        marginTop: '14px',
                        padding: '8px 12px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #000000',
                        borderRadius: '0px',
                        fontSize: '11px',
                        color: '#000000',
                      }}
                    >
                      <strong>Note:</strong> {previewSlip.notes}
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: '16px',
                      textAlign: 'center',
                      fontSize: '10px',
                      color: '#333333',
                      borderTop: '1px solid #CCCCCC',
                      paddingTop: '10px',
                    }}
                  >
                    Ayurveez Connect · Computer-generated clinic bill &amp; receipt · Thank you for visiting
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
