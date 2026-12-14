import { afterEach, describe, expect, it, vi } from 'vitest'
import { chesscomMonths, cleanUsername, fetchGames, preferredSite, requireUsername } from '../src/lib/gameFetch'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
afterEach(() => { vi.unstubAllGlobals() })

describe('gebruikersnaam', () => {
  it('haalt de naam uit een @, spaties of een profiellink', () => {
    for (const s of [' devthedep ', '@devthedep', 'https://www.chess.com/member/devthedep', 'chess.com/nl/member/devthedep?ref=1', 'https://lichess.org/@/devthedep/all']) expect(cleanUsername(s)).toBe('devthedep')
  })
  it('meldt een onmogelijke naam meteen, in plaats van een internetstoring', () => {
    expect(() => requireUsername('dev the dep', 'chesscom')).toThrow('geen geldige gebruikersnaam op Chess.com')
  })
})

describe('welke site staat open', () => {
  it('kiest na de onboarding de site waarvan we de naam weten', () => {
    expect(preferredSite(null, { chesscom: 'a' })).toBe('chesscom')
    expect(preferredSite('lichess', { chesscom: 'a' })).toBe('chesscom')
    expect(preferredSite(null, { lichess: 'a' })).toBe('lichess')
  })
  it('houdt anders je laatste keuze aan', () => {
    expect(preferredSite('lichess', { lichess: 'a', chesscom: 'b' })).toBe('lichess')
    expect(preferredSite('chesscom', { lichess: 'a', chesscom: 'b' })).toBe('chesscom')
    expect(preferredSite(null, {})).toBe('lichess')
  })
})

describe('ophalen', () => {
  it('probeert het opnieuw als de verbinding hapert', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('Load failed')).mockResolvedValueOnce(json({}))
    vi.stubGlobal('fetch', f)
    expect((await fetchGames('x', 'lichess', undefined, [1, 1])).ok).toBe(true)
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('geeft een begrijpelijke fout als het echt niet lukt', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(fetchGames('x', 'chesscom', undefined, [1, 1])).rejects.toThrow('Kon Chess.com niet bereiken')
  })
  it('wacht en probeert opnieuw bij te veel verzoeken, maar niet bij een onbekende naam', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({}, 429)).mockResolvedValueOnce(json({}))
    vi.stubGlobal('fetch', f)
    expect((await fetchGames('x', 'lichess', undefined, [1], 1)).status).toBe(200)
    const g = vi.fn().mockResolvedValue(json({}, 404))
    vi.stubGlobal('fetch', g)
    expect((await fetchGames('x', 'lichess', undefined, [1])).status).toBe(404)
    expect(g).toHaveBeenCalledTimes(1)
  })
  it('gaat door met de andere maanden als er één mislukt', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('archives') ? json({ archives: ['m/10', 'm/11'] }) : url === 'm/11' ? json({}, 403) : json({ games: [1, 2] })))
    const got: number[] = []
    await chesscomMonths<number>('devthedep', 3, g => { got.push(...g) })
    expect(got).toEqual([1, 2])
  })
  it('noemt de andere site als de naam niet bestaat', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 404)))
    await expect(chesscomMonths('bestaatniet', 3, () => {})).rejects.toThrow('kies Lichess als je daar speelt')
  })
})
