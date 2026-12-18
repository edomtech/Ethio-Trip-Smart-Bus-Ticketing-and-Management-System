export const BUS_TYPES = ['Standard', 'Luxury', 'VIP'];

export const ALL_BUS_AMENITIES = [
  'WiFi',
  'Charger Cable',
  'AC',
  'TV',
  'Recliner Seat',
  'Luggage Space',
  'Reading Light',
  'Extra Legroom',
  'Power Outlet',
  'Water',
  'Coffee & Tea',
];

export const BUS_TYPE_SPECS = {
  Standard: {
    type: 'Standard',
    tagline: 'Everyday intercity coach',
    seatLayout: '2+2 Standard Seating',
    legroom: 'Standard legroom',
    powerWifi: 'Reading lights & ventilation',
    refreshments: 'Bottled water',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    cardClass: 'bg-slate-50 border-slate-200 dark:bg-slate-800/60 dark:border-slate-700',
    features: [
      'AC',
      'Recliner Seat',
      'Luggage Space',
      'Reading Light',
      'Water',
    ],
  },
  Luxury: {
    type: 'Luxury',
    tagline: 'Comfort long-distance coach',
    seatLayout: '2+2 Wide Comfort Seating',
    legroom: 'Extra legroom',
    powerWifi: 'WiFi & USB Charger',
    refreshments: 'Water & light snack',
    badgeClass: 'bg-purple-100 text-purple-700 border-purple-300 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-800',
    cardClass: 'bg-purple-50/70 border-purple-200 dark:bg-purple-950/30 dark:border-purple-800/60',
    features: [
      'WiFi',
      'Charger Cable',
      'TV',
      'AC',
      'Extra Legroom',
      'Water',
    ],
  },
  VIP: {
    type: 'VIP',
    tagline: 'First-class executive coach',
    seatLayout: '2+1 Executive Seating',
    legroom: 'Maximum legroom + footrest',
    powerWifi: 'High-speed WiFi, USB & AC outlet',
    refreshments: 'Coffee, Tea, Snacks & Water',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    cardClass: 'bg-amber-50/70 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800/60',
    features: [
      'WiFi',
      'Charger Cable',
      'Power Outlet',
      'TV',
      'AC',
      'Leather Recliner',
      'Extra Legroom',
      'Coffee & Tea',
    ],
  },
  Executive: {
    type: 'Executive',
    tagline: 'Modern executive coach',
    seatLayout: '2+2 Executive Seating',
    legroom: 'Ergonomic legroom',
    powerWifi: 'WiFi & USB Charger',
    refreshments: 'Water & snacks',
    badgeClass: 'bg-indigo-100 text-indigo-700 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800',
    cardClass: 'bg-indigo-50/70 border-indigo-200 dark:bg-indigo-950/30 dark:border-indigo-800/60',
    features: [
      'WiFi',
      'USB Charger',
      'TV',
      'AC',
      'Water',
    ],
  },
};

export const getBusTypeSpec = (type) => {
  if (!type) return BUS_TYPE_SPECS.Standard;
  const normalized = String(type).trim().toLowerCase();
  if (normalized === 'vip') return BUS_TYPE_SPECS.VIP;
  if (normalized === 'luxury') return BUS_TYPE_SPECS.Luxury;
  if (normalized === 'executive') return BUS_TYPE_SPECS.Executive;
  return BUS_TYPE_SPECS.Standard;
};

export const getBusFeatures = (bus) => {
  const custom = Array.isArray(bus?.amenities) && bus.amenities.length > 0
    ? bus.amenities
    : Array.isArray(bus?.features) && bus.features.length > 0
      ? bus.features
      : null;
  if (custom) return custom;
  return getBusTypeSpec(bus?.type).features;
};
