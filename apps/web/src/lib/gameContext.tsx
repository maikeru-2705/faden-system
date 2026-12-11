/** Shared access to the live game for every component under <Game>, instead of passing it down as props. */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { Game } from './useGame.ts'

interface GameContextValue {
  game: Game
  /** Shows a short message in the top bar; null clears it. */
  notify: (message: string | null) => void
}

const GameContext = createContext<GameContextValue | null>(null)

export function GameProvider({ game, notify, children }: GameContextValue & { children: ReactNode }) {
  const value = useMemo(() => ({ game, notify }), [game, notify])
  return <GameContext.Provider value={value}>{children}</GameContext.Provider>
}

function useGameContext(): GameContextValue {
  const value = useContext(GameContext)
  if (!value) throw new Error('This component needs a <GameProvider> above it.')
  return value
}

/** Sends a command to the server; resolves with the error text, or null on success. */
export const useCommand = (): Game['command'] => useGameContext().game.command
/** Combat scene and portrait images: key → version. */
export const useImages = (): Game['images'] => useGameContext().game.images
/** Shows a short message in the top bar. */
export const useNotify = (): GameContextValue['notify'] => useGameContext().notify
