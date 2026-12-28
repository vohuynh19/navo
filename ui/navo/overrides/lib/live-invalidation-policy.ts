import { isAttentionSurfaceLocation as upstreamSurface } from "@upstream/lib/live-invalidation-policy";

export * from "@upstream/lib/live-invalidation-policy";

/** Pages that show waiting cards get a new one at once; elsewhere Paperclip collects changes for 45 seconds. NAVO shows them in the chat too. */
export function isAttentionSurfaceLocation(...place: Parameters<typeof upstreamSurface>): boolean {
  return /^\/(?:[^/]+\/)?chats(?:\/|$)/i.test(place[0] ?? "") || upstreamSurface(...place);
}
