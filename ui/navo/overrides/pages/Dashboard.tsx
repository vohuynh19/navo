import { PersonalPage } from "@navo/pages/PersonalPage";

export * from "@upstream/pages/Dashboard";

/** Paperclip's dashboard route is NAVO's personal home. */
export function Dashboard() {
  return <PersonalPage kind="home" />;
}
