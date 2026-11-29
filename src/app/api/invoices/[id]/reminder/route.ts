import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getAnthropic, modelName } from "@/lib/anthropic";

export const runtime = "nodejs";
export async function POST(_request: Request, context: { params: { id: string } }) {
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  const { data: invoice, error } = await db.from("invoices").select("client,amount,token,memo,due_date,status").eq("id", context.params.id).maybeSingle();
  if (error || !invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  if (invoice.status === "paid") return NextResponse.json({ error: "This invoice is already paid." }, { status: 409 });
  const ai = getAnthropic();
  if (!ai) return NextResponse.json({ error: "Add ANTHROPIC_API_KEY to draft AI reminders." }, { status: 503 });
  try {
    const response = await ai.messages.create({ model: modelName(), max_tokens: 180, system: "Write one polite, concise payment reminder message. Do not invent payment details or threaten consequences.", messages: [{ role: "user", content: JSON.stringify(invoice) }] });
    const content = response.content.find((item) => item.type === "text");
    return NextResponse.json({ reminder: content?.type === "text" ? content.text.trim() : "Could not draft a reminder." });
  } catch { return NextResponse.json({ error: "Reminder draft failed. Try again." }, { status: 502 }); }
}
