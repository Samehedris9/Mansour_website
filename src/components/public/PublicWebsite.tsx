import React, { useEffect, useState } from 'react';
import {
  Play,
  Lock,
  Calendar,
  MapPin,
  Clock,
  BookOpen,
  ArrowUpRight,
  Menu,
  X,
  CheckCircle2,
  Send,
  FileText,
} from 'lucide-react';
import { useApp, localizedText } from '../../context/AppContext';
import { ImageWithFallback, Modal, LoadingSkeleton } from '../ui/Common';
import { LocationMap } from '../maps/LocationMap';

export type PublicPage =
  | 'home'
  | 'about'
  | 'courses'
  | 'course_detail'
  | 'videos'
  | 'events'
  | 'event_detail'
  | 'articles'
  | 'gallery'
  | 'contact';

interface PublicWebsiteProps {
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onOpenDashboard: () => void;
}

function toEmbedUrl(url: string, provider: string): string {
  if (provider === 'vimeo') {
    const match = url.match(/vimeo\.com\/(\d+)/);
    return match ? `https://player.vimeo.com/video/${match[1]}` : url;
  }
  const ytMatch = url.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{6,})/);
  return ytMatch ? `https://www.youtube.com/embed/${ytMatch[1]}` : url;
}

export const PublicWebsite: React.FC<PublicWebsiteProps> = ({ onOpenAuth, onOpenDashboard }) => {
  const { lang, t, toggleLang, user, apiFetch, notify } = useApp();
  const [page, setPage] = useState<PublicPage>('home');
  const [mobileMenu, setMobileMenu] = useState(false);

  const [homeData, setHomeData] = useState<Record<string, unknown> | null>(null);
  const [courses, setCourses] = useState<Array<Record<string, unknown>>>([]);
  const [videos, setVideos] = useState<Array<Record<string, unknown>>>([]);
  const [events, setEvents] = useState<Array<Record<string, unknown>>>([]);
  const [articles, setArticles] = useState<Array<Record<string, unknown>>>([]);
  const [galleries, setGalleries] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  const [courseFilter, setCourseFilter] = useState('all');
  const [articleFilter, setArticleFilter] = useState<'all' | 'tips'>('all');
  const [selectedCourseDetail, setSelectedCourseDetail] = useState<Record<string, unknown> | null>(null);
  const [selectedEventDetail, setSelectedEventDetail] = useState<Record<string, unknown> | null>(null);
  const [activeVideo, setActiveVideo] = useState<Record<string, unknown> | null>(null);
  const [lightboxImg, setLightboxImg] = useState<{ url: string; caption: string } | null>(null);
  const [activeArticle, setActiveArticle] = useState<Record<string, unknown> | null>(null);

  // Contact form
  const [contactForm, setContactForm] = useState({ name: '', email: '', phone: '', subject: '', message: '' });
  const [contactSent, setContactSent] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [h, c, v, ev, ar, ga] = await Promise.all([
          apiFetch<Record<string, unknown>>('/api/v1/public/home'),
          apiFetch<Array<Record<string, unknown>>>('/api/v1/courses'),
          apiFetch<Array<Record<string, unknown>>>('/api/v1/videos'),
          apiFetch<Array<Record<string, unknown>>>('/api/v1/events'),
          apiFetch<Array<Record<string, unknown>>>('/api/v1/articles'),
          apiFetch<Array<Record<string, unknown>>>('/api/v1/galleries'),
        ]);
        if (!active) return;
        setHomeData(h);
        setCourses(c);
        setVideos(v);
        setEvents(ev);
        setArticles(ar);
        setGalleries(ga);
      } catch (err: unknown) {
        if (active) notify(err instanceof Error ? err.message : 'Failed to load data', 'error');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [apiFetch, notify, user]);

  const openCourse = async (idOrSlug: string | number) => {
    try {
      const detail = await apiFetch<Record<string, unknown>>(`/api/v1/courses/${idOrSlug}`);
      setSelectedCourseDetail(detail);
      setPage('course_detail');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Error loading course', 'error');
    }
  };

  const handleEnrollCourse = async (courseId: number) => {
    if (!user) {
      onOpenAuth('register');
      return;
    }
    try {
      await apiFetch(`/api/v1/courses/${courseId}/enroll`, { method: 'POST' });
      notify(lang === 'ar' ? 'تم الاشتراك في الدورة بنجاح' : 'Enrolled in course successfully', 'success');
      await openCourse(courseId);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Enrollment failed', 'error');
    }
  };

  const openEvent = async (eventId: number) => {
    try {
      const detail = await apiFetch<Record<string, unknown>>(`/api/v1/events/${eventId}`);
      setSelectedEventDetail(detail);
      setPage('event_detail');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Error loading event', 'error');
    }
  };

  const handleRegisterEvent = async (eventId: number) => {
    if (!user) {
      onOpenAuth('register');
      return;
    }
    try {
      await apiFetch(`/api/v1/events/${eventId}/register`, { method: 'POST', body: JSON.stringify({}) });
      notify(t.registeredEvent, 'success');
      await openEvent(eventId);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Registration failed', 'error');
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/public/contact', {
        method: 'POST',
        body: JSON.stringify(contactForm),
      });
      setContactSent(true);
      setContactForm({ name: '', email: '', phone: '', subject: '', message: '' });
      notify(t.messageSent, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to send message', 'error');
    }
  };

  const goPage = (p: PublicPage) => {
    setPage(p);
    setMobileMenu(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const stats = (homeData?.stats as Record<string, number> | undefined) || { coaches: 4, trainees: 4, courses: 4, locations: 3 };
  const headCoach = homeData?.head_coach as Record<string, unknown> | undefined;
  const publicLocations = (homeData?.locations as Array<Record<string, unknown>> | undefined) || [];
  const coachesRoster = (homeData?.coaches as Array<Record<string, unknown>> | undefined) || [];

  const filteredCourses = courseFilter === 'all' ? courses : courses.filter((c) => c.level === courseFilter);
  const filteredArticles = articleFilter === 'tips' ? articles.filter((a) => Number(a.is_tip) === 1) : articles;

  const mapPoints = publicLocations.map((l) => ({
    id: Number(l.id),
    name: localizedText(lang, String(l.name), String(l.name_ar)),
    latitude: Number(l.latitude),
    longitude: Number(l.longitude),
    radiusMeters: Number(l.gps_radius_meters),
  }));

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F8FC] text-[#0B1F3A]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => goPage('home')}
            className="font-display-en text-2xl font-bold tracking-tight text-[#0B1F3A] whitespace-nowrap shrink-0"
          >
            C.MANSOUR
          </button>

          {/* Zone 2: 5 single-line nav links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-slate-600">
            <button type="button" onClick={() => goPage('home')} className={`hover:text-[#087EA4] transition-colors whitespace-nowrap shrink-0 ${page === 'home' ? 'text-[#087EA4]' : ''}`}>{t.navHome}</button>
            <button type="button" onClick={() => goPage('courses')} className={`hover:text-[#087EA4] transition-colors whitespace-nowrap shrink-0 ${page === 'courses' || page === 'course_detail' ? 'text-[#087EA4]' : ''}`}>{t.navCourses}</button>
            <button type="button" onClick={() => goPage('videos')} className={`hover:text-[#087EA4] transition-colors whitespace-nowrap shrink-0 ${page === 'videos' ? 'text-[#087EA4]' : ''}`}>{t.navVideos}</button>
            <button type="button" onClick={() => goPage('events')} className={`hover:text-[#087EA4] transition-colors whitespace-nowrap shrink-0 ${page === 'events' || page === 'event_detail' ? 'text-[#087EA4]' : ''}`}>{t.navEvents}</button>
            <button type="button" onClick={() => goPage('articles')} className={`hover:text-[#087EA4] transition-colors whitespace-nowrap shrink-0 ${page === 'articles' ? 'text-[#087EA4]' : ''}`}>{t.navArticles}</button>
          </nav>

          {/* Zone 3: Language switch + Single Primary Action */}
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              className="text-sm font-semibold text-slate-600 hover:text-[#087EA4] transition-colors whitespace-nowrap shrink-0"
            >
              {t.switchLang}
            </button>
            {user ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#087EA4] hover:bg-[#0B1F3A] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {t.navDashboard}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#087EA4] hover:bg-[#0B1F3A] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {t.navPortal}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenu(!mobileMenu)}
              className="lg:hidden p-2 text-[#0B1F3A] rounded-lg hover:bg-slate-100"
              aria-label="Toggle Menu"
            >
              {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenu && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-6 py-4 flex flex-col gap-3 text-sm font-semibold">
            <button type="button" onClick={() => goPage('home')} className="text-start py-1.5">{t.navHome}</button>
            <button type="button" onClick={() => goPage('about')} className="text-start py-1.5">{t.navAbout}</button>
            <button type="button" onClick={() => goPage('courses')} className="text-start py-1.5">{t.navCourses}</button>
            <button type="button" onClick={() => goPage('videos')} className="text-start py-1.5">{t.navVideos}</button>
            <button type="button" onClick={() => goPage('events')} className="text-start py-1.5">{t.navEvents}</button>
            <button type="button" onClick={() => goPage('articles')} className="text-start py-1.5">{t.navArticles}</button>
            <button type="button" onClick={() => goPage('gallery')} className="text-start py-1.5">{t.navGallery}</button>
            <button type="button" onClick={() => goPage('contact')} className="text-start py-1.5">{t.navContact}</button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {loading && page === 'home' ? (
          <div className="max-w-7xl mx-auto px-6 py-16">
            <LoadingSkeleton rows={6} />
          </div>
        ) : page === 'home' ? (
          <>
            {/* HERO SECTION */}
            <section className="relative bg-[#0B1F3A] text-white overflow-hidden">
              <div className="absolute inset-0">
                <ImageWithFallback
                  src="/src/assets/images/hero_swimming_pool_1796154219514.jpg"
                  alt="C.MANSOUR Olympic Swimming Pool"
                  className="w-full h-full object-cover opacity-50"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A] via-[#0B1F3A]/75 to-[#0B1F3A]/40" />
              </div>

              <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-28">
                <div className="max-w-3xl">
                  <p className="text-sm font-semibold text-[#22B8CF] mb-4">{t.heroKicker}</p>
                  <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight tracking-tight mb-6">
                    {t.heroTitle}
                  </h1>
                  <p className="text-base sm:text-lg text-slate-200 leading-relaxed mb-8 max-w-2xl">
                    {t.heroSubtitle}
                  </p>
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => goPage('courses')}
                      className="px-6 py-3.5 bg-[#087EA4] hover:bg-[#22B8CF] hover:text-[#0B1F3A] text-white font-bold rounded-lg transition-colors whitespace-nowrap"
                    >
                      {t.heroPrimaryCta}
                    </button>
                    <button
                      type="button"
                      onClick={() => (user ? onOpenDashboard() : onOpenAuth('login'))}
                      className="px-6 py-3.5 border border-white/30 hover:bg-white/10 text-white font-semibold rounded-lg transition-colors whitespace-nowrap"
                    >
                      {t.heroSecondaryCta}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* FULL-WIDTH 4-COLUMN PROOF STRIP */}
            <section className="bg-white border-b border-slate-200">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-2 lg:grid-cols-4 gap-6">
                <div>
                  <div className="text-3xl font-extrabold font-mono-num text-[#0B1F3A]">{stats.coaches}</div>
                  <div className="text-sm text-slate-600 mt-1">{t.statCoaches}</div>
                </div>
                <div>
                  <div className="text-3xl font-extrabold font-mono-num text-[#087EA4]">{stats.trainees}</div>
                  <div className="text-sm text-slate-600 mt-1">{t.statTrainees}</div>
                </div>
                <div>
                  <div className="text-3xl font-extrabold font-mono-num text-[#0B1F3A]">{stats.courses}</div>
                  <div className="text-sm text-slate-600 mt-1">{t.statCourses}</div>
                </div>
                <div>
                  <div className="text-3xl font-extrabold font-mono-num text-[#087EA4]">{stats.locations}</div>
                  <div className="text-sm text-slate-600 mt-1">{t.statLocations}</div>
                </div>
              </div>
            </section>

            {/* ABOUT HEAD COACH + LOCATIONS MAP */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                  <div className="aspect-square w-full overflow-hidden">
                    <ImageWithFallback
                      src={String(headCoach?.profile_picture || '/src/assets/images/head_coach_mansour_1796154220093.jpg')}
                      alt={localizedText(lang, String(headCoach?.full_name || 'Capt. Mansour'), String(headCoach?.full_name_ar || 'كابتن منصور'))}
                    />
                  </div>
                  <div className="p-6">
                    <div className="text-xs font-semibold text-[#087EA4] mb-1">
                      {localizedText(lang, String(headCoach?.qualification || 'ASCA Level 5 Olympic Coach'), String(headCoach?.qualification_ar || 'مدرب أولمبي معتمد'))}
                      {' · '}
                      <span className="font-mono-num">{String(headCoach?.experience_years || 15)}</span> {t.yearsExp}
                    </div>
                    <h2 className="text-2xl font-bold text-[#0B1F3A] mb-2">
                      {localizedText(lang, String(headCoach?.full_name || 'Capt. Mansour El-Sayed'), String(headCoach?.full_name_ar || 'كابتن منصور السيد'))}
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {localizedText(lang, String(headCoach?.specialization || ''), String(headCoach?.specialization_ar || ''))}
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-7 flex flex-col justify-between gap-6">
                  <div>
                    <h2 className="text-3xl font-bold text-[#0B1F3A] mb-4">{t.aboutTitle}</h2>
                    <p className="text-slate-600 leading-relaxed mb-6">{t.aboutLead}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                      {publicLocations.map((loc) => (
                        <div key={String(loc.id)} className="bg-white border border-slate-200 rounded-xl p-4">
                          <div className="text-xs font-mono-num text-[#087EA4] mb-1">{String(loc.code)}</div>
                          <div className="font-bold text-sm text-[#0B1F3A] mb-1">{localizedText(lang, String(loc.name), String(loc.name_ar))}</div>
                          <div className="text-xs text-slate-500">{String(loc.address)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <LocationMap locations={mapPoints} heightClass="h-72" />
                  </div>
                </div>
              </div>
            </section>

            {/* COURSES SHOWCASE */}
            <section className="bg-white border-y border-slate-200 py-16">
              <div className="max-w-7xl mx-auto px-4 sm:px-6">
                <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
                  <div>
                    <h2 className="text-3xl font-bold text-[#0B1F3A] mb-2">{t.coursesTitle}</h2>
                    <p className="text-slate-600">{t.coursesSubtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goPage('courses')}
                    className="text-sm font-semibold text-[#087EA4] hover:text-[#0B1F3A] inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>{t.allLevels}</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {courses.slice(0, 4).map((course) => (
                    <article
                      key={String(course.id)}
                      onClick={() => openCourse(String(course.slug || course.id))}
                      className="group cursor-pointer bg-[#F5F8FC] border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-[#087EA4] transition-colors"
                    >
                      <div className="aspect-4/3 overflow-hidden">
                        <ImageWithFallback
                          src={String(course.thumbnail || '')}
                          alt={localizedText(lang, String(course.title), String(course.title_ar))}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="p-5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="text-xs text-slate-500 mb-2">
                            <span>{String(t[course.level as keyof typeof t] || course.level)}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono-num">{String(course.duration_hours)}</span> {t.hours}
                          </div>
                          <h3 className="text-lg font-bold text-[#0B1F3A] mb-2 leading-snug">
                            {localizedText(lang, String(course.title), String(course.title_ar))}
                          </h3>
                          <p className="text-sm text-slate-600 line-clamp-2 mb-4">
                            {localizedText(lang, String(course.description), String(course.description_ar))}
                          </p>
                        </div>
                        <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-sm">
                          <span className="font-bold font-mono-num text-[#087EA4]">
                            {Number(course.is_free) === 1 ? t.free : `${course.price} ${t.egp}`}
                          </span>
                          <span className="font-semibold text-[#0B1F3A] group-hover:text-[#087EA4]">{t.viewCourse}</span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            {/* FEATURED VIDEOS */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
                <div>
                  <h2 className="text-3xl font-bold text-[#0B1F3A] mb-2">{t.videosTitle}</h2>
                  <p className="text-slate-600">{t.videosSubtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => goPage('videos')}
                  className="text-sm font-semibold text-[#087EA4] hover:text-[#0B1F3A] whitespace-nowrap"
                >
                  {t.navVideos}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {videos.slice(0, 3).map((vid) => (
                  <div
                    key={String(vid.id)}
                    onClick={() => setActiveVideo(vid)}
                    className="cursor-pointer bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-[#087EA4] transition-colors"
                  >
                    <div className="relative aspect-video bg-[#0B1F3A]">
                      <ImageWithFallback
                        src={String(vid.thumbnail || '')}
                        alt={localizedText(lang, String(vid.title), String(vid.title_ar))}
                      />
                      <div className="absolute inset-0 bg-[#0B1F3A]/35 flex items-center justify-center">
                        <div className="w-12 h-12 rounded-full bg-white text-[#0B1F3A] flex items-center justify-center shadow-lg">
                          {vid.is_locked ? <Lock className="w-5 h-5" /> : <Play className="w-5 h-5 ms-0.5" />}
                        </div>
                      </div>
                    </div>
                    <div className="p-5">
                      <div className="text-xs text-slate-500 mb-1.5">
                        <span>{String(vid.category)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{vid.visibility === 'public' ? t.publicAccess : t.courseOnly}</span>
                      </div>
                      <h3 className="font-bold text-[#0B1F3A] leading-snug">
                        {localizedText(lang, String(vid.title), String(vid.title_ar))}
                      </h3>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* UPCOMING EVENTS + ARTICLES */}
            <section className="bg-white border-y border-slate-200 py-16">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-12">
                <div className="lg:col-span-6">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-2xl font-bold text-[#0B1F3A]">{t.eventsTitle}</h2>
                    <button type="button" onClick={() => goPage('events')} className="text-sm font-semibold text-[#087EA4]">{t.all}</button>
                  </div>
                  <div className="space-y-4">
                    {events.slice(0, 3).map((ev) => (
                      <div
                        key={String(ev.id)}
                        onClick={() => openEvent(Number(ev.id))}
                        className="cursor-pointer p-5 rounded-xl border border-slate-200 hover:border-[#087EA4] transition-colors bg-[#F5F8FC]"
                      >
                        <div className="text-xs text-[#087EA4] font-semibold mb-1.5">
                          <span className="font-mono-num">{String(ev.start_date)}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{localizedText(lang, String(ev.location_name || ev.location_text || ''), String(ev.location_name_ar || ev.location_text || ''))}</span>
                        </div>
                        <h3 className="text-lg font-bold text-[#0B1F3A] mb-1">
                          {localizedText(lang, String(ev.title), String(ev.title_ar))}
                        </h3>
                        <div className="text-xs text-slate-600 font-mono-num">
                          {t.capacity}: {String(ev.registered_count || 0)} / {String(ev.capacity)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-2xl font-bold text-[#0B1F3A]">{t.articlesTitle}</h2>
                    <button type="button" onClick={() => goPage('articles')} className="text-sm font-semibold text-[#087EA4]">{t.all}</button>
                  </div>
                  <div className="space-y-4">
                    {articles.slice(0, 3).map((art) => (
                      <div
                        key={String(art.id)}
                        onClick={() => setActiveArticle(art)}
                        className="cursor-pointer p-5 rounded-xl border border-slate-200 hover:border-[#087EA4] transition-colors bg-white"
                      >
                        <div className="text-xs text-slate-500 mb-1.5">
                          <span>{localizedText(lang, String(art.category_name), String(art.category_name_ar))}</span>
                          {Number(art.is_tip) === 1 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-[#087EA4] font-semibold">{t.swimmingTips}</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-lg font-bold text-[#0B1F3A] mb-1">
                          {localizedText(lang, String(art.title), String(art.title_ar))}
                        </h3>
                        <p className="text-sm text-slate-600 line-clamp-2">
                          {localizedText(lang, String(art.excerpt || ''), String(art.excerpt_ar || ''))}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* TESTIMONIALS + GALLERY PREVIEW */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
                <div className="lg:col-span-5">
                  <h2 className="text-2xl font-bold text-[#0B1F3A] mb-6">{t.testimonialsTitle}</h2>
                  <div className="space-y-4">
                    {t.testimonialsList.map((item, idx) => (
                      <blockquote key={idx} className="p-6 bg-white border border-slate-200 rounded-xl">
                        <p className="text-sm text-slate-700 leading-relaxed mb-4">"{item.quote}"</p>
                        <footer className="text-xs">
                          <div className="font-bold text-[#0B1F3A]">{item.name}</div>
                          <div className="text-slate-500">{item.role}</div>
                        </footer>
                      </blockquote>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-2xl font-bold text-[#0B1F3A]">{t.galleryTitle}</h2>
                    <button type="button" onClick={() => goPage('gallery')} className="text-sm font-semibold text-[#087EA4]">{t.all}</button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    {galleries.flatMap((g) => (g.items as Array<Record<string, unknown>>) || []).slice(0, 6).map((gi) => (
                      <button
                        key={String(gi.id)}
                        type="button"
                        onClick={() => setLightboxImg({ url: String(gi.url), caption: localizedText(lang, String(gi.caption || ''), String(gi.caption_ar || '')) })}
                        className="aspect-4/3 rounded-xl overflow-hidden border border-slate-200 group"
                      >
                        <ImageWithFallback
                          src={String(gi.url)}
                          alt={localizedText(lang, String(gi.caption || 'Gallery'), String(gi.caption_ar || 'معرض'))}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* CONTACT SECTION */}
            <section className="bg-[#0B1F3A] text-white py-16">
              <div className="max-w-4xl mx-auto px-4 sm:px-6">
                <div className="mb-8">
                  <h2 className="text-3xl font-bold mb-2">{t.contactTitle}</h2>
                  <p className="text-slate-300">{t.contactSubtitle}</p>
                </div>
                {contactSent ? (
                  <div className="p-6 rounded-xl bg-white/10 border border-white/20 flex items-center gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#22B8CF] shrink-0" />
                    <p className="text-sm font-medium">{t.messageSent}</p>
                  </div>
                ) : (
                  <form onSubmit={handleContactSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <input
                      type="text"
                      required
                      placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                      value={contactForm.name}
                      onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                      className="px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-sm focus:outline-none focus:border-[#22B8CF]"
                    />
                    <input
                      type="email"
                      required
                      placeholder={t.email}
                      value={contactForm.email}
                      onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                      className="px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-sm focus:outline-none focus:border-[#22B8CF]"
                    />
                    <input
                      type="tel"
                      placeholder={t.phone}
                      value={contactForm.phone}
                      onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                      className="px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-sm focus:outline-none focus:border-[#22B8CF]"
                    />
                    <input
                      type="text"
                      placeholder={lang === 'ar' ? 'الموضوع' : 'Subject'}
                      value={contactForm.subject}
                      onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                      className="px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-sm focus:outline-none focus:border-[#22B8CF]"
                    />
                    <textarea
                      required
                      rows={3}
                      placeholder={lang === 'ar' ? 'رسالتك...' : 'Your message...'}
                      value={contactForm.message}
                      onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                      className="sm:col-span-2 px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-sm focus:outline-none focus:border-[#22B8CF]"
                    />
                    <div>
                      <button
                        type="submit"
                        className="px-6 py-3 bg-[#087EA4] hover:bg-[#22B8CF] hover:text-[#0B1F3A] text-white font-bold rounded-lg transition-colors inline-flex items-center gap-2"
                      >
                        <Send className="w-4 h-4" />
                        <span>{t.sendMessage}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </section>
          </>
        ) : page === 'about' ? (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-12">
            <div>
              <h1 className="text-3xl font-bold text-[#0B1F3A] mb-3">{t.aboutTitle}</h1>
              <p className="text-slate-600 max-w-3xl leading-relaxed">{t.aboutLead}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {coachesRoster.map((c) => (
                <div key={String(c.id)} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="aspect-square">
                    <ImageWithFallback src={String(c.profile_picture || '')} alt={localizedText(lang, String(c.full_name), String(c.full_name_ar))} />
                  </div>
                  <div className="p-4">
                    <div className="text-xs text-[#087EA4] font-semibold mb-1">{String(c.experience_years)} {t.yearsExp}</div>
                    <h3 className="font-bold text-[#0B1F3A]">{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</h3>
                    <p className="text-xs text-slate-600 mt-1">{localizedText(lang, String(c.qualification), String(c.qualification_ar))}</p>
                  </div>
                </div>
              ))}
            </div>
            <div>
              <h2 className="text-2xl font-bold mb-4">{t.dashLocations}</h2>
              <LocationMap locations={mapPoints} heightClass="h-96" />
            </div>
          </section>
        ) : page === 'courses' ? (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
              <div>
                <h1 className="text-3xl font-bold text-[#0B1F3A] mb-1">{t.coursesTitle}</h1>
                <p className="text-slate-600 text-sm">{t.coursesSubtitle}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                {['all', 'beginner', 'intermediate', 'advanced', 'competitive'].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setCourseFilter(lvl)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      courseFilter === lvl ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {lvl === 'all' ? t.allLevels : String(t[lvl as keyof typeof t] || lvl)}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredCourses.map((course) => (
                <article
                  key={String(course.id)}
                  onClick={() => openCourse(String(course.slug || course.id))}
                  className="cursor-pointer bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-[#087EA4] transition-colors"
                >
                  <div className="aspect-4/3 overflow-hidden">
                    <ImageWithFallback src={String(course.thumbnail || '')} alt={localizedText(lang, String(course.title), String(course.title_ar))} />
                  </div>
                  <div className="p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-xs text-slate-500 mb-2">
                        <span>{String(t[course.level as keyof typeof t] || course.level)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{localizedText(lang, String(course.coach_name), String(course.coach_name_ar))}</span>
                      </div>
                      <h3 className="text-xl font-bold text-[#0B1F3A] mb-2">{localizedText(lang, String(course.title), String(course.title_ar))}</h3>
                      <p className="text-sm text-slate-600 mb-4">{localizedText(lang, String(course.description), String(course.description_ar))}</p>
                    </div>
                    <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                      <span className="font-bold font-mono-num text-[#087EA4]">
                        {Number(course.is_free) === 1 ? t.free : `${course.price} ${t.egp}`}
                      </span>
                      <span className="text-sm font-semibold text-[#0B1F3A]">{t.viewCourse}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : page === 'course_detail' && selectedCourseDetail ? (
          (() => {
            const c = selectedCourseDetail.course as Record<string, unknown>;
            const lessons = (selectedCourseDetail.lessons as Array<Record<string, unknown>>) || [];
            const cVideos = (selectedCourseDetail.videos as Array<Record<string, unknown>>) || [];
            const enrollment = selectedCourseDetail.enrollment as Record<string, unknown> | null;
            return (
              <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-8">
                <button type="button" onClick={() => goPage('courses')} className="text-sm font-semibold text-[#087EA4]">
                  {t.coursesTitle}
                </button>
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2">
                  <div className="aspect-4/3 md:aspect-auto">
                    <ImageWithFallback src={String(c.thumbnail || '')} alt={localizedText(lang, String(c.title), String(c.title_ar))} />
                  </div>
                  <div className="p-8 flex flex-col justify-between">
                    <div>
                      <div className="text-xs text-slate-500 mb-2">
                        <span>{String(t[c.level as keyof typeof t] || c.level)}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono-num">{String(c.duration_hours)}</span> {t.hours}
                      </div>
                      <h1 className="text-2xl font-bold text-[#0B1F3A] mb-3">{localizedText(lang, String(c.title), String(c.title_ar))}</h1>
                      <p className="text-sm text-slate-600 leading-relaxed mb-4">{localizedText(lang, String(c.description), String(c.description_ar))}</p>
                      <p className="text-xs font-semibold text-slate-700">
                        {localizedText(lang, String(c.coach_name), String(c.coach_name_ar))} — {localizedText(lang, String(c.coach_qualification || ''), String(c.coach_qualification_ar || ''))}
                      </p>
                    </div>
                    <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between gap-4">
                      <span className="text-xl font-extrabold font-mono-num text-[#087EA4]">
                        {Number(c.is_free) === 1 ? t.free : `${c.price} ${t.egp}`}
                      </span>
                      {enrollment ? (
                        <span className="px-4 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-sm font-bold">{t.enrolled}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleEnrollCourse(Number(c.id))}
                          className="px-5 py-2.5 bg-[#087EA4] hover:bg-[#0B1F3A] text-white font-semibold rounded-lg transition-colors"
                        >
                          {t.enrollNow}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-6">
                  <h2 className="text-xl font-bold text-[#0B1F3A] mb-4">{t.courseSyllabus}</h2>
                  <div className="divide-y divide-slate-200">
                    {lessons.map((l) => (
                      <div key={String(l.id)} className="py-4 flex items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <BookOpen className="w-4 h-4 text-[#087EA4] mt-1 shrink-0" />
                          <div>
                            <div className="font-semibold text-sm text-[#0B1F3A]">
                              <span className="font-mono-num me-2">{String(l.lesson_order)}.</span>
                              {localizedText(lang, String(l.title), String(l.title_ar))}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{localizedText(lang, String(l.description || ''), String(l.description_ar || ''))}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-xs text-slate-500">
                          {Boolean(l.pdf_url) && (
                            <span className="inline-flex items-center gap-1 text-[#087EA4] font-semibold">
                              <FileText className="w-3.5 h-3.5" /> PDF
                            </span>
                          )}
                          <span className="font-mono-num">{String(l.duration_minutes)} {t.minutes}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {cVideos.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6">
                    <h2 className="text-xl font-bold text-[#0B1F3A] mb-4">{t.videosTitle}</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {cVideos.map((v) => (
                        <button
                          key={String(v.id)}
                          type="button"
                          onClick={() => setActiveVideo(v)}
                          className="text-start p-4 rounded-xl border border-slate-200 hover:border-[#087EA4] flex items-center justify-between gap-4"
                        >
                          <div>
                            <div className="font-semibold text-sm text-[#0B1F3A]">{localizedText(lang, String(v.title), String(v.title_ar))}</div>
                            <div className="text-xs text-slate-500 mt-1">{v.is_locked ? t.lockedVideo : t.watchVideo}</div>
                          </div>
                          {v.is_locked ? <Lock className="w-5 h-5 text-slate-400 shrink-0" /> : <Play className="w-5 h-5 text-[#087EA4] shrink-0" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          })()
        ) : page === 'videos' ? (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
            <h1 className="text-3xl font-bold text-[#0B1F3A] mb-2">{t.videosTitle}</h1>
            <p className="text-slate-600 mb-8">{t.videosSubtitle}</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {videos.map((vid) => (
                <div
                  key={String(vid.id)}
                  onClick={() => setActiveVideo(vid)}
                  className="cursor-pointer bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-[#087EA4] transition-colors"
                >
                  <div className="relative aspect-video bg-[#0B1F3A]">
                    <ImageWithFallback src={String(vid.thumbnail || '')} alt={localizedText(lang, String(vid.title), String(vid.title_ar))} />
                    <div className="absolute inset-0 bg-[#0B1F3A]/40 flex items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-white text-[#0B1F3A] flex items-center justify-center">
                        {vid.is_locked ? <Lock className="w-5 h-5" /> : <Play className="w-5 h-5 ms-0.5" />}
                      </div>
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="text-xs text-slate-500 mb-1">
                      <span>{String(vid.category)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{vid.is_locked ? t.lockedVideo : t.publicAccess}</span>
                    </div>
                    <h3 className="font-bold text-[#0B1F3A]">{localizedText(lang, String(vid.title), String(vid.title_ar))}</h3>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : page === 'events' ? (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
            <h1 className="text-3xl font-bold text-[#0B1F3A] mb-2">{t.eventsTitle}</h1>
            <p className="text-slate-600 mb-8">{t.eventsSubtitle}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {events.map((ev) => (
                <div
                  key={String(ev.id)}
                  onClick={() => openEvent(Number(ev.id))}
                  className="cursor-pointer bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-[#087EA4] transition-colors flex flex-col"
                >
                  <div className="aspect-video">
                    <ImageWithFallback src={String(ev.image || '')} alt={localizedText(lang, String(ev.title), String(ev.title_ar))} />
                  </div>
                  <div className="p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-xs text-[#087EA4] font-semibold mb-2 flex items-center gap-3">
                        <span className="inline-flex items-center gap-1 font-mono-num"><Calendar className="w-3.5 h-3.5" /> {String(ev.start_date)}</span>
                        <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {localizedText(lang, String(ev.location_name || ev.location_text || ''), String(ev.location_name_ar || ev.location_text || ''))}</span>
                      </div>
                      <h3 className="text-xl font-bold text-[#0B1F3A] mb-2">{localizedText(lang, String(ev.title), String(ev.title_ar))}</h3>
                      <p className="text-sm text-slate-600 mb-4">{localizedText(lang, String(ev.description), String(ev.description_ar))}</p>
                    </div>
                    <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-sm">
                      <span className="font-mono-num text-slate-600">{t.capacity}: {String(ev.registered_count || 0)}/{String(ev.capacity)}</span>
                      <span className="font-bold text-[#087EA4]">{Number(ev.fee) === 0 ? t.free : `${ev.fee} ${t.egp}`}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : page === 'event_detail' && selectedEventDetail ? (
          (() => {
            const ev = selectedEventDetail.event as Record<string, unknown>;
            const myReg = selectedEventDetail.my_registration as Record<string, unknown> | null;
            return (
              <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-6">
                <button type="button" onClick={() => goPage('events')} className="text-sm font-semibold text-[#087EA4]">{t.eventsTitle}</button>
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="aspect-video">
                    <ImageWithFallback src={String(ev.image || '')} alt={localizedText(lang, String(ev.title), String(ev.title_ar))} />
                  </div>
                  <div className="p-8 space-y-4">
                    <div className="text-sm text-[#087EA4] font-semibold flex flex-wrap gap-4">
                      <span className="inline-flex items-center gap-1.5 font-mono-num"><Calendar className="w-4 h-4" /> {String(ev.start_date)} — {String(ev.end_date)}</span>
                      <span className="inline-flex items-center gap-1.5"><Clock className="w-4 h-4" /> {t.deadline}: <span className="font-mono-num">{String(ev.registration_deadline)}</span></span>
                    </div>
                    <h1 className="text-3xl font-bold text-[#0B1F3A]">{localizedText(lang, String(ev.title), String(ev.title_ar))}</h1>
                    <p className="text-slate-600 leading-relaxed">{localizedText(lang, String(ev.description), String(ev.description_ar))}</p>
                    <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
                      <div className="text-sm font-mono-num">
                        {t.capacity}: <strong>{String(ev.registered_count || 0)} / {String(ev.capacity)}</strong> · {Number(ev.fee) === 0 ? t.free : `${ev.fee} ${t.egp}`}
                      </div>
                      {myReg ? (
                        <span className="px-4 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-sm font-bold">
                          {t.registeredEvent} ({String(myReg.status)})
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRegisterEvent(Number(ev.id))}
                          className="px-6 py-2.5 bg-[#087EA4] hover:bg-[#0B1F3A] text-white font-semibold rounded-lg transition-colors"
                        >
                          {t.registerEvent}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            );
          })()
        ) : page === 'articles' ? (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
              <h1 className="text-3xl font-bold text-[#0B1F3A]">{t.articlesTitle}</h1>
              <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setArticleFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${articleFilter === 'all' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'}`}
                >
                  {t.allArticles}
                </button>
                <button
                  type="button"
                  onClick={() => setArticleFilter('tips')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${articleFilter === 'tips' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'}`}
                >
                  {t.swimmingTips}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredArticles.map((art) => (
                <article
                  key={String(art.id)}
                  onClick={() => setActiveArticle(art)}
                  className="cursor-pointer bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-[#087EA4] transition-colors flex flex-col sm:flex-row"
                >
                  <div className="sm:w-48 shrink-0 aspect-4/3 sm:aspect-auto">
                    <ImageWithFallback src={String(art.featured_image || '')} alt={localizedText(lang, String(art.title), String(art.title_ar))} />
                  </div>
                  <div className="p-5">
                    <div className="text-xs text-slate-500 mb-1.5">
                      <span>{localizedText(lang, String(art.category_name), String(art.category_name_ar))}</span>
                      {Number(art.is_tip) === 1 && <span> · {t.swimmingTips}</span>}
                    </div>
                    <h3 className="font-bold text-lg text-[#0B1F3A] mb-2">{localizedText(lang, String(art.title), String(art.title_ar))}</h3>
                    <p className="text-sm text-slate-600 line-clamp-2">{localizedText(lang, String(art.excerpt || ''), String(art.excerpt_ar || ''))}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : page === 'gallery' ? (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-10">
            <h1 className="text-3xl font-bold text-[#0B1F3A]">{t.galleryTitle}</h1>
            {galleries.map((g) => (
              <div key={String(g.id)} className="space-y-4">
                <h2 className="text-xl font-bold text-[#0B1F3A]">{localizedText(lang, String(g.title), String(g.title_ar))}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {((g.items as Array<Record<string, unknown>>) || []).map((gi) => (
                    <button
                      key={String(gi.id)}
                      type="button"
                      onClick={() => setLightboxImg({ url: String(gi.url), caption: localizedText(lang, String(gi.caption || ''), String(gi.caption_ar || '')) })}
                      className="group relative aspect-4/3 rounded-xl overflow-hidden border border-slate-200 text-start"
                    >
                      <ImageWithFallback src={String(gi.url)} alt={localizedText(lang, String(gi.caption || ''), String(gi.caption_ar || ''))} />
                      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent text-white text-xs font-medium">
                        {localizedText(lang, String(gi.caption || ''), String(gi.caption_ar || ''))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ) : (
          <section className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
            <h1 className="text-3xl font-bold text-[#0B1F3A] mb-2">{t.contactTitle}</h1>
            <p className="text-slate-600 mb-6">{t.contactSubtitle}</p>
            <form onSubmit={handleContactSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <input type="text" required placeholder={lang === 'ar' ? 'الاسم' : 'Name'} value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm" />
              <input type="email" required placeholder={t.email} value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm" />
              <input type="tel" placeholder={t.phone} value={contactForm.phone} onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })} className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm" />
              <textarea required rows={4} placeholder={lang === 'ar' ? 'الرسالة' : 'Message'} value={contactForm.message} onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })} className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm" />
              <button type="submit" className="px-6 py-2.5 bg-[#087EA4] text-white font-semibold rounded-lg">{t.sendMessage}</button>
            </form>
          </section>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-600">
          <div className="font-semibold text-[#0B1F3A]">C.MANSOUR · {t.academyTitle}</div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => goPage('about')} className="hover:text-[#087EA4]">{t.navAbout}</button>
            <button type="button" onClick={() => goPage('courses')} className="hover:text-[#087EA4]">{t.navCourses}</button>
            <button type="button" onClick={() => goPage('gallery')} className="hover:text-[#087EA4]">{t.navGallery}</button>
            <button type="button" onClick={() => goPage('contact')} className="hover:text-[#087EA4]">{t.navContact}</button>
            <a href="/api/v1/download-source" download="cmansour-platform.zip" className="text-[#087EA4] font-semibold hover:underline">
              {lang === 'ar' ? 'تحميل الكود (ZIP)' : 'Download ZIP'}
            </a>
          </div>
          <div className="text-xs font-mono-num text-slate-500">© {new Date().getFullYear()} C.MANSOUR</div>
        </div>
      </footer>

      {/* Video Player Modal */}
      <Modal
        open={Boolean(activeVideo)}
        onClose={() => setActiveVideo(null)}
        title={activeVideo ? localizedText(lang, String(activeVideo.title), String(activeVideo.title_ar)) : ''}
        maxWidth="max-w-3xl"
      >
        {activeVideo && (
          activeVideo.is_locked ? (
            <div className="py-10 text-center space-y-4">
              <Lock className="w-10 h-10 text-[#087EA4] mx-auto" />
              <p className="text-sm font-semibold text-[#0B1F3A]">{t.lockedVideo}</p>
              <button
                type="button"
                onClick={() => {
                  const cid = activeVideo.course_id;
                  setActiveVideo(null);
                  if (cid) openCourse(Number(cid));
                }}
                className="px-5 py-2.5 bg-[#087EA4] text-white text-sm font-semibold rounded-lg"
              >
                {t.viewCourse}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="aspect-video rounded-xl overflow-hidden bg-black">
                <iframe
                  src={toEmbedUrl(String(activeVideo.video_url), String(activeVideo.provider))}
                  title={String(activeVideo.title)}
                  className="w-full h-full"
                  allowFullScreen
                />
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                {localizedText(lang, String(activeVideo.description || ''), String(activeVideo.description_ar || ''))}
              </p>
            </div>
          )
        )}
      </Modal>

      {/* Article Reader Modal */}
      <Modal
        open={Boolean(activeArticle)}
        onClose={() => setActiveArticle(null)}
        title={activeArticle ? localizedText(lang, String(activeArticle.title), String(activeArticle.title_ar)) : ''}
      >
        {activeArticle && (
          <div className="space-y-4">
            <div className="aspect-video rounded-xl overflow-hidden">
              <ImageWithFallback src={String(activeArticle.featured_image || '')} alt={String(activeArticle.title)} />
            </div>
            <p className="text-sm text-slate-700 leading-loose">
              {localizedText(lang, String(activeArticle.content), String(activeArticle.content_ar))}
            </p>
          </div>
        )}
      </Modal>

      {/* Gallery Lightbox */}
      <Modal
        open={Boolean(lightboxImg)}
        onClose={() => setLightboxImg(null)}
        title={lightboxImg?.caption || t.galleryTitle}
        maxWidth="max-w-4xl"
      >
        {lightboxImg && (
          <div className="space-y-3">
            <img src={lightboxImg.url} alt={lightboxImg.caption} referrerPolicy="no-referrer" className="w-full max-h-[70vh] object-contain rounded-lg bg-slate-900" />
            {lightboxImg.caption && <p className="text-sm text-slate-600">{lightboxImg.caption}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
};
