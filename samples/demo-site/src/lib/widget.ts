// The pay widget page: the snippets a business pastes into its site, and the messages the inline
// widget sends the page around it (docs: guides/pay-widget, "Events (for developers)").

export type WidgetKind = 'giving' | 'membership';

export interface DemoWidgets {
  /** Where the widgets are served: https://pay-sandbox.txgold.money */
  origin: string;
  giving: string | null;
  membership: string | null;
}

export const WIDGET_KINDS: { kind: WidgetKind; label: string; summary: string }[] = [
  {
    kind: 'giving',
    label: 'Giving: once or monthly',
    summary: 'A donation with a few amounts and Other. The visitor picks Once or Monthly, and leaves a name and email.',
  },
  {
    kind: 'membership',
    label: 'Membership',
    summary: 'One price, charged every month until the member cancels in the TxGold app.',
  },
];

export const WIDGET_ID = /^pw_[A-Za-z0-9]{16}$/;

export const widgetUrl = (origin: string, id: string) => `${origin}/w/${id}`;

/** The <iframe> from the portal's "Get the code". */
export function iframeSnippet(origin: string, id: string): string {
  return [
    `<iframe src="${widgetUrl(origin, id)}" title="Pay with TxGold"`,
    `        width="100%" height="560" style="border:0" allow="clipboard-write"></iframe>`,
  ].join('\n');
}

/** The link or button, for a site that can't embed. */
export const linkSnippet = (origin: string, id: string) => `<a href="${widgetUrl(origin, id)}">Pay with TxGold</a>`;

/** What this page runs, as a site would: resize to fit, and react to a payment. */
export function listenerSnippet(origin: string): string {
  return `const frame = document.querySelector('iframe[src^="${origin}/"]');
window.addEventListener('message', (event) => {
  // Only the widget itself: its origin, and this page's own frame
  if (event.origin !== '${origin}' || event.source !== frame.contentWindow) return;
  const message = event.data;
  if (message.type === 'txgold:resize') frame.style.height = \`\${message.height}px\`;
  if (message.type === 'txgold:paid') {
    // Not proof of payment: check your transactions before you hand anything over
    showThanks(message.requestId, message.amount, message.mandateId);
  }
});

// A signed-in visitor: fill in the form for them
function prefill(fields) {
  frame.contentWindow.postMessage({ type: 'txgold:prefill', fields }, '${origin}');
}`;
}

export type WidgetMessage =
  | { type: 'txgold:ready'; widgetId: string }
  | { type: 'txgold:resize'; height: number }
  | { type: 'txgold:paid'; requestId: string; amount: string; mandateId: string | null }
  | { type: 'txgold:expired'; requestId: string };

const text = (value: unknown, max = 64): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;

/** The widget's message, checked field by field; null for anything else. */
export function parseWidgetMessage(data: unknown): WidgetMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  switch (m.type) {
    case 'txgold:ready':
      return text(m.widgetId) ? { type: m.type, widgetId: m.widgetId } : null;
    case 'txgold:resize':
      return typeof m.height === 'number' && Number.isFinite(m.height) && m.height > 0
        ? { type: m.type, height: Math.min(Math.round(m.height), 2000) }
        : null;
    case 'txgold:paid':
      if (!text(m.requestId) || !text(m.amount, 32) || !/^\d+(\.\d+)?$/.test(m.amount)) return null;
      return { type: m.type, requestId: m.requestId, amount: m.amount, mandateId: text(m.mandateId) ? m.mandateId : null };
    case 'txgold:expired':
      return text(m.requestId) ? { type: m.type, requestId: m.requestId } : null;
    default:
      return null;
  }
}

/** One line for the event log. */
export function describeMessage(message: WidgetMessage): string {
  switch (message.type) {
    case 'txgold:ready':
      return `The widget ${message.widgetId} has loaded.`;
    case 'txgold:resize':
      return `It is ${message.height}px tall: the page sets the frame's height to fit.`;
    case 'txgold:paid':
      return message.mandateId
        ? `Paid ${message.amount} TxGold, and signed up: recurring payment ${message.mandateId}.`
        : `Paid ${message.amount} TxGold: request ${message.requestId}.`;
    case 'txgold:expired':
      return `Request ${message.requestId} expired unpaid.`;
  }
}
