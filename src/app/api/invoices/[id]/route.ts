import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: { id: string } }) {
  const db = getSupabaseAdmin(); if (!db) return NextResponse.json({ error: "Invoice service is not configured." }, { status: 503 });
  const { data, error } = await db.from("invoices").select("id,merchant,client,amount,token,memo,due_date,reference,status,signature,created_at").eq("id", context.params.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load invoice." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  return NextResponse.json({ invoice: data });
}
