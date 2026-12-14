import { db, type SchaakDB } from './db'
import { epdOf } from './chess'
import { newSrsState } from './srs'
import type { Side } from './types'

// Foutenrapport: een vooraf met Stockfish gemaakte analyse van al je partijen op Chess.com of Lichess,
// als statisch bestand in public/data/rapport/<gebruikersnaam>.json. De stellingen gaan naar Herhalen.

export type ReportCategory = 'hang' | 'positional' | 'free' | 'tactic' | 'allowMate' | 'missMate'

export interface ReportPosition {
  cat: ReportCategory
  /** Stelling vóór jouw fout */
  fen: string
  /** Alle zetten van de partij tot deze stelling (uci), voor het voorspelen in Herhalen */
  lineUci: string[]
  bestUci: string
  bestSan: string
  /** Wat je in de partij speelde (SAN) */
  played: string
  cls: 'mistake' | 'miss' | 'blunder'
  opponent: string
  playedAt: number
  url: string
  tc: string
  color: Side
}

export interface GameReport {
  username: string
  source: 'chesscom' | 'lichess'
  generatedAt: string
  engine: string
  games: number
  since: string
  win: number
  draw: number
  loss: number
  blundersPerGame: number
  /** Partijen waarin je minstens 85% winkans had en toch niet won */
  thrown: number
  thrownOnTime: number
  stalemates: number
  lossOnTime: number
  lossOnTimeBetter: number
  oppBlunders: number
  oppBlundersMissed: number
  categories: { key: ReportCategory; n: number }[]
  phases: { key: 'opening' | 'middlegame' | 'endgame'; perHundred: number }[]
  openings: { name: string; color: Side; n: number; w: number; d: number; l: number }[]
  best: { url: string; playedAt: string; opponent: string; color: Side; tc: string; acc: number }[]
  positions: ReportPosition[]
}

/** Het rapport voor deze gebruiker, of null als er (nog) geen is */
export async function loadReport(username: string): Promise<GameReport | null> {
  const name = username.trim().toLowerCase()
  if (!/^[a-z0-9_-]{2,40}$/.test(name)) return null
  const res = await fetch(`${import.meta.env.BASE_URL}data/rapport/${name}.json`)
  if (!res.ok) return null
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes('json')) return null
  return (await res.json()) as GameReport
}

export const cardIdOf = (p: ReportPosition) => `${epdOf(p.fen)}|${p.bestUci}`

/** Zet de stellingen in Herhalen (meteen te oefenen). Bestaande kaarten worden alleen naar voren gehaald. */
export async function addReportCards(positions: ReportPosition[], database: SchaakDB = db): Promise<number> {
  const now = Date.now()
  let added = 0
  for (const p of positions) {
    const id = cardIdOf(p)
    const existing = await database.cards.get(id)
    if (existing) {
      if (existing.dueAt > now || existing.suspended) await database.cards.update(id, { dueAt: now, suspended: false })
      continue
    }
    await database.cards.put({
      ...newSrsState(now), dueAt: now,
      id, epd: epdOf(p.fen), uci: p.bestUci, san: p.bestSan, side: p.color, familyIds: [], variationIds: [], lineUci: p.lineUci, createdAt: now,
      source: { kind: 'game', gameId: p.url, opponent: p.opponent, playedAt: p.playedAt, played: p.played, cls: p.cls },
    })
    added++
  }
  return added
}
