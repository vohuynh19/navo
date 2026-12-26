import { Navigate } from "@/lib/router";
import { HOME } from "@navo/nav";

export * from "@upstream/pages/Dashboard";

/** NAVO has no separate home: every way into Paperclip's dashboard lands on Approve. */
export function Dashboard() {
  return <Navigate to={HOME} replace />;
}
