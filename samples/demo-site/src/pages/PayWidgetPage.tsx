import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowLeft, CheckCircle2, ExternalLink, Lock, UserRound } from 'lucide-react';
import { Button } from '@/components/Button';
import { businessName, useConfig } from '@/lib/useConfig';
import {
  WIDGET_ID,
  WIDGET_KINDS,
  describeMessage,
  iframeSnippet,
  linkSnippet,
  listenerSnippet,
  parseWidgetMessage,
  widgetUrl,
  type WidgetKind,
  type WidgetMessage,
} from '@/lib/widget';

const PAY_WIDGET_GUIDE = 'https://docs.txgold.money/guides/pay-widget';
const RECURRING_GUIDE = 'https://docs.txgold.money/guides/recurring-payments';
const PREFILL = { name: 'Demo Visitor', email: 'visitor@example.com' };

interface Entry {
  at: Date;
  message: WidgetMessage;
}

/**
 * The pay widget: no code, no key. A real Sandbox widget inside this page, as a business would
 * put it on its own site, with the events it sends the page around it and the snippets behind it.
 */
export function PayWidgetPage() {
  const { config } = useConfig();
  const widgets = config?.widgets;
  const [kind, setKind] = useState<WidgetKind>('giving');
  const id = widgets?.[kind] ?? null;
  const usable = widgets != null && id != null && WIDGET_ID.test(id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> All the ways
        </Link>
        <h1 className="text-xl font-semibold">A pay widget: no code at all</h1>
        <a className="text-sm text-ink-soft underline hover:text-ink" href={PAY_WIDGET_GUIDE}>
          In the guide
        </a>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Which widget">
        {WIDGET_KINDS.map((w) => (
          <button
            key={w.kind}
            role="tab"
            aria-selected={kind === w.kind}
            onClick={() => setKind(w.kind)}
            className={clsx(
              'rounded-full border px-4 py-1.5 text-sm',
              kind === w.kind ? 'border-gold bg-gold/15 font-medium text-ink' : 'border-line bg-surface text-ink-soft hover:text-ink',
            )}
            data-testid={`kind-${w.kind}`}
          >
            {w.label}
          </button>
        ))}
      </div>

      {config === null ? (
        <p className="text-sm text-ink-soft">Loading…</p>
      ) : usable ? (
        // key: a fresh widget, log and frame when switching
        <WidgetDemo key={kind} kind={kind} id={id} origin={widgets.origin} business={businessName(config)} />
      ) : (
        <NotSetUp />
      )}
    </div>
  );
}

function WidgetDemo({ kind, id, origin, business }: { kind: WidgetKind; id: string; origin: string; business: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [height, setHeight] = useState(560);
  const [ready, setReady] = useState(false);
  const [paid, setPaid] = useState<Extract<WidgetMessage, { type: 'txgold:paid' }> | null>(null);
  const [tab, setTab] = useState<'events' | 'code'>('events');
  const summary = WIDGET_KINDS.find((w) => w.kind === kind)!.summary;

  // What the listener snippet does, live: only the widget's origin and this page's own frame
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      const message = parseWidgetMessage(event.data);
      if (!message) return;
      setEntries((list) => [{ at: new Date(), message }, ...list].slice(0, 50));
      if (message.type === 'txgold:ready') setReady(true);
      if (message.type === 'txgold:resize') setHeight(message.height);
      if (message.type === 'txgold:paid') setPaid(message);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [origin]);

  function prefill() {
    frame.current?.contentWindow?.postMessage({ type: 'txgold:prefill', fields: PREFILL }, origin);
  }

  return (
    <>
      <div className="rounded-lg border border-gold/40 bg-warning-ground/60 px-4 py-3 text-sm" aria-live="polite" data-testid="now">
        {paid ? (
          <>
            <strong>Paid.</strong> The widget told this page with <code className="font-mono text-xs">txgold:paid</code>. The payment is
            in {business}'s Sandbox transactions, with the details the visitor typed.
            {paid.mandateId && ' Each later month is charged by TxGold on its due date, and the member appears on the business portal\'s Members page.'}
          </>
        ) : (
          <>
            {summary} Fill it in and press the button. In the Sandbox, <strong>Simulate payment</strong> pays as a demo customer
            would in the TxGold app; on a live site the visitor scans the QR code or taps Open TxGold.
          </>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel subtitle="Your website" title={`${business}: support our work`}>
          <div className="flex items-center gap-2 border-b border-line bg-sunken px-3 py-1.5 text-xs text-ink-soft">
            <Lock className="h-3 w-3" />
            <span className="truncate font-mono">{location.host}/pay-widget</span>
          </div>
          <div className="space-y-3 p-4">
            <p className="text-sm text-ink-soft">
              Your own page, your own words. The widget below is one <code className="font-mono text-xs">&lt;iframe&gt;</code> pasted
              into it; everything inside it is TxGold's.
            </p>
            <iframe
              ref={frame}
              src={widgetUrl(origin, id)}
              title="Pay with TxGold"
              width="100%"
              height={height}
              style={{ border: 0 }}
              allow="clipboard-write"
              data-testid="widget-frame"
            />
            {paid && (
              <div className="flex items-start gap-2 rounded-lg border border-positive/40 bg-positive/5 p-3 text-sm" data-testid="host-thanks">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive" />
                <span>
                  Your page's own thank-you, from the event: {paid.amount} TxGold received
                  {paid.mandateId ? `, membership ${paid.mandateId}` : ''}. A message isn't proof of payment: before handing anything
                  over, check the payment is in your transactions.
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Button variant="secondary" onClick={prefill} disabled={!ready} data-testid="prefill">
                <UserRound className="h-4 w-4" /> Fill in for a signed-in visitor
              </Button>
              <a className="inline-flex items-center gap-1 text-ink-soft hover:text-ink" href={widgetUrl(origin, id)} target="_blank" rel="noreferrer">
                Open it as a page of its own <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </Panel>

        <Panel
          subtitle="Your page"
          title={
            <div className="flex gap-4">
              {(['events', 'code'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={clsx('py-1', tab === t ? 'border-b-2 border-gold font-medium text-ink' : 'text-ink-soft hover:text-ink')}
                  aria-pressed={tab === t}
                >
                  {t === 'events' ? 'What the widget said' : 'The code'}
                </button>
              ))}
            </div>
          }
        >
          <div className="h-[600px] overflow-auto">
            {tab === 'events' ? <Events entries={entries} /> : <Code origin={origin} id={id} kind={kind} />}
          </div>
        </Panel>
      </div>
    </>
  );
}

function Events({ entries }: { entries: Entry[] }) {
  if (entries.length === 0)
    return <p className="p-4 text-sm text-ink-soft">Nothing yet. The widget sends txgold:ready when it has loaded.</p>;
  return (
    <ol className="divide-y divide-line" data-testid="events">
      {entries.map((e, i) => (
        <li key={entries.length - i} className="space-y-1 px-4 py-3 text-sm">
          <div className="flex items-center gap-2">
            <code className={clsx('font-mono text-xs font-medium', e.message.type === 'txgold:paid' && 'text-positive')}>{e.message.type}</code>
            <span className="ml-auto text-xs text-ink-faint">{e.at.toLocaleTimeString()}</span>
          </div>
          <p className="text-ink-soft">{describeMessage(e.message)}</p>
          <pre className="overflow-auto rounded bg-sunken px-2 py-1 font-mono text-[11px]">{JSON.stringify(e.message)}</pre>
        </li>
      ))}
    </ol>
  );
}

function Code({ origin, id, kind }: { origin: string; id: string; kind: WidgetKind }) {
  return (
    <div className="space-y-5 p-4 text-sm">
      <Snippet title="1. Paste it into your page" note="From Get the code, on the widget in the business portal. It shows only on the sites the widget lists." code={iframeSnippet(origin, id)} />
      <Snippet title="Or a link or button" note="Works everywhere: any site builder, an email, a social post." code={linkSnippet(origin, id)} />
      <Snippet
        title="2. Optional: listen to it"
        note="This page runs the same thing. None of it is needed for the widget to take payments."
        code={listenerSnippet(origin)}
      />
      <p className="text-ink-soft">
        Settings live on the widget, not in the code: amounts, the fields to ask for, the memo, colors,
        {kind === 'membership' ? ' the plan (every month, until cancelled),' : ' Once or Monthly,'} and the sites it may appear on. See the{' '}
        <a className="underline hover:text-ink" href={PAY_WIDGET_GUIDE}>pay widget guide</a>
        {kind === 'membership' && (
          <>
            {' '}and <a className="underline hover:text-ink" href={RECURRING_GUIDE}>memberships and monthly giving</a>
          </>
        )}
        .
      </p>
    </div>
  );
}

function Snippet({ title, note, code }: { title: string; note: string; code: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* no clipboard: the code is there to select */
    }
  }
  return (
    <section className="space-y-1.5">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">{title}</h3>
        <button className="ml-auto text-xs text-ink-soft hover:text-ink" onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className="text-xs text-ink-soft">{note}</p>
      <pre className="overflow-auto rounded-md border border-line bg-sunken p-3 font-mono text-[11px] leading-[1.6]">{code}</pre>
    </section>
  );
}

function NotSetUp() {
  return (
    <div className="max-w-2xl rounded-xl border border-line bg-surface p-5 text-sm text-ink-soft" data-testid="widget-not-set-up">
      <p className="font-semibold text-ink">This demo's widgets aren't available right now.</p>
      <p className="mt-2">
        You can try one of your own: sign in to the <a className="underline hover:text-ink" href="https://business.txgold.money">business portal</a>,
        choose the Sandbox, and create a widget. Its page on pay-sandbox.txgold.money has a Simulate payment button. See the{' '}
        <a className="underline hover:text-ink" href={PAY_WIDGET_GUIDE}>pay widget guide</a>.
      </p>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: ReactNode; subtitle: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <header className="border-b border-line px-4 py-2">
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">{subtitle}</p>
        <div className="text-sm font-semibold">{title}</div>
      </header>
      {children}
    </section>
  );
}

