"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";

export default function ServiceImageUpload({
  serviceId,
}: {
  serviceId: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    const form = event.currentTarget;
    const input = form.elements.namedItem("image") as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      setMessage("Chagua picha kwanza.");
      return;
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage("Tumia picha ya JPG, PNG au WEBP.");
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setMessage("Picha imezidi kikomo cha Supabase Free cha 50 MB.");
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();

      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Ingia tena kwenye akaunti ya admin.");
      }

      const { data: owner, error: ownerError } = await supabase
        .from("salon_owners")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (ownerError || !owner) {
        throw new Error("Huna ruhusa ya kupakia picha.");
      }

      const { data: service, error: serviceError } = await supabase
        .from("services")
        .select("id")
        .eq("id", serviceId)
        .maybeSingle();

      if (serviceError || !service) {
        throw new Error("Huduma haijapatikana.");
      }

      const extension =
        file.type === "image/jpeg" ? "jpg" :
        file.type === "image/png" ? "png" : "webp";

      const filePath =
        serviceId + "/" + crypto.randomUUID() + "." + extension;

      const { error: uploadError } = await supabase.storage
        .from("salon-images")
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        throw new Error("Upload imeshindikana: " + uploadError.message);
      }

      const { data: publicUrlData } = supabase.storage
        .from("salon-images")
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from("services")
        .update({ image_url: publicUrlData.publicUrl })
        .eq("id", serviceId);

      if (updateError) {
        throw new Error(
          "Picha imepakiwa lakini haikuunganishwa na huduma: " +
          updateError.message
        );
      }

      input.value = "";
      setMessage("Picha imepakiwa kikamilifu!");
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Upload imeshindikana."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleUpload}
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
    >
      <label className="small" htmlFor={"image-" + serviceId}>
        Choose photo from your computer
      </label>

      <input
        id={"image-" + serviceId}
        type="file"
        name="image"
        accept="image/jpeg,image/png,image/webp"
        required
        disabled={loading}
        style={{ width: "100%" }}
      />

      <button className="gold" type="submit" disabled={loading}>
        {loading ? "Uploading..." : "Upload photo"}
      </button>

      {message && (
        <p className="small" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </form>
  );
}