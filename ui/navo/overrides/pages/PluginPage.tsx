import { useParams } from "@/lib/router";
import { PersonalPage } from "@navo/pages/PersonalPage";
import { PluginPage as UpstreamPluginPage } from "@upstream/pages/PluginPage";

/** `/:company/:page` is Paperclip's catch-all for plugin pages; NAVO claims one name there. */
export function PluginPage() {
  const { pluginRoutePath, pluginId } = useParams<{ pluginRoutePath?: string; pluginId?: string }>();
  return !pluginId && pluginRoutePath?.toLowerCase() === "reports" ? <PersonalPage kind="reports" /> : <UpstreamPluginPage />;
}
