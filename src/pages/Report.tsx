import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { Repeat } from 'lucide-react'
import { db, saveSettings } from '../lib/db'
import { useAsync } from '../lib/hooks'
import { addReportCards, cardIdOf, loadReport, type GameReport, type ReportCategory } from '../lib/report'
import { Empty, PageHeader, Spinner, nf, pct, sideLabel, useSettings } from '../components/ui'
import { t, tr } from '../lib/i18n'

// Foutenrapport: patronen uit al je partijen en de stellingen waarin het misging, om in Herhalen te oefenen.

const CAT_LABEL: Record<ReportCategory, () => { title: string; desc: string }> = {
  hang: () => ({ title: t('Stuk laten hangen'), desc: t('Na jouw zet kan de tegenstander gewoon een stuk pakken') }),
  positional: () => ({ title: t('Zwakke zet'), desc: t('Geen directe tactiek, wel een duidelijk slechtere zet') }),
  free: () => ({ title: t('Vrij stuk laten staan'), desc: t('Er stond een stuk gratis en je sloeg het niet') }),
  tactic: () => ({ title: t('Tactiek gemist'), desc: t('Een winnend schaak of een combinatie gemist') }),
  allowMate: () => ({ title: t('Mat toegelaten'), desc: t('Na jouw zet kon de tegenstander mat zetten') }),
  missMate: () => ({ title: t('Mat gemist'), desc: t('Je had zelf mat kunnen zetten') }),
}
const PHASE_LABEL = { opening: () => t('Opening (zet 1–10)'), middlegame: () => t('Middenspel'), endgame: () => t('Eindspel') }

export function Report() {
  const settings = useSettings()
  const [typed, setTyped] = useState<string | null>(null)
  const [asked, setAsked] = useState<string | null>(null)
  const name = (asked ?? settings?.chesscomUser ?? settings?.lichessUser ?? '').trim()
  const report = useAsync(() => (name ? loadReport(name) : Promise.resolve(null)), [name])

  function submit(e: FormEvent) {
    e.preventDefault()
    const n = (typed ?? '').trim()
    if (!n) return
    setAsked(n)
    void saveSettings({ chesscomUser: n })
  }

  if (!settings || report.loading) return <Spinner />
  return (
    <div className="space-y-5">
      <PageHeader title={t('Foutenrapport')} subtitle={report.data ? t('{n} partijen van {name}, zet voor zet nagekeken door {engine}.', { n: nf(report.data.games), name: report.data.username, engine: report.data.engine }) : t('Je terugkerende fouten uit al je partijen, om gericht op te trainen.')} />
      {report.data ? <ReportBody r={report.data} /> : (
        <Empty title={name ? t('Nog geen rapport voor {name}', { name }) : t('Welke gebruikersnaam?')}>
          <p>{t('Een rapport wordt vooraf gemaakt met een volledige analyse van al je partijen. Partijen los laten nakijken kan altijd bij Partij-analyse.')}</p>
          <form onSubmit={submit} className="mt-4 flex gap-2">
            <input className="input flex-1" value={typed ?? name} onChange={e => setTyped(e.target.value)} placeholder={t('Gebruikersnaam op {source}', { source: 'Chess.com' })} aria-label={t('Gebruikersnaam op {source}', { source: 'Chess.com' })} autoCapitalize="none" spellCheck={false} />
            <button className="btn btn-primary">{t('Openen')}</button>
          </form>
        </Empty>
      )}
    </div>
  )
}

function ReportBody({ r }: { r: GameReport }) {
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const ids = useMemo(() => r.positions.map(cardIdOf), [r])
  const inReview = useLiveQuery(async () => (await db.cards.bulkGet(ids)).filter(Boolean).length, [ids], 0)
  const maxCat = Math.max(...r.categories.map(c => c.n))
  const maxPhase = Math.max(...r.phases.map(p => p.perHundred))
  const posPerCat = useMemo(() => {
    const m = new Map<ReportCategory, number>()
    for (const p of r.positions) m.set(p.cat, (m.get(p.cat) ?? 0) + 1)
    return m
  }, [r])

  async function train() {
    setBusy(true)
    try { await addReportCards(r.positions) } finally { setBusy(false) }
    nav('/mastery?family=__games')
  }

  return (
    <>
      <section className="card p-5">
        <h2 className="text-xl font-extrabold leading-tight tracking-[-0.02em]">{t('Je gooit gewonnen partijen weg op de klok en met hangende stukken')}</h2>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat value={`${r.win}/${r.draw}/${r.loss}`} label={t('winst / remise / verlies')} />
          <Stat value={String(r.blundersPerGame).replace('.', ',')} label={t('blunders per partij')} />
          <Stat value={nf(r.thrown)} label={t('keer gewonnen stelling niet gewonnen')} />
          <Stat value={nf(r.thrownOnTime)} label={t('daarvan verloren op tijd')} tone="danger" />
        </div>
      </section>

      <section className="card border-brand! p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-xl">
            <h2 className="text-lg font-bold">{t('{n} stellingen uit je eigen partijen', { n: r.positions.length })}</h2>
            <p className="mt-1 text-sm text-muted">{t('In Herhalen zie je eerst je eigen zet terug, daarna zoek je de betere. Wat je fout doet komt vaker terug, wat je goed doet steeds later.')}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[...posPerCat].map(([k, n]) => <span key={k} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold">{CAT_LABEL[k]().title} · {n}</span>)}
            </div>
          </div>
          <div className="flex w-full flex-col gap-1.5 sm:w-auto">
            <button className={`btn btn-primary min-h-12 ${busy ? 'btn-busy' : ''}`} onClick={train} disabled={busy}><Repeat size={20} strokeWidth={2.25} aria-hidden />{inReview ? t('Verder trainen in Herhalen') : t('Zet in Herhalen en train')}</button>
            {inReview > 0 && <p className="text-center text-xs text-muted">{t('{n} van {total} staan al in Herhalen', { n: inReview, total: r.positions.length })}</p>}
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-bold">{t('Wat er misgaat')}</h2>
          <p className="text-sm text-muted">{t('Zetten waarmee je minstens 20% winkans weggaf, per soort.')}</p>
          <ul className="mt-3 space-y-3">
            {r.categories.map(c => (
              <li key={c.key}>
                <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{CAT_LABEL[c.key]().title}</span><span className="tabular-nums">{nf(c.n)}</span></div>
                <Bar value={c.n / maxCat} danger={c.key === 'hang' || c.key === 'allowMate'} />
                <p className="mt-0.5 text-xs text-muted">{CAT_LABEL[c.key]().desc}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="card p-5">
          <h2 className="font-bold">{t('Waar het misgaat')}</h2>
          <p className="text-sm text-muted">{t('Blunders per 100 eigen zetten.')}</p>
          <ul className="mt-3 space-y-3">
            {r.phases.map(p => (
              <li key={p.key}>
                <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{PHASE_LABEL[p.key]()}</span><span className="tabular-nums">{String(p.perHundred).replace('.', ',')}</span></div>
                <Bar value={p.perHundred / maxPhase} danger={p.perHundred === maxPhase} />
              </li>
            ))}
          </ul>
          <p className="mt-5 text-sm">{t('Je tegenstanders blunderden {n} keer. In {m} gevallen pakte je het niet en gaf je het meteen terug.', { n: nf(r.oppBlunders), m: nf(r.oppBlundersMissed) })}</p>
          <p className="mt-2 text-sm">{t('{n} van je {total} verliespartijen gingen op tijd verloren, {m} daarvan terwijl je beter stond. Vanuit een gewonnen stelling gaf je {s} keer pat.', { n: nf(r.lossOnTime), total: nf(r.loss), m: nf(r.lossOnTimeBetter), s: r.stalemates })}</p>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-bold">{t('Openingen')}</h2>
          <p className="text-sm text-muted">{t('Met minstens 6 partijen. Rood: score onder 35%.')}</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead className="text-xs text-muted"><tr><th className="py-1 text-left">{t('Opening')}</th><th className="pl-3 text-left">{t('Kleur')}</th><th className="pl-3 text-right">{t('W-R-V')}</th><th className="pl-3 text-right">{t('Score')}</th></tr></thead>
              <tbody>{r.openings.map(o => {
                const sc = (o.w + o.d / 2) / o.n
                return (
                  <tr key={o.name + o.color} className={`border-t border-line ${sc < 0.35 ? 'text-danger-ink' : ''}`}>
                    <td className="py-1.5 pr-2">{o.name}</td><td className="pl-3">{sideLabel(o.color)}</td><td className="whitespace-nowrap pl-3 text-right">{o.w}-{o.d}-{o.l}</td><td className="pl-3 text-right font-semibold">{pct(sc)}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        </section>
        <section className="card p-5">
          <h2 className="font-bold">{t('Je beste partijen')}</h2>
          <p className="text-sm text-muted">{t('Gewonnen partijen met de hoogste nauwkeurigheid.')}</p>
          <ul className="mt-2 divide-y divide-line">
            {r.best.map(b => (
              <li key={b.url} className="flex items-center justify-between gap-3 py-2 text-sm">
                <a href={b.url} target="_blank" rel="noreferrer" className="min-w-0 underline">{t('Tegen {name}', { name: b.opponent })}<span className="ml-1.5 text-xs text-muted no-underline">{b.playedAt.slice(8)}-{b.playedAt.slice(5, 7)} · {b.tc} · {sideLabel(b.color)}</span></a>
                <span className="shrink-0 font-bold tabular-nums">{pct(b.acc / 100, 1)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card p-5">
        <h2 className="font-bold">{t('Trainingsplan')}</h2>
        {tr(
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
            <li><b>Blundercheck voor elke zet.</b> Wat dreigt hij na zijn laatste zet, en welk stuk staat na mijn zet onverdedigd?</li>
            <li><b>Eerst kijken wat je kunt slaan.</b> Begin elke zet met schaakjes, slagzetten en dreigingen, in die volgorde.</li>
            <li><b>Speel rapid met increment (10+5).</b> Zo leer je een gewonnen stelling uitspelen zonder klokpaniek.</li>
            <li><b>Elke dag Herhalen.</b> Je eigen fouten terugzien werkt beter dan willekeurige puzzels. Daarnaast <Link className="underline" to="/crushing">Afstraffen</Link> voor fouten van de tegenstander.</li>
            <li><b>Eén vast antwoord met zwart tegen 1.e4.</b> Leer het in je <Link className="underline" to="/repertoire">repertoire</Link>, met de typische valkuilen op f7.</li>
            <li><b>Bij een gewonnen stelling: ruilen, niet jagen.</b> En check op pat zodra de tegenstander alleen een koning heeft.</li>
          </ol>,
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
            <li><b>Blunder check before every move.</b> What does their last move threaten, and which piece is undefended after my move?</li>
            <li><b>Look at what you can take first.</b> Start every move with checks, captures and threats, in that order.</li>
            <li><b>Play rapid with increment (10+5).</b> That teaches you to convert a won position without time panic.</li>
            <li><b>Review every day.</b> Seeing your own mistakes again works better than random puzzles. Add <Link className="underline" to="/crushing">Punish</Link> for your opponent's mistakes.</li>
            <li><b>One fixed answer to 1.e4 as Black.</b> Learn it in your <Link className="underline" to="/repertoire">repertoire</Link>, including the typical traps on f7.</li>
            <li><b>When winning: trade, don't chase.</b> And check for stalemate once your opponent only has a king.</li>
          </ol>,
        )}
        <p className="mt-4 text-xs text-muted">{t('Rapport van {date}. Analyse met {engine}; fouten gemeten als verlies in winkans (vanaf 20% een fout, vanaf 30% een blunder).', { date: r.generatedAt, engine: r.engine })}</p>
      </section>
    </>
  )
}

function Stat({ value, label, tone }: { value: string; label: string; tone?: 'danger' }) {
  return (
    <div className={`rounded-xl p-3 ${tone === 'danger' ? 'bg-danger-soft text-danger-ink' : 'bg-surface-2'}`}>
      <div className="text-2xl font-extrabold tabular-nums leading-none">{value}</div>
      <div className="mt-1 text-xs leading-snug">{label}</div>
    </div>
  )
}

function Bar({ value, danger }: { value: number; danger?: boolean }) {
  return (
    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-track" aria-hidden>
      <div className={`h-full rounded-full ${danger ? 'bg-danger' : 'bg-brand'}`} style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  )
}
