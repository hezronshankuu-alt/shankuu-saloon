
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { tzs } from "@/lib/format";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Service = {
  id: string;
  name: string;
  description: string | null;
  price_tzs: number;
  duration_minutes: number;
  sort_order: number;
  image_url: string | null;
};

export default async function Home() {
  let services: Service[] = [];
  let loadError = false;

  try {
    const supabase = await createClient();

    const result = await supabase
      .from("services")
      .select(
        "id,name,description,price_tzs,duration_minutes,sort_order,image_url"
      )
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (result.error) {
      console.error("SALON SERVICES ERROR:", result.error);
      loadError = true;
    } else {
      services = result.data || [];
    }
  } catch (error) {
    console.error("Could not load salon services:", error);
    loadError = true;
  }

  return (
    <main className="wrap">
      <header className="topbar">
        <Link className="brand" href="/">
          SHANKUU <span>SALON</span>
        </Link>

        <nav className="nav">
          <a href="#services">Services</a>
          <Link className="button" href="/book">
            Book appointment
          </Link>
        </nav>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">
            Hair · Braids · Lashes · Dodoma
          </div>

          <h1>
            Your beauty,
            <br />
            your time.
          </h1>

          <p>
            Book your next look at Shankuu Salon. Choose a service,
            request a time that works for you, and we’ll confirm your
            appointment.
          </p>

          <Link className="button gold" href="/book">
            Book your appointment →
          </Link>

          <p className="small">
            Open daily by appointment · 9:00 AM – 6:00 PM
          </p>
        </div>

        <div className="hero-art" aria-label="Decorative salon icon">
          SHANKUU
        </div>
      </section>

      <section id="services" className="section">
        <p className="eyebrow" style={{ color: "#98702d" }}>
          Our services
        </p>

        <h2>Find your next look</h2>

        <p className="muted">
          Starting prices shown below. Final pricing may vary by
          length, thickness and style.
        </p>

        {loadError ? (
          <p className="muted">
            We could not load our services right now.
            Please refresh the page or contact the salon.
          </p>
        ) : services.length === 0 ? (
          <p className="muted">
            No active services are currently available.
          </p>
        ) : (
          <div className="grid">
            {services.map((service) => {
              const priceAfterBooking =
                service.name.toLowerCase() === "nails" ||
                service.name.toLowerCase() === "makeup" ||
                service.price_tzs === 0;

              return (
                <article className="card" key={service.id}>
                  {service.image_url ? (
                    <img
                      src={service.image_url}
                      alt={service.name}
                      loading="lazy"
                      style={{
                        display: "block",
                        width: "100%",
                        height: 220,
                        objectFit: "contain",
                        background: "#f8f1e5",
                        borderRadius: 10,
                        marginBottom: 16,
                      }}
                    />
                  ) : (
                    <div className="service-icon">
                      {service.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <h3>{service.name}</h3>

                  <p className="muted">
                    {service.description ||
                      "Ask us about available styles and options."}
                  </p>

                  <div className="price">
                    {priceAfterBooking
                      ? "Price after booking"
                      : tzs(service.price_tzs)}
                  </div>

                  <p className="small">
                    {priceAfterBooking
                      ? "Duration confirmed after booking"
                      : `Approx. ${
                          Math.round(
                            (service.duration_minutes / 60) * 10
                          ) / 10
                        } hours`}
                  </p>

                  <Link
                    href={`/book?service=${encodeURIComponent(
                      service.id
                    )}`}
                  >
                    Book this service →
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section
        className="card"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 20,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h2>Ready for your next style?</h2>
          <p className="muted">
            Request your appointment online in a few simple steps.
          </p>
        </div>

        <Link className="button gold" href="/book">
          Start booking
        </Link>
      </section>

      <footer className="footer">
        © {new Date().getFullYear()} Shankuu Salon · Dodoma, Tanzania
      </footer>
    </main>
  );
}
