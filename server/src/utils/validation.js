import { z } from "zod";
import { normalizeIndianMobile } from "./mobile.js";
const cleaned = (max = 120) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .transform((value) => value.toUpperCase())
    .pipe(z.string().max(max));
export const phone = z
  .string()
  .max(30)
  .transform((value, ctx) => {
    try {
      return normalizeIndianMobile(value).slice(3);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter a valid Indian mobile number",
      });
      return z.NEVER;
    }
  });
const letters = /^[\p{L}\p{M} ]+$/u;
const location = /^[\p{L}\p{M} .'-]+$/u;
const readable = /^[\p{L}\p{M}\p{N} .,()'&/#:+-]+$/u;
const hasLetters = (value) => /\p{L}/u.test(value);
const name = cleaned().refine(
  (value) => letters.test(value) && value.replace(/ /g, "").length >= 2,
  "Use at least two letters; only letters and spaces are allowed.",
);
const place = cleaned().refine(
  (value) => location.test(value) && hasLetters(value),
  "Enter a place name using letters, spaces, dots, apostrophes or hyphens.",
);
export const startObjectSchema = z
  .object({
    studentName: name,
    dob: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((value) => {
        const date = new Date(value + "T00:00:00Z");
        return (
          Number.isFinite(date.getTime()) &&
          date.toISOString().slice(0, 10) === value &&
          date <= new Date() &&
          date.getUTCFullYear() >= 1995
        );
      }, "Enter a real date of birth between 1995 and today."),
    gender: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.enum(["MALE", "FEMALE", "OTHER"]))
      .optional()
      .default("MALE"),
    studentClass: z
      .string()
      .regex(/^(?:[2-9]|1[01])$/, "Select a class from 2 to 11."),
    course: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.enum(["PCM", "PCB", "ARTS", "COMMERCE", ""]))
      .optional()
      .default(""),
    currentSchool: name,
    guardianName: name,
    guardianPhone: phone,
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(150)
      .email("Enter a valid email address, such as name@gmail.com.")
      .or(z.literal(""))
      .optional()
      .default(""),
    address: cleaned(300).refine(
      (value) => readable.test(value) && hasLetters(value) && value.length >= 5,
      "Enter a full address of at least 5 characters, including letters.",
    ),
    city: name,
    district: name,
    state: place,
    pincode: z
      .string()
      .regex(
        /^[1-9][0-9]{5}$/,
        "Enter a six-digit PIN code that does not start with 0.",
      ),
    purpose: z
      .string()
      .trim()
      .max(500)
      .default("")
      .transform((value) => value.toUpperCase())
      .pipe(z.string().max(500))
      .refine(
        (value) => value === "" || (readable.test(value) && hasLetters(value)),
        "Use words to describe your purpose of participation.",
      ),
    whatsappConsent: z.boolean().optional().default(true),
    mobileVerificationToken: z.string().optional().default(""),
    registrationMode: z.enum(["otp", "direct"]).optional().default("otp"),
    consent: z.literal(true),
  })
  .strict();

export const emailSchema = startObjectSchema.shape.email;

export const startSchema = startObjectSchema.superRefine((data, ctx) => {
  if (
    data.studentClass === "11" &&
    (!data.course || !["PCM", "PCB", "ARTS", "COMMERCE"].includes(data.course))
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["course"],
      message:
        "Please select a stream/course (PCM, PCB, ARTS, COMMERCE) for Class 11.",
    });
  }
});
export const otpSchema = z.object({ otp: z.string().regex(/^\d{6}$/) });
export const manualSchema = z.object({
  utr: z
    .string()
    .trim()
    .transform((value) => value.replace(/\s+/g, ""))
    .refine((val) => val === "" || /^[a-zA-Z0-9\-]{8,40}$/.test(val), {
      message: "Enter a valid 8–40 character transaction UTR reference if provided.",
    })
    .optional()
    .default(""),
  termsAccepted: z.union([z.literal("true"), z.literal(true)]),
});
export const lookupSchema = z.object({
  registrationNumber: z
    .string()
    .regex(/^(?:SHREE26-[0-9]{6}|SHREE27-[1-9][0-9]{3,}|APP-[A-F0-9]{10})$/)
    .optional()
    .or(z.literal(""))
    .default(""),
  phone,
});
export const resumeRequestSchema = z.object({
  identifier: z.string().trim().min(3).max(150),
});
export const resumeSelectSchema = z.object({
  registrationId: z.string().regex(/^[a-f0-9]{24}$/),
});
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const detail = result.error.issues
      .map((x) => `${x.path.join(".") || "input"}: ${x.message}`)
      .join("; ");
    const err = new Error(detail);
    err.status = 400;
    throw err;
  }
  return result.data;
}
export function safeCsv(value) {
  const s = String(value ?? "").replace(/"/g, '""');
  return `"${/^[\s]*[=+\-@]/.test(s) ? "'" + s : s}"`;
}
export function requireConfigured(value, name) {
  if (!value) {
    const e = new Error(`${name} is not configured.`);
    e.status = 503;
    throw e;
  }
  return value;
}
