import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { analyzeHairstyleImage } from "@/lib/whatsapp/vision";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GRAPH_VERSION = "v25.0";
const TZ_OFFSET = "+03:00";

type Service = {
  id: string;
  name: string;
  price_tzs: number;
  duration_minutes: number;
};

type Session = {
  step: "choose_service" | "choose_image_service" | "human_handoff_offer" | "date" | "time" | "name" | "confirm";
  human_mode?: boolean;
  image_candidate_ids?: string[];
  service_id?: string;
  service_name?: string;
  price_tzs?: number;
  duration_minutes?: number;
  date?: string;
  time?: string;
  customer_name?: string;
};

function env(name: string) {
  return process.env[name]?.trim() || "";
}

function supabaseAdmin() {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("WhatsApp booking integration is not configured: Supabase server key missing.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function verifySignature(raw: string, signature: string | null) {
  const secret = env("META_APP_SECRET");
  if (!secret || !signature?.startsWith("sha256=")) return false;
  const expected = Buffer.from("sha256=" + createHmac("sha256", secret).update(raw).digest("hex"));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function sendWhatsApp(to: string, body: string) {
  const token = env("WHATSAPP_ACCESS_TOKEN");
  const phoneNumberId = env("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneNumberId) throw new Error("WhatsApp Cloud API credentials are missing.");
  const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { preview_url: false, body },
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("WhatsApp send failed:", response.status, detail);
    throw new Error("WhatsApp message could not be sent.");
  }
}

async function getSession(phone: string): Promise<Session | null> {
  const db = supabaseAdmin();
  const { data, error } = await db.from("whatsapp_booking_sessions").select("state").eq("phone", phone).maybeSingle();
  if (error) throw error;
  return (data?.state as Session | undefined) ?? null;
}

async function saveSession(phone: string, state: Session) {
  const db = supabaseAdmin();
  const { error } = await db.from("whatsapp_booking_sessions").upsert(
    { phone, state, updated_at: new Date().toISOString() },
    { onConflict: "phone" }
  );
  if (error) throw error;
}

async function clearSession(phone: string) {
  const db = supabaseAdmin();
  const { error } = await db.from("whatsapp_booking_sessions").delete().eq("phone", phone);
  if (error) throw error;
}

async function listServices(): Promise<Service[]> {
  const db = supabaseAdmin();
  const { data, error } = await db.from("services")
    .select("id,name,price_tzs,duration_minutes")
    .eq("active", true)
    .order("sort_order", { ascending: true })
    .limit(40);
  if (error) throw error;
  return (data ?? []) as Service[];
}

function serviceMenu(services: Service[]) {
  const rows = services.map((s, i) => `${i + 1}. ${s.name} — TSh ${Number(s.price_tzs).toLocaleString("en-US")}`).join("\n");
  return `Karibu SHANKUU SALON! 💇🏽‍♀️\n\n*Taarifa muhimu: Booking zinaanza tarehe 23 Desemba 2026.*\nTutapokea nafasi za tarehe hiyo na kuendelea.\n\nChagua huduma kwa kutuma namba yake:\n\n${rows}\n\nTuma *0* kuanza upya.`;
}

async function sendHumanHandoffOffer(phone: string) {
  await sendWhatsApp(phone, "Ungependa kuwasiliana na Shankuu mwenyewe? Jibu *NDIO*.");
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year
    && d.getUTCMonth() === month - 1
    && d.getUTCDate() === day
    && value >= "2026-12-24";
}

function isValidTime(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
  return value >= "07:00" && value < "18:00";
}

async function handleImage(phone: string, message: any) {
  const currentSession = await getSession(phone);
  if (currentSession?.human_mode) return;
  const mediaId = String(message.image?.id ?? "");
  if (!mediaId) {
    await sendWhatsApp(phone, "Samahani, picha haijapokelewa vizuri. Tafadhali itume tena.");
    return;
  }

  try {
    const services = await listServices();
    if (!services.length) {
      await sendWhatsApp(phone, "Samahani, kwa sasa orodha ya huduma haipatikani. Tafadhali wasiliana nasi kwa 0627528159.");
      return;
    }
    const analysis = await analyzeHairstyleImage(mediaId, services, String(message.image?.caption ?? ""));
    if (!analysis.is_hairstyle) {
      await sendWhatsApp(phone, "Nimepokea picha yako 😊 lakini sijaweza kutambua hairstyle kwa uhakika. Tafadhali tuma picha inayoonyesha nywele vizuri, ikiwezekana nyuma au pembeni.");
      return;
    }
    const matches = analysis.matches.filter((match) => services.some((service) => service.id === match.service_id));
    if (!matches.length) {
      await sendWhatsApp(phone, "Nimeona hairstyle kwenye picha yako, lakini sijaipata inayofanana vya kutosha kwenye huduma zetu. Nitakusaidia kwa ushauri wa karibu—tafadhali wasiliana nasi kwa 0627528159.");
      return;
    }

    await saveSession(phone, {
      step: "choose_image_service",
      image_candidate_ids: matches.map((match) => match.service_id),
    });

    const lines = matches.map((match, index) => {
      const service = services.find((item) => item.id === match.service_id)!;
      return `${index + 1}. *${service.name}* — TSh ${Number(service.price_tzs).toLocaleString("en-US")} (dakika ${service.duration_minutes})`;
    });
    const best = matches[0];
    const intro = best.confidence >= 0.8
      ? `Nimechambua picha yako 😊\n\nInaonekana inafanana zaidi na *${services.find((item) => item.id === best.service_id)?.name}*.`
      : "Nimechambua picha yako 😊. Sijapata uhakika wa asilimia 100, lakini hizi ndizo huduma zinazofanana zaidi:";
    const description = analysis.description ? `\n\nNimeona: ${analysis.description}` : "";
    await sendWhatsApp(phone, `${intro}${description}\n\nHuduma zinazofanana:\n${lines.join("\n")}\n\nTuma namba ya huduma unayotaka kuendelea nayo. Tuma *0* kuanza upya.`);
  } catch (error) {
    console.error("WhatsApp hairstyle image analysis error:", error);
    await sendWhatsApp(phone, "Samahani, kwa sasa imeshindikana kuchambua picha yako. Tafadhali jaribu tena baada ya muda mfupi au tuma jina la hairstyle unayotaka.");
  }
}

async function handleMessage(phone: string, text: string) {
  const input = text.trim();
  const lower = input.toLowerCase();

  let session = await getSession(phone);

  // Human takeover stays active until the customer explicitly asks to resume the bot.
  if (session?.human_mode) {
    if (["bot", "anza bot", "endelea na bot"].includes(lower)) {
      await clearSession(phone);
      const services = await listServices();
      await sendWhatsApp(phone, serviceMenu(services));
      await saveSession(phone, { step: "human_handoff_offer" });
      await sendHumanHandoffOffer(phone);
    }
    return;
  }

  // Let customers start or restart naturally, without requiring the word "hello".
  // Any message that looks like a greeting or a request to book/show hairstyles
  // opens the service menu, even if the customer was midway through another step.
  const wantsToStart = /^(hi|hello|hey|habari|mambo|vipi|niaje|mzima|salama|za kazi|za asubuhi|za mchana|za jioni|upo|upo poa|uko poa|shikamoo|marahaba|nataka kusuka|nataka kusukwa|nataka kuseti|nataka huduma|nataka booking|naomba kusuka|naomba kusukwa|kusuka|kusukwa|nywele|hairstyle|hairstyles|braids|book|booking|start|anza)(\\b|\\s|$)/i.test(lower)
    || /^(0|ndio huduma|nionyeshe huduma|orodha ya huduma)$/.test(lower);

  if (wantsToStart) {
    await clearSession(phone);
    const services = await listServices();
    await sendWhatsApp(phone, serviceMenu(services));
    await saveSession(phone, { step: "human_handoff_offer" });
    await sendHumanHandoffOffer(phone);
    return;
  }

  if (!session) {
    const services = await listServices();
    await sendWhatsApp(phone, serviceMenu(services));
    await saveSession(phone, { step: "human_handoff_offer" });
    await sendHumanHandoffOffer(phone);
    return;
  }

  if (session.step === "human_handoff_offer") {
    if (["ndio", "ndiyo", "yes"].includes(lower)) {
      await saveSession(phone, { step: "human_handoff_offer", human_mode: true });
      await sendWhatsApp(phone, "Sawa kabisa 😊. Shankuu ataendelea kuwasiliana nawe mwenyewe hapa WhatsApp. Kuanzia sasa AI haitajibu ujumbe wako. Ukihitaji kurudi kwa bot, tuma *ANZA BOT*.");
      return;
    }
    if (["hapana", "no"].includes(lower)) {
      session = { step: "choose_service" };
      await saveSession(phone, session);
      await sendWhatsApp(phone, "Sawa 😊. Chagua huduma kwa kutuma namba kwenye orodha niliyokutumia.");
      return;
    }
    if (!/^\\d+$/.test(input)) {
      await sendWhatsApp(phone, "Ukitaka kuongea na Shankuu mwenyewe jibu *NDIO*. Kama unataka booking, tuma namba ya huduma kwenye orodha.");
      return;
    }
    session = { step: "choose_service" };
    await saveSession(phone, session);
  }

  if (session.step === "choose_image_service") {
    const services = await listServices();
    const candidateIds = session.image_candidate_ids ?? [];
    const index = Number(input) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= candidateIds.length) {
      await sendWhatsApp(phone, "Tafadhali tuma namba ya huduma iliyoonyeshwa kwenye majibu ya picha, au tuma 0 kuanza upya.");
      return;
    }
    const selected = services.find((service) => service.id === candidateIds[index]);
    if (!selected) {
      await clearSession(phone);
      await sendWhatsApp(phone, "Huduma hiyo haipatikani tena kwenye orodha. Tuma HABARI kuanza upya.");
      return;
    }
    session = {
      step: "date",
      service_id: selected.id,
      service_name: selected.name,
      price_tzs: Number(selected.price_tzs),
      duration_minutes: Number(selected.duration_minutes),
    };
    await saveSession(phone, session);
    await sendWhatsApp(phone, `Umechagua: *${selected.name}*\nBei: TSh ${Number(selected.price_tzs).toLocaleString("en-US")}\nMuda: dakika ${selected.duration_minutes}.\n\nTuma tarehe unayotaka kwa mfumo huu: YYYY-MM-DD (mfano 2026-12-24).`);
    return;
  }

  if (session.step === "choose_service") {
    const services = await listServices();
    const index = Number(input) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= services.length) {
      await sendWhatsApp(phone, "Tafadhali tuma namba ya huduma kutoka kwenye orodha. Tuma 0 kuanza upya.");
      return;
    }
    const selected = services[index];
    session = {
      step: "date",
      service_id: selected.id,
      service_name: selected.name,
      price_tzs: Number(selected.price_tzs),
      duration_minutes: Number(selected.duration_minutes),
    };
    await saveSession(phone, session);
    await sendWhatsApp(phone, `Umechagua: *${selected.name}*\nBei: TSh ${Number(selected.price_tzs).toLocaleString("en-US")}\nMuda: dakika ${selected.duration_minutes}.\n\nTuma tarehe unayotaka kwa mfumo huu: YYYY-MM-DD (mfano 2026-12-24).`);
    return;
  }

  if (session.step === "date") {
    if (!isValidDate(input)) {
      await sendWhatsApp(phone, "Booking zitaanza tarehe 23 Desemba 2026. Tafadhali chagua tarehe 2026-12-24 au kuendelea.");
      return;
    }
    session.date = input;
    session.step = "time";
    await saveSession(phone, session);
    await sendWhatsApp(phone, "Saa gani ungependa? Tuma HH:MM kwa saa za Tanzania, mfano 10:30. Booking zinaanza saa 1:00 asubuhi (07:00); muda wa mwisho wa kuanza ni 17:30.");
    return;
  }

  if (session.step === "time") {
    if (!isValidTime(input)) {
      await sendWhatsApp(phone, "Muda haujatambulika. Tuma saa kati ya 00:00 na 23:59, mfano 10:30.");
      return;
    }
    session.time = input;
    session.step = "name";
    await saveSession(phone, session);
    await sendWhatsApp(phone, "Tafadhali tuma jina lako kamili kwa ajili ya booking.");
    return;
  }

  if (session.step === "name") {
    if (input.length < 2 || input.length > 100) {
      await sendWhatsApp(phone, "Tafadhali tuma jina lenye herufi angalau 2.");
      return;
    }
    session.customer_name = input;
    session.step = "confirm";
    await saveSession(phone, session);
    const deposit = 15000;
    await sendWhatsApp(phone,
      `Kagua booking yako:\n\nHuduma: ${session.service_name}\nTarehe: ${session.date}\nMuda: ${session.time}\nJina: ${session.customer_name}\nBei: TSh ${Number(session.price_tzs).toLocaleString("en-US")}\nAmana ya booking: TSh ${deposit.toLocaleString("en-US")}\n\nJibu *NDIYO* kuthibitisha ombi au *HAPANA* kuanza upya.\nAmana hulipwa kwa M-Pesa Lipa Namba 352174258 (SHANKUU SALOON) baada ya booking kupokelewa.`);
    return;
  }

  if (session.step === "confirm") {
    if (["hapana", "no", "cancel"].includes(lower)) {
      await clearSession(phone);
      await sendWhatsApp(phone, "Sawa. Ombi halijatumwa. Tuma HABARI ukitaka kuanza tena.");
      return;
    }
    if (!["ndiyo", "ndio", "yes", "confirm"].includes(lower)) {
      await sendWhatsApp(phone, "Jibu NDIYO kuthibitisha au HAPANA kuanza upya.");
      return;
    }

    const serviceId = session.service_id;
    if (!serviceId || !session.date || !session.time || !session.customer_name) {
      await clearSession(phone);
      await sendWhatsApp(phone, "Samahani, taarifa za booking hazijakamilika. Tuma HABARI kuanza tena.");
      return;
    }

    const startAt = new Date(`${session.date}T${session.time}:00${TZ_OFFSET}`);
    const endAt = new Date(startAt.getTime() + Number(session.duration_minutes) * 60_000);
    const db = supabaseAdmin();
    const { data, error } = await db.rpc("create_public_booking", {
      p_service_id: serviceId,
      p_customer_name: session.customer_name,
      p_customer_phone: `+${phone}`,
      p_appointment_date: session.date,
      p_start_time: session.time,
      p_start_at: startAt.toISOString(),
      p_end_at: endAt.toISOString(),
      p_notes: "Booking created via WhatsApp Business automated assistant.",
    });

    if (error) {
      console.error("WhatsApp booking RPC failed:", error);
      if (error.message.toLowerCase().includes("slot_unavailable")) {
        session.step = "time";
        await saveSession(phone, session);
        await sendWhatsApp(phone, "Samahani, muda huo umechukuliwa. Tafadhali tuma muda mwingine (HH:MM).");
        return;
      }
      await clearSession(phone);
      await sendWhatsApp(phone, "Samahani, booking haikuhifadhiwa. Tafadhali jaribu tena au wasiliana nasi kwa 0627528159.");
      return;
    }

    const row = Array.isArray(data) ? data[0] : data;
    const reference = row?.booking_reference ?? "imepokelewa";
    const deposit = 15000;
    await clearSession(phone);
    await sendWhatsApp(phone,
      `✅ Ombi lako la booking limepokelewa!\n\nReference: *${reference}*\nHuduma: ${session.service_name}\nTarehe: ${session.date}\nMuda: ${session.time}\nAmana ya booking: TSh ${deposit.toLocaleString("en-US")}\n\nLipa kwa M-Pesa Lipa Namba *352174258* — SHANKUU SALOON. Salio lililobaki litalipwa baada ya huduma kukamilika. Tuma screenshot ya muamala WhatsApp hii kwa uhakiki.\n\nBooking itabaki pending mpaka salon ithibitishe nafasi na malipo. Asante kwa kuchagua Shankuu Salon!`);
    return;
  }

  await sendWhatsApp(phone, "Sijaelewa ujumbe huo. Tuma HABARI kuanza booking mpya.");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === env("WHATSAPP_WEBHOOK_VERIFY_TOKEN") && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json({ error: "Webhook verification failed." }, { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (payload?.object !== "whatsapp_business_account") {
    return NextResponse.json({ received: true });
  }

  try {
    const db = supabaseAdmin();
    const { data: botControl, error: botControlError } = await db
      .from("whatsapp_booking_sessions")
      .select("state")
      .eq("phone", "__global_bot_control__")
      .maybeSingle();
    if (botControlError) throw botControlError;
    if (botControl?.state?.enabled === false) {
      return NextResponse.json({ received: true, bot: "disabled" });
    }
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== "messages") continue;
        for (const message of change.value?.messages ?? []) {
          if (!message.id || !message.from || !["text", "image"].includes(message.type)) continue;
          const db = supabaseAdmin();
          const { error: claimError } = await db.from("whatsapp_processed_messages").insert({ message_id: message.id });
          if (claimError?.code === "23505") continue;
          if (claimError) throw claimError;
          if (message.type === "image") {
            await handleImage(String(message.from), message);
          } else {
            await handleMessage(String(message.from), String(message.text?.body ?? ""));
          }
        }
      }
    }
  } catch (error) {
    console.error("WhatsApp webhook processing error:", error);
    // Return 200 to avoid Meta retry storms; failed messages can be retried by the customer.
  }

  return NextResponse.json({ received: true });
}
