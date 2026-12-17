"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import toast from "react-hot-toast";
import LetterheadWave from "@/components/LetterheadWave";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from "@/context/AuthContext";
import { preloadEstimates } from "@/lib/firestore";
import { loadPdfTools } from "@/lib/pdf";

const menu = [
  { label: "Estimate", href: "/admin/estimate" },
  { label: "Estimate list", href: "/admin/list" },
  { label: "Final bill", href: "/admin/final-bills" },
];

function AdminShell({ children }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  // Fetch what the next clicks need while the first page is already usable.
  useEffect(() => {
    preloadEstimates();
    const timer = window.setTimeout(() => {
      loadPdfTools().catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const handleLogout = async () => {
    try {
      await logout();
      // A full reload clears the page state Next.js keeps between routes.
      window.location.replace("/login");
    } catch {
      toast.error("Unable to log out. Please try again.");
    }
  };

  return (
    <div className="admin-shell">
      <header className="letterhead">
        <LetterheadWave />
        <div className="letterhead-inner">
          <img
            className="letterhead-logo"
            src="/brand-logo.png"
            alt=""
            width="184"
            height="164"
          />
          <img
            className="letterhead-name"
            src="/brand-name.svg"
            alt="બજરંગ હોમ ડેકોર"
            width="452"
            height="82"
          />
          <div className="letterhead-user">
            <span>{user?.email}</span>
            <button type="button" className="logout-button" onClick={handleLogout}>
              <LogOut size={17} />
              Log out
            </button>
          </div>
        </div>
      </header>

      <nav className="menu-band" aria-label="Main menu">
        <div className="menu-band-inner">
          {menu.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={active ? "active" : ""}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <main className="admin-content">{children}</main>
    </div>
  );
}

export default function AdminLayout({ children }) {
  return (
    <ProtectedRoute>
      <AdminShell>{children}</AdminShell>
    </ProtectedRoute>
  );
}
