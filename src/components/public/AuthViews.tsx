import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Lock, Mail, UserCheck } from 'lucide-react';
import { useApp, type UserProfile } from '../../context/AppContext';

interface AuthViewsProps {
  initialMode?: 'login' | 'register';
  onSuccess: (user: UserProfile) => void;
  onBackHome: () => void;
}

export const AuthViews: React.FC<AuthViewsProps> = ({
  initialMode = 'login',
  onSuccess,
  onBackHome,
}) => {
  const { t, lang, setSession, notify, apiFetch, toggleLang } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [loading, setLoading] = useState(false);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register fields
  const [fullName, setFullName] = useState('');
  const [fullNameAr, setFullNameAr] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<'adult' | 'child'>('adult');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [dob, setDob] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setSession(data.token, data.user);
      notify(lang === 'ar' ? `مرحباً ${data.user.full_name_ar || data.user.full_name}` : `Welcome ${data.user.full_name}`, 'success');
      onSuccess(data.user);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Login failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          full_name_ar: fullNameAr || fullName,
          email,
          password,
          phone,
          category,
          gender,
          date_of_birth: dob || null,
          guardian_name: guardianName,
          guardian_phone: guardianPhone,
        }),
      });
      setSession(data.token, data.user);
      notify(lang === 'ar' ? 'تم إنشاء الحساب بنجاح' : 'Account registered successfully', 'success');
      onSuccess(data.user);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Registration failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPassword: string) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPassword);
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-screen bg-[#F5F8FC] flex flex-col justify-between">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B1F3A] hover:text-[#087EA4] transition-colors whitespace-nowrap"
        >
          <BackIcon className="w-4 h-4" />
          <span>{t.backToHome}</span>
        </button>
        <span className="font-display-en text-xl font-bold tracking-tight text-[#0B1F3A]">C.MANSOUR</span>
        <button
          type="button"
          onClick={toggleLang}
          className="text-sm font-semibold text-[#087EA4] hover:text-[#0B1F3A] transition-colors whitespace-nowrap"
        >
          {t.switchLang}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {/* Left Athletic Visual Panel */}
          <div className="lg:col-span-2 bg-[#0B1F3A] text-white p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-[#22B8CF] mb-3">{t.academyTitle}</p>
              <h1 className="text-2xl font-bold leading-snug mb-4">
                {mode === 'login' ? t.loginTitle : t.registerTitle}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">{t.loginSubtitle}</p>
            </div>

            <div className="mt-8 pt-6 border-t border-white/15">
              <p className="text-xs font-semibold text-[#22B8CF] mb-3">{t.devAccountsTitle}</p>
              <div className="space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => fillDemo('admin@cmansour.com', 'ChangeMe@123')}
                  className="w-full text-start px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="font-semibold">Super Admin</span>
                  <span className="font-mono-num text-slate-300">admin@cmansour.com</span>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('mansour@cmansour.com', 'Coach@123')}
                  className="w-full text-start px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="font-semibold">Head Coach</span>
                  <span className="font-mono-num text-slate-300">mansour@cmansour.com</span>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('tarek@cmansour.com', 'Coach@123')}
                  className="w-full text-start px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="font-semibold">Coach (GPS)</span>
                  <span className="font-mono-num text-slate-300">tarek@cmansour.com</span>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('youssef@cmansour.com', 'Trainee@123')}
                  className="w-full text-start px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="font-semibold">Trainee</span>
                  <span className="font-mono-num text-slate-300">youssef@cmansour.com</span>
                </button>
              </div>
              <p className="mt-3 text-[11px] text-slate-400">{t.devAdminNote}</p>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="lg:col-span-3 p-8">
            <div className="flex items-center gap-2 p-1 bg-[#F5F8FC] rounded-lg mb-6 w-fit">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {t.navLogin}
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {t.navRegister}
              </button>
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-[#0B1F3A] mb-1.5">{t.email}</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute top-3.5 start-3.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@cmansour.com"
                      className="w-full ps-10 pe-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#087EA4]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#0B1F3A] mb-1.5">{t.password}</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute top-3.5 start-3.5" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full ps-10 pe-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#087EA4]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 px-5 bg-[#087EA4] hover:bg-[#0B1F3A] text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{loading ? t.loading : t.navLogin}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{t.fullNameAr}</label>
                    <input
                      type="text"
                      required
                      value={fullNameAr}
                      onChange={(e) => setFullNameAr(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#087EA4]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{t.fullNameEn}</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#087EA4]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{t.email}</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#087EA4]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{t.phone}</label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#087EA4]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{t.category}</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as 'adult' | 'child')}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                    >
                      <option value="adult">{t.adult}</option>
                      <option value="child">{t.child}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{lang === 'ar' ? 'النوع' : 'Gender'}</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as 'male' | 'female')}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                    >
                      <option value="male">{lang === 'ar' ? 'ذكر' : 'Male'}</option>
                      <option value="female">{lang === 'ar' ? 'أنثى' : 'Female'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{lang === 'ar' ? 'تاريخ الميلاد' : 'Date of Birth'}</label>
                    <input
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                    />
                  </div>
                </div>
                {category === 'child' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3 rounded-lg bg-[#F5F8FC] border border-slate-200">
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{t.guardianName}</label>
                      <input
                        type="text"
                        required
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{t.guardianPhone}</label>
                      <input
                        type="tel"
                        required
                        value={guardianPhone}
                        onChange={(e) => setGuardianPhone(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                      />
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">{t.password}</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#087EA4]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 px-5 bg-[#087EA4] hover:bg-[#0B1F3A] text-white font-semibold rounded-lg transition-colors disabled:opacity-60"
                >
                  {loading ? t.loading : t.navRegister}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
