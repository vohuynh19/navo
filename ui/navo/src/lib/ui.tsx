import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Project } from "@paperclipai/shared";
import { useCompany } from "@/context/CompanyContext";
import { companyProjectsQuery } from "@/lib/company-projects-query";

/** The proposed NAVO mark: an N whose last stroke moves on. Replace this one file when the logo is final. */
export function NavoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M4 27V5h6.2l11.6 14.2V5H28v22h-6.2L10.2 12.8V27z" fill="currentColor" />
    </svg>
  );
}

/** A NAVO board is a Paperclip project. The server names the private one in English. */
export function useBoards(): Project[] {
  const { selectedCompanyId } = useCompany();
  const { data } = useQuery({ ...companyProjectsQuery(selectedCompanyId ?? ""), enabled: !!selectedCompanyId });
  return useMemo(() => (data ?? []).map((project) => (project.personalOwnerUserId ? { ...project, name: "Việc riêng của tôi" } : project)).sort((a, b) => Date.parse(String(a.createdAt)) - Date.parse(String(b.createdAt))), [data]);
}

export function useBoardRef() {
  return (project: Pick<Project, "id" | "urlKey">) => project.urlKey ?? project.id;
}

/** Paperclip opens task collections as a list. NAVO opens them as a board until the person picks a view. */
export function preferBoardView(storageKey: string | null, value: string) {
  if (!storageKey || typeof window === "undefined" || window.innerWidth < 768) return;
  try {
    if (localStorage.getItem(storageKey) === null) localStorage.setItem(storageKey, value);
  } catch {
    // Private windows can refuse storage; the list view still works.
  }
}
