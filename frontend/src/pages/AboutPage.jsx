import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FaBus, FaShieldAlt, FaUsers, FaLightbulb,
  FaAward, FaRoute, FaArrowRight,
  FaHeart, FaCrown, FaChair, FaQrcode, FaTicketAlt
} from 'react-icons/fa';
import MainLayout from '../layouts/MainLayout';
import { useTranslation } from '../i18n';
import { reportAPI } from '../utils/api';

const AboutPage = () => {
  const { t } = useTranslation();
  const [stats, setStats] = useState({ totalBuses: null, totalRoutes: null, totalPassengers: null });

  useEffect(() => {
    reportAPI.getPublic().then((data) => {
      if (data) setStats(data);
    }).catch(() => {});
  }, []);

  const fmt = (val, suffix = '+') => (val != null ? `${val}${suffix}` : '...');

  const highlights = [
    {
      icon: FaTicketAlt,
      title: t('about.safetyFirst', 'Live Seats & Boarding Terminals'),
      desc: t('about.safetyFirstDesc', 'Compare Standard, Luxury, and VIP buses, pick your seat, and check your departure terminal.'),
    },
    {
      icon: FaQrcode,
      title: t('about.customerFocused', 'QR E-Tickets & Verification'),
      desc: t('about.customerFocusedDesc', 'Pay with Chapa or bank transfer, get PDF QR tickets, and board with quick digital scanning.'),
    },
    {
      icon: FaLightbulb,
      title: t('about.innovation', 'Multi-Operator & AI Support'),
      desc: t('about.innovationDesc', 'Built at Emare ICT Hub with English, Amharic, and Afaan Oromoo support plus an AI travel guide.'),
    },
  ];

  const values = [
    {
      icon: FaShieldAlt,
      title: t('about.integrity', 'Security & Trust'),
      desc: t('about.integrityDesc', 'Protected operator portals, verified tickets, and clear refund handling.'),
    },
    {
      icon: FaAward,
      title: t('about.reliability', 'Reliability'),
      desc: t('about.reliabilityDesc', 'Live seat availability and accurate departure times across fleets.'),
    },
    {
      icon: FaHeart,
      title: t('about.respect', 'Accessibility'),
      desc: t('about.respectDesc', 'Built for every traveler in English, Amharic, and Afaan Oromoo.'),
    },
    {
      icon: FaCrown,
      title: t('about.excellence', 'Excellence'),
      desc: t('about.excellenceDesc', 'Smooth online booking, counter service, and instant QR boarding.'),
    },
  ];

  return (
    <MainLayout>
      <div className="w-full bg-slate-50 dark:bg-[#071410] font-poppins text-slate-900 dark:text-slate-100 transition-colors duration-200">

        {/* Compact Emerald Hero */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#042d17] via-[#078930] to-[#04471b] py-8 sm:py-10 px-4 sm:px-6 text-white">
          <div className="pointer-events-none absolute -top-20 right-10 w-64 h-64 rounded-full bg-emerald-300/10 blur-3xl" />
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center relative">

            <div className="lg:col-span-7 space-y-4">
              <h1 className="font-jakarta text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold text-white tracking-tight leading-[1.15] m-0">
                {t('about.heroTitle', 'About')} <span className="text-amber-300">Ethio Trip</span>
              </h1>

              <p className="text-sm sm:text-[15px] text-emerald-50/90 leading-relaxed max-w-xl m-0 font-normal">
                {t('about.heroDesc', 'Your digital gateway to effortless intercity travel across Ethiopia—compare buses, pick your seat, pay securely, and board with an instant QR e-ticket.')}
              </p>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-1 max-w-lg">
                <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/10 border border-white/20 backdrop-blur-sm shadow-sm">
                  <FaBus className="text-amber-300 text-base shrink-0" />
                  <div>
                    <div className="font-jakarta text-base sm:text-lg font-extrabold text-white leading-none">{fmt(stats.totalBuses)}</div>
                    <div className="text-[11px] text-emerald-100/80 mt-0.5">{t('about.statBuses', 'Buses')}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/10 border border-white/20 backdrop-blur-sm shadow-sm">
                  <FaRoute className="text-amber-300 text-base shrink-0" />
                  <div>
                    <div className="font-jakarta text-base sm:text-lg font-extrabold text-white leading-none">{fmt(stats.totalRoutes)}</div>
                    <div className="text-[11px] text-emerald-100/80 mt-0.5">{t('about.statRoutes', 'Routes')}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/10 border border-white/20 backdrop-blur-sm shadow-sm">
                  <FaUsers className="text-amber-300 text-base shrink-0" />
                  <div>
                    <div className="font-jakarta text-base sm:text-lg font-extrabold text-white leading-none">{fmt(stats.totalPassengers)}</div>
                    <div className="text-[11px] text-emerald-100/80 mt-0.5 truncate">{t('about.statPassengers', 'Passengers')}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex justify-center lg:justify-end">
              <div className="relative rounded-2xl overflow-hidden border border-white/25 shadow-2xl p-1.5 bg-white/10 backdrop-blur-md w-full max-w-md">
                <img
                  src="/images/hero_bus_clean.jpg"
                  alt="Ethio Trip Fleet"
                  className="w-full h-48 sm:h-52 object-cover rounded-xl"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = '/images/selam_bus.png';
                  }}
                />
                <div className="absolute bottom-3.5 left-3.5 px-3 py-1 rounded-lg bg-slate-950/75 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  {t('about.movingForward', 'Digital Intercity Travel')}
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* Mission & Highlights */}
        <section className="py-12 px-4 sm:px-6 bg-slate-50 dark:bg-[#071410]">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">

            <div className="lg:col-span-5 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-extrabold uppercase tracking-widest border border-emerald-200 dark:border-emerald-800">
                <FaRoute className="text-emerald-600 dark:text-emerald-400" />
                <span>{t('about.ourMission', 'Our Mission')}</span>
              </div>
              <h2 className="font-jakarta text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight m-0 leading-snug">
                {t('about.missionHeadline', 'Smarter Journeys Across Every City')}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed m-0">
                {t('about.missionDesc', 'Making bus travel across Ethiopia fast, cashless, and stress-free with live seat maps and instant QR tickets.')}
              </p>
              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-lg bg-white dark:bg-slate-900 p-1.5">
                <img
                  src="/images/bahir_dar.jpg"
                  alt="Intercity Bus Travel in Ethiopia"
                  className="w-full h-48 object-cover rounded-xl"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = '/images/hero_bus_clean.jpg';
                  }}
                />
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3.5">
              {highlights.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="group flex items-start gap-4 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs hover:border-emerald-400 dark:hover:border-emerald-600 hover:-translate-y-0.5 transition-all"
                  >
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center text-lg shrink-0 shadow-md shadow-emerald-600/20">
                      <Icon />
                    </div>
                    <div>
                      <h3 className="font-jakarta text-base font-bold text-slate-900 dark:text-white m-0 mb-1">
                        {item.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed m-0">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

          </div>
        </section>

        {/* Core Values */}
        <section className="py-12 px-4 sm:px-6 bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto">
            <h2 className="font-jakarta text-center text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-8">
              {t('about.ourValues', 'Our Core Values')}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {values.map((val) => {
                const Icon = val.icon;
                return (
                  <div
                    key={val.title}
                    className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:border-emerald-500/60 hover:-translate-y-0.5 transition-all text-center space-y-2.5 shadow-xs"
                  >
                    <div className="w-11 h-11 mx-auto rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-lg">
                      <Icon />
                    </div>
                    <h3 className="font-jakarta text-base font-bold text-slate-900 dark:text-white m-0">
                      {val.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed m-0">
                      {val.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA -> Login Page */}
        <section className="py-10 px-4 sm:px-6 bg-slate-50 dark:bg-[#071410]">
          <div className="max-w-5xl mx-auto rounded-3xl bg-gradient-to-r from-[#042d17] via-[#078930] to-emerald-950 border border-emerald-500/30 p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-5 shadow-xl">
            <div className="w-13 h-13 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center text-xl text-amber-300 shrink-0">
              <FaChair />
            </div>
            <div className="flex-1 text-center md:text-left">
              <h2 className="font-jakarta text-xl sm:text-2xl font-extrabold text-white m-0 mb-1 tracking-tight">
                {t('about.ctaTitle', 'Comfortable. Reliable. Always With You.')}
              </h2>
              <p className="text-xs sm:text-sm text-emerald-100/90 m-0">
                {t('about.ctaSubtitle', 'Sign in to choose your seat and download your QR e-ticket.')}
              </p>
            </div>
            <Link
              to="/login"
              className="px-6 py-3 rounded-xl bg-white text-emerald-900 font-jakarta font-bold text-sm hover:bg-emerald-50 transition-all shadow-lg flex items-center gap-2 shrink-0 cursor-pointer no-underline"
            >
              {t('about.bookTicketNow', 'Book Your Ticket Now')} <FaArrowRight />
            </Link>
          </div>
        </section>

      </div>
    </MainLayout>
  );
};

export default AboutPage;
