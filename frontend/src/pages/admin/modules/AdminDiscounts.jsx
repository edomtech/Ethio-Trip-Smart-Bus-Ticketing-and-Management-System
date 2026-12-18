import React, { useState, useEffect } from 'react';
import { FaPlus, FaEdit, FaTrash, FaTimes, FaSave, FaPowerOff, FaClock } from 'react-icons/fa';
import { discountAPI } from '../../../utils/api';
import DataTable from '../../../components/DataTable';
import { useNotification } from '../../../contexts/NotificationContext';
import { MESSAGES } from '../../../constants/messages';
import { useTranslation } from '../../../i18n';

const EMPTY = {
  code: '',
  name: '',
  discountType: 'percentage',
  discountValue: '',
  tripType: 'round',
  minAmount: '',
  durationDays: '30',
  isActive: true,
  holidayTag: 'None',
  showOnHomePage: false,
};

const getDiscountState = (d) => {
  const now = new Date();
  const start = d?.startDate ? new Date(d.startDate) : null;
  const end = d?.endDate ? new Date(d.endDate) : null;
  const isExpired = Boolean(end && !isNaN(end.getTime()) && end < now);
  const isScheduled = Boolean(start && !isNaN(start.getTime()) && start > now);
  const isActiveNow = Boolean(d?.isActive) && !isExpired && !isScheduled;

  const stayDays = d?.durationDays
    ? Number(d.durationDays)
    : (start && end && !isNaN(start.getTime()) && !isNaN(end.getTime()))
      ? Math.max(1, Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)))
      : 30;

  const daysLeft = end && !isNaN(end.getTime())
    ? Math.ceil((end.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
    : stayDays;

  let reason = '';
  if (!d?.isActive) reason = 'Disabled';
  else if (isExpired) reason = 'Expired';
  else if (isScheduled) reason = 'Scheduled';

  return { isActiveNow, isExpired, isScheduled, stayDays, daysLeft, end, reason };
};

const AdminDiscounts = () => {
  const { t } = useTranslation();
  const notify = useNotification();
  const [discounts, setDiscounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpenedAt, setModalOpenedAt] = useState(() => Date.now());

  const load = async () => {
    setLoading(true);
    try {
      const data = await discountAPI.getAll();
      setDiscounts(data || []);
    } catch (err) {
      notify.notifyError(err, MESSAGES.reports?.loadFailed || t('admin.loadFailed', 'Failed to load data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openAdd = () => {
    setForm(EMPTY);
    setModalOpenedAt(Date.now());
    setModal('add');
  };

  const openEdit = (d) => {
    const state = getDiscountState(d);
    setForm({
      code: d.code,
      name: d.name,
      discountType: d.discountType,
      discountValue: d.discountValue,
      tripType: d.tripType,
      minAmount: d.minAmount,
      durationDays: String(state.stayDays),
      isActive: d.isActive,
      holidayTag: d.holidayTag || 'None',
      showOnHomePage: Boolean(d.showOnHomePage),
    });
    setModalOpenedAt(Date.now());
    setModal(d);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.code?.trim()) {
      notify.warning(MESSAGES.discount?.codeRequired || t('forms.required', 'Required'));
      return;
    }
    if (!form.name?.trim()) {
      notify.warning(MESSAGES.discount?.nameRequired || t('forms.required', 'Required'));
      return;
    }
    const numericVal = Number(form.discountValue);
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      notify.warning({ title: 'Invalid Discount Value', description: 'Please enter a discount value greater than 0.' });
      return;
    }
    if (form.discountType === 'percentage' && numericVal > 100) {
      notify.warning({ title: 'Invalid Percentage', description: 'Percentage discount cannot exceed 100%.' });
      return;
    }
    const numericDays = Number(form.durationDays);
    if (!Number.isFinite(numericDays) || numericDays < 1) {
      notify.warning({ title: 'Duration Required', description: 'Please specify how many days this discount stays active (minimum 1 day).' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        discountValue: numericVal,
        minAmount: form.minAmount ? Number(form.minAmount) : 0,
        durationDays: Math.round(numericDays),
      };
      if (modal === 'add') {
        await discountAPI.create(payload);
        notify.success(MESSAGES.discount?.created || MESSAGES.common.saved);
      } else {
        await discountAPI.update(modal._id, payload);
        notify.success(MESSAGES.discount?.updated || MESSAGES.common.saved);
      }
      setModal(null);
      load();
    } catch (err) {
      notify.notifyError(err, MESSAGES.discount?.saveFailed || t('common.error', 'Error'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (d) => {
    setTogglingId(d._id);
    try {
      await discountAPI.toggle(d._id);
      if (!d.isActive) {
        notify.success({ title: 'Discount Activated', description: 'This discount is now active. Any other active discount for your company has been paused.' });
      }
      await load();
    } catch (err) {
      notify.notifyError(err, MESSAGES.discount?.saveFailed || t('common.error', 'Error'));
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (discount) => {
    const id = discount?._id;
    const name = discount?.name || discount?.code || '';

    const confirmed = await notify.confirm({
      title: t('admin.deleteDiscountTitle', 'Delete Discount?'),
      message: `${t('admin.confirmDelete', 'Are you sure you want to delete')} ${name ? `"${name}"` : t('admin.thisDiscount', 'this discount offer')}?`,
      description: t('admin.deleteDiscountDesc', 'Passengers will no longer be able to use this promotion code. This action cannot be undone.'),
      confirmLabel: t('common.delete', 'Delete'),
      cancelLabel: t('common.cancel', 'Cancel'),
      variant: 'danger',
    });
    if (!confirmed) return;

    setDeletingId(id);
    try {
      await discountAPI.delete(id);
      setDiscounts((prev) => prev.filter((d) => d._id !== id));
      load();
    } catch (err) {
      notify.notifyError(err, MESSAGES.discount?.deleteFailed || t('common.error', 'Error'));
    } finally {
      setDeletingId(null);
    }
  };

  const filteredDiscounts = discounts.filter((d) => {
    const state = getDiscountState(d);
    if (statusFilter === 'active' && !state.isActiveNow) return false;
    if (statusFilter === 'inactive' && state.isActiveNow) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (d.code || '').toLowerCase().includes(q) || (d.name || '').toLowerCase().includes(q);
  });

  const columns = [
    {
      header: t('admin.promoCode', 'Promo Code'),
      render: (d) => (
        <span className="font-extrabold text-indigo-700 bg-indigo-100 px-2.5 py-1 rounded-md text-[0.85rem] font-mono">
          {d.code}
        </span>
      ),
    },
    {
      header: t('admin.promotionName', 'Promotion Name'),
      render: (d) => (
        <div>
          <div className="font-bold text-slate-900">{d.name}</div>
          <div className="text-xs text-slate-500">
            {d.tripType === 'round'
              ? `🔄 ${t('admin.roundTripOnly', 'Round-Trip Bookings Only')}`
              : d.tripType === 'oneway'
                ? `🚌 ${t('admin.oneWayOnly', 'One-Way Bookings Only')}`
                : `✈️ ${t('admin.allTripTypes', 'All Trip Types')}`}
          </div>
        </div>
      ),
    },
    {
      header: t('admin.discountAmount', 'Discount Amount'),
      render: (d) => (
        <span className="font-extrabold text-emerald-600 text-[0.9rem]">
          {d.discountType === 'percentage' ? `${d.discountValue}% ${t('admin.off', 'OFF')}` : `ETB ${d.discountValue} ${t('admin.flatOff', 'FLAT OFF')}`}
        </span>
      ),
    },
    {
      header: t('admin.minFare', 'Min Fare'),
      render: (d) => <span className="font-semibold text-slate-700">ETB {d.minAmount || 0}</span>,
    },
    {
      header: t('admin.stayDuration', 'Stay Duration'),
      render: (d) => {
        const state = getDiscountState(d);
        return (
          <div className="space-y-0.5">
            <div className="font-bold text-slate-800 text-[0.82rem] flex items-center gap-1">
              <FaClock className="text-indigo-500 text-[11px]" />
              <span>{state.stayDays} {state.stayDays === 1 ? t('common.day', 'day') : t('common.days', 'days')}</span>
            </div>
            <div className={`text-[0.7rem] font-semibold ${state.isExpired ? 'text-red-500' : 'text-slate-500'}`}>
              {state.isExpired
                ? t('admin.expired', 'Expired')
                : `${state.daysLeft} ${state.daysLeft === 1 ? 'day' : 'days'} left`}
              {state.end ? ` · ${state.end.toLocaleDateString()}` : ''}
            </div>
          </div>
        );
      },
    },
    {
      header: t('common.status', 'Status'),
      render: (d) => {
        const state = getDiscountState(d);
        return (
          <div className="flex flex-col items-start gap-0.5">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
              state.isActiveNow
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${state.isActiveNow ? 'bg-emerald-500' : 'bg-red-500'}`} />
              {state.isActiveNow ? t('admin.activeNow', 'Active Now') : t('admin.notActive', 'Not Active')}
            </span>
          </div>
        );
      },
    },
    {
      header: t('common.actions', 'Actions'),
      render: (d) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => handleToggle(d)}
            disabled={togglingId === d._id}
            title={d.isActive ? 'Deactivate discount' : 'Activate discount'}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[0.74rem] font-bold cursor-pointer border-none transition-colors disabled:opacity-60 ${
              d.isActive
                ? 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <FaPowerOff /> {d.isActive ? t('admin.pause', 'Pause') : t('admin.activate', 'Activate')}
          </button>
          <button type="button" onClick={() => openEdit(d)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 text-[0.76rem] font-bold cursor-pointer border-none transition-colors">
            <FaEdit /> {t('common.edit', 'Edit')}
          </button>
          <button type="button" onClick={() => handleDelete(d)} disabled={deletingId === d._id} aria-label={`Delete discount ${d.code || ''}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 text-[0.76rem] font-bold cursor-pointer border-none transition-colors disabled:opacity-60 disabled:cursor-not-allowed">
            <FaTrash /> {deletingId === d._id ? t('common.deleting', 'Deleting…') : t('common.delete', 'Delete')}
          </button>
        </div>
      ),
    },
  ];

  const previewDays = Math.max(1, Number(form.durationDays) || 30);
  const previewExpiry = new Date(modalOpenedAt + previewDays * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 bg-white rounded-2xl border border-slate-200 px-4 py-3">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
            statusFilter === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
        >
          {t('common.all', 'All')}
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('active')}
          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
            statusFilter === 'active'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
          }`}
        >
          ● {t('admin.activeNow', 'Active Now')}
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('inactive')}
          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
            statusFilter === 'inactive'
              ? 'bg-red-600 text-white border-red-600'
              : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
          }`}
        >
          ○ {t('admin.notActive', 'Not Active')}
        </button>
      </div>

      <DataTable
        columns={columns}
        data={filteredDiscounts}
        loading={loading}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder={t('admin.searchPromoPlaceholder', 'Search promo codes or names...')}
        emptyMessage={t('admin.noDiscountsFound', "No discounts configured. Click 'Add Discount' to create your first promotion.")}
        actions={
          <button onClick={openAdd} className="inline-flex items-center gap-2 px-3.5 py-2 bg-gradient-to-r from-emerald-500 to-emerald-700 text-white border-none rounded-xl font-extrabold text-[0.82rem] cursor-pointer shadow-[0_3px_10px_rgba(16,185,129,0.3)] transition-all hover:-translate-y-px">
            <FaPlus /> {t('admin.addDiscount', 'Add Discount')}
          </button>
        }
      />

      {modal && (
        <div className="fixed inset-0 bg-[#0f0728]/60 flex items-center justify-center z-[1000] p-5">
          <div className="bg-white rounded-[18px] w-full max-w-[490px] max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="bg-gradient-to-br from-indigo-600 to-indigo-800 px-5 py-[18px] flex justify-between items-center">
              <div>
                <div className="text-indigo-200 text-[0.7rem] font-extrabold uppercase">
                  {t('admin.promotionsDiscounts', 'Promotions & Discounts')}
                </div>
                <h3 className="text-white m-0 font-extrabold">
                  {modal === 'add' ? t('admin.createDiscount', 'Create Promotional Discount') : t('admin.editDiscount', 'Edit Discount')}
                </h3>
              </div>
              <button
                onClick={() => setModal(null)}
                className="bg-white/15 border-none text-white w-[30px] h-[30px] rounded-full cursor-pointer flex items-center justify-center hover:bg-white/25 transition-colors"
              >
                <FaTimes />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('admin.promoCode', 'Discount Code')} *</label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder=""
                    required
                    className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] font-extrabold uppercase focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('admin.eligibleTripType', 'Eligible Trip Type')}</label>
                  <select
                    value={form.tripType}
                    onChange={(e) => setForm({ ...form, tripType: e.target.value })}
                    className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-indigo-400"
                  >
                    <option value="round">{t('admin.roundTripOnly', 'Round-Trip Only')}</option>
                    <option value="all">{t('admin.allTripTypes', 'All Trips')}</option>
                    <option value="oneway">{t('admin.oneWayOnly', 'One-Way Only')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('admin.promotionName', 'Promotion Name')} *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder=""
                  required
                  className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('admin.calculation', 'Discount Calculation')}</label>
                  <select
                    value={form.discountType}
                    onChange={(e) => setForm({ ...form, discountType: e.target.value })}
                    className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-indigo-400"
                  >
                    <option value="percentage">{t('admin.percentageOff', 'Percentage')}</option>
                    <option value="fixed">{t('admin.fixedOff', 'Fixed ETB')}</option>
                  </select>
                </div>
                <div>
                  <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">
                    {form.discountType === 'percentage' ? t('admin.percentageVal', 'Percentage Value') : t('admin.fixedVal', 'Fixed Amount ETB')} *
                  </label>
                  <input
                    type="number"
                    value={form.discountValue}
                    onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                    required
                    min="1"
                    max={form.discountType === 'percentage' ? '100' : undefined}
                    className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] font-bold focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">
                    {t('admin.minTotalFare', 'Min Fare Threshold')}
                  </label>
                  <input
                    type="number"
                    value={form.minAmount}
                    onChange={(e) => setForm({ ...form, minAmount: e.target.value })}
                    placeholder="0"
                    min="0"
                    className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="text-[0.75rem] font-bold text-indigo-600 block mb-1">
                    {t('admin.stayDaysLabel', 'Stay Duration Days')} *
                  </label>
                  <input
                    type="number"
                    value={form.durationDays}
                    onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                    required
                    min="1"
                    max="3650"
                    className="w-full px-3 py-2 border-[1.5px] border-indigo-200 bg-indigo-50/40 rounded-lg text-[0.9rem] font-extrabold focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-[10px] text-slate-500 font-medium block mt-0.5">
                    {t('admin.staysActiveUntil', 'Active until')} {previewExpiry}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-[0.75rem] font-bold text-amber-600 block mb-1">
                  🎉 {t('admin.holidayTag', 'Holiday Event Tag')}
                </label>
                <select
                  value={form.holidayTag}
                  onChange={(e) => setForm({ ...form, holidayTag: e.target.value, showOnHomePage: e.target.value !== 'None' ? true : form.showOnHomePage })}
                  className="w-full px-3 py-2 border-[1.5px] border-amber-200 bg-amber-50/50 rounded-lg text-[0.9rem] font-bold focus:outline-none focus:border-amber-500"
                >
                  <option value="None">{t('admin.noneRegular', 'Regular Discount')}</option>
                  <option value="Easter">{t('admin.easterOffer', 'Easter Special Offer')}</option>
                  <option value="Christmas">{t('admin.christmasOffer', 'Christmas Special Offer')}</option>
                  <option value="New Year">{t('admin.newYearOffer', 'New Year Special Offer')}</option>
                  <option value="Eid">{t('admin.eidOffer', 'Eid Mubarak Offer')}</option>
                  <option value="Epiphany / Timket">{t('admin.timketOffer', 'Timket Offer')}</option>
                  <option value="Holiday Special">{t('admin.otherHolidayOffer', 'Other Holiday Ceremony')}</option>
                </select>
              </div>

              <div className="space-y-2 mt-1">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="showOnHomeCheck"
                    checked={form.showOnHomePage}
                    onChange={(e) => setForm({ ...form, showOnHomePage: e.target.checked })}
                    className="w-4 h-4 text-emerald-600 rounded"
                  />
                  <label htmlFor="showOnHomeCheck" className="text-[0.85rem] font-bold text-emerald-700 cursor-pointer">
                    ✨ {t('admin.showOnHome', 'Display this special offer banner on the Home Page')}
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="activeCheck"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    className="w-4 h-4 text-indigo-600 rounded"
                  />
                  <label htmlFor="activeCheck" className="text-[0.85rem] font-semibold text-slate-700 cursor-pointer">
                    {t('admin.activeDiscountNotice', 'Active discount')}
                  </label>
                </div>
              </div>

              <div className="flex gap-2.5 mt-3">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="flex-1 py-2.5 border-[1.5px] border-slate-200 rounded-lg bg-white text-slate-500 font-bold cursor-pointer hover:bg-slate-50 transition-colors"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-[2] py-2.5 border-none rounded-lg bg-indigo-600 text-white font-extrabold cursor-pointer flex items-center justify-center gap-1.5 hover:bg-indigo-700 transition-colors disabled:opacity-70"
                >
                  <FaSave /> {saving ? t('common.saving', 'Saving...') : modal === 'add' ? t('admin.savePromotion', 'Save Promotion') : t('admin.updateDiscount', 'Update Discount')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDiscounts;
