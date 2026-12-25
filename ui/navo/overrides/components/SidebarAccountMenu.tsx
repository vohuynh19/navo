import type { ComponentProps } from "react";
import { useSidebar } from "@/context/SidebarContext";
import { SidebarAccountMenu as UpstreamAccountMenu } from "@upstream/components/SidebarAccountMenu";

/** On desktop the account lives in the icon rail (SidebarShell); the drawer keeps the full row. */
export function SidebarAccountMenu(props: ComponentProps<typeof UpstreamAccountMenu>) {
  const { isMobile } = useSidebar();
  return isMobile ? <UpstreamAccountMenu {...props} /> : null;
}
