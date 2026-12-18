import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaBus, FaSearch, FaFilter, FaInfoCircle, FaCheckCircle, FaTimes, FaChair, FaArrowRight, FaWifi, FaTv, FaPlug, FaSnowflake } from 'react-icons/fa';
import MainLayout from '../layouts/MainLayout';
import { busAPI } from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n';
import { getBusTypeSpec, getBusFeatures } from '../constants/busTypes';

const COMPANY_BUS_IMAGES = {
  'Selam Bus Line': '/images/selam_bus.png',
  'Selam Bus': '/images/selam_bus.png',
  'Sky Bus': '/images/sky_bus_real.webp',
  'Sky Bus Line': '/images/sky_bus_real.webp',
  'Zemen Bus': '/images/zemen_bus.png',
  'Zemen Express': '/images/zemen_bus.png',
  'Abay Bus': '/images/abay_bus.png',
  'Abay Bus Transport': '/images/abay_bus.png',
  'Habesha Bus': '/images/habesha_bus.png',
  'Habesha Bus Express': '/images/habesha_bus.png',
};

const FALLBACK_BUSES = [
  {
    _id: 'b1',
    busNumber: 'Selam VIP Coach',
    plateNumber: '3-A10101-ET',
    type: 'VIP',
    capacity: 45,
    image: '/images/selam_bus.png',
    companyId: { companyName: 'Selam Bus Line', rating: 4.9, logo: '/logos/selam_bus.png' },
    status: 'active',
    features: ['WiFi', 'USB Charger', 'TV', 'AC', 'Leather Recliner'],
  },
  {
    _id: 'b2',
    busNumber: 'Sky Express Coach',
    plateNumber: '3-B20202-ET',
    type: 'Luxury',
    capacity: 45,
    image: '/images/sky_bus_real.webp',
    companyId: { companyName: 'Sky Bus Line', rating: 4.8, logo: '/logos/sky_bus.png' },
    status: 'active',
    features: ['WiFi', 'USB Charger', 'TV', 'AC', 'Water'],
  },
  {
    _id: 'b3',
    busNumber: 'Zemen Star Executive',
    plateNumber: '3-C30303-ET',
    type: 'VIP',
    capacity: 45,
    image: '/images/zemen_bus.png',
    companyId: { companyName: 'Zemen Bus', rating: 4.8, logo: '/logos/zemen_bus.png' },
    status: 'active',
    features: ['WiFi', 'Power Outlet', 'TV', 'AC', 'Coffee & Tea'],
  },
  {
    _id: 'b4',
    busNumber: 'Abay Standard Express',
    plateNumber: '3-D40404-ET',
    type: 'Standard',
    capacity: 45,
    image: '/images/abay_bus.png',
    companyId: { companyName: 'Abay Bus', rating: 4.5, logo: '/logos/abay_bus.png' },
    status: 'active',
    features: ['AC', 'Recliner Seat', 'Luggage Space', 'Water'],
  },
  {
    _id: 'b5',
    busNumber: 'Habesha Southern Liner',
    plateNumber: '3-E50505-ET',
    type: 'Luxury',
    capacity: 45,
    image: '/images/habesha_bus.png',
    companyId: { companyName: 'Habesha Bus', rating: 4.6, logo: '/logos/habesha_bus.png' },
    status: 'active',
    features: ['WiFi', 'USB Charger', 'TV', 'AC', 'Water'],
  },
];

const TYPE_COLORS = {
  VIP:       'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-300/70',
  Luxury:    'bg-purple-100 text-purple-800 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-300/70',
  Executive: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-300 border border-indigo-300/70',
  Standard:  'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-300/70',
};

const getFeatureIcon = (feature) => {
  const f = String(feature || '').toLowerCase();
  if (f.includes('wifi')) return <FaWifi className="text-emerald-600 dark:text-emerald-400 shrink-0" />;
  if (f.includes('tv') || f.includes('entertainment')) return <FaTv className="text-emerald-600 dark:text-emerald-400 shrink-0" />;
  if (f.includes('charger') || f.includes('cable') || f.includes('usb') || f.includes('power') || f.includes('outlet')) return <FaPlug className="text-emerald-600 dark:text-emerald-400 shrink-0" />;
  if (f.includes('ac') || f.includes('air') || f.includes('climate')) return <FaSnowflake className="text-emerald-600 dark:text-emerald-400 shrink-0" />;
  return <FaCheckCircle className="text-emerald-600 dark:text-emerald-400 shrink-0" />;
};

const BusesPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useTranslation();
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedType, setSelectedType] = useState('all');
  const [selectedCompany, setSelectedCompany] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [detailBus, setDetailBus] = useState(null);

  useEffect(() => {
    const loadBuses = async () => {
      setLoading(true);
      try {
        const data = await busAPI.getPublic().catch(() => []);
        setBuses(Array.isArray(data) ? data : []);
      } catch {
        setBuses([]);
      } finally {
        setLoading(false);
      }
    };
    loadBuses();
  }, []);

  const displayBuses = buses;

  const companies = [...new Set(displayBuses.map(b => b.companyId?.companyName).filter(Boolean))];

  const filtered = displayBuses.filter(b => {
    const matchType    = selectedType    === 'all' || b.type === selectedType;
    const matchCompany = selectedCompany === 'all' || b.companyId?.companyName === selectedCompany;
    const matchSearch  = !searchQuery
      || b.busNumber?.toLowerCase().includes(searchQuery.toLowerCase())
      || (b.plateNumber && b.plateNumber.toLowerCase().includes(searchQuery.toLowerCase()))
      || b.companyId?.companyName?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchType && matchCompany && matchSearch;
  });

  const getBusImage = (bus) => {
    if (bus.image && bus.image.trim()) {
      return bus.image;
    }
    if (bus.companyId?.busImage && bus.companyId.busImage.trim()) {
      return bus.companyId.busImage;
    }
    const compName = bus.companyId?.companyName;
    if (compName && COMPANY_BUS_IMAGES[compName]) {
      return COMPANY_BUS_IMAGES[compName];
    }
    const searchStr = `${bus.busNumber || ''} ${compName || ''}`.toLowerCase();
    if (searchStr.includes('selam')) return '/images/selam_bus.png';
    if (searchStr.includes('sky')) return '/images/sky_bus_real.webp';
    if (searchStr.includes('zemen')) return '/images/zemen_bus.png';
    if (searchStr.includes('abay')) return '/images/abay_bus.png';
    if (searchStr.includes('habesha')) return '/images/habesha_bus.png';
    return '/images/hero_bus_clean.jpg';
  };

  const handleBook = () => {
    if (!user) { navigate('/login'); }
    else navigate('/passenger/dashboard');
  };

  return (
    <MainLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 font-poppins text-slate-900 dark:text-slate-100 transition-colors duration-200">

        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white m-0 tracking-tight">
            {t('buses.title', 'Ethiopian Bus Fleet & Operators')}
          </h1>
        </div>

        <section className="flex flex-col md:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm mb-8">
          <div className="relative flex items-center w-full md:w-80">
            <FaSearch className="absolute left-3.5 text-slate-400 text-xs pointer-events-none" />
            <input
              type="text"
              placeholder={t('buses.searchPlaceholder', 'Search bus name or operator...')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              <FaFilter className="text-emerald-600" />
              <span>{t('buses.type', 'Type')}</span>
              <select
                value={selectedType}
                onChange={e => setSelectedType(e.target.value)}
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                <option value="all" className="dark:bg-slate-900">{t('buses.allTypes', 'All Types')}</option>
                <option value="VIP" className="dark:bg-slate-900">{t('buses.vip', 'VIP')}</option>
                <option value="Luxury" className="dark:bg-slate-900">{t('buses.luxury', 'Luxury')}</option>
                <option value="Executive" className="dark:bg-slate-900">{t('buses.executive', 'Executive')}</option>
                <option value="Standard" className="dark:bg-slate-900">{t('buses.standard', 'Standard')}</option>
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
              <FaBus className="text-emerald-600" />
              <span>{t('buses.operator', 'Operator')}</span>
              <select
                value={selectedCompany}
                onChange={e => setSelectedCompany(e.target.value)}
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                <option value="all" className="dark:bg-slate-900">{t('buses.allCompanies', 'All Companies')}</option>
                {companies.map(c => <option key={c} value={c} className="dark:bg-slate-900">{c}</option>)}
              </select>
            </div>
          </div>
        </section>

        <section>
          {loading ? (
            <div className="text-center py-16 text-slate-400">
              <FaBus className="text-5xl mx-auto mb-3 opacity-30 animate-pulse" />
              <p className="text-sm font-semibold">{t('buses.loadingFleet', 'Loading bus fleet...')}</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <p className="text-sm font-semibold">{t('buses.noBusesFound', 'No buses found matching your search.')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filtered.map(bus => {
                const typeStyle = TYPE_COLORS[bus.type] || TYPE_COLORS.Standard;
                const features = getBusFeatures(bus);
                return (
                  <div
                    key={bus._id}
                    className="group bg-white dark:bg-slate-900 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-xl hover:border-emerald-500/40 hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between"
                  >
                    <div className="relative h-52 bg-slate-900 overflow-hidden">
                      <img
                        src={getBusImage(bus)}
                        alt={`${bus.companyId?.companyName || 'Bus'} – ${bus.busNumber}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        onError={e => { e.target.src = '/images/selam_bus.png'; }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
                      <span
                        className={`absolute top-3 right-3 text-xs font-extrabold px-3 py-1 rounded-full shadow-md backdrop-blur-sm ${typeStyle}`}
                      >
                        {t(`buses.${bus.type?.toLowerCase()}`, bus.type)}
                      </span>
                      {bus.capacity && (
                        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-white bg-slate-950/65 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-white/15">
                          <FaChair className="text-emerald-400" /> {bus.capacity} {t('seats', 'seats')}
                        </span>
                      )}
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                      <div className="flex items-center gap-2 mb-2.5">
                        {bus.companyId?.logo ? (
                          <img
                            src={bus.companyId.logo}
                            alt={bus.companyId.companyName}
                            className="w-6 h-6 rounded-md object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                            onError={(e) => { e.target.style.display = 'none'; }}
                          />
                        ) : null}
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-lg">
                          <FaBus />
                          <span>{bus.companyId?.companyName || 'Inter-City Operator'}</span>
                        </div>
                      </div>
                        <h3 className="text-base font-black text-slate-900 dark:text-white m-0">{bus.busNumber}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-3">
                          {getBusTypeSpec(bus.type).tagline}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {features.map((feat) => (
                            <span
                              key={feat}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700"
                            >
                              {getFeatureIcon(feat)}
                              <span>{feat}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {features.length} {t('buses.featuresIncluded', 'features')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setDetailBus(bus)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white text-xs font-extrabold cursor-pointer shadow-sm shadow-emerald-600/25 transition-all"
                        >
                          <FaInfoCircle /> {t('buses.detail', 'Detail')}
                        </button>
                      </div>
                    </div>

                  </div>
                );
              })}
            </div>
          )}
        </section>

        {detailBus && (() => {
          const spec = getBusTypeSpec(detailBus.type);
          const features = getBusFeatures(detailBus);
          return (
            <div
              onClick={() => setDetailBus(null)}
              className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center z-[1000] p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800"
              >
                <div className="relative h-52 bg-slate-900 overflow-hidden">
                  <img
                    src={getBusImage(detailBus)}
                    alt={`${detailBus.companyId?.companyName || 'Bus'} – ${detailBus.busNumber}`}
                    className="w-full h-full object-cover"
                    onError={(e) => { e.target.src = '/images/selam_bus.png'; }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
                  <button
                    type="button"
                    onClick={() => setDetailBus(null)}
                    aria-label="Close detail modal"
                    className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <FaTimes />
                  </button>
                  <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-3 flex-wrap">
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                        <FaBus /> {detailBus.companyId?.companyName || 'Inter-City Operator'}
                      </span>
                      <h2 className="text-xl font-black text-white m-0">{detailBus.busNumber}</h2>
                    </div>
                    <span className={`text-xs font-extrabold px-3 py-1 rounded-full border shadow-sm ${spec.badgeClass}`}>
                      {t(`buses.${(detailBus.type || 'standard').toLowerCase()}`, detailBus.type || 'Standard')}
                    </span>
                  </div>
                </div>

                <div className="p-6 space-y-5">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] font-bold uppercase text-slate-400">{t('buses.type', 'Type')}</div>
                      <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">{detailBus.type || 'Standard'}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] font-bold uppercase text-slate-400">{t('buses.capacity', 'Seats')}</div>
                      <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">{detailBus.capacity || 45}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] font-bold uppercase text-slate-400">{t('buses.plateNumber', 'Plate')}</div>
                      <div className="text-xs font-black font-mono text-slate-900 dark:text-white mt-1 truncate">{detailBus.plateNumber || 'ET'}</div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 m-0 mb-2.5">
                      {t('buses.whatIncluded', 'Onboard Features')}
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {features.map((feat) => (
                        <div
                          key={feat}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-bold text-slate-800 dark:text-slate-100"
                        >
                          {getFeatureIcon(feat)}
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setDetailBus(null)}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                    >
                      {t('common.close', 'Close')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDetailBus(null);
                        handleBook();
                      }}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 shadow-md shadow-emerald-600/25 transition-all"
                    >
                      {t('landing.bookNow', 'Book Now')} <FaArrowRight />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      </div>
    </MainLayout>
  );
};

export default BusesPage;
