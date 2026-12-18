import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FaEnvelope, FaLock, FaEye, FaEyeSlash,
  FaCheckCircle, FaExclamationCircle, FaArrowLeft, FaShieldAlt, FaKey
} from 'react-icons/fa';
import { authAPI } from '../../utils/api';
import { useNotification } from '../../contexts/NotificationContext';
import { validators } from '../../utils/validation';
import { useTranslation } from '../../i18n';
import LanguageSelector from '../../components/LanguageSelector';
import ThemeToggle from '../../components/ThemeToggle';

const ForgotPasswordPage = () => {
  const navigate = useNavigate();
  const notify = useNotification();
  const { t } = useTranslation();

  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const inputRefs = useRef([]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleSendOTP = async (e) => {
    if (e) e.preventDefault();
    const emailVal = email.trim().toLowerCase();
    const emailErr = validators.email(emailVal);
    if (emailErr) {
      setError(emailErr.description || emailErr.title);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await authAPI.forgotPassword(emailVal);
      if (res?.emailSent === false && !res?.devOtp) {
        const failMsg = res?.message || t('auth.otpDeliveryFailed', 'We were unable to deliver the verification code to your email. Please try again.');
        setError(failMsg);
        notify.error({
          title: t('auth.failedToSendCode', 'Failed to Send Code'),
          description: failMsg,
        });
        return;
      }

      setEmail(emailVal);
      setOtp(['', '', '', '', '', '']);
      setStep(2);
      setCountdown(60);

      if (res?.devOtp) {
        notify.info({
          title: t('auth.verificationCodeSent', 'Verification Code Sent'),
          description: `${t('auth.devOtpNotice', 'Development OTP code')}: ${res.devOtp}`,
        });
      } else {
        notify.success({
          title: t('auth.verificationCodeSent', 'Verification Code Sent'),
          description: `${t('auth.resetCodeSentDesc', 'We sent a 6-digit password reset code to')} ${emailVal}`,
        });
      }
      setTimeout(() => inputRefs.current[0]?.focus(), 100);
    } catch (err) {
      if (err?.status === 429) {
        setStep(2);
        setCountdown(60);
        notify.info({
          title: t('auth.codeAlreadySent', 'Code Already Sent'),
          description: err?.message || t('auth.checkInboxWait', 'Please check your inbox or wait before requesting a new code.'),
        });
        return;
      }
      const errMsg = err?.message || t('auth.failedToSendCode', 'Failed to send verification code.');
      notify.notifyError(err, { title: t('auth.failedToSendCode', 'Failed to Send Code'), description: errMsg });
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleDigit = (index, value) => {
    if (!/^[0-9]?$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);
    setError('');
    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length > 0) {
      const next = ['', '', '', '', '', ''];
      pasted.split('').forEach((ch, idx) => { next[idx] = ch; });
      setOtp(next);
      setError('');
      const focusIdx = Math.min(pasted.length, 5);
      inputRefs.current[focusIdx]?.focus();
    }
  };

  const handleVerifyOTP = async (e) => {
    e.preventDefault();
    const code = otp.join('');
    if (code.length !== 6) {
      setError(t('auth.enterFullCode', 'Please enter the full 6-digit code.'));
      return;
    }

    setLoading(true);
    setError('');
    try {
      await authAPI.verifyResetOTP(email.trim().toLowerCase(), code);
      setStep(3);
      notify.success({
        title: t('auth.codeVerified', 'Code Verified'),
        description: t('auth.enterNewPasswordPrompt', 'Verification code confirmed. Please set your new password.'),
      });
    } catch (err) {
      const errMsg = err?.message || t('auth.invalidVerificationCode', 'Invalid or expired verification code.');
      notify.notifyError(err, { title: t('auth.verificationFailed', 'Verification Failed'), description: errMsg });
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    const code = otp.join('');
    if (code.length !== 6) {
      setError(t('auth.enterFullCode', 'Please enter the full 6-digit code.'));
      setStep(2);
      return;
    }

    const passErr = validators.password(newPassword);
    if (passErr) {
      setError(passErr.description || passErr.title);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(t('auth.passwordMismatch', 'Passwords do not match.'));
      return;
    }

    setLoading(true);
    setError('');
    try {
      await authAPI.resetPassword({
        email: email.trim().toLowerCase(),
        otp: code,
        newPassword,
      });
      setStep(4);
      notify.success({
        title: t('auth.passwordResetSuccess', 'Password Reset Successful'),
        description: t('auth.loginWithNewPass', 'You can now log in with your new password.'),
      });
    } catch (err) {
      const errMsg = err?.message || t('auth.passwordResetFailed', 'Failed to reset password. Please check your code.');
      notify.notifyError(err, { title: t('auth.passwordResetFailed', 'Password Reset Failed'), description: errMsg });
      setError(errMsg);
      if (errMsg.toLowerCase().includes('code') || errMsg.toLowerCase().includes('expired') || errMsg.toLowerCase().includes('attempt')) {
        setStep(2);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4 font-poppins transition-colors">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-10 max-w-md w-full shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <Link to="/login" className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 text-xs font-bold transition">
            <FaArrowLeft className="text-[10px]" /> {t('auth.backToLogin', 'Back to Login')}
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageSelector />
          </div>
        </div>

        <div className="text-center mb-6">
          <div className="w-12 h-12 bg-emerald-500/10 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-emerald-500/20 text-emerald-500 dark:text-emerald-400 text-xl">
            {step === 2 ? <FaKey /> : step === 4 ? <FaCheckCircle /> : <FaShieldAlt />}
          </div>

          <h2 className="text-xl font-black text-slate-900 dark:text-white m-0">
            {step === 1 && t('auth.resetPassword', 'Reset Password')}
            {step === 2 && t('auth.enterVerificationCode', 'Enter Verification Code')}
            {step === 3 && t('auth.setNewPassword', 'Set New Password')}
            {step === 4 && t('auth.passwordResetComplete', 'Password Reset Complete')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-0">
            {step === 1 && t('auth.resetPasswordSub', 'Enter your email address to receive a recovery code.')}
            {step === 2 && `${t('auth.enterCodeSentTo', 'Enter the 6-digit code sent to')} ${email}`}
            {step === 3 && t('auth.createStrongPassword', 'Create a strong new password of at least 8 characters.')}
            {step === 4 && t('auth.passwordUpdatedSuccess', 'Your password has been updated successfully.')}
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2 mb-4">
            <FaExclamationCircle className="shrink-0 text-sm" /> <span>{error}</span>
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleSendOTP} className="space-y-4">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                {t('auth.emailAddress', 'Email Address')}
              </label>
              <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus-within:border-emerald-500 transition">
                <FaEnvelope className="text-slate-400 mr-2 shrink-0 text-xs" />
                <input
                  type="email"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setError(''); }}
                  placeholder=""
                  className="w-full bg-transparent border-0 outline-none text-xs font-medium text-slate-900 dark:text-white"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !email.trim()}
              className="w-full py-3 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {loading ? t('auth.sendingCode', 'Sending Code...') : t('auth.sendRecoveryCode', 'Send Recovery Code')}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleVerifyOTP} className="space-y-4">
            <div>
              <label className="block text-slate-600 dark:text-slate-300 text-[11px] font-bold uppercase tracking-wider mb-2 text-center">
                {t('auth.sixDigitCode', '6-Digit Code')}
              </label>
              <div className="flex gap-2 justify-center" onPaste={handlePaste}>
                {otp.map((digit, i) => (
                  <input
                    key={i}
                    ref={el => inputRefs.current[i] = el}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={e => handleDigit(i, e.target.value)}
                    onKeyDown={e => handleKeyDown(i, e)}
                    className={`w-10 h-12 text-center text-xl font-bold rounded-xl text-slate-900 dark:text-white outline-none transition-all ${
                      digit
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500'
                        : 'bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 focus:border-emerald-500'
                    }`}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || otp.join('').length !== 6}
              className="w-full py-3 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {loading ? t('auth.verifyingCode', 'Verifying Code...') : t('auth.verifyOtpCode', 'Verify OTP Code')}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => { setStep(1); setError(''); }}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer font-semibold"
              >
                {t('auth.changeEmail', 'Change Email')}
              </button>

              {countdown > 0 ? (
                <span className="text-[11px] text-slate-400">
                  {t('auth.resendCodeIn', 'Resend code in')} {countdown}s
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleSendOTP}
                  disabled={loading}
                  className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer font-bold disabled:opacity-50"
                >
                  {t('auth.resendCode', 'Resend Code')}
                </button>
              )}
            </div>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                {t('auth.newPassword', 'New Password')}
              </label>
              <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus-within:border-emerald-500 transition">
                <FaLock className="text-slate-400 mr-2 shrink-0 text-xs" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={e => { setNewPassword(e.target.value); setError(''); }}
                  placeholder={t('auth.minEightChars', 'Min 8 characters')}
                  className="w-full bg-transparent border-0 outline-none text-xs font-medium text-slate-900 dark:text-white"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(p => !p)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white text-xs cursor-pointer ml-1"
                  tabIndex={-1}
                >
                  {showPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                {t('auth.confirmNewPassword', 'Confirm New Password')}
              </label>
              <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus-within:border-emerald-500 transition">
                <FaLock className="text-slate-400 mr-2 shrink-0 text-xs" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={e => { setConfirmPassword(e.target.value); setError(''); }}
                  placeholder={t('auth.reenterPassword', 'Re-enter password')}
                  className="w-full bg-transparent border-0 outline-none text-xs font-medium text-slate-900 dark:text-white"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !newPassword || !confirmPassword}
              className="w-full py-3 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {loading ? t('auth.updatingPassword', 'Updating Password...') : t('auth.resetPassword', 'Reset Password')}
            </button>
          </form>
        )}

        {step === 4 && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-500/10 rounded-full flex items-center justify-center mx-auto text-emerald-500 dark:text-emerald-400 text-3xl">
              <FaCheckCircle />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t('auth.passwordChangedDesc', 'Your password has been changed. You can now log in using your new credentials.')}
            </p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-xl shadow-md transition cursor-pointer"
            >
              {t('auth.goToLogin', 'Go to Login')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
