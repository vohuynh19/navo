import type { ReactNode } from "react";
import { useSidebar } from "@/context/SidebarContext";
import { MobileMenu } from "@navo/MobileMenu";

/** Desktop navigation is the rail in SidebarShell. On a phone Paperclip's drawer shows the NAVO menu. */
export function Sidebar(_props: { children?: ReactNode }) {
  const { isMobile } = useSidebar();
  return isMobile ? <MobileMenu /> : null;
}
