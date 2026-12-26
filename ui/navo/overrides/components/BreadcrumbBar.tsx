import type { ComponentProps } from "react";
import { useSidebar } from "@/context/SidebarContext";
import { BreadcrumbBar as UpstreamBreadcrumbBar } from "@upstream/components/BreadcrumbBar";
import { MobileBar } from "@navo/MobileBar";

export function BreadcrumbBar(props: ComponentProps<typeof UpstreamBreadcrumbBar>) {
  const { isMobile } = useSidebar();
  return isMobile ? <MobileBar propertiesToggle={props.showPropertiesToggle ?? props.taskDetailLayout ?? false} /> : <UpstreamBreadcrumbBar {...props} />;
}
