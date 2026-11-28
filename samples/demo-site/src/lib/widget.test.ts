import { describe, expect, it } from 'vitest';
import { describeMessage, iframeSnippet, listenerSnippet, parseWidgetMessage, widgetUrl } from './widget';

const ORIGIN = 'https://pay-sandbox.txgold.money';
const ID = 'pw_DemoGiving000001';

describe('snippets', () => {
  it('are the portal\'s, with this widget', () => {
    expect(widgetUrl(ORIGIN, ID)).toBe('https://pay-sandbox.txgold.money/w/pw_DemoGiving000001');
    expect(iframeSnippet(ORIGIN, ID)).toContain('<iframe src="https://pay-sandbox.txgold.money/w/pw_DemoGiving000001" title="Pay with TxGold"');
    expect(listenerSnippet(ORIGIN)).toContain("event.origin !== 'https://pay-sandbox.txgold.money'");
    expect(listenerSnippet(ORIGIN)).toContain('event.source !== frame.contentWindow');
  });
});

describe('parseWidgetMessage', () => {
  it('reads the four messages', () => {
    expect(parseWidgetMessage({ type: 'txgold:ready', widgetId: ID })).toEqual({ type: 'txgold:ready', widgetId: ID });
    expect(parseWidgetMessage({ type: 'txgold:resize', height: 612.4 })).toEqual({ type: 'txgold:resize', height: 612 });
    expect(parseWidgetMessage({ type: 'txgold:paid', requestId: 'pr_1', amount: '5.00' })).toEqual({
      type: 'txgold:paid',
      requestId: 'pr_1',
      amount: '5.00',
      mandateId: null,
    });
    expect(parseWidgetMessage({ type: 'txgold:paid', requestId: 'pr_1', amount: '2.00', mandateId: 'md_7Hq2kV9xR4mN3pQs' })?.type).toBe('txgold:paid');
    expect(parseWidgetMessage({ type: 'txgold:expired', requestId: 'pr_1' })).toEqual({ type: 'txgold:expired', requestId: 'pr_1' });
  });

  it('ignores anything else', () => {
    expect(parseWidgetMessage(null)).toBeNull();
    expect(parseWidgetMessage('txgold:paid')).toBeNull();
    expect(parseWidgetMessage({ type: 'webpackOk' })).toBeNull();
    expect(parseWidgetMessage({ type: 'txgold:resize', height: '600' })).toBeNull();
    expect(parseWidgetMessage({ type: 'txgold:resize', height: -1 })).toBeNull();
    expect(parseWidgetMessage({ type: 'txgold:paid', requestId: 'pr_1', amount: 'lots' })).toBeNull();
    expect(parseWidgetMessage({ type: 'txgold:ready' })).toBeNull();
  });

  it('caps a runaway height', () => {
    expect(parseWidgetMessage({ type: 'txgold:resize', height: 99999 })).toEqual({ type: 'txgold:resize', height: 2000 });
  });
});

describe('describeMessage', () => {
  it('says what a payment was', () => {
    expect(describeMessage({ type: 'txgold:paid', requestId: 'pr_1', amount: '5.00', mandateId: null })).toBe('Paid 5.00 TxGold: request pr_1.');
    expect(describeMessage({ type: 'txgold:paid', requestId: 'pr_1', amount: '2.00', mandateId: 'md_x' })).toContain('recurring payment md_x');
  });
});
