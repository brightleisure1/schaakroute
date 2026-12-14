import { t } from './i18n'

// Gedeeld door Partij-analyse en Mijn partijen: gebruikersnamen opschonen en ophalen met een nieuwe poging
// als de verbinding even hapert.

export type GameSite = 'lichess' | 'chesscom'
export const SITE_NAME: Record<GameSite, string> = { lichess: 'Lichess', chesscom: 'Chess.com' }

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Haalt de naam uit wat mensen echt invullen: " Naam ", "@naam" of een link naar hun profiel */
export function cleanUsername(input: string): string {
  const s = input.trim()
  const link = s.match(/chess\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:member|players?|stats|games\/archive)\/([^/?#\s]+)/i) ?? s.match(/lichess\.org\/@\/([^/?#\s]+)/i)
  return (link ? link[1] : s).replace(/^@+/, '').trim()
}

/** Opgeschoonde naam, of een duidelijke fout. Chess.com blokkeert vreemde tekens zonder antwoord; dat leek op een internetstoring. */
export function requireUsername(input: string, site: GameSite): string {
  const name = cleanUsername(input)
  if (!/^[A-Za-z0-9_-]{2,}$/.test(name)) throw new Error(t('"{name}" is geen geldige gebruikersnaam op {source}. Vul alleen je naam in, zonder spaties.', { name: input.trim(), source: SITE_NAME[site] }))
  return name
}

/**
 * fetch met nieuwe pogingen: bij een haperende verbinding, een storing bij de site (5xx) of te veel verzoeken (429).
 * Lukt het niet, dan volgt een begrijpelijke fout in plaats van "Failed to fetch" of "Load failed".
 */
export async function fetchGames(url: string, site: GameSite, init?: RequestInit, waits: number[] = [800, 2500], busyWait = 5000): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= waits.length
    let res: Response
    try {
      res = await fetch(url, init)
    } catch {
      if (last) throw new Error(t('Kon {source} niet bereiken. Controleer je internetverbinding en probeer het opnieuw.', { source: SITE_NAME[site] }))
      await sleep(waits[attempt])
      continue
    }
    if (last || (res.status !== 429 && res.status < 500)) return res
    await sleep(res.status === 429 ? busyWait : waits[attempt])
  }
}

/** Fout voor een antwoord dat niet goed is; bij 404 ook de tip dat de naam misschien bij de andere site hoort */
export function siteError(res: Response, site: GameSite, name: string): Error {
  const source = SITE_NAME[site]
  if (res.status === 404) return new Error(t('"{name}" bestaat niet op {source}. Controleer de spelling, of kies {other} als je daar speelt.', { name, source, other: SITE_NAME[site === 'lichess' ? 'chesscom' : 'lichess'] }))
  if (res.status === 429) return new Error(t('{source} vraagt even te wachten. Probeer het over een minuut opnieuw.', { source }))
  return new Error(t('{source} gaf foutcode {code}. Probeer het later opnieuw.', { source, code: res.status }))
}

/** De laatste maanden van een Chess.com-speler, nieuwste eerst. Een maand die niet lukt wordt overgeslagen, tenzij alles mislukt. */
export async function chesscomMonths<G>(username: string, months: number, onMonth: (games: G[]) => boolean | void): Promise<void> {
  const res = await fetchGames(`https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games/archives`, 'chesscom')
  if (!res.ok) throw siteError(res, 'chesscom', username)
  const { archives } = (await res.json()) as { archives?: string[] }
  let worked = false
  let failure: Error | null = null
  for (const url of (archives ?? []).slice(-months).reverse()) {
    try {
      const r = await fetchGames(url, 'chesscom')
      if (!r.ok) throw siteError(r, 'chesscom', username)
      const { games } = (await r.json()) as { games?: G[] }
      worked = true
      if (onMonth(games ?? [])) return
    } catch (e) {
      failure = e as Error
    }
    await sleep(300)
  }
  if (!worked && failure) throw failure
}

/**
 * Welke site hoort er open te staan? De laatst gekozen site, behalve als we daar geen naam van weten en van de
 * andere wel (bijvoorbeeld na de onboarding).
 */
export function preferredSite(last: GameSite | null, known: { lichess?: string; chesscom?: string }): GameSite {
  if (last && known[last]) return last
  if (known.chesscom && !known.lichess) return 'chesscom'
  if (known.lichess && !known.chesscom) return 'lichess'
  return last ?? (known.chesscom ? 'chesscom' : 'lichess')
}
