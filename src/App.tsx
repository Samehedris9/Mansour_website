import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ToastContainer } from './components/ui/Common';
import { PublicWebsite } from './components/public/PublicWebsite';
import { AuthViews } from './components/public/AuthViews';
import { DashboardShell, type DashSection } from './components/dashboard/DashboardShell';
import {
  AdminOverview,
  AssignmentsManager,
  AttendanceReportsManager,
  AttendanceSettingsManager,
  CoachesManager,
  LocationsManager,
  SchedulesManager,
} from './components/dashboard/AdminModules';
import {
  CmsManager,
  CoursesManager,
  EventsManager,
  TraineesManager,
  VideosManager,
} from './components/dashboard/ContentModules';
import {
  CoachDashboardView,
  TraineeDashboardView,
} from './components/dashboard/CoachAndTraineeDashboards';

type AppRoute = 'public' | 'auth' | 'dashboard';

const MainRouter: React.FC = () => {
  const { user } = useApp();
  const [route, setRoute] = useState<AppRoute>('public');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [section, setSection] = useState<DashSection>('overview');

  if (route === 'auth') {
    return (
      <AuthViews
        initialMode={authMode}
        onBackHome={() => setRoute('public')}
        onSuccess={() => {
          setSection('overview');
          setRoute('dashboard');
        }}
      />
    );
  }

  if (route === 'dashboard' && user) {
    const isAdmin = user.role === 'super_admin' || user.role === 'head_coach';
    const isCoach = user.role === 'coach' || user.role === 'head_coach';

    const renderSection = () => {
      if (section === 'overview') {
        if (isAdmin) return <AdminOverview />;
        if (user.role === 'coach') return <CoachDashboardView section="overview" />;
        return <TraineeDashboardView section="overview" />;
      }
      if (section === 'gps_checkin' && isCoach) return <CoachDashboardView section="gps_checkin" />;
      if (section === 'coaches' && isAdmin) return <CoachesManager />;
      if (section === 'locations' && isAdmin) return <LocationsManager />;
      if (section === 'assignments' && isAdmin) return <AssignmentsManager />;
      if (section === 'schedules' && (isAdmin || isCoach)) return <SchedulesManager />;
      if (section === 'attendance' && (isAdmin || isCoach)) return <AttendanceReportsManager />;
      if (section === 'trainees' && isAdmin) return <TraineesManager />;
      if (section === 'courses' && isAdmin) return <CoursesManager />;
      if (section === 'videos' && isAdmin) return <VideosManager />;
      if (section === 'events' && isAdmin) return <EventsManager />;
      if (section === 'cms' && isAdmin) return <CmsManager />;
      if (section === 'settings' && isAdmin) return <AttendanceSettingsManager />;
      if (section === 'my_courses') return <TraineeDashboardView section="my_courses" />;
      if (section === 'my_events') return <TraineeDashboardView section="my_events" />;
      return <AdminOverview />;
    };

    return (
      <DashboardShell
        activeSection={section}
        onSelectSection={setSection}
        onBackToSite={() => setRoute('public')}
      >
        {renderSection()}
      </DashboardShell>
    );
  }

  return (
    <PublicWebsite
      onOpenAuth={(mode = 'login') => {
        setAuthMode(mode);
        setRoute('auth');
      }}
      onOpenDashboard={() => {
        setSection('overview');
        setRoute('dashboard');
      }}
    />
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainRouter />
      <ToastContainer />
    </AppProvider>
  );
}
