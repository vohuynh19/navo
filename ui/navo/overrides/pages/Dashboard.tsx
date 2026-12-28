import { MoveTo } from "@navo/MoveTo";
import { EVERYTHING } from "@navo/nav";
import { useNavHref } from "@navo/Rail";

export * from "@upstream/pages/Dashboard";

/** NAVO has no separate home: every way into Paperclip's dashboard lands on Everything. */
export function Dashboard() {
  return <MoveTo to={useNavHref()(EVERYTHING.to)} />;
}
