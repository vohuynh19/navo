import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LanguageSwitch } from "@navo/lib/language";
import { CompanySettings as UpstreamCompanySettings } from "@upstream/pages/CompanySettings";

export * from "@upstream/pages/CompanySettings";

/** Name, logo, hiring and who decides come first; the technical half opens on request (rule in navo.css). */
export function CompanySettings() {
  const [advanced, setAdvanced] = useState(false);
  return (
    <div className="navo-settings space-y-6" data-advanced={advanced || undefined}>
      <LanguageSwitch className="max-w-sm" />
      <UpstreamCompanySettings />
      <Button variant="ghost" size="sm" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
        Nâng cao<ChevronDown className={advanced ? "size-4 rotate-180" : "size-4"} />
      </Button>
    </div>
  );
}
