import { useRef } from "react";
import { ExternalLink, RefreshCw, Share2, type LucideIcon } from "lucide-react";
import { SidebarCompanyMenu } from "@/components/SidebarCompanyMenu";
import { useCompany } from "@/context/CompanyContext";
import { useSidebar } from "@/context/SidebarContext";
import { useOptionalToastActions } from "@/context/ToastContext";
import { copyTextToClipboard } from "@/lib/clipboard";
import { isChromelessDisplayMode } from "@/lib/pwa-display-mode";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";
import { PluginLauncherOutlet } from "@/plugins/launchers";
import { PluginSlotOutlet } from "@/plugins/slots";
import { LanguageSwitch } from "./lib/language";
import { useNavHref } from "./Rail";
import { useIsActive } from "./everything/assistant";
import { MENU } from "./nav";

/** The phone menu: a sheet from the bottom edge. Paperclip's drawer holds it, so its focus and closing rules still apply. */
export function MobileMenu() {
  const isActive = useIsActive();
  const { setSidebarOpen } = useSidebar();
  const { selectedCompanyId, selectedCompany } = useCompany();
  const href = useNavHref();
  const start = useRef<number | null>(null);
  const close = () => setSidebarOpen(false);
  const context = { companyId: selectedCompanyId ?? null, companyPrefix: selectedCompany?.issuePrefix ?? null };
  return (
    <aside className="navo-menu" aria-label="Menu">
      <div className="navo-menu-top"
        onTouchStart={(event) => { start.current = event.touches[0]?.clientY ?? null; }}
        onTouchEnd={(event) => { if (start.current !== null && (event.changedTouches[0]?.clientY ?? 0) - start.current > 40) close(); start.current = null; }}>
        <button type="button" className="navo-grip" onClick={close} aria-label="Đóng menu" />
        <SidebarCompanyMenu />
      </div>
      <nav className="navo-menu-grid" aria-label="Mọi trang">
        {MENU.map((entry) => {
          const Icon = entry.icon;
          const active = isActive(entry);
          return (
            <Link key={entry.to} to={href(entry.to)} onClick={close} aria-current={active ? "page" : undefined} className={cn("navo-menu-item", active && "navo-menu-active")}>
              <Icon className="size-5" strokeWidth={1.7} /><span>{entry.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-wrap items-center gap-2 px-4 empty:hidden">
        <PluginSlotOutlet slotTypes={["globalToolbarButton"]} context={context} className="flex items-center gap-1" />
        <PluginLauncherOutlet placementZones={["globalToolbarButton"]} context={context} className="flex items-center gap-1" />
      </div>
      <LanguageSwitch className="mx-4" />
      {isChromelessDisplayMode() ? <InstalledApp /> : null}
    </aside>
  );
}

/** What the browser's own buttons would do, for the app opened from the home screen. */
function InstalledApp() {
  const toasts = useOptionalToastActions();
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) return await navigator.share({ title: document.title, url });
      await copyTextToClipboard(url);
      toasts?.pushToast({ title: "Đã chép liên kết", tone: "success" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toasts?.pushToast({ title: "Chưa chia sẻ được", tone: "error" });
    }
  };
  const actions: [string, LucideIcon, () => void][] = [
    ["Tải lại", RefreshCw, () => window.location.reload()],
    ["Chia sẻ", Share2, () => void share()],
    ["Mở trình duyệt", ExternalLink, () => void window.open(window.location.href, "_blank", "noopener,noreferrer")],
  ];
  return (
    <div className="navo-menu-app">
      {actions.map(([label, Icon, run]) => <button key={label} type="button" onClick={run}><Icon className="size-4" />{label}</button>)}
    </div>
  );
}
