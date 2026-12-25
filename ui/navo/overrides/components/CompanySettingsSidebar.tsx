import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Boxes, ChevronDown, Building2, Unplug, UserRound, Users } from "lucide-react";
import { ContextualSidebarFrame } from "@/components/ContextualSidebarFrame";
import { SidebarNavItem } from "@/components/SidebarNavItem";
import { companySettingsJoinsBadgeQueryOptions } from "@/components/company-settings-sidebar-queries";
import { useCompany } from "@/context/CompanyContext";
import { useCloudInstance } from "@/hooks/useCloudInstance";
import { useHiddenSettings } from "@/hooks/useHiddenSettings";
import { useTeamsEnabled } from "@/hooks/useTeamsEnabled";
import { INSTANCE_SETTINGS_PATH_PREFIX } from "@/lib/instance-settings";
import { useLocation } from "@/lib/router";
import { usePluginSlots } from "@/plugins/slots";

const INSTANCE = INSTANCE_SETTINGS_PATH_PREFIX;

/**
 * Five plain entries. How agents behave (when to notify, how to write, which
 * tool to use) is a skill or a tool, not a switch. Paperclip's technical pages
 * stay one tap away under "Nâng cao".
 */
export function CompanySettingsSidebar() {
  const { selectedCompanyId } = useCompany();
  const { pathname } = useLocation();
  const { hidden } = useHiddenSettings();
  const { enabled: teamsEnabled } = useTeamsEnabled();
  const isCloud = Boolean(useCloudInstance());
  const { slots } = usePluginSlots({ slotTypes: ["companySettingsPage"], companyId: selectedCompanyId, enabled: !!selectedCompanyId });
  const { data: badges } = useQuery(companySettingsJoinsBadgeQueryOptions(selectedCompanyId));

  const advanced = [
    { to: "/company/settings/teams", label: "Nhóm", show: teamsEnabled },
    ...slots.filter((slot) => slot.routePath).map((slot) => ({ to: `/company/settings/${slot.routePath}`, label: slot.displayName, show: true })),
    { to: "/company/settings/connections", label: "Kết nối", show: true },
    { to: "/company/settings/secrets", label: "Khoá bí mật", show: !hidden.has("company.secrets") },
    { to: `${INSTANCE}/access`, label: "Quyền truy cập máy chủ", show: !hidden.has("instance.access") },
    { to: `${INSTANCE}/environments`, label: "Môi trường chạy", show: !hidden.has("instance.environments") },
    { to: `${INSTANCE}/adapters`, label: "Bộ não AI", show: !hidden.has("instance.adapters") },
    { to: `${INSTANCE}/plugins`, label: "Phần mở rộng", show: !hidden.has("instance.plugins") },
    { to: `${INSTANCE}/experimental`, label: "Thử nghiệm", show: !hidden.has("instance.experimental") },
    { to: "/company/export", label: "Xuất dữ liệu", show: !hidden.has("company.export") },
    { to: "/company/import", label: "Nhập dữ liệu", show: !isCloud && !hidden.has("company.import") },
  ].filter((entry) => entry.show);
  const inAdvanced = advanced.some((entry) => pathname.includes(entry.to));
  const [open, setOpen] = useState(inAdvanced);

  return (
    <ContextualSidebarFrame surface="settings" title="Cài đặt" showHeader={false}>
      <div data-slot="settings-sidebar-header" className="flex h-(--sz-60px) shrink-0 items-center md:hidden">
        <div className="w-full"><SidebarNavItem to="/dashboard" label="Quay lại" icon={ArrowLeft} /></div>
      </div>
      <h2 className="hidden px-4 pb-3 pt-5 text-base font-medium md:block">Cài đặt</h2>
      <nav aria-label="Cài đặt" data-slot="contextual-sidebar-nav" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pb-4">
        <SidebarNavItem to="/company/settings" label="Công ty" icon={Building2} end />
        {!hidden.has("instance.profile") ? <SidebarNavItem to={`${INSTANCE}/profile`} label="Của tôi" icon={UserRound} end /> : null}
        {!hidden.has("company.members") ? <SidebarNavItem to="/company/settings/members" label="Thành viên và quyền" icon={Users} badge={badges?.joinRequests ?? 0} end /> : null}
        <SidebarNavItem to="/skills" label="Kỹ năng" icon={Boxes} />
        <SidebarNavItem to="/apps" label="Công cụ" icon={Unplug} />
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open || inAdvanced}
          className="mx-2 mt-3 flex items-center justify-between rounded-lg px-2 py-1.5 text-(length:--text-compact) text-muted-foreground hover:bg-accent">
          Nâng cao<ChevronDown className={open || inAdvanced ? "size-4 rotate-180" : "size-4"} />
        </button>
        {open || inAdvanced ? advanced.map((entry) => <SidebarNavItem key={entry.to} to={entry.to} label={entry.label} />) : null}
      </nav>
    </ContextualSidebarFrame>
  );
}
