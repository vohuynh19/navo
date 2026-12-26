import { Languages } from "lucide-react";
import { cn } from "@/lib/utils";

declare global {
  /** Set by public/navo-lang.js. The build picks each phrase with it, see plugins/translate.ts. */
  var NAVO_VI: boolean | undefined;
}

export const LOCALE = globalThis.NAVO_VI ? "vi-VN" : "en-US";

const CHOICES = [["vi", "Tiếng Việt"], ["en", "English"]] as const;

/** Each language is named in itself, so it can be found from the other one. */
export function LanguageSwitch({ className }: { className?: string }) {
  const current = globalThis.NAVO_VI ? "vi" : "en";
  const choose = (language: string) => {
    if (language === current) return;
    localStorage.setItem("navo-lang", language);
    window.location.reload();
  };
  return (
    <div role="group" aria-label="Ngôn ngữ" className={cn("navo-language", className)}>
      <Languages className="size-4 shrink-0 text-muted-foreground" />
      {CHOICES.map(([language, name]) => <button key={language} type="button" lang={language} aria-pressed={language === current} onClick={() => choose(language)}>{name}</button>)}
    </div>
  );
}
