import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  MapPin,
  Link2,
  CalendarDays,
  ClipboardCheck,
  Navigation,
  GraduationCap,
  BookOpen,
  Video,
  Trophy,
  Newspaper,
  Settings,
  Bell,
  LogOut,
  Globe,
  Menu,
  X,
  CheckCheck,
} from 'lucide-react';
import { useApp, localizedText } from '../../context/AppContext';

export type DashSection =
  | 'overview'
  | 'coaches'
  | 'locations'
  | 'assignments'
  | 'schedules'
  | 'attendance'
  | 'gps_checkin'
  | 'trainees'
  | 'courses'
  | 'videos'
  | 'events'
  | 'cms'
  | 'settings'
  | 'my_courses'
  | 'my_events';

interface DashboardShellProps {
  activeSection: DashSection;
  onSelectSection: (s: DashSection) => void;
  onBackToSite: () => void;
  children: React.ReactNode;
}

export const DashboardShell: React.FC<DashboardShellProps> = ({
  activeSection,
  onSelectSection,
  onBackToSite,
  children,
}) => {
  const { user, lang, t, toggleLang, clearSession, apiFetch, notify } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);

  const loadNotifications = async () => {
    try {
      const rows = await apiFetch<Array<Record<string, unknown>>>('/api/v1/notifications');
      setNotifications(rows);
    } catch {
      // ignore initial notification error
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [activeSection]);

  const markAllRead = async () => {
    await apiFetch('/api/v1/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  };

  const unreadCount = notifications.filter((n) => Number(n.is_read) === 0).length;
  const role = user?.role || 'trainee';
  const isAdmin = role === 'super_admin' || role === 'head_coach';
  const isCoach = role === 'coach' || role === 'head_coach';

  const allNavItems: Array<{ id: DashSection; label: string; Icon: React.ElementType; visible: boolean }> = [
    { id: 'overview', label: t.dashOverview, Icon: LayoutDashboard, visible: true },
    { id: 'gps_checkin', label: t.dashGpsCheckin, Icon: Navigation, visible: isCoach },
    { id: 'coaches', label: t.dashCoaches, Icon: Users, visible: isAdmin },
    { id: 'locations', label: t.dashLocations, Icon: MapPin, visible: isAdmin },
    { id: 'assignments', label: t.dashAssignments, Icon: Link2, visible: isAdmin },
    { id: 'schedules', label: t.dashSchedules, Icon: CalendarDays, visible: isAdmin || isCoach },
    { id: 'attendance', label: t.dashAttendance, Icon: ClipboardCheck, visible: isAdmin || isCoach },
    { id: 'trainees', label: t.dashTrainees, Icon: GraduationCap, visible: isAdmin },
    { id: 'courses', label: t.dashCourses, Icon: BookOpen, visible: isAdmin },
    { id: 'videos', label: t.dashVideos, Icon: Video, visible: isAdmin },
    { id: 'events', label: t.dashEvents, Icon: Trophy, visible: isAdmin },
    { id: 'cms', label: t.dashCms, Icon: Newspaper, visible: isAdmin },
    { id: 'settings', label: t.dashSettings, Icon: Settings, visible: isAdmin },
    { id: 'my_courses', label: t.dashMyCourses, Icon: BookOpen, visible: role === 'trainee' },
    { id: 'my_events', label: t.dashMyEvents, Icon: Trophy, visible: role === 'trainee' },
  ];
  const navItems = allNavItems.filter((item) => item.visible);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearSession();
    notify(lang === 'ar' ? 'تم تسجيل الخروج' : 'Signed out', 'info');
    onBackToSite();
  };

  const activeItem = navItems.find((n) => n.id === activeSection);

  return (
    <div className="min-h-screen bg-[#F5F8FC] flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 start-0 z-50 w-64 bg-[#0B1F3A] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : lang === 'ar' ? 'translate-x-full lg:translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between">
          <button type="button" onClick={onBackToSite} className="font-display-en text-xl font-bold tracking-tight text-white">
            C.MANSOUR
          </button>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 border-b border-white/10">
          <div className="text-sm font-bold truncate">{localizedText(lang, user?.full_name, user?.full_name_ar)}</div>
          <div className="text-xs text-[#22B8CF] mt-0.5 capitalize">{role.replace('_', ' ')}</div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.Icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-start ${
                  active ? 'bg-[#087EA4] text-white font-semibold' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1">
          <button
            type="button"
            onClick={onBackToSite}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/10"
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>{t.backToHome}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-xs font-medium text-red-300 hover:bg-red-500/15"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{t.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#0B1F3A] hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-[#0B1F3A] truncate">
              {activeItem?.label || t.dashOverview}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0 relative">
            <button
              type="button"
              onClick={toggleLang}
              className="px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] bg-[#F5F8FC] hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              {t.switchLang}
            </button>

            <button
              type="button"
              onClick={() => {
                setNotifOpen(!notifOpen);
                if (!notifOpen) loadNotifications();
              }}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A]"
              aria-label={t.dashNotifications}
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -end-0.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-num flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute top-12 end-0 w-80 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-bold text-[#0B1F3A]">{t.dashNotifications}</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-xs font-semibold text-[#087EA4] inline-flex items-center gap-1"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'تحديد كمقروء' : 'Mark all read'}</span>
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 text-center">{t.noData}</div>
                  ) : (
                    notifications.map((n) => (
                      <div key={String(n.id)} className={`p-3 text-xs ${Number(n.is_read) === 0 ? 'bg-[#F5F8FC]' : ''}`}>
                        <div className="font-bold text-[#0B1F3A]">{localizedText(lang, String(n.title), String(n.title_ar))}</div>
                        <div className="text-slate-600 mt-0.5">{localizedText(lang, String(n.message), String(n.message_ar))}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
