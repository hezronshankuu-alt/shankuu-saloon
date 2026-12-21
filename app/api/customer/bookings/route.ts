import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Customer portal is not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const first = typeof body.first_name === "string" ? body.first_name.trim() : "";
    const last = typeof body.last_name === "string" ? body.last_name.trim() : "";
    const reference = typeof body.reference === "string" ? body.reference.trim().toUpperCase() : "";
    if (first.length < 1 || last.length < 1 || !/^(SS|SR)-[A-F0-9]{8}$/.test(reference)) {
      return NextResponse.json({ error: "Weka majina yote mawili na reference sahihi." }, { status: 400 });
    }
    const fullName = (first + " " + last).replace(/\\s+/g, " ").toLowerCase();
    const db = adminClient();
    if (reference.startsWith("SS-")) {
      const { data, error } = await db.from("bookings")
        .select("booking_reference,customer_name,appointment_date,start_time,status,price_tzs,deposit_due_tzs,deposit_paid_tzs,services(name)")
        .eq("booking_reference", reference).maybeSingle();
      if (error) throw error;
      if (!data || String(data.customer_name).trim().toLowerCase() !== fullName) {
        return NextResponse.json({ error: "Reference au majina hayalingani." }, { status: 404 });
      }
      const service = Array.isArray(data.services) ? data.services[0]?.name : (data.services as {name?: string} | null)?.name;
      return NextResponse.json({ records: [{
        kind: "booking", reference: data.booking_reference, customer_name: data.customer_name,
        appointment_date: data.appointment_date, start_time: data.start_time, status: data.status,
        service_name: service || "Salon service", price_tzs: data.price_tzs,
        deposit_due_tzs: data.deposit_due_tzs, deposit_paid_tzs: data.deposit_paid_tzs,
        confirmed_price_tzs: null
      }] });
    }
    const { data, error } = await db.from("service_requests")
      .select("request_reference,customer_name,requested_service_name,appointment_date,start_time,status,confirmed_price_tzs")
      .eq("request_reference", reference).maybeSingle();
    if (error) throw error;
    if (!data || String(data.customer_name).trim().toLowerCase() !== fullName) {
      return NextResponse.json({ error: "Reference au majina hayalingani." }, { status: 404 });
    }
    return NextResponse.json({ records: [{
      kind: "request", reference: data.request_reference, customer_name: data.customer_name,
      appointment_date: data.appointment_date, start_time: data.start_time, status: data.status,
      service_name: data.requested_service_name, price_tzs: null, deposit_due_tzs: null,
      deposit_paid_tzs: null, confirmed_price_tzs: data.confirmed_price_tzs
    }] });
  } catch (error) {
    console.error("Customer booking lookup failed:", error);
    return NextResponse.json({ error: "Imeshindikana kupata taarifa. Jaribu tena." }, { status: 500 });
  }
}
