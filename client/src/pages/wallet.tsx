import { useRef, useState, type ReactNode } from 'react'
import { errorText, useMe, useRates, useTrips, useWallet, walletCall, type Category, type TripRow, type WalletOp, type WalletState } from '../api.ts'
import { currencyOf } from '../currency.ts'
import { addDays, cash, currencyName, fmtDay, fmtTime, iso, monthName, t, todayIso, type Key } from '../i18n.ts'
import { CURRENCIES, usePrefs } from '../prefs.ts'
import { navigate } from '../router.ts'
import { Icon, type IconName } from '../ui/icons.tsx'
import { ActionButton, Cell, Chips, Empty, Field, Load, Sheet, toast, toastError, useSheetClose } from '../ui/kit.tsx'
import { Turntable } from '../ui/spin.tsx'

type Wallet = NonNullable<WalletState['wallet']>
type Rates = Record<string, number>
const CATEGORY: Record<Category, [IconName, Key]> = { food: ['food', 'cFood'], stay: ['bed', 'cStay'], transport: ['car', 'cTransport'], shopping: ['cart', 'cShopping'], other: ['ticket', 'cOther'] }
const cents = (n: number) => Math.round(n * 100)
const convert = (n: number, from: string, to: string, r: Rates) => (n / r[from]) * r[to]
/** Число из поля ввода: запятая и точка равноправны, не больше двух знаков после них. */
const parse = (s: string) => { const n = Number(s.replace(',', '.')); return Number.isFinite(n) ? cents(n) / 100 : 0 }
const clean = (s: string) => /^\d*(?:[.,]\d{0,2})?/.exec(s.replace(/\s/g, ''))![0].slice(0, 11)
/** Повтор того же запроса после обрыва связи идёт с тем же ключом, поэтому деньги не спишутся дважды. */
function useOnce() {
  const last = useRef({ of: '', key: '' })
  return (body: object) => {
    const of = JSON.stringify(body)
    if (last.current.of !== of) last.current = { of, key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}` }
    return { ...body, key: last.current.key }
  }
}

function BankCard({ wallet, name }: { wallet: Wallet | null; name: string }) {
  const total = wallet ? cash(wallet.total, wallet.main) : ''
  return (
    <Turntable from={-26} className={`bank ${wallet?.frozen ? 'cold' : ''}`} label={wallet ? t('cardOf', { s: total }) : t('turnCard')}
      front={<>
        <img className="globe" src={`${import.meta.env.BASE_URL}icon-512.png`} alt="" draggable={false} />
        <span className="bank-top"><b>Tripuxa</b></span>
        {wallet?.frozen && <Icon name="snow" size={44} className="ice" />}
        <span className="bank-low"><span className="num">{t('testCard')}{wallet && ` •• ${wallet.tail}`}{wallet && <strong style={{ fontSize: total.length > 13 ? 24 : 32 }}>{total}</strong>}</span></span>
      </>}
      back={<>
        <i />
        <span className="bank-rear">
          {wallet ? <><span>{t('cardBack')}</span><strong className="num">{cash(wallet.spentToday, wallet.main)}</strong>{wallet.dayLimit !== null && <span>{t('leftToday', { s: cash(Math.max(0, cents(wallet.dayLimit - wallet.spentToday) / 100), wallet.main) })}</span>}</> : <strong>{t('walletIntro')}</strong>}
        </span>
        <span className="bank-low"><span>{name}</span><span>{t('testCard')}</span></span>
      </>} />
  )
}

export function WalletPage() {
  const q = useWallet()
  return (
    <main className="page narrow">
      <h1 style={{ minHeight: 44 }}>{t('wallet')}</h1>
      <Load q={q} bones={<div className="stack" aria-busy><div className="sk" style={{ height: 230, borderRadius: 20 }} /><div className="sk" style={{ height: 76 }} /><div className="sk" style={{ height: 160 }} /></div>}>
        {(s) => (s.wallet ? <Opened state={s} wallet={s.wallet} /> : <Closed state={s} />)}
      </Load>
    </main>
  )
}

function Closed({ state }: { state: WalletState }) {
  const me = useMe(), prefs = usePrefs(), [currency, setCurrency] = useState(prefs.currency), soon = state.mode === 'soon'
  return (
    <div className="stack" style={{ gap: 20 }}>
      <BankCard wallet={null} name={me?.name ?? ''} />
      <div style={{ textAlign: 'center' }}><h2>{t('walletIntro')}</h2><p className="sub" style={{ maxWidth: '40ch', margin: '8px auto 0', fontSize: 16 }}>{t(soon ? 'soonLine' : 'walletIntroLine')}</p></div>
      {!me?.email ? <><button className="btn wide" onClick={() => navigate('/auth?mode=register')}>{t('signUp')}</button><button className="btn soft wide" onClick={() => navigate('/auth')}>{t('signIn')}</button><p className="small" style={{ textAlign: 'center' }}>{t('needAccount')}</p></>
        : soon ? (state.waiting ? <p className="notice" role="status"><Icon name="check" size={20} />{t('onList')}</p> : <ActionButton className="btn wide" run={() => walletCall('POST', '/wait')}>{t('joinList')}</ActionButton>)
          : <><div className="group"><CurrencyField label={t('cardCurrency')} value={currency} list={CURRENCIES} onChange={setCurrency} /></div><ActionButton className="btn wide" run={() => walletCall('POST', '', { currency })}>{t('openCard')}</ActionButton><p className="small" style={{ textAlign: 'center' }}>{t('testMoney')}</p></>}
    </div>
  )
}

type Open = 'topup' | 'pay' | 'swap' | 'month' | 'offers' | 'convert' | 'limit' | 'ops'
function Opened({ state, wallet: w }: { state: WalletState; wallet: Wallet }) {
  const me = useMe(), [sheet, setSheet] = useState<Open | null>(null), [op, setOp] = useState<WalletOp | null>(null), [busy, setBusy] = useState(false)
  const close = () => setSheet(null)
  const freeze = async () => {
    setBusy(true)
    try { const next = await walletCall('PATCH', '', { frozen: !w.frozen }); toast(t(next.wallet!.frozen ? 'frozenNow' : 'activeNow')) } catch (e) { toastError(e) }
    setBusy(false)
  }
  const pay = () => (w.frozen ? toast(t('cardFrozen'), { label: t('unfreeze'), run: () => void freeze() }) : setSheet('pay'))
  const best = Math.max(0, ...state.offers.map((o) => o.percent))
  return (
    <div className="stack" style={{ gap: 22 }}>
      <p className="small" style={{ marginBottom: -8 }}>{t('testMoney')}</p>
      <BankCard wallet={w} name={me?.name ?? ''} />
      <div className="money-acts">
        <Act icon="add" label={t('topUp')} onClick={() => setSheet('topup')} />
        <Act icon="card" label={t('pay')} onClick={pay} />
        <Act icon="swap" label={t('swapMoney')} onClick={() => setSheet('swap')} />
        <Act icon="snow" label={t(w.frozen ? 'unfreeze' : 'freeze')} on={w.frozen} disabled={busy} onClick={() => void freeze()} />
      </div>
      {w.pockets.length > 1 && <section><h2 className="cap">{t('accounts')}</h2><div className="group">{w.pockets.map((p) => <Cell key={p.currency} label={currencyName(p.currency)} value={<span className="num strong">{cash(p.balance, p.currency)}</span>} />)}</div></section>}
      <div className="group">
        <Cell icon="list" label={t('spentIn', { m: monthName() })} value={<span className="num">{cash(w.month.spent, w.main)}</span>} onClick={() => setSheet('month')} />
        <Cell icon="settings" label={t('dayLimit')} value={w.dayLimit === null ? t('noLimit') : cash(w.dayLimit, w.main)} onClick={() => setSheet('limit')} />
        {best > 0 && <Cell icon="discount" label={t('discounts')} value={t('percentTo', { n: best })} onClick={() => setSheet('offers')} />}
        <Cell icon="money" label={t('converter')} onClick={() => setSheet('convert')} />
      </div>
      <section>
        <div className="row"><h2 className="cap grow">{t('operations')}</h2>{state.ops.length > 6 && <button className="link" onClick={() => setSheet('ops')}>{t('all')}</button>}</div>
        {state.ops.length ? <Ops list={state.ops.slice(0, 6)} onOpen={setOp} /> : <Empty icon="card" title={t('noOps')} line={t('noOpsLine')} />}
      </section>
      {sheet === 'topup' && <TopUp w={w} onClose={close} />}
      {sheet === 'pay' && <Pay w={w} offers={state.offers} onClose={close} />}
      {sheet === 'swap' && <Swap w={w} onClose={close} />}
      {sheet === 'convert' && <Convert main={w.main} onClose={close} />}
      {sheet === 'limit' && <Limit w={w} onClose={close} />}
      {sheet === 'month' && <Sheet title={t('spentIn', { m: monthName() })} onClose={close}><Month w={w} /></Sheet>}
      {sheet === 'offers' && <Sheet title={t('discounts')} onClose={close}><div className="stack"><div className="group">{state.offers.map((o) => <Cell key={o.category} icon={CATEGORY[o.category][0]} label={t(CATEGORY[o.category][1])} value={<span className="strong">{o.percent}%</span>} />)}</div><p className="small">{t('discountsLine')}</p></div></Sheet>}
      {sheet === 'ops' && <AllOps list={state.ops} onClose={close} onOpen={(o) => { setSheet(null); setOp(o) }} />}
      {op && <OpSheet op={op} onClose={() => setOp(null)} />}
    </div>
  )
}
const Act = ({ icon, label, on, disabled, onClick }: { icon: IconName; label: string; on?: boolean; disabled?: boolean; onClick: () => void }) => <button aria-pressed={on} disabled={disabled} onClick={onClick}><span><Icon name={icon} /></span>{label}</button>

// ── Операции ─────────────────────────────────────────────────────────────────
const dayOf = (o: WalletOp) => iso(new Date(o.at))
const dayLabel = (d: string) => (d === todayIso() ? t('today') : d === addDays(todayIso(), -1) ? t('yesterday') : fmtDay(d, { day: 'numeric', month: 'long' }))
const opIcon = (o: WalletOp): IconName => (o.kind === 'pay' ? CATEGORY[o.category!][0] : o.kind === 'swap' ? 'swap' : 'add')
const opTitle = (o: WalletOp) => (o.kind === 'pay' ? o.title : t(o.kind === 'swap' ? 'opSwap' : 'opTopup'))
function Ops({ list, onOpen }: { list: WalletOp[]; onOpen: (o: WalletOp) => void }) {
  const days = [...new Set(list.map(dayOf))]
  return <div className="stack">{days.map((d) => (
    <div key={d}><p className="small" style={{ margin: '0 0 6px 16px' }}>{dayLabel(d)}</p><div className="group">{list.filter((o) => dayOf(o) === d).map((o) => (
      <button key={o.id} className="cell op" onClick={() => onOpen(o)}>
        <Icon name={opIcon(o)} /><span className="grow"><span className="clip" style={{ display: 'block' }}>{opTitle(o)}</span>{(o.trip || o.discount > 0) && <span className="small clip" style={{ display: 'block' }}>{[o.trip?.title, o.discount > 0 && `${t('discount')} ${cash(o.discount, o.currency)}`].filter(Boolean).join(', ')}</span>}</span>
        <span className="sum"><b className={`num ${o.amount > 0 ? 'gain' : ''}`}>{cash(o.amount, o.currency, true)}</b>{o.local && <span className="small num">{cash(o.local.amount, o.local.currency)}</span>}</span>
      </button>))}</div></div>))}</div>
}
function AllOps({ list, onOpen, onClose }: { list: WalletOp[]; onOpen: (o: WalletOp) => void; onClose: () => void }) {
  const [kind, setKind] = useState<'all' | WalletOp['kind']>('all'), shown = kind === 'all' ? list : list.filter((o) => o.kind === kind)
  return <Sheet full title={t('operations')} onClose={onClose}><div className="stack"><Chips wrap value={kind} onChange={setKind} options={[{ id: 'all', label: t('all') }, { id: 'pay', label: t('fPay') }, { id: 'topup', label: t('fTopup') }, { id: 'swap', label: t('fSwap') }]} />{shown.length ? <Ops list={shown} onOpen={onOpen} /> : <Empty icon="card" title={t('noOps')} />}</div></Sheet>
}
const perUnit = (a: number, from: string, b: number, to: string) => { const r = b / a, flip = r < 0.1; const v = flip ? 1 / r : r; return `1 ${flip ? to : from} = ${v.toLocaleString(undefined, { maximumFractionDigits: v < 10 ? 4 : 2 })} ${flip ? from : to}` }
function OpSheet({ op: o, onClose }: { op: WalletOp; onClose: () => void }) {
  return (
    <Sheet title={opTitle(o)} onClose={onClose}>
      <p className={`big num ${o.amount > 0 ? 'gain' : ''}`}>{cash(o.amount, o.currency, true)}</p>
      <div className="group">
        <Cell label={t('when')} value={`${dayLabel(dayOf(o))}, ${fmtTime(o.at)}`} />
        {o.category && <Cell label={t('category')} value={t(CATEGORY[o.category][1])} />}
        {o.local && <Cell label={t(o.kind === 'pay' ? 'inShop' : o.amount > 0 ? 'youGive' : 'youGet')} value={cash(o.local.amount, o.local.currency)} />}
        {o.local && <Cell label={t('rate')} value={perUnit(o.local.amount, o.local.currency, Math.abs(o.amount) + o.discount, o.currency)} />}
        {o.discount > 0 && <Cell label={t('discount')} value={cash(o.discount, o.currency)} />}
        {o.trip && <Cell label={t('forTrip')} value={o.trip.title} onClick={() => { onClose(); navigate(`/trips/${o.trip!.id}`) }} />}
      </div>
    </Sheet>
  )
}
function Month({ w }: { w: Wallet }) {
  return w.month.by.length ? <><p className="big num">{cash(w.month.spent, w.main)}</p><div className="group">{w.month.by.map((x) => <Cell key={x.category} icon={CATEGORY[x.category][0]} label={t(CATEGORY[x.category][1])} value={<span className="num">{cash(x.amount, w.main)}</span>} />)}{w.month.saved > 0 && <Cell icon="discount" label={t('discount')} value={<span className="num gain">{cash(w.month.saved, w.main)}</span>} />}</div></> : <Empty icon="card" title={t('noOps')} />
}

// ── Действия ─────────────────────────────────────────────────────────────────
function CurrencyField({ label, value, list, onChange }: { label: string; value: string; list: string[]; onChange: (c: string) => void }) {
  return <Field label={label}><select value={value} onChange={(e) => onChange(e.target.value)}>{list.map((c) => <option key={c} value={c}>{`${c}, ${currencyName(c)}`}</option>)}</select></Field>
}
/** Крупная сумма с выбором валюты. */
function Amount({ id, value, onChange, currency, list, onCurrency, children }: { id: string; value: string; onChange: (s: string) => void; currency: string; list?: string[]; onCurrency?: (c: string) => void; children?: ReactNode }) {
  return (
    <div className="amount">
      <div><input id={id} aria-label={t('amount')} inputMode="decimal" autoComplete="off" placeholder="0" value={value} style={{ width: `${Math.max(1, value.length) + 0.6}ch` }} onChange={(e) => onChange(clean(e.target.value))} />
        {list && onCurrency ? <label><span>{currency}</span><Icon name="down" size={18} /><select aria-label={t('currency')} value={currency} onChange={(e) => onCurrency(e.target.value)}>{list.map((c) => <option key={c} value={c}>{`${c}, ${currencyName(c)}`}</option>)}</select></label> : <span>{currency}</span>}</div>
      {children && <p className="sub num" role="status">{children}</p>}
    </div>
  )
}
/** Кнопка внутри шторки: выполняет запрос, закрывает шторку и сообщает результат. Ошибка остаётся на экране. */
function Do({ run, done, disabled, children }: { run: () => Promise<unknown>; done: string; disabled: boolean; children: ReactNode }) {
  const close = useSheetClose(), [error, setError] = useState('')
  return <>{error && <p role="alert" style={{ color: 'var(--bad)', marginBottom: 10, fontSize: 15 }}>{error}</p>}<ActionButton className="btn wide" disabled={disabled} run={async () => { setError(''); try { await run(); close(); toast(done) } catch (e) { setError(errorText(e)) } }}>{children}</ActionButton></>
}
const allCodes = (r: Rates | undefined, first: string[]) => [...new Set([...first, ...CURRENCIES, ...Object.keys(r ?? {}).sort()])].filter((c) => !r || r[c])

function TopUp({ w, onClose }: { w: Wallet; onClose: () => void }) {
  const r = useRates(), once = useOnce(), [text, setText] = useState(''), n = parse(text), unit = r?.[w.main]
  const quick = unit ? [10, 50, 100].map((usd) => { const v = usd * unit, p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 5, 10].map((k) => k * p).reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) }) : []
  return (
    <Sheet title={t('topUp')} onClose={onClose} foot={<Do disabled={!(n > 0)} run={() => walletCall('POST', '/topup', once({ amount: n }))} done={t('toppedUp', { s: cash(n, w.main) })}>{n > 0 ? `${t('topUp')} ${cash(n, w.main)}` : t('topUp')}</Do>}>
      <Amount id="topup" value={text} onChange={setText} currency={w.main} />
      <div className="quick">{quick.map((v) => <button key={v} className="chip" onClick={() => setText(String(v))}>{cash(v, w.main)}</button>)}</div>
      <p className="small" style={{ textAlign: 'center', marginTop: 18 }}>{t('testMoney')}</p>
    </Sheet>
  )
}

const current = (list: TripRow[]) => { const d = todayIso(); return list.find((x) => x.start_date && x.end_date && x.start_date <= d && d <= x.end_date) }
function Pay({ w, offers, onClose }: { w: Wallet; offers: WalletState['offers']; onClose: () => void }) {
  const r = useRates(), once = useOnce(), trips = useTrips().data?.trips ?? [], now = current(trips)
  const [text, setText] = useState(''), [picked, setPicked] = useState(''), [title, setTitle] = useState(''), [category, setCategory] = useState<Category>('food'), [trip, setTrip] = useState<string | null>(null)
  const tripId = trip ?? now?.id ?? '', place = currencyOf(trips.find((x) => x.id === tripId)?.place.cc)
  const currency = picked || (place && r?.[place] ? place : w.main), n = parse(text), percent = offers.find((o) => o.category === category)?.percent ?? 0
  // Тот же расчёт, что на сервере: сначала счёт в валюте покупки, если денег хватает, иначе основной по курсу
  const price = (to: string) => { const full = Math.max(1, Math.round(to === currency ? cents(n) : convert(cents(n), currency, to, r!))), off = Math.floor((full * percent) / 100); return { currency: to, off: off / 100, sum: (full - off) / 100 } }
  const pocket = w.pockets.find((p) => p.currency === currency), known = currency === w.main || !!r?.[currency]
  const direct = pocket && n > 0 ? price(currency) : null, cost = !n || !known ? null : direct && direct.sum <= pocket!.balance ? direct : price(w.main)
  const left = cost ? w.pockets.find((p) => p.currency === cost.currency)!.balance : 0, short = !!cost && cost.sum > left
  return (
    <Sheet full title={t('testBuy')} onClose={onClose}
      foot={<Do disabled={!cost || short || !title.trim()} done={cost ? t('paid', { s: cash(cost.sum, cost.currency) }) : ''} run={() => walletCall('POST', '/pay', once({ amount: n, currency, title: title.trim(), category, ...(tripId ? { tripId } : {}) }))}>{cost ? `${t('pay')} ${cash(cost.sum, cost.currency)}` : t('pay')}</Do>}>
      <div className="stack">
        <Amount id="pay" value={text} onChange={setText} currency={currency} list={allCodes(r, [w.main, ...(place ? [place] : [])])} onCurrency={setPicked}>
          {!known ? t('noRates') : !cost ? t('available', { s: cash(w.total, w.main) }) : short ? <span style={{ color: 'var(--bad)' }}>{t('lowBalance')} {t('available', { s: cash(left, cost.currency) })}</span> : `${t('willTake')} ${cash(cost.sum, cost.currency)}${cost.off > 0 ? `, ${t('discount').toLowerCase()} ${cash(cost.off, cost.currency)}` : ''}`}
        </Amount>
        <Chips wrap value={category} onChange={setCategory} options={(Object.keys(CATEGORY) as Category[]).map((id) => ({ id, label: t(CATEGORY[id][1]), icon: CATEGORY[id][0] }))} />
        <div className="group">
          <Field label={t('buyWhat')}><input id="pay-title" value={title} maxLength={120} placeholder={t('buyHint')} onChange={(e) => setTitle(e.target.value)} /></Field>
          {trips.length > 0 && <Field label={t('intoTrip')}><select id="pay-trip" value={tripId} onChange={(e) => setTrip(e.target.value)}><option value="">{t('noTrip')}</option>{trips.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>}
        </div>
        <p className="small">{t('testMoney')}</p>
      </div>
    </Sheet>
  )
}

function Swap({ w, onClose }: { w: Wallet; onClose: () => void }) {
  const r = useRates(), once = useOnce(), trips = useTrips().data?.trips ?? [], [text, setText] = useState(''), [from, setFrom] = useState(w.main)
  const next = currencyOf((current(trips) ?? trips.find((x) => (x.start_date ?? '') > todayIso()))?.place.cc)
  const [to, setTo] = useState(''), other = to || (next && next !== w.main ? next : w.main === 'EUR' ? 'USD' : 'EUR'), n = parse(text), have = w.pockets.find((p) => p.currency === from)?.balance ?? 0
  const known = !!r?.[from] && !!r[other], get = known && n > 0 ? Math.floor(convert(cents(n), from, other, r!) + 1e-6) / 100 : 0
  return (
    <Sheet title={t('swapMoney')} onClose={onClose} foot={<Do disabled={!(get > 0) || n > have || from === other} done={t('swapped')} run={() => walletCall('POST', '/swap', once({ amount: n, from, to: other }))}>{t('swapMoney')}</Do>}>
      <Amount id="swap" value={text} onChange={setText} currency={from} list={w.pockets.map((p) => p.currency)} onCurrency={(c) => { setFrom(c); if (c === other) setTo(from) }}>
        {n > have ? <span style={{ color: 'var(--bad)' }}>{t('available', { s: cash(have, from) })}</span> : <button className="link" onClick={() => setText(String(have))}>{t('available', { s: cash(have, from) })}</button>}
      </Amount>
      <div className="group">
        <CurrencyField label={t('youGet')} value={other} list={allCodes(r, [w.main]).filter((c) => c !== from)} onChange={setTo} />
        {known ? <Cell label={get > 0 ? <b className="num" style={{ fontSize: 20 }}>{cash(get, other)}</b> : t('rate')} value={perUnit(1, from, convert(1, from, other, r!), other)} /> : <Cell icon="info" label={t('noRates')} />}
      </div>
      <p className="small" style={{ marginTop: 14 }}>{t('midRate')}</p>
    </Sheet>
  )
}
function Convert({ main, onClose }: { main: string; onClose: () => void }) {
  const r = useRates(), trips = useTrips().data?.trips ?? [], place = currencyOf((current(trips) ?? trips.find((x) => (x.start_date ?? '') > todayIso()))?.place.cc)
  const [text, setText] = useState('100'), [from, setFrom] = useState(place && place !== main ? place : main === 'EUR' ? 'USD' : 'EUR'), [to, setTo] = useState(main), n = parse(text), known = !!r?.[from] && !!r[to]
  return (
    <Sheet title={t('converter')} onClose={onClose}>
      <Amount id="convert" value={text} onChange={setText} currency={from} list={allCodes(r, [main])} onCurrency={setFrom}>{known ? perUnit(1, from, convert(1, from, to, r!), to) : t('noRates')}</Amount>
      <p className="big num" style={{ marginTop: 0 }}>{known ? cash(cents(convert(n, from, to, r!)) / 100, to) : ''}</p>
      <div className="group"><CurrencyField label={t('currency')} value={to} list={allCodes(r, [main])} onChange={setTo} /><Cell icon="swap" label={`${to} → ${from}`} chevron={false} onClick={() => { setFrom(to); setTo(from) }} /></div>
      <p className="small" style={{ marginTop: 14 }}>{t('midRate')}</p>
    </Sheet>
  )
}
function Limit({ w, onClose }: { w: Wallet; onClose: () => void }) {
  const [text, setText] = useState(w.dayLimit === null ? '' : String(w.dayLimit)), n = parse(text)
  return (
    <Sheet title={t('dayLimit')} onClose={onClose} foot={<Do disabled={!text} done={`${t('dayLimit')}: ${cash(n, w.main)}`} run={() => walletCall('PATCH', '', { dayLimit: n })}>{t('save')}</Do>}>
      <Amount id="limit" value={text} onChange={setText} currency={w.main}>{t('limitLine', { s: cash(w.spentToday, w.main) })}</Amount>
      {w.dayLimit !== null && <RemoveLimit />}
    </Sheet>
  )
}
function RemoveLimit() {
  const close = useSheetClose()
  return <ActionButton className="btn soft wide" run={async () => { await walletCall('PATCH', '', { dayLimit: null }); close(); toast(t('noLimit')) }}>{t('removeLimit')}</ActionButton>
}
