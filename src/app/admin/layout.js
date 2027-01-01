"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarClock,
  FileCheck,
  FilePlus2,
  HandCoins,
  IndianRupee,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import BackupButton from "@/components/BackupButton";
import LetterheadWave from "@/components/LetterheadWave";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from "@/context/AuthContext";
import { WhatsAppProvider } from "@/context/WhatsAppContext";
import { preloadEstimates } from "@/lib/firestore";
import { loadPdfTools } from "@/lib/pdf";

const menu = [
  { label: "Create Bill", href: "/admin/estimate", icon: FilePlus2 },
  { label: "Estimate list", href: "/admin/list", icon: ReceiptText },
  { label: "Final bill", href: "/admin/final-bills", icon: FileCheck },
  { label: "Account", href: "/admin/account", icon: WalletCards },
  { label: "Follow Up", href: "/admin/follow-up", icon: CalendarClock },
  { label: "Expense", href: "/admin/kharcho", icon: IndianRupee },
  { label: "Upad", href: "/admin/upad", icon: HandCoins },
  { label: "Settings", href: "/admin/settings", icon: Settings },
];

const COLLAPSED_KEY = "sidebar-collapsed";
// Matches the sidebar breakpoint in globals.css.
const WIDE_SCREEN = "(min-width: 1100px)";

const readCollapsed = () => {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};

function AdminShell({ children }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  // Wide screens: the sidebar shrinks to icons. Smaller ones: it slides in.
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);

  // Fetch what the next clicks need while the first page is already usable.
  useEffect(() => {
    preloadEstimates();
    const timer = window.setTimeout(() => {
      loadPdfTools().catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const menuButton = menuButtonRef.current;
    const wideScreen = window.matchMedia(WIDE_SCREEN);
    const close = () => setDrawerOpen(false);
    const closeOnEscape = (event) => {
      if (event.key === "Escape") close();
    };
    closeButtonRef.current?.focus();
    document.documentElement.classList.add("drawer-open");
    window.addEventListener("keydown", closeOnEscape);
    wideScreen.addEventListener("change", close);

    return () => {
      document.documentElement.classList.remove("drawer-open");
      window.removeEventListener("keydown", closeOnEscape);
      wideScreen.removeEventListener("change", close);
      menuButton?.focus();
    };
  }, [drawerOpen]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // Without storage the choice only lasts until the page is reloaded.
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      // A full reload clears the page state Next.js keeps between routes.
      window.location.replace("/login");
    } catch {
      toast.error("Unable to log out. Please try again.");
    }
  };

  const collapseLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";

  return (
    <div
      className={`admin-shell${collapsed ? " is-collapsed" : ""}${drawerOpen ? " is-drawer-open" : ""}`}
    >
      <aside className="sidebar" id="sidebar">
        <div className="sidebar-brand">
          <img src="/brand-logo.png" alt="" width="184" height="164" />
          <LetterheadWave />
          <button
            ref={closeButtonRef}
            type="button"
            className="icon-button sidebar-close"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close menu"
          >
            <X size={22} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main menu">
          {menu.map(({ label, href, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`sidebar-link${active ? " active" : ""}`}
                aria-current={active ? "page" : undefined}
                title={collapsed ? label : undefined}
                onClick={() => setDrawerOpen(false)}
              >
                <Icon size={21} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          className="sidebar-link sidebar-logout"
          onClick={handleLogout}
          title={collapsed ? "Log out" : undefined}
        >
          <LogOut size={21} aria-hidden="true" />
          <span>Log out</span>
        </button>
      </aside>

      <div
        className="sidebar-backdrop"
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <div className="admin-body" inert={drawerOpen}>
        <header className="topbar">
          <button
            ref={menuButtonRef}
            type="button"
            className="icon-button topbar-menu"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            aria-controls="sidebar"
          >
            <Menu size={24} />
          </button>
          <button
            type="button"
            className="icon-button topbar-collapse"
            onClick={toggleCollapsed}
            aria-label={collapseLabel}
            title={collapseLabel}
          >
            {collapsed ? <PanelLeftOpen size={22} /> : <PanelLeftClose size={22} />}
          </button>
          <img
            className="topbar-name"
            src="/brand-name.svg"
            alt="બજરંગ હોમ ડેકોર"
            width="452"
            height="82"
          />
          <div className="topbar-user">
            <BackupButton />
            <span className="topbar-email" title={user?.email}>
              {user?.email}
            </span>
            <span className="topbar-avatar">
              <UserRound size={20} aria-hidden="true" />
            </span>
          </div>
        </header>

        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }) {
  return (
    <ProtectedRoute>
      <WhatsAppProvider>
        <AdminShell>{children}</AdminShell>
      </WhatsAppProvider>
    </ProtectedRoute>
  );
}
