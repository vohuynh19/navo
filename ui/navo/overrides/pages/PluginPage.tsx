import { useParams } from "@/lib/router";
import { OpenEverything } from "@navo/everything/Everything";
import { PersonalPage } from "@navo/pages/PersonalPage";
import { PluginPage as UpstreamPluginPage } from "@upstream/pages/PluginPage";

/** `/:company/:page` is Paperclip's catch-all for plugin pages; NAVO claims two names there. */
export function PluginPage() {
  const { pluginRoutePath, pluginId } = useParams<{ pluginRoutePath?: string; pluginId?: string }>();
  const page = pluginId ? undefined : pluginRoutePath?.toLowerCase();
  if (page === "everything") return <OpenEverything />;
  return page === "reports" ? <PersonalPage /> : <UpstreamPluginPage />;
}
