import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Moon,
  Sun,
  AlertCircle,
  Info,
  Play,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext.tsx';
import { api } from '../services/api.ts';
import { AuthUser } from '../types/index.ts';
import { useThrottledSubmit } from '../hooks/useThrottledSubmit.ts';
import { AppleBubbleButton } from '../components/common/AppleBubbleButton.tsx';
import { DEMO_STATIC_CREDENTIALS } from '../utils/taihoSeedData.ts';
import loginHeroImg from '../assets/images/taiho_login_hero_1796021019639.jpg';

const BRAND_LOGO_SRC = '/assets/aistudio/taiho-logo-120x120_f074dc3c.jpg';

interface LoginPageProps {
  onLoginSuccess: (user: AuthUser) => void;
  sessionNotice?: string | null;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess, sessionNotice }) => {
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<'login' | 'claim-admin'>('login');
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isStartingDemo, setIsStartingDemo] = useState(false);
  const { isSubmitting, run } = useThrottledSubmit({ minDisabledMs: 450, cooldownMs: 500 });

  useEffect(() => {
    let active = true;
    api.auth.setupStatus().then((status) => {
      if (!active) return;
      if (status.dbConfigured && status.needsAdminSetup) {
        setNeedsAdminSetup(true);
        setMode('claim-admin');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const isBusy = isSubmitting || isStartingDemo;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isStartingDemo) return;
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both your email and password.');
      return;
    }

    try {
      await run(async () => {
        if (mode === 'claim-admin') {
          if (!name.trim()) {
            throw new Error('Please enter the Owner / Admin full name.');
          }
          if (password.length < 8) {
            throw new Error('Password must be at least 8 characters.');
          }
          const res = await api.auth.claimAdmin({
            name: name.trim(),
            email: trimmedEmail,
            password,
          });
          onLoginSuccess(res.user);
        } else {
          const res = await api.auth.login({
            email: trimmedEmail,
            password,
          });
          onLoginSuccess(res.user);
        }
      });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to sign in. Please check your credentials.');
    }
  };

  const handleViewDemo = async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setIsStartingDemo(true);
    try {
      const res = await api.auth.demoLogin();
      onLoginSuccess(res.user);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to start demo mode right now.');
    } finally {
      setIsStartingDemo(false);
    }
  };

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden bg-[#F2F4F4] dark:bg-[#0F1113] text-[#14161A] dark:text-[#F2F4F5] flex items-center justify-center p-3 sm:p-4 lg:p-5 relative transition-colors duration-200 selection:bg-[#D4F56B] selection:text-[#14161A]">
      {/* Theme Toggle */}
      <AppleBubbleButton
        type="button"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        hoverScale={1.06}
        tapScale={0.86}
        className="!fixed top-3 right-3 sm:top-4 sm:right-4 z-30 w-10 h-10 rounded-[14px] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_1px_2px_rgba(20,22,26,0.04)] flex items-center justify-center text-[#14161A] dark:text-[#F6E7A1] hover:border-[#D7DBDF] dark:hover:border-[#373E47] transition-colors cursor-pointer"
      >
        {theme === 'dark' ? <Sun className="relative z-10 w-4 h-4" /> : <Moon className="relative z-10 w-4 h-4" />}
      </AppleBubbleButton>

      {/* Main Split Card Container */}
      <div className="w-full max-w-[1140px] lg:max-h-[calc(100dvh-2.5rem)] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] rounded-[26px] sm:rounded-[32px] p-4 sm:p-5 lg:p-6 shadow-[0_12px_40px_rgba(20,22,26,0.07)] dark:shadow-[0_16px_48px_rgba(0,0,0,0.48)] grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch relative overflow-hidden">
        {/* Ambient Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-28 w-[380px] h-[380px] rounded-full bg-[radial-gradient(circle,rgba(212,245,107,0.42)_0%,rgba(146,226,179,0.28)_38%,rgba(169,200,250,0.16)_65%,transparent_80%)] dark:bg-[radial-gradient(circle,rgba(23,128,125,0.38)_0%,rgba(212,245,107,0.12)_45%,transparent_75%)] blur-2xl"
        />

        {/* LEFT PANEL: Clean Full-Bleed 3D Machinery Visual Showcase */}
        <section
          aria-label="Taiho Trader Highlights"
          className="hidden lg:flex lg:col-span-6 bg-[#0E4D4B] rounded-[24px] p-7 xl:p-8 flex-col justify-between text-white relative overflow-hidden min-h-[540px]"
        >
          {/* Bespoke 3D Studio Machinery Visual */}
          <img
            src={loginHeroImg}
            alt="Taiho Trader precision optical color sorter and industrial compressor unit"
            className="absolute inset-0 w-full h-full object-cover object-[50%_14%] select-none pointer-events-none"
          />

          {/* Subtle Top Editorial Scrim for Crisp Headline Readability */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[34%] bg-gradient-to-b from-[#082E2D]/80 via-[#0B3F3E]/30 to-transparent"
          />

          {/* Clean Editorial Headline (No Eyebrow Pills, No Bottom Cards) */}
          <div className="relative z-10">
            <h2 className="text-[26px] xl:text-[31px] font-bold leading-[1.15] tracking-[-0.025em] text-white text-balance max-w-[20ch] drop-shadow-[0_2px_12px_rgba(0,0,0,0.22)]">
              Industrial machinery trading, built for precision.
            </h2>
          </div>
        </section>

        {/* RIGHT PANEL: Auth Form */}
        <main className="lg:col-span-6 flex flex-col justify-center px-2 py-2 sm:px-6 sm:py-4 lg:px-8 lg:py-3 relative z-10">
          <div className="w-full max-w-[390px] mx-auto">
            {/* Compact Clean Visual Banner on Mobile (< lg) */}
            <div className="lg:hidden relative h-28 rounded-[18px] overflow-hidden mb-4 bg-[#0E4D4B] border border-black/5">
              <img
                src={loginHeroImg}
                alt="Taiho Trader industrial machinery"
                className="w-full h-full object-cover object-[50%_55%]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#072625]/85 via-[#093534]/35 to-transparent" />
              <div className="absolute inset-0 p-3.5 flex items-end">
                <span className="text-sm font-bold text-white leading-tight drop-shadow-xs">
                  Precision Machinery Trading
                </span>
              </div>
            </div>

            {/* Official Taiho Brand Mark Lockup */}
            <div className="flex items-center justify-center gap-3">
              <div className="w-11 h-11 rounded-[12px] bg-white border border-[#E3E6E8] dark:border-[#2A2F35] p-1 flex items-center justify-center overflow-hidden shadow-xs shrink-0">
                <img
                  src={BRAND_LOGO_SRC}
                  alt="Taiho Trader"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="text-left">
                <div className="text-[18px] font-bold tracking-[-0.02em] text-[#14161A] dark:text-[#F2F4F5] leading-tight">
                  Taiho Trader
                </div>
                <div className="text-[11px] font-semibold text-[#636B76] dark:text-[#8A929C]">
                  Business Management System
                </div>
              </div>
            </div>

            {/* Greeting */}
            <div className="text-center mt-4 mb-5">
              <h1 className="text-[24px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#14161A] dark:text-[#F2F4F5]">
                {mode === 'claim-admin' ? 'Initialize Owner Account' : 'Welcome Back'}
              </h1>
              <p className="mt-1 text-[13px] font-normal text-[#636B76] dark:text-[#8A929C]">
                {mode === 'claim-admin'
                  ? 'First-run setup: create your primary Admin login for PostgreSQL.'
                  : 'Sign in to manage quotations, sales orders, billing, and services'}
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mb-3 rounded-[12px] border border-rose-300 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <span className="font-medium leading-snug">{errorMessage}</span>
              </div>
            )}

            {!errorMessage && sessionNotice && (
              <div
                role="status"
                className="mb-3 rounded-[12px] border border-[#17807D]/30 dark:border-[#D4F56B]/30 bg-[#17807D]/10 dark:bg-[#D4F56B]/12 px-3 py-2 flex items-start gap-2 text-xs text-[#125A58] dark:text-[#E8F8B0]"
              >
                <Info className="w-4 h-4 text-[#17807D] dark:text-[#D4F56B] shrink-0 mt-0.5" />
                <span className="font-medium leading-snug">{sessionNotice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3" noValidate>
              {mode === 'claim-admin' && (
                <div>
                  <label htmlFor="admin-name" className="sr-only">
                    Full Name
                  </label>
                  <input
                    id="admin-name"
                    name="name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Owner / Admin Full Name"
                    disabled={isBusy}
                    className="w-full h-[44px] px-4 rounded-[14px] bg-[#F3F5F6] dark:bg-[#1F2328] border border-transparent focus:border-[#17807D] dark:focus:border-[#D4F56B] focus:bg-white dark:focus:bg-[#181B1F] text-sm text-[#14161A] dark:text-[#F2F4F5] placeholder:text-[#636B76] focus:outline-none transition disabled:opacity-60"
                  />
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="sr-only">
                  Email
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  disabled={isBusy}
                  className="w-full h-[44px] px-4 rounded-[14px] bg-[#F3F5F6] dark:bg-[#1F2328] border border-transparent focus:border-[#17807D] dark:focus:border-[#D4F56B] focus:bg-white dark:focus:bg-[#181B1F] text-sm text-[#14161A] dark:text-[#F2F4F5] placeholder:text-[#636B76] focus:outline-none transition disabled:opacity-60"
                />
              </div>

              <div className="relative">
                <label htmlFor="login-password" className="sr-only">
                  Password
                </label>
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'claim-admin' ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'claim-admin' ? 'Create password (min 8 chars)' : 'Password'}
                  disabled={isBusy}
                  className="w-full h-[44px] pl-4 pr-11 rounded-[14px] bg-[#F3F5F6] dark:bg-[#1F2328] border border-transparent focus:border-[#17807D] dark:focus:border-[#D4F56B] focus:bg-white dark:focus:bg-[#181B1F] text-sm text-[#14161A] dark:text-[#F2F4F5] placeholder:text-[#636B76] focus:outline-none transition disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#636B76] dark:text-[#8A929C] hover:text-[#14161A] dark:hover:text-[#F2F4F5] transition cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex items-center justify-between">
                {needsAdminSetup ? (
                  <button
                    type="button"
                    onClick={() => setMode((m) => (m === 'claim-admin' ? 'login' : 'claim-admin'))}
                    className="text-xs font-semibold text-[#17807D] dark:text-[#D4F56B] hover:underline cursor-pointer"
                  >
                    {mode === 'claim-admin' ? 'Use existing login instead' : 'First-run Admin Setup'}
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setShowForgotHelp((prev) => !prev)}
                  className="text-xs font-medium text-[#636B76] dark:text-[#8A929C] hover:text-[#14161A] dark:hover:text-[#F2F4F5] transition cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>

              {showForgotHelp && (
                <div className="rounded-[12px] border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F3F5F6] dark:bg-[#1F2328] px-3 py-2 flex items-start gap-2 text-xs text-[#4A515B] dark:text-[#A3AAB3]">
                  <Info className="w-4 h-4 text-[#17807D] dark:text-[#D4F56B] shrink-0 mt-0.5" />
                  <p className="leading-snug">
                    Contact your Taiho Trader system administrator in Settings &rarr; Users &amp; Roles to reset your password.
                  </p>
                </div>
              )}

              <AppleBubbleButton
                type="submit"
                disabled={isBusy}
                hoverScale={1.02}
                tapScale={0.92}
                rippleClassName="bg-white/35"
                className="w-full h-[46px] rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] disabled:opacity-60 disabled:cursor-not-allowed text-[#14161A] font-extrabold text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center"
              >
                <span className="relative z-10">
                  {isSubmitting
                    ? 'Please wait...'
                    : mode === 'claim-admin'
                    ? 'Create Admin Account'
                    : 'Sign In'}
                </span>
              </AppleBubbleButton>
            </form>

            {/* Demo Mode Action */}
            <div className="my-3.5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#E3E6E8] dark:bg-[#2A2F35]" />
              <span className="text-xs text-[#636B76] dark:text-[#8A929C]">or explore immediately</span>
              <div className="h-px flex-1 bg-[#E3E6E8] dark:bg-[#2A2F35]" />
            </div>

            <AppleBubbleButton
              type="button"
              onClick={handleViewDemo}
              disabled={isBusy}
              aria-busy={isStartingDemo}
              hoverScale={1.02}
              tapScale={0.92}
              className="w-full h-[42px] rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] hover:bg-[#EDEEEF] dark:hover:bg-[#272C33] disabled:opacity-60 text-[#14161A] dark:text-[#F2F4F5] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="relative z-10 w-3.5 h-3.5 text-[#17807D] dark:text-[#D4F56B]" />
              <span className="relative z-10">{isStartingDemo ? 'Loading Demo Workspace...' : 'View Demo'}</span>
            </AppleBubbleButton>
            <p className="mt-1.5 text-center text-[11px] text-[#636B76] dark:text-[#8A929C]">
              Interactive 3-branch demo ({DEMO_STATIC_CREDENTIALS.email} / {DEMO_STATIC_CREDENTIALS.password})
            </p>

            <div className="mt-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#E3E6E8] dark:bg-[#2A2F35]" />
              <span className="text-[11px] text-[#636B76] dark:text-[#8A929C] whitespace-nowrap">
                Faisalabad · Lahore · Karachi
              </span>
              <div className="h-px flex-1 bg-[#E3E6E8] dark:bg-[#2A2F35]" />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
