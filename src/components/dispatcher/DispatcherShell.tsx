"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { CommandPalette } from "./CommandPalette";
import { WebsiteRequestAlertBar } from "./WebsiteRequestAlertBar";
import { NotificationsPanel } from "./NotificationsPanel";
import { DispatcherUIContext } from "./shell-context";
import { staffNavSections } from "@/components/navigation/routes";
import { PortalSwitch } from "@/components/navigation/PortalSwitch";
import { Icon } from "@/components/ui/Icon";
import { LogoFull } from "@/components/ui/Logo";
import { useOperations } from "@/components/system/OperationsProvider";
import { useExpandedOperations } from "@/components/system/ExpandedOperationsProvider";
import { EnableAlertsBanner } from "@/components/system/EnableAlertsBanner";
import { cn } from "@/lib/utils";
import { effectivePermissions } from "@/lib/permissions";
import { DispatcherAccount } from "./DispatcherAccount";
import { DispatcherBottomNav } from "./DispatcherBottomNav";

export function DispatcherShell({ children }: { children: React.ReactNode }) {
  const [drawer, setDrawer] = React.useState(false);
  const [darkTheme, setDarkTheme] = React.useState(true);
  React.useEffect(() => {
    try { setDarkTheme(localStorage.getItem("ssws-staff-theme") !== "light"); } catch {}
  }, []);
  const toggleTheme = () => {
    const next = !darkTheme;
    setDarkTheme(next);
    try { localStorage.setItem("ssws-staff-theme", next ? "dark" : "light"); } catch {}
  };
  const [command, setCommand] = React.useState(false);
  const [notifications, setNotifications] = React.useState(false);
  const pathname = usePathname();
  const { notificationsFor, currentUser } = useOperations();
  const { unreadMessageCount } = useExpandedOperations();
  const permissions = currentUser ? effectivePermissions(currentUser) : null;
  const visibleSections = staffNavSections
    .map((section) => ({
      ...section,
      items: permissions
        ? section.items.filter((item) => permissions[item.permission])
        : section.items,
    }))
    .filter((section) => section.items.length > 0);
  // The bell covers unread messages as well: a new message is the thing staff
  // most need to be told about, and it previously lit nothing anywhere.
  const unreadCount =
    notificationsFor(currentUser?.id ?? "").filter(
      (notification) => !notification.acknowledgedAt,
    ).length + unreadMessageCount;

  // Global ⌘K / Ctrl+K to open the command palette.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommand((c) => !c);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Close the mobile drawer on navigation.
  React.useEffect(() => setDrawer(false), [pathname]);

  return (
    <DispatcherUIContext.Provider
      value={{
        openDrawer: () => setDrawer(true),
        openCommand: () => setCommand(true),
        openNotifications: () => setNotifications((n) => !n),
        unreadCount,
        darkTheme,
        toggleTheme,
      }}
    >
      <div className={cn("ow-staff app-fixed-height flex overflow-hidden bg-surface text-brand-charcoal", darkTheme && "ow-dark")}>
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <EnableAlertsBanner />
          {currentUser && permissions?.jobs && permissions.dumpsters && currentUser.accessRole !== "driver" && <WebsiteRequestAlertBar key={currentUser.id} userId={currentUser.id} notificationIds={notificationsFor(currentUser.id).map(n=>n.id)} showWhenEmpty={pathname==="/dispatcher/dashboard"||pathname==="/management"}/>}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {children}
          </div>
          <DispatcherBottomNav />
        </div>
      </div>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-[70] md:hidden">
          <div
            className="absolute inset-0 bg-brand-navy/50"
            onClick={() => setDrawer(false)}
            aria-hidden="true"
          />
          <div className="ow-nav ow-drawer absolute left-0 top-0 h-full w-72 max-w-[88vw] bg-brand-navy text-white shadow-xl flex flex-col safe-area-bottom">
            <div className="ow-drawer-brand safe-drawer-header flex items-center justify-between px-4 border-b border-white/10 bg-white">
              <LogoFull markClassName="h-20 w-44" />
              <button
                onClick={() => setDrawer(false)}
                aria-label="Close menu"
                className="text-brand-navy hover:text-brand-blue"
              >
                <Icon name="close" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
              <PortalSwitch onNavigate={() => setDrawer(false)} />
              {visibleSections.map((section) => (
                <div key={section.label} className="space-y-1">
                  <div className="px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-ice/55">
                    {section.label}
                  </div>
                  {section.items.map((item) => {
                    const active = pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "ow-nav-item flex items-center gap-3 rounded px-3 py-2.5 font-heading text-sm font-medium uppercase tracking-wide",
                          active
                            ? "bg-brand-blue text-white"
                            : "text-brand-ice hover:bg-white/10 hover:text-white",
                        )}
                      >
                        <span className="ow-icon-plate relative flex shrink-0">
                          <Icon name={item.icon} width={18} height={18} />
                          {item.icon === "messages" &&
                            unreadMessageCount > 0 && (
                              <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] rounded-full bg-red-500 px-1 text-[9px] font-bold leading-[15px] text-white text-center">
                                {unreadMessageCount > 9
                                  ? "9+"
                                  : unreadMessageCount}
                              </span>
                            )}
                        </span>
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="border-t border-white/10 p-3 text-brand-ice">
              <DispatcherAccount onSignedOut={() => setDrawer(false)} />
            </div>
          </div>
        </div>
      )}

      <CommandPalette open={command} onClose={() => setCommand(false)} />
      <NotificationsPanel
        open={notifications}
        onClose={() => setNotifications(false)}
      />
    </DispatcherUIContext.Provider>
  );
}
