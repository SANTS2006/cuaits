import { z } from 'zod';

/** Only Central University addresses (central.edu.sl or a subdomain of it) may enter the system. */
export const ALLOWED_EMAIL = /^[a-z0-9._%+-]+@([a-z0-9-]+\.)*central\.edu\.sl$/;
export const EMAIL_RULE_MESSAGE = 'Use your university email ending in central.edu.sl.';

export const isUniversityEmail = (value) => ALLOWED_EMAIL.test(String(value || '').trim().toLowerCase());

export const universityEmail = z.string().trim().toLowerCase().max(200).regex(ALLOWED_EMAIL, EMAIL_RULE_MESSAGE);
export const strongPassword = z.string().min(8, 'Use at least 8 characters.').max(72)
  .regex(/[A-Za-z]/, 'Include at least one letter.').regex(/\d/, 'Include at least one number.');
export const phoneNumber = z.string().trim().regex(/^\+?[0-9\s-]{7,20}$/, 'Enter a valid phone number.');
export const optionalPhone = z.string().trim().regex(/^$|^\+?[0-9\s-]{7,20}$/, 'Enter a valid phone number.').optional();
export const text = (max = 5000) => z.string().trim().min(1, 'This field is required.').max(max);

export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body || {});
  if (!result.success) {
    const errors = z.flattenError(result.error).fieldErrors;
    const first = Object.values(errors)[0]?.[0] || result.error.issues[0]?.message;
    return res.status(400).json({ message: first || 'Invalid request.', errors });
  }
  req.body = result.data;
  next();
};

/** Lets async route handlers forward failures to the shared error handler. */
export const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
