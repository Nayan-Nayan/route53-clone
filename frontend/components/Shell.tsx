"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, clearToken, getToken } from "@/lib/api";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/hosted-zones", label: "Hosted zones" },
  { href: "/health-checks", label: "Health checks" },
  { href: "/traffic-policies", label: "Traffic policies" },
  { href: "/resolver", label: "Resolver" },
  { href: "/profiles", label: "Profiles" },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    api<{ username: string }>("/api/auth/me")
      .then((d) => setUser(d.username))
      .catch(() => {});
  }, [router]);

  async function signOut() {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {}
    clearToken();
    router.replace("/login");
  }

  if (!user) return <div className="loading">Loading…</div>;

  return (
    <>
      <header className="topbar">
        <div className="logo">
          aws<span>▾</span>
        </div>
        <div className="service">Route 53</div>
        <div className="spacer" />
        <div className="item">Global ▾</div>
        <div className="menu-wrap">
          <button className="item" onClick={() => setMenuOpen(!menuOpen)}>
            {user} @ 1234-5678-9012 ▾
          </button>
          {menuOpen && (
            <div className="menu">
              <button onClick={signOut}>Sign out</button>
            </div>
          )}
        </div>
      </header>
      <div className="body">
        <nav className="sidebar">
          <h2>Route 53</h2>
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={pathname.startsWith(n.href) ? "active" : ""}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <main className="content">{children}</main>
      </div>
    </>
  );
}
