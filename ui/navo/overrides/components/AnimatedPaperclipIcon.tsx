import type { SVGProps } from "react";
import { useBlockingPageGate } from "@/hooks/usePageContentReady";
import { cn } from "@/lib/utils";

export function AnimatedPaperclipIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" className={cn("navo-thinking", className)} aria-hidden="true" {...props}>
      <path d="M7 26V6l18 20V6" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
    </svg>
  );
}

export function PaperclipLoading({ className }: { className?: string }) {
  useBlockingPageGate();
  return (
    <div role="status" className={cn("flex min-h-dvh w-full items-center justify-center", className)}>
      <AnimatedPaperclipIcon className="h-12 w-12 text-foreground" />
      <span className="sr-only">Đang tải</span>
    </div>
  );
}
