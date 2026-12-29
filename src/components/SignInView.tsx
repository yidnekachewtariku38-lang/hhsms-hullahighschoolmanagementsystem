import { useState } from 'react';
import { Moon, Sun, ShieldCheck, Globe, BookOpen, Wifi, Calendar } from 'lucide-react';
import campusPhoto from '../assets/images/hhs_campus_1798546649819.jpg';
import { HhsCrest } from './HhsCrest.tsx';
import { useApp } from './AppContext.tsx';
import { signInWithGoogle } from '../lib/firebase.ts';

export function SignInView() {
  const { lang, setLang, theme, toggleTheme, tr, notify } = useApp();
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      notify(msg, 'error');
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left: Campus Photographic Showcase */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#14532d]">
        <img
          src={campusPhoto}
          alt="Hulla High School Campus in Sidama Highlands"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d3b1e] via-[#14532d]/60 to-[#14532d]/40" />

        <div className="relative z-10 p-10 flex items-center gap-3.5">
          <HhsCrest className="w-12 h-12 shrink-0" />
          <div className="text-white">
            <div className="font-bold text-lg tracking-tight leading-tight">{tr('schoolName')}</div>
            <div className="text-emerald-100/90 text-xs">{tr('schoolLocation')}</div>
          </div>
        </div>

        <div className="relative z-10 p-10 space-y-5 max-w-xl text-white">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">{tr('signInTitle')}</h2>
          <p className="text-sm text-emerald-50/90 leading-relaxed">{tr('signInSubtitle')}</p>
          <div className="pt-4 border-t border-white/20 grid grid-cols-2 gap-4 text-xs text-emerald-50/95">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{lang === 'am' ? '11 የተቀናጁ ሞጁሎች' : '11 Integrated Modules'}</span>
            </div>
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{lang === 'am' ? 'ኢትዮጵያዊ እና ግሪጎሪያን' : 'Dual Ethiopian & GC'}</span>
            </div>
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{lang === 'am' ? 'ቀጥታ ማመሳሰል + ከመስመር ውጭ' : 'Real-time & Offline Queue'}</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{lang === 'am' ? 'የሚና ቁጥጥር እና ኦዲት' : 'RBAC & Audit Logging'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Auth Panel */}
      <div className="flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 lg:hidden">
            <HhsCrest className="w-8 h-8 shrink-0" />
            <span className="font-bold text-xs sm:text-sm truncate">{tr('schoolName')}</span>
          </div>
          <div className="ml-auto flex items-center gap-2 shrink-0">
            <button
              onClick={() => setLang(lang === 'en' ? 'am' : 'en')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              aria-label="Toggle language"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === 'en' ? 'አማርኛ' : 'English'}
            </button>
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-auto py-10 space-y-7">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide uppercase text-[#166534] dark:text-emerald-400">
              <span>{lang === 'am' ? 'HHSMS ደመና ሥርዓት' : 'HHSMS Cloud Platform'}</span>
              <span>·</span>
              <span>{lang === 'am' ? 'ክፍል 9–12' : 'Grades 9–12'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {lang === 'am' ? 'እንኳን በደህና መጡ' : 'Authorized Staff Sign In'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {tr('govSchoolNotice')}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <button
              onClick={handleSignIn}
              disabled={signingIn}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-[#166534] hover:bg-[#14532d] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              <span>{signingIn ? tr('loading') : tr('signInWithGoogle')}</span>
            </button>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex justify-between">
                <span>{lang === 'am' ? 'የትምህርት ቤት ዓይነት' : 'Institution Type'}</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {lang === 'am' ? 'የመንግሥት (ያለ ክፍያ)' : 'Government (Tuition-Free)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'am' ? 'አድራሻ' : 'Location'}</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">{tr('schoolLocation')}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'am' ? 'ሥርዓት' : 'Data Migration'}</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {lang === 'am' ? 'HHSMS v11 JSON ይደግፋል' : 'HHSMS v11 JSON Compatible'}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:hidden rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 h-36">
            <img src={campusPhoto} alt="Hulla High School campus" className="w-full h-full object-cover" />
          </div>
        </div>

        <footer className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
          <span>{tr('developerCredit')}</span>
          <span>© 2018 EC · {tr('schoolName')}</span>
        </footer>
      </div>
    </div>
  );
}
