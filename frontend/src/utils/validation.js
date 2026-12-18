import { MESSAGES, PASSWORD_MIN_LENGTH } from '../constants/messages';

export const EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const ETHIOPIAN_PHONE_PATTERN = /^(?:\+251[79]\d{8}|0[79]\d{8})$/;
export const ETHIOPIAN_E164_PATTERN = /^\+251[79]\d{8}$/;
export const PHONE_FLEXIBLE_PATTERN = /^\+?\d{7,15}$/;
export const NATIONAL_ID_PATTERN = /^\d{4,20}$/;
export const PLATE_PATTERN = /^[A-Za-z]{2,3}\s?-?\d{2,4}\s?[A-Za-z]{0,2}$/;
export const NAME_PATTERN = /^[\p{L}]+(?:\s+[\p{L}]+)+$/u;

export const normalizeEthiopianLocalDigits = (raw) => {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('251')) {
    digits = digits.slice(3);
  }
  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 9);
};

export const toEthiopianE164 = (raw) => {
  const local = normalizeEthiopianLocalDigits(raw);
  return local ? `+251${local}` : '';
};

export const getPasswordChecks = (value) => {
  const raw = String(value || '');
  return {
    minLength: raw.length >= PASSWORD_MIN_LENGTH,
    hasUpperAndLower: /[A-Z]/.test(raw) && /[a-z]/.test(raw),
    hasNumber: /\d/.test(raw),
    hasSymbol: /[^A-Za-z0-9\s]/.test(raw),
  };
};

const toMessage = (value, fallbackTitle) => {
  if (!value) return null;
  if (typeof value === 'string') return { title: fallbackTitle, description: value };
  return {
    title: value.title || fallbackTitle,
    description: value.description || '',
  };
};

export const validators = {
  required: (value, msg) =>
    value !== null && value !== undefined && String(value).trim().length > 0
      ? null
      : toMessage(msg, 'Required'),

  fullName: (value) => {
    const trimmed = String(value || '').trim().replace(/\s+/g, ' ');
    if (!trimmed) return MESSAGES.registration.fullNameRequired;
    if (!NAME_PATTERN.test(trimmed)) {
      return MESSAGES.registration.fullNameInvalid;
    }
    return null;
  },

  gender: (value) => {
    if (value !== 'Male' && value !== 'Female') {
      return MESSAGES.registration.genderRequired;
    }
    return null;
  },

  email: (value) => {
    const trimmed = String(value || '').trim();
    if (!trimmed) return MESSAGES.registration.emailRequired;
    if (trimmed.includes('..') || !EMAIL_PATTERN.test(trimmed)) return MESSAGES.registration.emailInvalid;
    return null;
  },

  ethiopianPhone: (value, { required = true } = {}) => {
    const e164 = toEthiopianE164(value);
    if (!e164) return required ? MESSAGES.registration.phoneRequired : null;
    if (!ETHIOPIAN_E164_PATTERN.test(e164)) return MESSAGES.registration.phoneInvalid;
    return null;
  },

  phone: (value, { required = true } = {}) => {
    const trimmed = String(value || '').trim();
    if (!trimmed) return required ? MESSAGES.registration.phoneRequired : null;
    const digits = trimmed.replace(/[\s-]/g, '');
    if (ETHIOPIAN_PHONE_PATTERN.test(digits)) return null;
    if (PHONE_FLEXIBLE_PATTERN.test(trimmed)) return null;
    return MESSAGES.registration.phoneInvalid;
  },

  nationalId: (value) => {
    const trimmed = String(value || '').trim();
    if (!trimmed) return MESSAGES.registration.nationalIdRequired;
    if (!NATIONAL_ID_PATTERN.test(trimmed)) return MESSAGES.registration.nationalIdInvalid;
    return null;
  },

  password: (value) => {
    const raw = String(value || '');
    if (!raw) return MESSAGES.registration.passwordRequired;
    const checks = getPasswordChecks(raw);
    if (!checks.minLength) return MESSAGES.registration.passwordTooShort;
    if (!checks.hasUpperAndLower || !checks.hasNumber || !checks.hasSymbol) {
      return MESSAGES.registration.passwordWeak;
    }
    return null;
  },

  confirmPassword: (value, password) => {
    const raw = String(value || '');
    if (!raw) return MESSAGES.registration.confirmRequired;
    if (raw !== String(password || '')) return MESSAGES.registration.passwordsDontMatch;
    return null;
  },

  terms: (accepted) =>
    accepted ? null : MESSAGES.registration.termsRequired,

  plate: (value) => {
    const trimmed = String(value || '').trim();
    if (!trimmed) return MESSAGES.bus.plateRequired;
    if (!PLATE_PATTERN.test(trimmed)) return MESSAGES.bus.plateInvalid;
    return null;
  },

  positiveNumber: (value, msg) => {
    const num = Number(value);
    if (value === '' || value === null || value === undefined || Number.isNaN(num) || num <= 0) {
      return toMessage(msg, 'Invalid Value');
    }
    return null;
  },
};

export const isValidEmail = (value) => EMAIL_PATTERN.test(String(value || '').trim());
export const isValidEthiopianPhone = (value) =>
  ETHIOPIAN_PHONE_PATTERN.test(String(value || '').replace(/[\s-]/g, ''));

const focusField = (name) => {
  if (typeof document === 'undefined') return;
  const element =
    document.querySelector(`[data-field="${name}"]`) ||
    document.getElementById(`field-${name}`) ||
    document.querySelector(`[name="${name}"]`);
  if (!element) return;
  const focusable = element.matches?.('input,select,textarea,button,[tabindex]')
    ? element
    : element.querySelector?.('input,select,textarea');
  if (!focusable) return;
  try {
    focusable.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => focusable.focus({ preventScroll: true }), 120);
  } catch {
    try { focusable.focus(); } catch {  }
  }
};

export const focusFormField = focusField;

export const validateSequentially = (rules, onInvalid) => {
  const entries = Object.entries(rules);
  for (let i = 0; i < entries.length; i += 1) {
    const [field, error] = entries[i];
    if (error) {
      if (onInvalid) onInvalid(field, error);
      focusField(field);
      return { valid: false, field, error };
    }
  }
  return { valid: true, field: null, error: null };
};
