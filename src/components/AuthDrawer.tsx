import { useEffect, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  updateProfile,
  type ConfirmationResult,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
  UserPlus,
  X,
} from 'lucide-react';
import {
  auth,
  beginPendingSignup,
  endPendingSignup,
  ensureUserProfile,
  FIREBASE_CONFIG_MISSING_ERROR,
  googleProvider,
  isFirebaseConfigured,
} from '../firebase/client';
import type { UserProfile } from '../types/parking';
import {
  formatFirebaseAuthError,
  validateForgotPasswordEmail,
  validateLoginFormInput,
  validateSignupFormInput,
} from '../utils/parkingLogic';

export interface AuthSuccessPayload {
  notice?: string;
  errorNotice?: string;
  profile?: UserProfile;
}

interface AuthDrawerProps {
  isOpen: boolean;
  initialTab: 'login' | 'signup';
  onClose: () => void;
  onAuthSuccess: (payload?: AuthSuccessPayload) => void;
}

export function AuthDrawer({
  isOpen,
  initialTab,
  onClose,
  onAuthSuccess,
}: AuthDrawerProps) {
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  const [tab, setTab] = useState<'login' | 'signup'>(initialTab);
  const [showPassword, setShowPassword] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup form state
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Phone OTP state
  const [showPhoneMode, setShowPhoneMode] = useState(false);
  const [otpPhone, setOtpPhone] = useState('+91');
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);

  const clearRecaptcha = () => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore cleanup errors if container already unmounted
      }
      recaptchaRef.current = null;
    }
  };

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setShowPhoneMode(false);
      setConfirmationResult(null);
      setErrorMsg(null);
      setInfoMsg(null);
    } else {
      clearRecaptcha();
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!isFirebaseConfigured || !auth) {
      setErrorMsg(FIREBASE_CONFIG_MISSING_ERROR);
      return;
    }
    setLoading(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      await signInWithPopup(auth, googleProvider);
      onAuthSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err, 'google'));
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const validation = validateLoginFormInput({
      email: loginEmail,
      password: loginPassword,
    });
    if (!validation.valid) {
      setErrorMsg(validation.error ?? 'Please enter valid login credentials.');
      return;
    }
    if (!isFirebaseConfigured || !auth) {
      setErrorMsg(FIREBASE_CONFIG_MISSING_ERROR);
      return;
    }
    setLoading(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const cred = await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword);
      const notice = !cred.user.emailVerified
        ? 'Signed in! Please verify your email address from your profile or inbox to unlock full verification benefits.'
        : undefined;
      onAuthSuccess(notice ? { notice } : undefined);
      onClose();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err, 'email'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const validation = validateForgotPasswordEmail(loginEmail);
    if (!validation.valid) {
      setErrorMsg(validation.error ?? 'Please enter a valid email address.');
      return;
    }
    if (!isFirebaseConfigured || !auth) {
      setErrorMsg(FIREBASE_CONFIG_MISSING_ERROR);
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, loginEmail.trim());
      setInfoMsg(
        `Password reset link sent to ${loginEmail.trim()}. Check your inbox (and spam folder) to set a new password.`
      );
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err, 'email'));
    } finally {
      setLoading(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const validation = validateSignupFormInput({
      fullName,
      email: signupEmail,
      phone,
      password: signupPassword,
      confirmPassword,
      acceptedTerms,
    });
    if (!validation.valid) {
      setErrorMsg(validation.error ?? 'Please review the highlighted signup fields.');
      return;
    }

    const cleanName = fullName.trim();
    const cleanEmail = signupEmail.trim();
    const cleanPhone = phone.trim();

    if (!isFirebaseConfigured || !auth) {
      setErrorMsg(FIREBASE_CONFIG_MISSING_ERROR);
      return;
    }
    setLoading(true);
    beginPendingSignup(cleanEmail);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, signupPassword);
      await updateProfile(cred.user, { displayName: cleanName });

      const createdProfile = await ensureUserProfile({
        uid: cred.user.uid,
        fullName: cleanName,
        email: cred.user.email || cleanEmail,
        phone: cleanPhone,
        emailVerified: cred.user.emailVerified,
      });

      let verificationSent = false;
      let verificationErrorMsg: string | undefined;
      try {
        await sendEmailVerification(cred.user);
        verificationSent = true;
      } catch (verifyErr) {
        verificationSent = false;
        verificationErrorMsg = formatFirebaseAuthError(verifyErr, 'email');
      }

      onAuthSuccess({
        notice: verificationSent
          ? `Welcome to SidePark AI, ${cleanName}! A verification email was sent to ${cleanEmail}.`
          : undefined,
        errorNotice: !verificationSent
          ? `Account created for ${cleanEmail}, but sending the verification email failed: ${verificationErrorMsg}. You can retry from Dashboard → My Profile.`
          : undefined,
        profile: createdProfile,
      });
      onClose();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err, 'email'));
    } finally {
      endPendingSignup(cleanEmail);
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!/^\+\d{10,15}$/.test(otpPhone.trim())) {
      setErrorMsg('Enter phone number with country code, e.g. +919876543210.');
      return;
    }
    if (!isFirebaseConfigured || !auth) {
      setErrorMsg(FIREBASE_CONFIG_MISSING_ERROR);
      return;
    }
    setLoading(true);
    try {
      clearRecaptcha();
      const verifier = new RecaptchaVerifier(auth, 'sidepark-recaptcha-container', {
        size: 'invisible',
      });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(auth, otpPhone.trim(), verifier);
      setConfirmationResult(result);
      setInfoMsg('OTP sent via SMS. Enter the 6-digit verification code below.');
    } catch (err) {
      clearRecaptcha();
      setErrorMsg(formatFirebaseAuthError(err, 'phone'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult) return;
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      await confirmationResult.confirm(otpCode.trim());
      onAuthSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err, 'phone'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[1100] flex justify-end transition-opacity duration-300 ${
        isOpen
          ? 'bg-[#0B1F33]/55 backdrop-blur-[1px] opacity-100 pointer-events-auto'
          : 'bg-[#0B1F33]/0 opacity-0 pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!isOpen}
      aria-label="SidePark AI authentication"
      onClick={onClose}
    >
      <div
        className={`w-full sm:w-[400px] max-w-full h-full bg-white shadow-2xl border-l border-[#E2E8F0] flex flex-col overflow-y-auto custom-scroll transform transition-transform duration-300 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <div className="flex justify-end p-4 pb-0">
          <button
            type="button"
            tabIndex={isOpen ? 0 : -1}
            onClick={onClose}
            aria-label="Close authentication drawer"
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172B4D] hover:bg-[#F5F7FA] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Header Logo & Title */}
        <div className="px-6 pt-1 pb-4 text-center">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#E6F7F5] border border-[#00A99D]/20 flex items-center justify-center">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"
                fill="#00A99D"
              />
              <text
                x="12"
                y="12"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="9"
                fontWeight="800"
                fontFamily="Manrope, sans-serif"
              >
                P
              </text>
            </svg>
          </div>
          <h2 className="mt-3 font-display text-xl font-bold text-[#172B4D]">
            Welcome to <span className="text-[#102A43]">SidePark AI</span>
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Smart Parking Discovery &amp; Sharing in Nagpur
          </p>

          {/* Login / Sign Up Tabs */}
          <div
            className="mt-5 grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0]"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              tabIndex={isOpen ? 0 : -1}
              onClick={() => {
                setTab('login');
                setShowPhoneMode(false);
                setConfirmationResult(null);
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'login'
                  ? 'bg-[#102A43] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#172B4D]'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'signup'}
              tabIndex={isOpen ? 0 : -1}
              onClick={() => {
                setTab('signup');
                setShowPhoneMode(false);
                setConfirmationResult(null);
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tab === 'signup'
                  ? 'bg-[#102A43] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#172B4D]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Sign Up</span>
            </button>
          </div>
        </div>

        {/* Feedback Banners */}
        <div className="px-6 space-y-2" aria-live="polite">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-lg bg-[#E6F7F5] border border-[#00A99D]/30 text-[#102A43] text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#00A99D] shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}
        </div>

        {/* Form Body */}
        <div className="px-6 py-4 flex-1">
          {showPhoneMode ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-semibold text-sm text-[#172B4D]">
                  Continue with Phone OTP
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowPhoneMode(false);
                    setConfirmationResult(null);
                    setErrorMsg(null);
                  }}
                  className="text-xs text-[#00A99D] hover:text-[#008F85] font-medium hover:underline cursor-pointer"
                >
                  Back to Email Login
                </button>
              </div>
              {!confirmationResult ? (
                <form onSubmit={handleSendOtp} noValidate className="space-y-3">
                  <div>
                    <label htmlFor="otp-phone" className="block text-xs font-semibold text-[#172B4D] mb-1">
                      Mobile Number (with +91)
                    </label>
                    <input
                      id="otp-phone"
                      type="tel"
                      value={otpPhone}
                      onChange={(e) => setOtpPhone(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                    />
                  </div>
                  <div id="sidepark-recaptcha-container" />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-10 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {loading ? 'Sending OTP...' : 'Send Verification Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} noValidate className="space-y-3">
                  <div>
                    <label htmlFor="otp-code" className="block text-xs font-semibold text-[#172B4D] mb-1">
                      6-Digit OTP
                    </label>
                    <input
                      id="otp-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      className="w-full h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] tracking-widest tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-10 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {loading ? 'Verifying...' : 'Verify & Sign In'}
                  </button>
                </form>
              )}
            </div>
          ) : tab === 'login' ? (
            <div className="space-y-4">
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-3.5">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      tabIndex={isOpen ? 0 : -1}
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="Enter your email"
                      className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-[#172B4D] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      tabIndex={isOpen ? 0 : -1}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full h-10 pl-9 pr-10 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                    />
                    <button
                      type="button"
                      tabIndex={isOpen ? 0 : -1}
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#172B4D] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-[#64748B] cursor-pointer">
                    <input
                      type="checkbox"
                      tabIndex={isOpen ? 0 : -1}
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-[#E2E8F0] accent-[#00A99D]"
                    />
                    <span>Remember me</span>
                  </label>
                  <button
                    type="button"
                    tabIndex={isOpen ? 0 : -1}
                    onClick={handleForgotPassword}
                    className="text-[#00A99D] hover:text-[#008F85] hover:underline font-medium cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  tabIndex={isOpen ? 0 : -1}
                  className="w-full h-10 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {loading ? 'Signing in...' : 'Login'}
                </button>
              </form>

              <div className="flex items-center gap-3 text-xs text-[#64748B]">
                <div className="flex-1 h-px bg-[#E2E8F0]" />
                <span>or</span>
                <div className="flex-1 h-px bg-[#E2E8F0]" />
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={loading}
                  tabIndex={isOpen ? 0 : -1}
                  onClick={handleGoogleSignIn}
                  className="w-full h-10 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-[#172B4D] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3.01h3.88c2.27-2.09 3.58-5.17 3.58-8.84z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.61H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4.01-3.11z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  tabIndex={isOpen ? 0 : -1}
                  onClick={() => {
                    setShowPhoneMode(true);
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="w-full h-10 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-[#172B4D] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Phone className="w-4 h-4 text-[#00A99D]" />
                  <span>Continue with Phone</span>
                </button>
              </div>

              {/* Bottom Signup CTA Card */}
              <div className="mt-4 p-4 rounded-xl bg-[#F5F7FA] border border-[#E2E8F0] text-center space-y-2.5">
                <p className="font-display font-semibold text-xs text-[#172B4D] flex items-center justify-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#00A99D]" />
                  <span>New to SidePark AI?</span>
                </p>
                <p className="text-[11px] text-[#64748B] leading-relaxed">
                  Create your account and start discovering or sharing parking spots in Nagpur.
                </p>
                <button
                  type="button"
                  tabIndex={isOpen ? 0 : -1}
                  onClick={() => {
                    setTab('signup');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="w-full h-9 rounded-lg border border-[#102A43] text-[#102A43] hover:bg-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSignupSubmit} noValidate className="space-y-3">
              <div>
                <label htmlFor="signup-name" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    tabIndex={isOpen ? 0 : -1}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Aarav Deshmukh"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-email" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    tabIndex={isOpen ? 0 : -1}
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-phone" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-phone"
                    type="tel"
                    autoComplete="tel"
                    tabIndex={isOpen ? 0 : -1}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-password" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-password"
                    type={showSignupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    tabIndex={isOpen ? 0 : -1}
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full h-10 pl-9 pr-10 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                  />
                  <button
                    type="button"
                    tabIndex={isOpen ? 0 : -1}
                    onClick={() => setShowSignupPassword((p) => !p)}
                    aria-label={showSignupPassword ? 'Hide signup password' : 'Show signup password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#172B4D] cursor-pointer"
                  >
                    {showSignupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="signup-confirm" className="block text-xs font-semibold text-[#172B4D] mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-confirm"
                    type={showSignupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    tabIndex={isOpen ? 0 : -1}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#E2E8F0] text-sm text-[#172B4D] focus:outline-none focus:ring-2 focus:ring-[#00A99D] focus:border-[#00A99D]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-[#64748B] cursor-pointer pt-1">
                <input
                  id="signup-terms"
                  type="checkbox"
                  tabIndex={isOpen ? 0 : -1}
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-[#E2E8F0] accent-[#00A99D]"
                />
                <span>
                  I agree to SidePark AI&apos;s Terms &amp; Conditions and Nagpur Marketplace Privacy Guidelines.
                </span>
              </label>

              <button
                type="submit"
                disabled={loading}
                tabIndex={isOpen ? 0 : -1}
                className="w-full h-10 rounded-lg bg-[#00A99D] hover:bg-[#008F85] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {loading ? 'Creating Account...' : 'Create Account'}
              </button>

              <div className="flex items-center gap-3 text-xs text-[#64748B]">
                <div className="flex-1 h-px bg-[#E2E8F0]" />
                <span>or</span>
                <div className="flex-1 h-px bg-[#E2E8F0]" />
              </div>

              <button
                type="button"
                disabled={loading}
                tabIndex={isOpen ? 0 : -1}
                onClick={handleGoogleSignIn}
                className="w-full h-10 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F5F7FA] text-[#172B4D] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3.01h3.88c2.27-2.09 3.58-5.17 3.58-8.84z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.61H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4.01-3.11z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
