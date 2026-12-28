import { createContext, type ReactNode } from "react";

/** What the assistant's chat pins above its message box. Empty in every other chat. */
export const AboveMessageBox = createContext<ReactNode>(null);

/** The task that holds the messages on screen, and how many there are. */
export const ChatOnScreen = createContext<{ id: string | null; messages: number }>({ id: null, messages: 0 });
