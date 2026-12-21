"use client";

import { useEffect, useState } from "react";

type RecordItem = {
  kind: "booking" | "request";
  reference: string;
  customer_name: string;
  appointment_date: string;
  start_time: string;
  status: string;
  service_name: string;
  price_tzs: number | null;
  deposit_due_tzs: number | null;
  deposit_paid_tzs: number | null;
  confirmed_price_tzs: number | null;
};

export default function CustomerPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [reference, setReference] = useState("");
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("shankuu_customer_access");
    if (!saved) return;
    try {
      const value = JSON.parse(saved);
      setFirstName(value.firstName || "");
      setLastName(value.lastName || "");
      setReference(value.reference || "");
    } catch {}
  }, []);

  async function findBookings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setRecords([]);
    try {
      const response = await fetch("/api/customer/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          reference: reference.trim().toUpperCase(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Taarifa hazijapatikana.");
      setRecords(data.records || []);
      localStorage.setItem("shankuu_customer_access", JSON.stringify({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        reference: reference.trim().toUpperCase(),
      }));
      if (!data.records?.length) setError("Hakuna booking iliyopatikana kwa taarifa hizo.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Imeshindikana kupata booking.");
    } finally {
      setBusy(false);
    }
  }

  function forgetDetails() {
    localStorage.removeItem("shankuu_customer_access");
    setFirstName("");
    setLastName("");
    setReference("");
    setRecords([]);
    setError("");
  }

  return (
    <main className="wrap section" style={{ maxWidth: 760 }}>
      <a className="brand" href="/">SHANKUU <span>SALON</span></a>
      <p className="eyebrow" style={{ color: "#98702d", marginTop: 30 }}>CUSTOMER PORTAL</p>
      <h1>My Bookings</h1>
      <p className="muted">Ingiza majina yako na booking reference ili kuona taarifa za miadi yako.</p>
      <form className="panel form" onSubmit={findBookings}>
        <div className="field">
          <label htmlFor="first">First name</label>
          <input id="first" value={firstName} onChange={e => setFirstName(e.target.value)} required maxLength={50} autoComplete="given-name" />
        </div>
        <div className="field">
          <label htmlFor="last">Second name</label>
          <input id="last" value={lastName} onChange={e => setLastName(e.target.value)} required maxLength={50} autoComplete="family-name" />
        </div>
        <div className="field">
          <label htmlFor="reference">Booking reference</label>
          <input id="reference" value={reference} onChange={e => setReference(e.target.value.toUpperCase())} required maxLength={20} placeholder="SS-XXXXXXXX au SR-XXXXXXXX" autoCapitalize="characters" />
        </div>
        {error && <div className="notice" role="alert">{error}</div>}
        <button className="gold" disabled={busy}>{busy ? "Inatafuta..." : "View my bookings"}</button>
      </form>

      {records.map(item => (
        <section className="panel" key={item.kind + item.reference} style={{ marginTop: 16 }}>
          <p className="eyebrow" style={{ color: "#98702d" }}>{item.kind === "booking" ? "BOOKING" : "SERVICE REQUEST"}</p>
          <h2>{item.service_name}</h2>
          <p><strong>Reference:</strong> {item.reference}</p>
          <p><strong>Tarehe:</strong> {item.appointment_date} · {String(item.start_time).slice(0,5)}</p>
          <p><strong>Status:</strong> <span className="badge">{item.status}</span></p>
          {item.kind === "booking" ? (
            <>
              <p><strong>Bei ya huduma:</strong> TSh {Number(item.price_tzs || 0).toLocaleString("en-US")}</p>
              <p><strong>Advance inayotakiwa:</strong> TSh {Number(item.deposit_due_tzs || 0).toLocaleString("en-US")}</p>
              <p><strong>Advance iliyorekodiwa:</strong> TSh {Number(item.deposit_paid_tzs || 0).toLocaleString("en-US")}</p>
              <p><strong>Salio:</strong> TSh {Math.max(0, Number(item.price_tzs || 0) - Number(item.deposit_paid_tzs || 0)).toLocaleString("en-US")}</p>
            </>
          ) : (
            <p><strong>Bei iliyothibitishwa:</strong> {item.confirmed_price_tzs == null ? "Bado haijawekwa" : "TSh " + Number(item.confirmed_price_tzs).toLocaleString("en-US")}</p>
          )}
        </section>
      ))}
      <button type="button" className="secondary" onClick={forgetDetails} style={{ marginTop: 16 }}>Forget saved details</button>
    </main>
  );
}
