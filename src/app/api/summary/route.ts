import { NextResponse } from "next/server";
import { getAnthropic, modelName } from "@/lib/anthropic";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const invoices = Array.isArray(body?.invoices) ? body.invoices.slice(0, 50) : null;
  if (!invoices) return NextResponse.json({ error: "Invoice list required." }, { status: 400 });
  const ai = getAnthropic();
  if (!ai) return NextResponse.json({ error: "AI summaries unavailable until ANTHROPIC_API_KEY is configured." }, { status: 503 });
  try {
    const response = await ai.messages.create({ model: modelName(), max_tokens: 90, system: "Write one concise, factual sentence summarizing outstanding invoice count, value, due dates, and follow-up priority. Never infer conversion between tokens or currencies. If there are no invoices, say there is no outstanding revenue.", messages: [{ role: "user", content: JSON.stringify(invoices) }] });
    const text = response.content.find((item) => item.type === "text");
    return NextResponse.json({ summary: text?.type === "text" ? text.text.trim() : "Could not summarize invoices." });
  } catch { return NextResponse.json({ error: "AI summary failed; showing totals instead." }, { status: 502 }); }
}
