export type HairstyleService = {
  id: string;
  name: string;
  price_tzs: number;
  duration_minutes: number;
};

export type HairstyleMatch = {
  service_id: string;
  confidence: number;
  reason: string;
};

export type HairstyleAnalysis = {
  is_hairstyle: boolean;
  description: string;
  matches: HairstyleMatch[];
};

function env(name: string) {
  return process.env[name]?.trim() || "";
}

async function getWhatsAppImage(mediaId: string): Promise<{ bytes: Buffer; mimeType: string }> {
  const token = env("WHATSAPP_ACCESS_TOKEN");
  if (!token) throw new Error("WhatsApp access token is missing.");

  const metadataResponse = await fetch(
    "https://graph.facebook.com/v25.0/" + encodeURIComponent(mediaId),
    { headers: { Authorization: "Bearer " + token }, cache: "no-store" }
  );
  if (!metadataResponse.ok) {
    console.error("WhatsApp media metadata failed:", metadataResponse.status, await metadataResponse.text());
    throw new Error("Could not retrieve WhatsApp image metadata.");
  }

  const metadata = await metadataResponse.json() as { url?: string; mime_type?: string; file_size?: number };
  if (!metadata.url || !metadata.mime_type) throw new Error("WhatsApp media metadata is incomplete.");

  const mediaUrl = new URL(metadata.url);
  if (mediaUrl.protocol !== "https:" ||
      !(mediaUrl.hostname.endsWith(".fbsbx.com") ||
        mediaUrl.hostname.endsWith(".fbcdn.net") ||
        mediaUrl.hostname === "graph.facebook.com")) {
    throw new Error("Unexpected WhatsApp media host.");
  }

  const mediaResponse = await fetch(mediaUrl, {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
  });
  if (!mediaResponse.ok) {
    console.error("WhatsApp media download failed:", mediaResponse.status);
    throw new Error("Could not download WhatsApp image.");
  }

  const mimeType = (mediaResponse.headers.get("content-type") || metadata.mime_type).split(";")[0].toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    throw new Error("Unsupported image format.");
  }

  const bytes = Buffer.from(await mediaResponse.arrayBuffer());
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error("Image is empty or exceeds 8 MB.");
  return { bytes, mimeType };
}

function responseText(payload: any): string {
  if (typeof payload?.output_text === "string") return payload.output_text;
  const chunks: string[] = [];
  for (const item of payload?.output ?? []) {
    for (const part of item?.content ?? []) {
      if (part?.type === "output_text" && typeof part.text === "string") chunks.push(part.text);
    }
  }
  return chunks.join("\n");
}

export async function analyzeHairstyleImage(
  mediaId: string,
  services: HairstyleService[],
  caption = ""
): Promise<HairstyleAnalysis> {
  const apiKey = env("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured.");

  const { bytes, mimeType } = await getWhatsAppImage(mediaId);
  const catalogue = services.map((service) => ({
    id: service.id,
    name: service.name,
    price_tzs: Number(service.price_tzs),
    duration_minutes: Number(service.duration_minutes),
  }));

  const prompt = [
    "You are the hairstyle-photo assistant for Shankuu Salon in Tanzania.",
    "Decide whether the image clearly shows a hairstyle or hair braiding style.",
    "Describe visible hair features briefly: braid pattern, braid size, length, curls/locs, colour and finish.",
    "Match the pictured style ONLY against the active salon catalogue below. Do not invent service names, IDs, prices or durations.",
    "Return up to 3 closest catalogue matches, best first. Use exact service IDs from the catalogue.",
    "Confidence is a number from 0 to 1 representing how closely the photo matches that catalogue service.",
    "If the hairstyle is not in the catalogue, set is_hairstyle=true, describe it, and give the closest available alternatives with appropriately lower confidence.",
    "If the image is not a hairstyle photo or hair is not visible enough, set is_hairstyle=false and matches=[].",
    "Return ONLY valid JSON with keys: is_hairstyle (boolean), description (string), matches (array of {service_id, confidence, reason}).",
    "Catalogue: " + JSON.stringify(catalogue),
    caption ? "Customer caption: " + caption.slice(0, 300) : "",
  ].filter(Boolean).join("\n");

  const apiResponse = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: env("OPENAI_VISION_MODEL") || "gpt-6.2-sol",
      store: false,
      input: [{
        role: "user",
        content: [
          { type: "input_text", text: prompt },
          {
            type: "input_image",
            image_url: "data:" + mimeType + ";base64," + bytes.toString("base64"),
            detail: "high",
          },
        ],
      }],
    }),
    cache: "no-store",
  });

  if (!apiResponse.ok) {
    console.error("OpenAI hairstyle vision failed:", apiResponse.status, await apiResponse.text());
    throw new Error("Hairstyle image analysis failed.");
  }

  const payload = await apiResponse.json();
  const raw = responseText(payload).trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Vision model returned invalid JSON.");

  const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<HairstyleAnalysis>;
  const allowedIds = new Set(services.map((service) => service.id));
  const matches = Array.isArray(parsed.matches)
    ? parsed.matches
        .filter((match): match is HairstyleMatch =>
          Boolean(match && typeof match.service_id === "string" && allowedIds.has(match.service_id))
        )
        .slice(0, 3)
        .map((match) => ({
          service_id: match.service_id,
          confidence: Math.max(0, Math.min(1, Number(match.confidence) || 0)),
          reason: String(match.reason || "").slice(0, 180),
        }))
    : [];

  return {
    is_hairstyle: parsed.is_hairstyle === true,
    description: String(parsed.description || "").slice(0, 400),
    matches: parsed.is_hairstyle === true ? matches : [],
  };
}
