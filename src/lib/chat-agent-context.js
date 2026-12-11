import { createContext } from 'react'
import { DEFAULT_CHAT_SELECTION } from '@/lib/chat-agents'

/** The model and speed the next answer runs with: `{ chatModel, chatSpeed }`. */
export const ChatSelectionContext = createContext({ selection: DEFAULT_CHAT_SELECTION, setSelection: () => {} })
