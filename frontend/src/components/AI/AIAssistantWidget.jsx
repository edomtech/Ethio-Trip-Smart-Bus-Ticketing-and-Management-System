import React, { useState, useRef, useEffect } from 'react';
import {
  FaRobot, FaTimes, FaPaperPlane, FaBus, FaArrowRight,
  FaCheckCircle, FaTrashAlt
} from 'react-icons/fa';
import { aiAPI } from '../../utils/api';
import { toast } from 'react-toastify';
import { useTranslation } from '../../i18n';

const QUICK_PROMPTS = [
  { label: 'Available buses', query: 'Show me available buses' },
  { label: 'How to book', query: 'How do I book a bus ticket?' },
  { label: '15-min seat hold', query: 'How long are seats held?' },
  { label: 'Chapa & Telebirr', query: 'How can I pay with Chapa or Telebirr?' },
  { label: 'Refund policy', query: 'What is the cancellation and refund policy?' },
];

const renderFormattedText = (text) => {
  if (!text) return null;
  return text.split('\n').map((line, idx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((seg, i) => {
      if (seg.startsWith('**') && seg.endsWith('**')) {
        return <strong key={i} className="font-extrabold">{seg.slice(2, -2)}</strong>;
      }
      if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
        return <em key={i} className="italic">{seg.slice(1, -1)}</em>;
      }
      return <React.Fragment key={i}>{seg}</React.Fragment>;
    });
    return (
      <div key={idx} className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}>
        {parts}
      </div>
    );
  });
};

const AIAssistantWidget = () => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen, loading]);

  const triggerSearchEvent = (extractedSearch) => {
    if (!extractedSearch?.origin || !extractedSearch?.destination) return;
    window.dispatchEvent(
      new CustomEvent('ethiotrip_ai_search', { detail: extractedSearch })
    );
    window.dispatchEvent(
      new CustomEvent('ethiotrip_voice_search', { detail: extractedSearch })
    );
  };

  const handleSend = async (textToSend) => {
    const query = (typeof textToSend === 'string' ? textToSend : input).trim();
    if (!query || loading) return;

    const historyPayload = messages.slice(-6).map((m) => ({
      role: m.sender === 'user' ? 'user' : 'model',
      content: m.text,
    }));

    const userMsg = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: query,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await aiAPI.ask(query, historyPayload);
      const botReply =
        res?.reply ||
        "I'm sorry, I couldn't generate a response. Please try asking about bus schedules, seat holds, tickets, or payments.";

      const botMsg = {
        id: `a-${Date.now()}`,
        sender: 'assistant',
        text: botReply,
        extractedSearch: res?.extractedSearch || null,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, botMsg]);

      if (res?.extractedSearch?.origin && res?.extractedSearch?.destination) {
        triggerSearchEvent(res.extractedSearch);
        toast.success(
          `Travel Assistant auto-filled search: ${res.extractedSearch.origin} → ${res.extractedSearch.destination} (${res.extractedSearch.date})`
        );
      }
    } catch (err) {
      const errorMsg = {
        id: `err-${Date.now()}`,
        sender: 'assistant',
        text: `⚠️ **Notice:** ${err.message || 'Unable to reach assistant. Please try again.'}`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="fixed bottom-6 right-6 z-[9999] flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-label="Open Ethio Trip Travel Assistant"
          title="Ask Ethio Trip Travel Assistant"
          className="flex items-center gap-2.5 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 text-white border-2 border-white/40 rounded-full px-5 py-3 shadow-xl shadow-emerald-600/35 hover:-translate-y-0.5 hover:shadow-2xl hover:scale-[1.02] cursor-pointer font-bold text-sm tracking-wide transition-all duration-200 font-poppins"
        >
          <div className="w-8 h-8 rounded-full bg-white text-emerald-600 flex items-center justify-center text-base shadow-sm">
            <FaRobot />
          </div>
          <span>{t('assistant.askMe', 'Ask Me')}</span>
          <span className="bg-emerald-50 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full uppercase">
            {t('assistant.smartHelp', 'AI HELP')}
          </span>
        </button>
      </div>

      {isOpen && (
        <div className="fixed bottom-24 right-6 w-[410px] max-w-[calc(100vw-28px)] h-[575px] max-h-[calc(100vh-120px)] bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden z-[10000] font-poppins transition-colors">
          <div className="bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-700 text-white px-5 py-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-xl shadow-inner shrink-0">
                <FaRobot />
              </div>
              <div className="min-w-0">
                <h4 className="m-0 text-sm font-extrabold tracking-tight flex items-center gap-2 truncate">
                  Ethio Trip Assistant
                  <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-bold shrink-0">
                    EN · አማ · OM
                  </span>
                </h4>
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-100 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-300 inline-block animate-pulse" />
                  <span>Instant Schedule & Policy Answers</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  aria-label="Clear conversation"
                  title="Clear chat"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition text-xs"
                >
                  <FaTrashAlt />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close Assistant"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition"
              >
                <FaTimes />
              </button>
            </div>
          </div>

          <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-3 bg-slate-50 dark:bg-slate-950">
            {messages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-4 my-auto">
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl mb-3 shadow-inner border border-emerald-200 dark:border-emerald-800/50">
                  <FaBus />
                </div>
                <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100 m-0">
                  {t('assistant.welcomeTitle', 'How can I help with your trip?')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[280px] leading-relaxed">
                  {t('assistant.welcomeSub', 'Ask in English, አማርኛ, or Afaan Oromoo about schedules, 15-min holds, Chapa payments, tickets, or refunds.')}
                </p>

                <div className="flex flex-wrap justify-center gap-1.5 mt-4">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp.label}
                      type="button"
                      onClick={() => handleSend(qp.query)}
                      className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer transition shadow-xs"
                    >
                      {qp.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => {
                const isUser = m.sender === 'user';
                return (
                  <div
                    key={m.id}
                    className={`max-w-[88%] flex flex-col ${isUser ? 'self-end items-end' : 'self-start items-start'}`}
                  >
                    <div
                      className={`px-3.5 py-2.5 text-xs sm:text-[13px] shadow-sm break-words ${
                        isUser
                          ? 'bg-emerald-600 text-white rounded-2xl rounded-br-xs font-medium'
                          : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-2xl rounded-bl-xs border border-slate-200/80 dark:border-slate-700/60'
                      }`}
                    >
                      {isUser ? m.text : renderFormattedText(m.text)}

                      {m.extractedSearch && (
                        <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-1.5 text-[11px]">
                          <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                            <FaCheckCircle className="text-xs shrink-0" />
                            <span>Bus Search Ready:</span>
                          </div>
                          <div className="text-slate-600 dark:text-slate-300">
                            <strong>{m.extractedSearch.origin}</strong> → <strong>{m.extractedSearch.destination}</strong> ({m.extractedSearch.date})
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              triggerSearchEvent(m.extractedSearch);
                              setIsOpen(false);
                            }}
                            className="mt-0.5 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 rounded-lg px-2.5 py-1.5 font-bold text-[11px] flex items-center justify-between hover:bg-emerald-100 transition cursor-pointer"
                          >
                            <span>View Matching Buses</span>
                            <FaArrowRight className="text-[10px]" />
                          </button>
                        </div>
                      )}
                    </div>
                    <span className="mt-1 px-1 text-[10px] text-slate-400">{m.time}</span>
                  </div>
                );
              })
            )}

            {loading && (
              <div className="self-start bg-white dark:bg-slate-800 px-3.5 py-2.5 rounded-2xl rounded-bl-xs flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shadow-sm border border-slate-200/80 dark:border-slate-700/60">
                <div className="w-3.5 h-3.5 border-2 border-slate-300 border-t-emerald-500 rounded-full animate-spin" />
                <span>Searching schedules &amp; knowledge base...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 px-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              placeholder={t('assistant.inputPlaceholder', 'Ask in English, አማርኛ, or Afaan Oromoo...')}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              className="flex-1 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-full px-4 py-2.5 text-xs sm:text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send Message"
              className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shadow-md shadow-emerald-600/25 transition shrink-0"
            >
              <FaPaperPlane className="text-xs" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

export default AIAssistantWidget;
