// Pasarela de pagos SIMULADA para la tienda en línea (tarjeta, Nequi y Daviplata).
// No se conecta con ningún banco ni cobra dinero real: solo recrea el flujo de pago.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Bell, Check, CreditCard, Lock, MessageSquare, RefreshCcw, ShieldCheck, Smartphone, X } from 'lucide-react'
import { Field, Modal, Segmented } from './ui'
import { money, fmtDateTime } from '../lib/format'

const METHOD = {
  tarjeta: { name: 'Tarjeta', title: 'Pagar con tarjeta', icon: CreditCard, auth: 'Autorizando con tu banco' },
  nequi: { name: 'Nequi', title: 'Pagar con Nequi', icon: Smartphone, auth: 'Esperando aprobación en Nequi' },
  daviplata: { name: 'Daviplata', title: 'Pagar con Daviplata', icon: Smartphone, auth: 'Validando tu código Daviplata' },
}

const digitsOf = (s) => String(s || '').replace(/\D/g, '')
const newRef = () => `MOSS-${Date.now().toString(36).toUpperCase().slice(-5)}${Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, '0')}`

function cardBrand(num) {
  const d = digitsOf(num)
  if (/^3[47]/.test(d)) return 'amex'
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'mastercard'
  if (/^4/.test(d)) return 'visa'
  return ''
}
const BRAND_NAME = { visa: 'VISA', mastercard: 'Mastercard', amex: 'American Express' }

function luhn(num) {
  const d = digitsOf(num)
  let sum = 0
  for (let i = 0; i < d.length; i++) {
    let n = +d[d.length - 1 - i]
    if (i % 2) { n *= 2; if (n > 9) n -= 9 }
    sum += n
  }
  return d.length >= 13 && sum % 10 === 0
}

function formatCard(value) {
  const d = digitsOf(value)
  if (cardBrand(d) === 'amex') return d.slice(0, 15).replace(/^(\d{0,4})(\d{0,6})(\d{0,5}).*/, (_, a, b, c) => [a, b, c].filter(Boolean).join(' '))
  return d.slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ')
}
const formatExp = (value) => { const d = digitsOf(value).slice(0, 4); return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d }
const formatPhone = (value) => digitsOf(value).slice(0, 10).replace(/^(\d{0,3})(\d{0,3})(\d{0,4}).*/, (_, a, b, c) => [a, b, c].filter(Boolean).join(' '))

// ---------------- Vista previa de la tarjeta ----------------
function CardPreview({ number, name, exp, cvv, flipped }) {
  const brand = cardBrand(number)
  const d = digitsOf(number)
  const shown = (brand === 'amex' ? '•••• •••••• •••••' : '•••• •••• •••• ••••').split('')
  let k = 0
  const masked = shown.map((ch) => (ch === '•' ? d[k++] || '•' : ch)).join('')
  return (
    <div className={`gw-card gw-card--${brand || 'none'} ${flipped ? 'is-flipped' : ''}`} aria-hidden="true">
      <div className="gw-card__inner">
        <div className="gw-card__face gw-card__front">
          <div className="gw-card__top">
            <span className="gw-card__chip" />
            <span className="gw-card__brand">{BRAND_NAME[brand] || 'Tarjeta'}</span>
          </div>
          <div className="gw-card__number">{masked}</div>
          <div className="gw-card__bottom">
            <div><small>Titular</small><strong>{name.trim() || 'NOMBRE APELLIDO'}</strong></div>
            <div><small>Vence</small><strong>{exp || 'MM/AA'}</strong></div>
          </div>
        </div>
        <div className="gw-card__face gw-card__back">
          <span className="gw-card__stripe" />
          <div className="gw-card__cvv"><small>CVV</small><strong>{cvv ? '•'.repeat(cvv.length) : '•••'}</strong></div>
        </div>
      </div>
    </div>
  )
}

// ---------------- Tarjeta: formulario ----------------
function CardForm({ c, setC, errors }) {
  const [flip, setFlip] = useState(false)
  const set = (k, fmt) => (e) => setC((x) => ({ ...x, [k]: fmt ? fmt(e.target.value) : e.target.value }))
  return (
    <>
      <CardPreview number={c.number} name={c.name} exp={c.exp} cvv={c.cvv} flipped={flip} />
      <Segmented value={c.kind} onChange={(v) => setC((x) => ({ ...x, kind: v, installments: v === 'debito' ? '1' : x.installments }))} options={[['credito', 'Crédito'], ['debito', 'Débito']]} />
      <div className="form-grid">
        <Field label="Número de tarjeta" full error={errors.number}>
          <div className="input-icon">
            <CreditCard size={16} />
            <input className="input gw-mono" value={c.number} onChange={set('number', formatCard)} inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" />
          </div>
        </Field>
        <Field label="Nombre del titular" full error={errors.name}>
          <input className="input" value={c.name} onChange={set('name', (v) => v.toUpperCase().replace(/[^A-ZÁÉÍÓÚÑÜ ]/g, '').slice(0, 26))} autoComplete="cc-name" placeholder="Como aparece en la tarjeta" />
        </Field>
        <Field label="Vencimiento" error={errors.exp}>
          <input className="input gw-mono" value={c.exp} onChange={set('exp', formatExp)} inputMode="numeric" autoComplete="cc-exp" placeholder="MM/AA" />
        </Field>
        <Field label="CVV" error={errors.cvv}>
          <input className="input gw-mono" value={c.cvv} onChange={set('cvv', (v) => digitsOf(v).slice(0, cardBrand(c.number) === 'amex' ? 4 : 3))} onFocus={() => setFlip(true)} onBlur={() => setFlip(false)} inputMode="numeric" autoComplete="cc-csc" placeholder="123" type="password" />
        </Field>
        {c.kind === 'credito' && (
          <Field label="Cuotas" full>
            <select className="input" value={c.installments} onChange={set('installments')}>
              {['1', '3', '6', '12', '24', '36'].map((n) => <option key={n} value={n}>{n === '1' ? '1 cuota (sin intereses)' : `${n} cuotas`}</option>)}
            </select>
          </Field>
        )}
      </div>
    </>
  )
}

// ---------------- Billeteras: formulario ----------------
function WalletForm({ method, w, setW, errors }) {
  const set = (k, fmt) => (e) => setW((x) => ({ ...x, [k]: fmt ? fmt(e.target.value) : e.target.value }))
  return (
    <>
      <div className={`gw-wallet gw-wallet--${method}`}>
        <span className="gw-wallet__logo">{method === 'nequi' ? 'N' : 'D'}</span>
        <div>
          <strong>{METHOD[method].name}</strong>
          <span>{method === 'nequi' ? 'Te llegará una notificación a la app Nequi para aprobar el pago.' : 'Te enviaremos un código de 6 dígitos por SMS para autorizar el pago.'}</span>
        </div>
      </div>
      <div className="form-grid">
        {method === 'daviplata' && (
          <>
            <Field label="Tipo de documento">
              <select className="input" value={w.docType} onChange={set('docType')}>
                <option value="CC">Cédula de ciudadanía</option>
                <option value="CE">Cédula de extranjería</option>
                <option value="TI">Tarjeta de identidad</option>
              </select>
            </Field>
            <Field label="Número de documento" error={errors.doc}>
              <input className="input gw-mono" value={w.doc} onChange={set('doc', (v) => digitsOf(v).slice(0, 12))} inputMode="numeric" placeholder="1234567890" />
            </Field>
          </>
        )}
        <Field label={`Celular registrado en ${METHOD[method].name}`} full error={errors.phone}>
          <div className="input-icon">
            <Smartphone size={16} />
            <input className="input gw-mono" value={w.phone} onChange={set('phone', formatPhone)} inputMode="tel" placeholder="300 000 0000" />
          </div>
        </Field>
      </div>
    </>
  )
}

// ---------------- Nequi: aprobación en la app ----------------
function NequiPush({ total, storeName, phone, onAccept, onReject }) {
  const [left, setLeft] = useState(300)
  useEffect(() => { const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(t) }, [])
  useEffect(() => { if (left === 0) onReject('El tiempo para aprobar el pago terminó.') }, [left])
  return (
    <div className="gw-auth">
      <div className="gw-auth__msg">
        <span className="gw-pulse"><Bell size={20} /></span>
        <strong>Revisa tu celular</strong>
        <span>Enviamos una solicitud de pago al <b>{phone}</b>. Ábrela en Nequi y apruébala.</span>
        <span className="gw-timer">Expira en {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
      </div>
      <div className="gw-phone" role="group" aria-label="Simulación de la app Nequi">
        <span className="gw-phone__notch" />
        <span className="gw-phone__label">Simulación · así lo verías en tu app</span>
        <div className="gw-push">
          <div className="gw-push__head"><span className="gw-wallet__logo gw-wallet__logo--sm">N</span> Nequi <small>ahora</small></div>
          <strong>Solicitud de pago</strong>
          <span>{storeName} te está cobrando <b>{money(total)}</b>.</span>
          <div className="gw-push__actions">
            <button type="button" className="btn btn--secondary" onClick={() => onReject('Rechazaste la solicitud desde la app Nequi.')}>Rechazar</button>
            <button type="button" className="btn btn--primary" onClick={onAccept}>Aceptar</button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------------- Daviplata: código por SMS ----------------
function DaviplataOtp({ phone, code, onResend, onDone, error }) {
  const [vals, setVals] = useState(Array(6).fill(''))
  const refs = useRef([])
  useEffect(() => { refs.current[0]?.focus() }, [code])
  useEffect(() => { setVals(Array(6).fill('')) }, [code])
  const put = (i, v) => {
    const d = digitsOf(v)
    if (d.length > 1) { // pegar el código completo
      const next = d.slice(0, 6).split('').concat(Array(6).fill('')).slice(0, 6)
      setVals(next)
      refs.current[Math.min(d.length, 5)]?.focus()
      if (d.length >= 6) onDone(d.slice(0, 6))
      return
    }
    const next = [...vals]; next[i] = d; setVals(next)
    if (d && i < 5) refs.current[i + 1]?.focus()
    if (next.every(Boolean)) onDone(next.join(''))
  }
  const key = (i) => (e) => { if (e.key === 'Backspace' && !vals[i] && i > 0) refs.current[i - 1]?.focus() }
  return (
    <div className="gw-auth">
      <div className="gw-sms" role="note" aria-label="SMS simulado">
        <span className="gw-sms__icon"><MessageSquare size={16} /></span>
        <div><small>SMS · DAVIPLATA · simulación</small><span>Tu código para autorizar el pago es <b className="gw-mono">{code}</b>. No lo compartas.</span></div>
      </div>
      <div className="gw-auth__msg">
        <strong>Escribe el código</strong>
        <span>Lo enviamos por SMS al <b>{phone}</b>.</span>
      </div>
      <div className={`gw-otp ${error ? 'has-error' : ''}`}>
        {vals.map((v, i) => (
          <input key={i} ref={(el) => (refs.current[i] = el)} className="input gw-mono" value={v} onChange={(e) => put(i, e.target.value)} onKeyDown={key(i)} inputMode="numeric" maxLength={6} aria-label={`Dígito ${i + 1}`} />
        ))}
      </div>
      {error && <div className="alert alert--danger">{error}</div>}
      <button type="button" className="gw-link" onClick={onResend}><RefreshCcw size={14} /> Reenviar código</button>
    </div>
  )
}

// ---------------- Procesando ----------------
function Processing({ method, onDone }) {
  const steps = ['Validando los datos', METHOD[method].auth, 'Confirmando el pago']
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((x) => x + 1), 850)
    return () => clearInterval(t)
  }, [])
  useEffect(() => { if (i >= steps.length) onDone() }, [i])
  return (
    <div className="gw-processing">
      <span className="gw-spinner" />
      <strong>Procesando tu pago…</strong>
      <span>No cierres esta ventana.</span>
      <ol className="gw-steps">
        {steps.map((s, k) => (
          <li key={s} className={k < i ? 'is-done' : k === i ? 'is-current' : ''}>
            <span>{k < i ? <Check size={12} strokeWidth={3} /> : k + 1}</span>{s}
          </li>
        ))}
      </ol>
    </div>
  )
}

// ---------------- Pasarela ----------------
export default function PaymentGateway({ method, total, phone, storeName, onApproved, onBack, onClose }) {
  const M = METHOD[method]
  const [step, setStep] = useState('form') // form | auth | processing | approved | declined
  const [card, setCard] = useState({ number: '', name: '', exp: '', cvv: '', kind: 'credito', installments: '1' })
  const [wallet, setWallet] = useState({ phone: digitsOf(phone).length === 10 ? formatPhone(phone) : '', doc: '', docType: 'CC' })
  const [errors, setErrors] = useState({})
  const [otp, setOtp] = useState('')
  const [otpErr, setOtpErr] = useState('')
  const [declined, setDeclined] = useState('')
  const [result, setResult] = useState(null)
  const [sending, setSending] = useState(false)
  const outcome = useRef('ok')

  const detail = useMemo(() => {
    if (method === 'tarjeta') {
      const d = digitsOf(card.number)
      return `${BRAND_NAME[cardBrand(d)] || 'Tarjeta'} ${card.kind === 'credito' ? 'crédito' : 'débito'} •••• ${d.slice(-4)}${card.kind === 'credito' && card.installments !== '1' ? ` · ${card.installments} cuotas` : ''}`
    }
    return `${M.name} •••• ${digitsOf(wallet.phone).slice(-4)}`
  }, [method, card, wallet])

  const validate = () => {
    const e = {}
    if (method === 'tarjeta') {
      if (!luhn(card.number)) e.number = 'Revisa el número de la tarjeta.'
      if (card.name.trim().split(/\s+/).length < 2) e.name = 'Escribe nombre y apellido.'
      const [mm, yy] = card.exp.split('/').map(Number)
      const now = new Date()
      const expEnd = new Date(2000 + (yy || 0), mm || 0, 1)
      if (!mm || mm > 12 || !yy || card.exp.length < 5 || expEnd <= now) e.exp = 'Fecha no válida o vencida.'
      if (card.cvv.length < (cardBrand(card.number) === 'amex' ? 4 : 3)) e.cvv = 'CVV incompleto.'
    } else {
      const p = digitsOf(wallet.phone)
      if (p.length !== 10 || p[0] !== '3') e.phone = 'Escribe un celular de 10 dígitos que empiece por 3.'
      if (method === 'daviplata' && wallet.doc.length < 6) e.doc = 'Documento no válido.'
    }
    setErrors(e)
    return !Object.keys(e).length
  }

  const pay = () => {
    if (!validate()) return
    if (method === 'tarjeta') {
      // Modo prueba: las tarjetas terminadas en 0002 se rechazan.
      outcome.current = digitsOf(card.number).endsWith('0002') ? 'Tu banco rechazó la transacción por fondos insuficientes.' : 'ok'
      setStep('processing')
    } else {
      if (method === 'daviplata') { setOtp(String(Math.floor(100000 + Math.random() * 900000))); setOtpErr('') }
      setStep('auth')
    }
  }

  const reject = (why) => { setDeclined(why); setStep('declined') }

  const finishProcessing = () => {
    if (outcome.current !== 'ok') return reject(outcome.current)
    setResult({ ref: newRef(), date: new Date().toISOString() })
    setStep('approved')
  }

  const finalize = async () => {
    if (sending) return
    setSending(true)
    await onApproved({ ref: result.ref, detail })
    setSending(false)
  }

  const close = () => {
    if (step === 'processing' || sending) return
    if (step === 'approved') return finalize()
    onClose()
  }

  const retry = () => { setDeclined(''); setStep('form') }

  let footer = null
  if (step === 'form') {
    footer = (
      <>
        <button className="btn btn--secondary" onClick={onBack}><ArrowLeft size={16} /> Volver</button>
        <button className="btn btn--primary btn--lg" onClick={pay}><Lock size={16} /> {method === 'tarjeta' ? 'Pagar' : 'Continuar'} {money(total)}</button>
      </>
    )
  } else if (step === 'auth') {
    footer = <button className="btn btn--secondary" onClick={() => setStep('form')}><ArrowLeft size={16} /> Cambiar datos</button>
  } else if (step === 'approved') {
    footer = <button className="btn btn--primary btn--lg" disabled={sending} onClick={finalize}><Check size={18} /> {sending ? 'Creando tu pedido…' : 'Finalizar pedido'}</button>
  } else if (step === 'declined') {
    footer = (
      <>
        <button className="btn btn--secondary" onClick={onBack}>Cambiar medio de pago</button>
        <button className="btn btn--primary btn--lg" onClick={retry}><RefreshCcw size={16} /> Intentar de nuevo</button>
      </>
    )
  }

  return (
    <Modal icon={M.icon} badge="Pago seguro" title={M.title} subtitle="Pasarela de prueba · no se realiza ningún cobro real" onClose={close} size="md" footer={footer}>
      <div className={`gw gw--${method}`}>
        {(step === 'form' || step === 'auth') && (
          <div className="gw__amount">
            <div><span>Total a pagar</span><strong>{money(total)}</strong></div>
            <span className="gw__secure"><ShieldCheck size={14} /> Conexión cifrada</span>
          </div>
        )}

        {step === 'form' && (
          <>
            {method === 'tarjeta' ? <CardForm c={card} setC={setCard} errors={errors} /> : <WalletForm method={method} w={wallet} setW={setWallet} errors={errors} />}
            <p className="gw__test">
              <b>Modo de prueba.</b>{' '}
              {method === 'tarjeta' ? <>Usa <span className="gw-mono">4242 4242 4242 4242</span> para un pago aprobado o una tarjeta terminada en <span className="gw-mono">0002</span> para ver un rechazo.</> : 'Puedes aprobar o rechazar el pago en el siguiente paso.'}
            </p>
          </>
        )}

        {step === 'auth' && method === 'nequi' && (
          <NequiPush total={total} storeName={storeName} phone={wallet.phone} onAccept={() => { outcome.current = 'ok'; setStep('processing') }} onReject={reject} />
        )}
        {step === 'auth' && method === 'daviplata' && (
          <DaviplataOtp
            phone={wallet.phone}
            code={otp}
            error={otpErr}
            onResend={() => { setOtp(String(Math.floor(100000 + Math.random() * 900000))); setOtpErr('') }}
            onDone={(v) => { if (v === otp) { setOtpErr(''); outcome.current = 'ok'; setStep('processing') } else setOtpErr('El código no coincide. Revisa el SMS e inténtalo de nuevo.') }}
          />
        )}

        {step === 'processing' && <Processing method={method} onDone={finishProcessing} />}

        {step === 'approved' && result && (
          <div className="gw-result gw-result--ok">
            <span className="gw-result__icon"><Check size={40} strokeWidth={3} /></span>
            <strong>¡Pago aprobado!</strong>
            <span>Tu pago fue autorizado. Toca <b>Finalizar pedido</b> para enviarlo a la tienda.</span>
            <dl className="gw-receipt">
              <div><dt>Referencia</dt><dd className="gw-mono">{result.ref}</dd></div>
              <div><dt>Medio</dt><dd>{detail}</dd></div>
              <div><dt>Fecha</dt><dd>{fmtDateTime(result.date)}</dd></div>
              <div className="gw-receipt__total"><dt>Valor pagado</dt><dd>{money(total)}</dd></div>
            </dl>
          </div>
        )}

        {step === 'declined' && (
          <div className="gw-result gw-result--bad">
            <span className="gw-result__icon"><X size={40} strokeWidth={3} /></span>
            <strong>Pago rechazado</strong>
            <span>{declined}</span>
            <span className="gw-result__hint">No se hizo ningún cobro. Puedes intentarlo de nuevo o elegir otro medio de pago.</span>
          </div>
        )}
      </div>
    </Modal>
  )
}
