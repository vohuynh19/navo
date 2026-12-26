import {
  Activity, BarChart3, Boxes, CircleCheckBig, FolderOpen, LayoutGrid, MessageCircle, Network, Package,
  Repeat, Search, Settings, Target, Unplug, Users, Wallet, type LucideIcon,
} from "lucide-react";

export interface NavEntry {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Extra path roots that light this entry up. */
  roots?: string[];
}

/** The app opens on what waits for the person. */
export const HOME = "/decisions";

/** Daily work. Everything Paperclip offers stays reachable: the rest is in MORE. */
export const MAIN: NavEntry[] = [
  { to: HOME, label: "Duyệt", icon: CircleCheckBig, roots: ["approvals", "dashboard"] },
  { to: "/issues?view=all", label: "Công việc", icon: LayoutGrid, roots: ["projects", "inbox"] },
  { to: "/routines", label: "Quy trình", icon: Repeat },
  { to: "/agents", label: "Đội ngũ", icon: Users, roots: ["org"] },
  { to: "/reports", label: "Báo cáo", icon: BarChart3 },
];

export const MORE: NavEntry[] = [
  { to: "/search", label: "Tìm kiếm", icon: Search },
  { to: "/chats", label: "Trò chuyện", icon: MessageCircle },
  { to: "/projects", label: "Tất cả bảng", icon: FolderOpen },
  { to: "/artifacts", label: "Tài liệu", icon: Package },
  { to: "/skills", label: "Kỹ năng", icon: Boxes },
  { to: "/apps", label: "Công cụ", icon: Unplug },
  { to: "/goals", label: "Mục tiêu", icon: Target },
  { to: "/org", label: "Sơ đồ tổ chức", icon: Network },
  { to: "/costs", label: "Chi phí", icon: Wallet },
  { to: "/activity", label: "Nhật ký", icon: Activity },
];

export const SETTINGS: NavEntry = { to: "/company/settings", label: "Cài đặt", icon: Settings, roots: ["company", "settings", "instance"] };

/** The phone's tab bar, left and right of the new-task button. */
export const TABS = [HOME, "/issues?view=all", "/reports"].map((to) => MAIN.find((entry) => entry.to === to)!);

/** The phone menu holds every place that has no tab. */
export const MENU: NavEntry[] = [...MAIN.filter((entry) => !TABS.includes(entry)), ...MORE, SETTINGS];

/** `/LUM/projects/x` → `projects` */
export function routeRoot(pathname: string): string {
  return pathname.split("/").filter(Boolean)[1]?.toLowerCase() ?? "";
}

export function isActive(entry: NavEntry, pathname: string): boolean {
  const root = routeRoot(pathname);
  return entry.to.split(/[/?]/)[1] === root || (entry.roots ?? []).includes(root);
}

/** The first page of a tab: `/LUM/issues`, but not `/LUM/issues/LUM-4`. */
export function isTabPage(pathname: string): boolean {
  return pathname.split("/").filter(Boolean).length === 2 && TABS.some((entry) => entry.to.split(/[/?]/)[1] === routeRoot(pathname));
}
