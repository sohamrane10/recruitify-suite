import { useEffect, useRef, useState } from "react";
import { Bot, CornerDownLeft, LoaderCircle, MessageCircle, Sparkles, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiFetch } from "../lib/api";

const STARTERS = [
  "Where do I screen a CV?",
  "How do I run the 7-minute AI interview?",
  "How do I start a psychometric test?",
  "How do I move a candidate to Offer Stage?",
];

function renderInline(text) {
  // Plain, safe rendering: bold **text** only, no raw HTML.
  const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index} className="font-bold text-white">{part.slice(2, -2)}</strong>;
    }
    return <span key={index}>{part}</span>;
  });
}

export default function ChatbotWidget() {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content: "Hi! I am the Recruitify guide. Ask me where to find a tool or how a feature works.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open, sending]);

  async function send(text) {
    const message = (text ?? input).trim();
    if (!message || sending) return;
    setError("");
    setInput("");
    const history = messages.slice(-10).map(({ role, content }) => ({ role, content }));
    setMessages((prev) => [...prev, { role: "user", content: message }]);
    setSending(true);
    try {
      const data = await apiFetch("/api/assistant/chat", {
        method: "POST",
        body: { message, history, page: location.pathname },
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply || "I could not answer that right now.",
          navigate: data.navigate || "",
          navigateLabel: data.navigate_label || "",
        },
      ]);
    } catch (err) {
      setError(err.message || "The guide could not answer right now.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {open ? (
        <section
          aria-label="Recruitify app guide"
          className="fixed bottom-5 right-4 z-[60] flex h-[min(560px,calc(100vh-6rem))] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0a0a0a]/95 shadow-[0_30px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
        >
          <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-400/35 bg-blue-600/20 text-blue-200">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <strong className="block text-sm font-bold text-white">Recruitify Guide</strong>
              <span className="text-[11px] text-neutral-400">Ask me to navigate the app</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-white/10 hover:text-white"
              aria-label="Close guide"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.map((msg, index) => (
              <div key={index} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "rounded-br-md bg-blue-600 text-white"
                      : "rounded-bl-md border border-white/10 bg-white/[0.05] text-neutral-200"
                  }`}
                >
                  {renderInline(msg.content)}
                  {msg.navigate ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm mt-2.5 w-full"
                      onClick={() => {
                        navigate(msg.navigate);
                        setOpen(false);
                      }}
                    >
                      {msg.navigateLabel || "Open page"}
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
            {sending ? (
              <div className="flex items-center gap-2 text-xs text-neutral-400">
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Thinking…
              </div>
            ) : null}
            {error ? (
              <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-neutral-200" role="alert">
                {error}
              </div>
            ) : null}
          </div>

          {messages.length <= 1 ? (
            <div className="flex flex-wrap gap-1.5 border-t border-white/10 px-4 py-3">
              {STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => send(starter)}
                  className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-neutral-300 transition hover:border-blue-400/50 hover:text-white"
                >
                  {starter}
                </button>
              ))}
            </div>
          ) : null}

          <form
            className="flex items-end gap-2 border-t border-white/10 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <label htmlFor="app-guide-input" className="sr-only">Message the guide</label>
            <textarea
              id="app-guide-input"
              rows={1}
              className="input max-h-24 min-h-[42px] resize-none py-2.5"
              placeholder="Ask about any feature or page…"
              value={input}
              maxLength={2000}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
            />
            <button type="submit" className="btn btn-primary h-[42px] px-3.5" disabled={sending || !input.trim()} aria-label="Send message">
              <CornerDownLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-5 right-5 z-[60] flex h-13 items-center gap-2 rounded-full border border-blue-400/40 bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-[0_18px_45px_rgba(29,59,255,0.4)] transition hover:-translate-y-0.5 hover:bg-blue-500"
        aria-label={open ? "Close Recruitify guide" : "Open Recruitify guide"}
      >
        {open ? <X className="h-4.5 w-4.5" aria-hidden="true" /> : <MessageCircle className="h-4.5 w-4.5" aria-hidden="true" />}
        <span className="hidden sm:inline">{open ? "Close" : "Ask Guide"}</span>
      </button>
    </>
  );
}
