import React, { useEffect, useState } from 'react';
import { Inbox, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { Prospect } from '../types.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface GmailMessageSummary {
  id: string;
  threadId: string;
  snippet: string;
  subject: string;
  from: string;
  date: string;
}

interface GmailWorkspacePanelProps {
  prospect: Prospect;
  gmailAccessToken: string | null;
  onConnectGoogle: () => Promise<void>;
  prefillRecipient?: string;
  prefillSubject?: string;
  prefillBody?: string;
}

function encodeBase64UrlUtf8(raw: string): string {
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function GmailWorkspacePanel({
  prospect,
  gmailAccessToken,
  onConnectGoogle,
  prefillRecipient = '',
  prefillSubject = '',
  prefillBody = '',
}: GmailWorkspacePanelProps) {
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [inboxError, setInboxError] = useState('');

  const [toEmail, setToEmail] = useState(prefillRecipient);
  const [subject, setSubject] = useState(prefillSubject);
  const [body, setBody] = useState(prefillBody);
  const [statusNotice, setStatusNotice] = useState('');
  const [mutating, setMutating] = useState(false);

  // Explicit user confirmation dialog state for mutating/destructive Gmail operations
  const [pendingAction, setPendingAction] = useState<
    | { type: 'send'; to: string; subject: string; body: string }
    | { type: 'trash'; messageId: string; subject: string }
    | null
  >(null);

  useEffect(() => {
    if (prefillRecipient) setToEmail(prefillRecipient);
    if (prefillSubject) setSubject(prefillSubject);
    if (prefillBody) setBody(prefillBody);
  }, [prefillRecipient, prefillSubject, prefillBody]);

  const fetchGmailInbox = async () => {
    if (!gmailAccessToken) return;
    setLoadingInbox(true);
    setInboxError('');
    try {
      const listRes = await fetch(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=8',
        {
          headers: { Authorization: `Bearer ${gmailAccessToken}` },
        }
      );
      if (!listRes.ok) {
        const errData = await listRes.json().catch(() => ({}));
        throw new Error(errData?.error?.message || 'Unable to load Gmail inbox. Re-sign in to refresh Gmail permission.');
      }
      const listData = await listRes.json();
      const ids: { id: string }[] = listData.messages || [];

      const details = await Promise.all(
        ids.map(async ({ id }) => {
          const r = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            {
              headers: { Authorization: `Bearer ${gmailAccessToken}` },
            }
          );
          if (!r.ok) return null;
          const msg = await r.json();
          const headers: { name: string; value: string }[] = msg.payload?.headers || [];
          const getHeader = (name: string) =>
            headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
          return {
            id: msg.id,
            threadId: msg.threadId,
            snippet: msg.snippet || '',
            subject: getHeader('Subject') || '(No subject)',
            from: getHeader('From') || 'Unknown sender',
            date: getHeader('Date') || '',
          } as GmailMessageSummary;
        })
      );

      setMessages(details.filter((m): m is GmailMessageSummary => Boolean(m)));
    } catch (err: any) {
      setInboxError(err?.message || 'Failed to read Gmail messages.');
    } finally {
      setLoadingInbox(false);
    }
  };

  useEffect(() => {
    if (gmailAccessToken) {
      fetchGmailInbox();
    }
  }, [gmailAccessToken]);

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!toEmail.trim() || !subject.trim() || !body.trim()) return;
    setPendingAction({
      type: 'send',
      to: toEmail.trim(),
      subject: subject.trim(),
      body: body.trim(),
    });
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingAction || !gmailAccessToken) return;
    setMutating(true);
    setStatusNotice('');
    setInboxError('');

    try {
      if (pendingAction.type === 'send') {
        const rfc2822 = [
          `To: ${pendingAction.to}`,
          `Subject: ${pendingAction.subject}`,
          'Content-Type: text/plain; charset="UTF-8"',
          '',
          pendingAction.body,
        ].join('\r\n');

        const res = await fetch(
          'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${gmailAccessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ raw: encodeBase64UrlUtf8(rfc2822) }),
          }
        );

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error?.message || 'Failed to send email via Gmail.');
        }

        setStatusNotice(`Email sent to ${pendingAction.to} via your Gmail account.`);
        setToEmail('');
        setSubject('');
        setBody('');
        await fetchGmailInbox();
      } else if (pendingAction.type === 'trash') {
        const res = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
            pendingAction.messageId
          )}/trash`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${gmailAccessToken}`,
            },
          }
        );

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error?.message || 'Failed to move message to Trash.');
        }

        setMessages((prev) => prev.filter((m) => m.id !== pendingAction.messageId));
        setStatusNotice(`Moved "${pendingAction.subject}" to Gmail Trash.`);
      }
    } catch (err: any) {
      setInboxError(err?.message || 'Gmail operation failed.');
    } finally {
      setMutating(false);
      setPendingAction(null);
    }
  };

  const loadProspectPitchTemplate = () => {
    setSubject(`Custom Website Demo for ${prospect.name} (${prospect.neighborhood})`);
    setBody(
      `Hello ${prospect.name} team,\n\nI put together a live mobile-first website demo tailored for ${prospect.name} in ${prospect.neighborhood} — featuring an interactive menu, food gallery, instant table reservations, Stripe online ordering, and WhatsApp concierge (${prospect.phone}).\n\nPreview your live demo here:\n${window.location.origin}/?prospect=${encodeURIComponent(prospect.slug)}\n\nLet me know if you would like to walk through it together this week.\n\nBest regards`
    );
  };

  if (!gmailAccessToken) {
    return (
      <div className="border border-neutral-200 rounded-xl p-8 bg-[#FAFAFA] max-w-xl space-y-4">
        <div className="flex items-center gap-2.5">
          <Inbox className="w-5 h-5 text-neutral-800" />
          <h3 className="text-lg font-semibold text-neutral-950">Connect Gmail Concierge</h3>
        </div>
        <p className="text-sm text-neutral-600 leading-relaxed">
          Sign in with Google to view recent guest enquiries in your Gmail inbox, send order or
          reservation updates directly from your account, or email tailored prospect demos.
        </p>
        <GoogleSignInButton onClick={onConnectGoogle} label="Sign in with Google to Connect Gmail" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left 7 cols: Gmail Inbox */}
      <div className="lg:col-span-7 border border-neutral-200 rounded-xl bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Inbox className="w-4 h-4 text-neutral-700" />
            <h3 className="text-sm font-semibold text-neutral-950">Gmail Inbox (Latest 8)</h3>
          </div>
          <button
            type="button"
            onClick={fetchGmailInbox}
            disabled={loadingInbox}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-950"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingInbox ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {inboxError && (
          <div className="p-4 bg-red-50 border-b border-red-200 text-xs text-red-700">
            {inboxError}
          </div>
        )}
        {statusNotice && (
          <div className="p-4 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-800">
            {statusNotice}
          </div>
        )}

        <div className="divide-y divide-neutral-200 max-h-[520px] overflow-y-auto">
          {loadingInbox && messages.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500">Loading Gmail messages...</div>
          ) : messages.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              No messages returned from Gmail inbox.
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className="p-4 hover:bg-neutral-50/70 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-neutral-500 truncate">{msg.from}</p>
                    <h4 className="text-sm font-semibold text-neutral-950 truncate">{msg.subject}</h4>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const match = msg.from.match(/<([^>]+)>/);
                        setToEmail(match ? match[1] : msg.from);
                        setSubject(`Re: ${msg.subject}`);
                      }}
                      className="text-xs font-medium text-neutral-700 hover:text-neutral-950 underline underline-offset-2"
                    >
                      Reply
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({
                          type: 'trash',
                          messageId: msg.id,
                          subject: msg.subject,
                        })
                      }
                      aria-label={`Move ${msg.subject} to Trash`}
                      className="p-1.5 rounded text-neutral-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-neutral-600 line-clamp-2">{msg.snippet}</p>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right 5 cols: Compose & Send via Gmail */}
      <div className="lg:col-span-5 border border-neutral-200 rounded-xl bg-white p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-neutral-950">Compose Gmail Message</h3>
          <button
            type="button"
            onClick={loadProspectPitchTemplate}
            className="text-xs font-medium text-neutral-700 hover:text-neutral-950 underline underline-offset-4"
          >
            Load {prospect.name} Pitch
          </button>
        </div>

        <form onSubmit={handleRequestSend} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-700">Recipient Email</span>
            <input
              type="email"
              required
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              placeholder="guest-or-prospect@example.com"
              className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-700">Subject</span>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Reservation update or demo link"
              className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-700">Message</span>
            <textarea
              rows={6}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your email message..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
            />
          </label>

          <button
            type="submit"
            className="w-full py-2.5 px-4 text-xs font-semibold text-white rounded-lg inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
            style={{ backgroundColor: prospect.accentColor }}
          >
            <Send className="w-3.5 h-3.5" />
            Review &amp; Send via Gmail
          </button>
        </form>
      </div>

      {/* Explicit Confirmation Modal for Send / Trash Actions */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-neutral-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h4 className="text-base font-semibold text-neutral-950">
                {pendingAction.type === 'send'
                  ? 'Confirm Sending Email via Gmail'
                  : 'Confirm Moving Email to Trash'}
              </h4>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                aria-label="Cancel action"
                className="p-1 text-neutral-400 hover:text-neutral-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingAction.type === 'send' ? (
              <div className="space-y-2 text-xs text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-lg p-3.5">
                <p>
                  <span className="font-semibold">To:</span> {pendingAction.to}
                </p>
                <p>
                  <span className="font-semibold">Subject:</span> {pendingAction.subject}
                </p>
                <p className="whitespace-pre-line text-neutral-600 pt-1 border-t border-neutral-200">
                  {pendingAction.body}
                </p>
              </div>
            ) : (
              <p className="text-sm text-neutral-600">
                Are you sure you want to move the email{' '}
                <span className="font-semibold text-neutral-900">
                  &ldquo;{pendingAction.subject}&rdquo;
                </span>{' '}
                to your Gmail Trash?
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={mutating}
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 text-xs font-medium border border-neutral-300 rounded-lg text-neutral-700 hover:bg-neutral-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mutating}
                onClick={handleConfirmPendingAction}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${
                  pendingAction.type === 'trash' ? 'bg-red-700 hover:bg-red-800' : 'bg-neutral-900 hover:bg-neutral-800'
                }`}
              >
                {mutating
                  ? 'Processing...'
                  : pendingAction.type === 'send'
                  ? 'Confirm & Send Email'
                  : 'Confirm Move to Trash'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
