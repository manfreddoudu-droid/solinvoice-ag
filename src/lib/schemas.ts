import { z } from "zod";

export const InvoiceInput = z.object({
  client: z.string().trim().min(1).max(120),
  amount: z.number().positive().finite(),
  token: z.enum(["USDC", "SOL"]),
  memo: z.string().trim().min(1).max(240),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});
export type InvoiceInput = z.infer<typeof InvoiceInput>;

export function resolveRelativeDate(raw: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  if (value === "today") return base.toISOString().slice(0, 10);
  if (value === "tomorrow") { base.setDate(base.getDate() + 1); return base.toISOString().slice(0, 10); }
  const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const day = weekdays.findIndex((weekday) => value.includes(weekday));
  if (day >= 0) { let delta = (day - base.getDay() + 7) % 7; if (delta === 0 || value.includes("next")) delta += 7; base.setDate(base.getDate() + delta); return base.toISOString().slice(0, 10); }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}
