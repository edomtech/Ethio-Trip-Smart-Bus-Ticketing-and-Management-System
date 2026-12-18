import React, { useState, useEffect, useRef } from 'react';
import {
  FaRobot, FaPaperPlane, FaCheckCircle, FaBus, FaTrashAlt, FaArrowRight
} from 'react-icons/fa';
import { aiAPI } from '../../utils/api';
import { toast } from 'react-toastify';
import { useTranslation } from '../../i18n';

const QUICK_PROMPTS = [
  { label: 'Show available buses', query: 'Show me available buses' },
  { label: 'How to book a ticket', query: 'How do I book a bus ticket?' },
  { label: '15-min seat hold policy', query: 'How long are seats held?' },
  { label: 'Chapa, Telebirr & CBE', query: 'How can I pay with Chapa or Telebirr?' },
  { label: 'Cancellation & refund', query: 'What is the cancellation and refund policy?' },
  { label: 'My bookings & tickets', query: 'Show my bookings' },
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

const AIAssistantPage = ({ onSearchExtracted = null }) => {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const triggerSearchEvent = (extractedSearch) => {
    if (!extractedSearch?.origin || !extractedSearch?.destination) return;
    window.dispatchEvent(new CustomEvent('ethiotrip_ai_search', { detail: extractedSearch }));
    window.dispatchEvent(new CustomEvent('ethiotrip_voice_search', { detail: extractedSearch }));
    if (typeof onSearchExtracted === 'function') {
      onSearchExtracted(extractedSearch);
    }
  };

  const handleSend = async (customPrompt) => {
    const query = (typeof customPrompt === 'string' ? customPrompt : input).trim();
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
        "I'm sorry, I couldn't generate a response. Please try asking about bus schedules, seat holds, or payments.";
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
          `Travel Assistant prepared search: ${res.extractedSearch.origin} → ${res.extractedSearch.destination} (${res.extractedSearch.date})`
        );
      }
    } catch (err) {
      const errReply = {
        id: `err-${Date.now()}`,
        sender: 'assistant',
        text: `⚠️ Notice: ${err.message || 'Could not reach Ethio Trip Assistant service.'}`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errReply]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm max-w-[920px] mx-auto font-poppins">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center text-2xl shadow-md shadow-emerald-600/25 shrink-0">
            <FaRobot />
          </div>
          <div>
            <h3 className="m-0 text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
              {t('assistant.title', 'Ethio Trip Smart Travel Assistant')}
              <span className="text-[11px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold px-2.5 py-0.5 rounded-full">
                EN · አማ · OM
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 m-0 mt-0.5">
              Ask about live bus schedules, 15-min seat holds, Chapa/Telebirr/CBE payments, e-tickets, or refunds.
            </p>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 hover:text-rose-600 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer transition"
          >
            <FaTrashAlt className="text-[11px]" />
            <span>{t('common.clear', 'Clear Chat')}</span>
          </button>
        )}
      </div>

      <div className="border border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50 dark:bg-slate-950 min-h-[380px] max-h-[500px] overflow-y-auto p-5 flex flex-col gap-3.5 mb-4">
        {messages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 my-auto">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl mb-3 shadow-inner border border-emerald-200 dark:border-emerald-800/50">
              <FaBus />
            </div>
            <p className="text-base font-extrabold text-slate-800 dark:text-slate-100 m-0">
              {t('assistant.howCanIHelp', 'How can I help you today?')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[360px]">
              {t('assistant.promptEn', 'Type your travel question in English, አማርኛ, or Afaan Oromoo, or pick a quick topic below.')}
            </p>

            <div className="flex flex-wrap justify-center gap-2 mt-5 max-w-xl">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  onClick={() => handleSend(qp.query)}
                  className="text-xs font-bold px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer transition shadow-xs"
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
                className={`max-w-[85%] flex flex-col ${isUser ? 'self-end items-end' : 'self-start items-start'}`}
              >
                <div
                  className={`py-3 px-4 text-xs sm:text-sm shadow-sm break-words ${
                    isUser
                      ? 'bg-emerald-600 text-white rounded-2xl rounded-br-xs font-medium'
                      : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-2xl rounded-bl-xs border border-slate-200/80 dark:border-slate-700/60'
                  }`}
                >
                  {isUser ? m.text : renderFormattedText(m.text)}

                  {m.extractedSearch && (
                    <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-1.5 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                        <FaCheckCircle className="text-xs" />
                        <span>{t('assistant.autoFilled', 'Bus Search Prepared:')}</span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        <strong>{m.extractedSearch.origin}</strong> → <strong>{m.extractedSearch.destination}</strong> on <strong>{m.extractedSearch.date}</strong>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerSearchEvent(m.extractedSearch)}
                        className="mt-0.5 inline-flex items-center justify-between gap-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 rounded-lg px-3 py-1.5 font-bold text-xs hover:bg-emerald-100 transition cursor-pointer"
                      >
                        <span>Open in Bus Search</span>
                        <FaArrowRight className="text-[10px]" />
                      </button>
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 px-1">
                  {m.time}
                </span>
              </div>
            );
          })
        )}

        {loading && (
          <div className="self-start bg-white dark:bg-slate-800 py-3 px-4 rounded-2xl rounded-bl-xs text-xs text-slate-500 dark:text-slate-400 shadow-sm border border-slate-200/80 dark:border-slate-700/60 flex items-center gap-2">
            <div className="w-3.5 h-3.5 border-2 border-slate-300 border-t-emerald-500 rounded-full animate-spin" />
            {t('assistant.searching', 'Searching schedules & knowledge base...')}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex gap-2.5"
      >
        <input
          type="text"
          placeholder={t('assistant.inputPlaceholder', 'Type your travel question in English, አማርኛ, or Afaan Oromoo...')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          className="flex-1 py-3 px-4 border border-slate-300 dark:border-slate-700 rounded-2xl text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="bg-emerald-600 hover:bg-emerald-500 text-white border-none rounded-2xl px-6 font-bold text-xs sm:text-sm flex items-center gap-2 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-md shadow-emerald-600/20 shrink-0"
        >
          <span>{t('assistant.send', 'Send')}</span>
          <FaPaperPlane className="text-xs" />
        </button>
      </form>
    </div>
  );
};

export default AIAssistantPage;
