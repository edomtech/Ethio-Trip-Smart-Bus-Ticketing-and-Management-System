import React, { useState, useEffect } from 'react';
import { FaPlus, FaEdit, FaTrash, FaTimes, FaSave } from 'react-icons/fa';
import { busAPI } from '../../../utils/api';
import DataTable from '../../../components/DataTable';
import { useNotification } from '../../../contexts/NotificationContext';
import { MESSAGES } from '../../../constants/messages';
import { useTranslation } from '../../../i18n';
import { BUS_TYPES, ALL_BUS_AMENITIES, getBusTypeSpec, getBusFeatures } from '../../../constants/busTypes';

const EMPTY = { busNumber: '', plateNumber: '', type: '', capacity: '', status: 'active', amenities: [], description: '' };

const AdminBuses = () => {
  const { t } = useTranslation();
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);  
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const notify = useNotification();

  const load = async () => {
    setLoading(true);
    try {
      const data = await busAPI.getAll();
      setBuses(data || []);
    } catch (err) {
      notify.notifyError(err, MESSAGES.reports.loadFailed);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openAdd = () => { setForm(EMPTY); setModal('add'); };
  const openEdit = (bus) => {
    const resolvedType = bus.type || 'Standard';
    setForm({
      busNumber: bus.busNumber || '',
      plateNumber: bus.plateNumber || '',
      type: resolvedType,
      capacity: bus.capacity || '',
      status: bus.status || 'active',
      amenities: getBusFeatures({ ...bus, type: resolvedType }),
      description: bus.description || getBusTypeSpec(resolvedType).tagline,
    });
    setModal(bus);
  };

  const handleTypeChange = (selectedType) => {
    if (!selectedType) {
      setForm((prev) => ({ ...prev, type: '', amenities: [], description: '' }));
      return;
    }
    const spec = getBusTypeSpec(selectedType);
    setForm((prev) => ({
      ...prev,
      type: selectedType,
      amenities: [...spec.features],
      description: spec.tagline,
    }));
  };

  const toggleAmenity = (feature) => {
    setForm((prev) => {
      const current = Array.isArray(prev.amenities) ? prev.amenities : [];
      const exists = current.includes(feature);
      return {
        ...prev,
        amenities: exists ? current.filter((item) => item !== feature) : [...current, feature],
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.busNumber?.trim()) {
      notify.warning({ title: 'Bus Name Required', description: 'Please enter the bus name or model.' });
      return;
    }
    if (!form.plateNumber?.trim()) {
      notify.warning(MESSAGES.bus.plateRequired);
      return;
    }
    if (!form.type) {
      notify.warning({ title: 'Bus Type Required', description: 'Please select Standard, Luxury, or VIP bus type.' });
      return;
    }
    setSaving(true);
    try {
      const resolvedType = form.type || 'Standard';
      const spec = getBusTypeSpec(resolvedType);
      const payload = {
        ...form,
        type: resolvedType,
        capacity: form.capacity ? Number(form.capacity) : 45,
        amenities: Array.isArray(form.amenities) ? form.amenities : spec.features,
        description: form.description?.trim() || spec.tagline,
      };
      if (modal === 'add') {
        await busAPI.create(payload);
        notify.success(MESSAGES.bus.added);
      } else {
        await busAPI.update(modal._id, payload);
        notify.success(MESSAGES.bus.updated);
      }
      setModal(null);
      load();
    } catch (err) {
      notify.notifyError(err, MESSAGES.bus.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (bus) => {
    const id = bus?._id;
    const name = bus?.busNumber || bus?.plateNumber || '';

    const confirmed = await notify.confirm({
      title: t('delete bus', 'Delete Bus?'),
      message: `${t('are you sure you want to delete', 'Are you sure you want to delete')} ${name ? `"${name}"` : t('this bus', 'this bus')}?`,
      description: t('this action cannot be undone', 'This action cannot be undone.'),
      confirmLabel: t('common.delete', 'Delete'),
      cancelLabel: t('common.cancel', 'Cancel'),
      variant: 'danger',
    });
    if (!confirmed) return;

    setDeletingId(id);
    try {
      await busAPI.delete(id);
      setBuses((prev) => prev.filter((b) => b._id !== id));
      load();
    } catch (err) {
      notify.notifyError(err, MESSAGES.bus.deleteFailed);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredBuses = buses.filter((b) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      (b.busNumber || '').toLowerCase().includes(q) ||
      (b.plateNumber || '').toLowerCase().includes(q) ||
      (b.type || '').toLowerCase().includes(q)
    );
  });

  const columns = [
    {
      header: t('buses.busNumber', 'Bus Name'),
      render: (bus) => (
        <div>
          <div className="font-extrabold text-slate-900">{bus.busNumber}</div>
        </div>
      ),
    },
    {
      header: t('buses.plateNumber', 'Plate Number'),
      render: (bus) => (
        <span className="font-mono font-extrabold bg-slate-50 text-slate-800 px-2.5 py-1 rounded-md border-[1.5px] border-slate-300 text-[0.82rem] inline-block tracking-wide">
          {bus.plateNumber || t('not set', 'Not Set')}
        </span>
      ),
    },
    {
      header: t('buses.type', 'Type'),
      render: (bus) => {
        const spec = getBusTypeSpec(bus.type);
        const features = getBusFeatures(bus);
        return (
          <div className="space-y-1">
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[0.72rem] font-extrabold border ${spec.badgeClass}`}>
              {t(bus.type || 'Standard', bus.type || 'Standard')}
            </span>
            <div className="text-[0.68rem] text-slate-500">
              {features.length} {t('buses.featuresIncluded', 'features included')}
            </div>
          </div>
        );
      },
    },
    {
      header: t('buses.capacity', 'Capacity'),
      render: (bus) => <span className="font-bold text-slate-700">{bus.capacity} {t('seats', 'seats')}</span>,
    },
    {
      header: t('common.status', 'Status'),
      render: (bus) => {
        const statusClass = (bus.status || 'active').toLowerCase();
        return (
          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.72rem] font-extrabold capitalize border ${
            statusClass === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
            statusClass === 'maintenance' || statusClass === 'pending' ? 'bg-amber-50 text-amber-700 border-amber-200' :
            'bg-red-50 text-red-600 border-red-200'
          }`}>
            {t(bus.status, bus.status)}
          </span>
        );
      },
    },
    {
      header: t('common.actions', 'Actions'),
      render: (bus) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <button onClick={() => openEdit(bus)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 text-[0.76rem] font-bold cursor-pointer border-none transition-colors">
            <FaEdit /> {t('common.edit', 'Edit')}
          </button>
          <button onClick={() => handleDelete(bus)} disabled={deletingId === bus._id} aria-label={`Delete ${bus.busNumber || 'bus'}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 text-[0.76rem] font-bold cursor-pointer border-none transition-colors">
            <FaTrash /> {deletingId === bus._id ? t('common.deleting', 'Deleting…') : t('common.delete', 'Delete')}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <DataTable
        columns={columns}
        data={filteredBuses}
        loading={loading}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder={t('search bus fleet by model or type...', 'Search bus fleet by model or type...')}
        emptyMessage={t('no buses found in your company fleet', "No buses found in your company fleet. Click 'Add Bus' to register one.")}
        actions={
          <button onClick={openAdd} className="inline-flex items-center gap-2 px-3.5 py-2 bg-gradient-to-r from-emerald-500 to-emerald-700 text-white border-none rounded-xl font-extrabold text-[0.82rem] cursor-pointer shadow-[0_3px_10px_rgba(16,185,129,0.3)] transition-all hover:-translate-y-px">
            <FaPlus /> {t('buses.addBusBtn', 'Add Bus')}
          </button>
        }
      />

      {modal !== null && (
        <div
          onClick={() => setModal(null)}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[1000] p-4 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[18px] w-full max-w-[540px] max-h-[92vh] overflow-y-auto shadow-2xl"
          >
            <div className="bg-gradient-to-br from-eb-green to-[#046623] px-5 py-[18px] flex justify-between items-center">
              <div>
                <div className="text-eb-yellow text-[0.7rem] font-extrabold uppercase">{t('fleet management', 'Fleet Management')}</div>
                <h3 className="text-white m-0 font-extrabold">
                  {modal === 'add' ? t('buses.addBusBtn', 'Add New Bus') : `${t('common.edit', 'Edit')} ${modal.busNumber}`}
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
              <div>
                <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('buses.busNumber', 'Bus Name')} *</label>
                <input
                  type="text"
                  value={form.busNumber}
                  onChange={(e) => setForm({ ...form, busNumber: e.target.value })}
                  placeholder=""
                  required
                  className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-eb-green"
                />
              </div>
              <div>
                <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('buses.plateNumber', 'Bus Plate Number')} *</label>
                <input
                  type="text"
                  value={form.plateNumber}
                  onChange={(e) => setForm({ ...form, plateNumber: e.target.value })}
                  placeholder=""
                  required
                  className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-eb-green"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('buses.type', 'Bus Type')} *</label>
                  <select
                    value={form.type}
                    onChange={(e) => handleTypeChange(e.target.value)}
                    required
                    className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-eb-green"
                  >
                    <option value="">{t('buses.selectType', 'Select Bus Type')}</option>
                    {BUS_TYPES.map((item) => (
                      <option key={item} value={item}>{t(item, item)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('buses.capacity', 'Capacity')}</label>
                  <input
                    type="number"
                    value={form.capacity ?? ''}
                    placeholder=""
                    onChange={(e) => setForm({ ...form, capacity: e.target.value === '' ? '' : Number(e.target.value) })}
                    min={10}
                    max={80}
                    className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-eb-green"
                  />
                </div>
              </div>

              {form.type && (
                <div>
                  <label className="text-[0.75rem] font-bold text-slate-500 block mb-1.5">
                    {t('buses.amenities', 'Amenities')}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_BUS_AMENITIES.map((feat) => {
                      const selectedAmenities = Array.isArray(form.amenities) ? form.amenities : [];
                      const checked = selectedAmenities.includes(feat);
                      return (
                        <label
                          key={feat}
                          className={`inline-flex items-center gap-1.5 text-[0.74rem] px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                            checked
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-bold'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAmenity(feat)}
                            className="w-3.5 h-3.5 accent-emerald-600 rounded shrink-0"
                          />
                          <span>{feat}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <div>
                <label className="text-[0.75rem] font-bold text-slate-500 block mb-1">{t('common.status', 'Status')}</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full px-3 py-2 border-[1.5px] border-slate-200 rounded-lg text-[0.9rem] focus:outline-none focus:border-eb-green"
                >
                  {['active', 'maintenance', 'inactive'].map((s) => (
                    <option key={s} value={s}>{t(s, s)}</option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 bg-gradient-to-br from-eb-green to-[#046623] text-white border-none rounded-[10px] font-extrabold cursor-pointer flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-70"
              >
                <FaSave /> {saving ? t('common.saving', 'Saving...') : modal === 'add' ? t('buses.addBusBtn', 'Add Bus') : t('common.saveChanges', 'Save Changes')}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminBuses;
