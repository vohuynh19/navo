import { Navigate, useLocation } from "@/lib/router";

/**
 * Sends the person on to another page, every time they arrive here.
 * A plain Navigate moves once. Signing in opens the page twice, so the second time it would stay here, blank.
 */
export function MoveTo({ to }: { to: string }) {
  return <Navigate key={useLocation().key} to={to} replace />;
}
