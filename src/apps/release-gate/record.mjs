// The decision record: the gate says GO or NO-GO, a person decides, and the record keeps who, when, and why.
// Shipping against a NO-GO is allowed (people do), but it needs a name and a reason, and the record says so plainly.
// Plain code, saved on this device only, and exported as Markdown so it can go into a pull request or a ticket.
import { cleanName } from './results.mjs';

export const MIN_REASON = 10;
export const MAX_RECORDS = 50;

// One plain line, so a pasted newline, link or backtick cannot change the Markdown around it.
export const oneLine = (v, max) => String(v ?? '').replace(/[`\[\]<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

export const stamp = (iso) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

/**
 * result: the answer from gate(), by: who decided, decision: 'ship' or 'hold', reason: the note, now: a Date, sources: what was loaded from files.
 * Returns { state: 'invalid', field, message } or { state: 'ready', record }.
 */
export function decide({ result, by, decision, reason, now = new Date(), sources = [] }) {
  if (!result || result.state !== 'ready') return { state: 'invalid', field: 'by', message: 'Enter the check results first, so there is a verdict to decide on.' };
  const who = oneLine(by, 40);
  if (who.length < 2) return { state: 'invalid', field: 'by', message: 'Enter the name of the person who decides.' };
  if (decision !== 'ship' && decision !== 'hold') return { state: 'invalid', field: 'decision', message: 'Choose Ship or Hold.' };
  const note = oneLine(reason, 400);
  const override = decision === 'ship' && !result.go;
  if (override && note.length < MIN_REASON) return { state: 'invalid', field: 'reason', message: `Shipping against a NO-GO needs a reason of at least ${MIN_REASON} characters.` };
  const at = now.toISOString();
  const verdict = result.go ? 'GO' : 'NO-GO';
  const outcome = decision === 'ship' ? 'SHIP' : 'HOLD';
  const lines = [
    `## Release decision for ${result.version}: ${outcome}`,
    '',
    `Gate verdict: **${verdict}**. Decided by **${who}** on ${stamp(at)}.`,
    ...(override ? ['', `**Override:** shipped against a NO-GO. Reason: ${note}`] : note ? ['', `Note: ${note}`] : []),
    '',
    result.markdown.replace(/^## /, '### '),
    ...(sources.length ? ['', '**Results read from files:**', ...sources.map((s) => `- ${s.check}: ${cleanName(s.name)} (${s.kind}${s.edited ? ', then changed by hand' : ''})`)] : ['', 'All results were typed by hand.']),
  ];
  return {
    state: 'ready',
    // The same decision saved again in the same minute (a double click) is the same record, so it is not listed twice.
    record: { id: [at.slice(0, 16), result.version, who, decision, verdict, note].join('|'), at, version: result.version, verdict, decision, outcome, by: who, reason: note, override, blocking: result.blocking, sources, markdown: lines.join('\n') },
  };
}

/** Newest first, no more than MAX_RECORDS, and a record is never added twice. */
export function addRecord(list, record) {
  return [record, ...list.filter((r) => r.id !== record.id)].slice(0, MAX_RECORDS);
}
