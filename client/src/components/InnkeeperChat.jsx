/**
 * InnkeeperChat — the floating "Innkeeper", DrinkedInn's guide to places worth
 * going, powered by Claude. The server (routes/sommelier.js — path kept for
 * compatibility) reads the member's rated, visited and saved places and answers
 * with recommendations for places, never drinks.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import { useTheme } from '../context/ThemeContext';
import { useAuth }  from '../context/AuthContext';
import api from '../api';

/* ── Suggested starter questions ───────────────────────── */
const SUGGESTIONS = [
  { emoji: '🌇', text: 'Where should I go for a sunset this weekend?' },
  { emoji: '🍽️', text: 'Somewhere good for a long dinner with friends' },
  { emoji: '🔍', text: 'Find me somewhere like my top-rated place' },
  { emoji: '🎂', text: 'Ideas for a birthday plan in my city' },
  { emoji: '📌', text: 'What should I save for my next trip?' },
  { emoji: '🌍', text: 'Suggest a city I haven\'t explored yet' },
];

/* ── Tiny markdown renderer (bold + newlines only) ─────── */
// The output goes to dangerouslySetInnerHTML, so it MUST be escaped first.
// Without this, any < > in a message became live markup in the app's own
// origin — where the JWT is kept in localStorage. It applies to the assistant's
// streamed reply as much as to what the user typed.
//
// Escape first, then insert our own tags: the markup we add below is the only
// markup that can survive.
function escapeHtml(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMd(text) {
  return escapeHtml(text)
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br/>');
}

export default function InnkeeperChat() {
  const { t } = useTheme();
  const { user } = useAuth();

  const [open, setOpen]           = useState(false);
  const [history, setHistory]     = useState([]);   // [{role,content}]
  const [input, setInput]         = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamBuf, setStreamBuf] = useState('');   // accumulating streamed tokens
  const [error, setError]         = useState('');
  const [unread, setUnread]       = useState(false);

  // One-time permission before anything is sent to the AI provider (Apple
  // 5.1.2(i), and what the privacy policy promises). Stored per member, so a
  // shared browser does not carry one person's consent over to another.
  const consentKey = user?.id ? `di_innkeeper_ai_ok_${user.id}` : null;
  const [aiOk, setAiOk] = useState(false);
  useEffect(() => {
    setAiOk(!!consentKey && localStorage.getItem(consentKey) === '1');
  }, [consentKey]);
  // Hidden until the server confirms an AI key is configured, so members never
  // meet a feature that cannot answer. Errors count as "not available".
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!user?.id) { setAvailable(false); return undefined; }
    let live = true;
    api.get('/sommelier/status')
      .then((r) => { if (live) setAvailable(!!r.data?.available); })
      .catch(() => { if (live) setAvailable(false); });
    return () => { live = false; };
  }, [user?.id]);

  const allowAi = () => {
    if (consentKey) localStorage.setItem(consentKey, '1');
    setAiOk(true);
  };

  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);
  const readerRef  = useRef(null);   // abort handle

  /* ── scroll to bottom whenever messages change ─────── */
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history, streamBuf]);

  /* ── focus input when panel opens ──────────────────── */
  useEffect(() => {
    if (open) {
      setUnread(false);
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [open]);

  /* ── cleanup on unmount ─────────────────────────────── */
  useEffect(() => () => readerRef.current?.cancel?.(), []);

  const token = localStorage.getItem('di_token');

  const sendMessage = useCallback(async (text) => {
    const msg = (text || input).trim();
    if (!msg || streaming || !aiOk) return;

    setInput('');
    setError('');
    const userMsg = { role: 'user', content: msg };
    const newHistory = [...history, userMsg];
    setHistory(newHistory);
    setStreaming(true);
    setStreamBuf('');

    try {
      const BASE = import.meta.env.VITE_API_URL
        ? `${import.meta.env.VITE_API_URL}/api`
        : '/api';

      const res = await fetch(`${BASE}/sommelier/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ message: msg, history: history.slice(-10) }),
      });

      /* non-streaming fallback (no API key) */
      if (res.headers.get('content-type')?.includes('application/json')) {
        const data = await res.json();
        const assistantMsg = { role: 'assistant', content: data.content || data.error || 'No response.' };
        setHistory(h => [...h, assistantMsg]);
        setStreaming(false);
        if (!open) setUnread(true);
        return;
      }

      /* SSE stream */
      const reader = res.body.getReader();
      readerRef.current = reader;
      const decoder = new TextDecoder();
      let full = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (!raw) continue;
          try {
            const payload = JSON.parse(raw);
            if (payload.token) {
              full += payload.token;
              setStreamBuf(full);
            } else if (payload.done) {
              const assistantMsg = { role: 'assistant', content: full };
              setHistory(h => [...h, assistantMsg]);
              setStreamBuf('');
              if (!open) setUnread(true);
            } else if (payload.error) {
              setError(payload.error);
            }
          } catch { /* skip */ }
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError('Connection lost. Please try again.');
      }
    } finally {
      setStreaming(false);
      setStreamBuf('');
    }
  }, [input, history, streaming, token, open, aiOk]);

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const clearChat = () => { setHistory([]); setStreamBuf(''); setError(''); };

  /* ── display messages: committed + current stream ──── */
  const allMessages = [
    ...history,
    ...(streamBuf ? [{ role: 'assistant', content: streamBuf, streaming: true }] : []),
  ];

  if (!available) return null;

  /* ───────────────────────────────────────────────────── */
  return (
    <>
      {/* ── Floating trigger button ───────────────────── */}
      <button
        onClick={() => setOpen(v => !v)}
        title="Ask the Innkeeper"
        style={{
          position: 'fixed',
          bottom: 80,           /* above mobile bottom nav */
          right: 20,
          zIndex: 1200,
          width: 52,
          height: 52,
          borderRadius: '50%',
          border: 'none',
          cursor: 'pointer',
          background: 'linear-gradient(135deg, #f5a623, #e8870a)',
          boxShadow: open
            ? '0 0 0 3px rgba(245,166,35,0.4), 0 8px 24px rgba(245,166,35,0.35)'
            : '0 4px 16px rgba(245,166,35,0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 22,
          transition: 'transform 0.2s, box-shadow 0.2s',
          transform: open ? 'scale(1.05)' : 'scale(1)',
        }}
      >
        {open ? '✕' : '✨'}
        {unread && !open && (
          <span style={{
            position: 'absolute', top: 4, right: 4,
            width: 10, height: 10, borderRadius: '50%',
            background: '#ef4444',
            border: `2px solid ${t.bg}`,
          }} />
        )}
      </button>

      {/* ── Chat panel ───────────────────────────────── */}
      {open && (
        <div
          style={{
            position: 'fixed',
            bottom: 144,
            right: 20,
            zIndex: 1199,
            width: 'min(400px, calc(100vw - 40px))',
            height: 'min(580px, calc(100vh - 200px))',
            background: t.card,
            border: `1px solid ${t.border}`,
            borderRadius: 20,
            boxShadow: t.shadowLg,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            animation: 'innkeeperIn 0.25s cubic-bezier(0.34,1.56,0.64,1)',
          }}
        >
          {/* Header */}
          <div style={{
            padding: '14px 16px',
            background: 'linear-gradient(135deg, #f5a623 0%, #e8870a 100%)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexShrink: 0,
          }}>
            <span style={{ fontSize: 26 }}>✨</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, color: '#fff', fontSize: 15, lineHeight: 1.2 }}>
                The Innkeeper
              </div>
              <div style={{ color: 'rgba(255,255,255,0.82)', fontSize: 11 }}>
                {streaming
                  ? <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <TypingDots /> Thinking…
                    </span>
                  : 'Your guide to places worth going'}
              </div>
            </div>
            {history.length > 0 && (
              <button
                onClick={clearChat}
                title="Clear chat"
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  borderRadius: 8,
                  color: '#fff',
                  cursor: 'pointer',
                  padding: '4px 9px',
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                Clear
              </button>
            )}
          </div>

          {/* Messages */}
          <div style={{
            flex: 1,
            overflowY: 'auto',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}>
            {/* Welcome state */}
            {allMessages.length === 0 && (
              <div style={{ animation: 'fadeInUp 0.3s ease' }}>
                <div style={{
                  textAlign: 'center',
                  padding: '16px 8px 12px',
                  color: t.textSub,
                }}>
                  <div style={{ fontSize: 36, marginBottom: 8 }}>🧭</div>
                  <div style={{ fontWeight: 600, fontSize: 14, color: t.text, marginBottom: 4 }}>
                    Welcome, {user?.name?.split(' ')[0] || 'there'}
                  </div>
                  <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                    I know the places you've rated, visited and saved. Ask me where to go next.
                  </div>
                </div>

                {!aiOk ? (
                  <div role="region" aria-label="Allow the Innkeeper" style={{
                    background: t.accentSoft, border: `1px solid ${t.vibeBorder}`, borderRadius: 14,
                    padding: '12px 14px', fontSize: 12, lineHeight: 1.55, color: t.text,
                  }}>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>Before we start</div>
                    To answer, the Innkeeper sends your name and headline, the places you've rated (with
                    your notes), visited and saved, and your messages to Anthropic, an AI provider. Nothing
                    is sent until you allow it.{' '}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: t.accent }}>Privacy policy</a>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <button onClick={allowAi} style={{
                        flex: 1, padding: '8px 10px', borderRadius: 10, border: 'none', cursor: 'pointer',
                        background: t.accent, color: '#fff', fontWeight: 700, fontSize: 12,
                      }}>Allow and continue</button>
                      <button onClick={() => setOpen(false)} style={{
                        flex: 1, padding: '8px 10px', borderRadius: 10, cursor: 'pointer',
                        background: 'none', border: `1px solid ${t.border}`, color: t.textSub, fontSize: 12,
                      }}>Not now</button>
                    </div>
                  </div>
                ) : (
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 7,
                  marginTop: 4,
                }}>
                  {SUGGESTIONS.map((s, i) => (
                    <button
                      key={i}
                      onClick={() => sendMessage(s.text)}
                      style={{
                        background: t.accentSoft,
                        border: `1px solid ${t.vibeBorder}`,
                        borderRadius: 20,
                        padding: '6px 11px',
                        fontSize: 12,
                        color: t.text,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = t.accentSoftHover}
                      onMouseLeave={e => e.currentTarget.style.background = t.accentSoft}
                    >
                      <span>{s.emoji}</span>
                      <span>{s.text}</span>
                    </button>
                  ))}
                </div>
                )}
              </div>
            )}

            {/* Chat bubbles */}
            {allMessages.map((msg, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
                  gap: 8,
                  alignItems: 'flex-end',
                  animation: 'fadeInUp 0.2s ease',
                }}
              >
                {msg.role === 'assistant' && (
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%',
                    background: 'linear-gradient(135deg, #f5a623, #e8870a)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 14, flexShrink: 0, marginBottom: 2,
                  }}>
                    ✨
                  </div>
                )}
                <div style={{
                  maxWidth: '80%',
                  padding: '9px 13px',
                  borderRadius: msg.role === 'user'
                    ? '18px 18px 4px 18px'
                    : '18px 18px 18px 4px',
                  background: msg.role === 'user'
                    ? 'linear-gradient(135deg, #f5a623, #e8870a)'
                    : t.cardAlt,
                  color: msg.role === 'user' ? '#fff' : t.text,
                  fontSize: 13.5,
                  lineHeight: 1.55,
                  border: msg.role === 'assistant' ? `1px solid ${t.border}` : 'none',
                  boxShadow: t.shadow,
                }}>
                  <span
                    dangerouslySetInnerHTML={{ __html: renderMd(msg.content) }}
                  />
                  {msg.streaming && <BlinkCursor />}
                </div>
              </div>
            ))}

            {/* Error */}
            {error && (
              <div style={{
                background: t.dangerBg,
                border: `1px solid ${t.dangerBorder}`,
                color: t.danger,
                borderRadius: 10,
                padding: '8px 12px',
                fontSize: 12,
              }}>
                ⚠️ {error}
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input row */}
          <div style={{
            padding: '10px 12px',
            borderTop: `1px solid ${t.border}`,
            display: 'flex',
            gap: 8,
            alignItems: 'flex-end',
            flexShrink: 0,
            background: t.card,
          }}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder="Ask about a place, a plan, a city…"
              rows={1}
              disabled={streaming || !aiOk}
              style={{
                flex: 1,
                background: t.inputBg,
                border: `1px solid ${t.border}`,
                borderRadius: 12,
                padding: '9px 12px',
                fontSize: 13,
                color: t.text,
                resize: 'none',
                outline: 'none',
                fontFamily: 'inherit',
                lineHeight: 1.4,
                maxHeight: 90,
                overflowY: 'auto',
                transition: 'border-color 0.15s',
              }}
              onFocus={e => e.target.style.borderColor = '#f5a623'}
              onBlur={e => e.target.style.borderColor = t.border}
              onInput={e => {
                e.target.style.height = 'auto';
                e.target.style.height = Math.min(e.target.scrollHeight, 90) + 'px';
              }}
            />
            <button
              onClick={() => sendMessage()}
              disabled={streaming || !aiOk || !input.trim()}
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                border: 'none',
                background: streaming || !input.trim()
                  ? t.border
                  : 'linear-gradient(135deg, #f5a623, #e8870a)',
                color: streaming || !input.trim() ? t.textMuted : '#fff',
                cursor: streaming || !input.trim() ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 15,
                flexShrink: 0,
                transition: 'background 0.15s',
              }}
            >
              {streaming ? <TypingDots small /> : '↑'}
            </button>
          </div>

          {/* Footer note */}
          <div style={{
            textAlign: 'center',
            padding: '4px 12px 8px',
            fontSize: 10,
            color: t.textMuted,
            flexShrink: 0,
          }}>
            Powered by Claude · Knows the places you’ve been, saved and rated
          </div>
        </div>
      )}

      {/* ── Panel slide-in keyframe ───────────────────── */}
      <style>{`
        @keyframes innkeeperIn {
          from { opacity: 0; transform: translateY(20px) scale(0.96); }
          to   { opacity: 1; transform: translateY(0)   scale(1); }
        }
      `}</style>
    </>
  );
}

/* ── Micro-components ─────────────────────────────────── */

function TypingDots({ small }) {
  const size = small ? 5 : 6;
  const gap  = small ? 3 : 4;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap }}>
      {[0, 1, 2].map(i => (
        <span
          key={i}
          style={{
            width: size, height: size, borderRadius: '50%',
            background: 'currentColor',
            display: 'inline-block',
            animation: `dot 1.2s ease-in-out ${i * 0.2}s infinite`,
          }}
        />
      ))}
    </span>
  );
}

function BlinkCursor() {
  return (
    <span style={{
      display: 'inline-block',
      width: 2,
      height: '1em',
      background: '#f5a623',
      marginLeft: 2,
      verticalAlign: 'text-bottom',
      animation: 'blink 0.9s step-end infinite',
    }} />
  );
}
