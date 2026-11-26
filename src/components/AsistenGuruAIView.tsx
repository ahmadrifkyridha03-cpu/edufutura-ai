import React, { useState, useEffect } from "react";
import { Bot, Send, User, Sparkles, Copy, Check, Loader2, Zap, RotateCcw } from "lucide-react";
import { ChatMessage, Pengaturan } from "../types";

interface AsistenGuruAIViewProps {
  config: Pengaturan;
}

export const AsistenGuruAIView: React.FC<AsistenGuruAIViewProps> = ({ config }) => {
  const cacheKey = `edufutura_cache_chat_v1_${(config.Nama_Guru || "default").replace(/\s+/g, "_")}`;

  const createWelcomeMessage = (): ChatMessage => ({
    id: "1",
    sender: "assistant",
    text: `Halo ${config.Nama_Guru ? `Bapak/Ibu ${config.Nama_Guru}` : "Bapak/Ibu Guru"}. Saya adalah Asisten Guru EduFutura AI. Saya siap membantu menyusun instrumen asesmen HOTS, draf komunikasi orang tua, diferensiasi pembelajaran Kurikulum Merdeka, hingga narasi capaian rapor siswa. Apa yang ingin Anda rancang hari ini?`,
    timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [createWelcomeMessage()];
  });
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(cacheKey, JSON.stringify(messages.slice(-40)));
    } catch {}
  }, [messages, cacheKey]);

  const handleResetChat = () => {
    const fresh = [createWelcomeMessage()];
    setMessages(fresh);
    try {
      localStorage.removeItem(cacheKey);
    } catch {}
  };

  const quickPrompts = [
    { label: "Soal HOTS SMP", text: "Buatkan 5 contoh soal HOTS pilihan ganda + kunci jawaban untuk siswa SMP materi berpikir kritis." },
    { label: "Pesan Santun Ortu", text: "Draft pesan WhatsApp santun dan profesional ke orang tua murid tentang pemantauan kehadiran siswa." },
    { label: "Diferensiasi Kelas", text: "Beri 3 ide aktivitas pembelajaran berdiferensiasi (konten, proses, produk) yang interaktif di kelas." },
    { label: "Narasi Rapor Positif", text: "Buatkan contoh kalimat catatan wali kelas untuk rapor yang konstruktif dan memotivasi siswa." }
  ];

  const cleanAiText = (str: string): string => {
    if (!str) return "";
    return str
      .replace(/```[a-zA-Z]*\n?/g, "")
      .replace(/```/g, "")
      .replace(/^`+|`+$/g, "")
      .trim();
  };

  const handleSend = async (textToSend?: string) => {
    const query = textToSend || input;
    if (!query.trim() || loading) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: "user",
      text: query.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai/chat-asisten", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: query.trim(),
          context: {
            guru: config.Nama_Guru,
            sekolah: config.Nama_Sekolah
          }
        })
      });

      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/json")) {
        throw new Error(
          res.status === 504
            ? "Waktu respons asisten AI melebihi batas (timeout). Silakan coba ajukan pertanyaan kembali."
            : "Layanan asisten AI sedang sibuk. Silakan coba sesaat lagi."
        );
      }

      const data = await res.json();
      if (data.status === "success") {
        const assistantMsg: ChatMessage = {
          id: (Date.now() + 1).toString(),
          sender: "assistant",
          text: cleanAiText(data.reply),
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } else {
        throw new Error(data.message || "Gagal mendapatkan respon.");
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          sender: "assistant",
          text: "Maaf, terjadi kendala saat menghubungi layanan asisten AI. Silakan coba lagi.",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="bg-white dark:bg-[#131824] rounded-2xl shadow-xs border border-[#d8e1e6] dark:border-slate-800 flex flex-col h-[82vh] overflow-hidden">
      {/* Header Asisten AI */}
      <div className="p-4 bg-[#f7f9fa] dark:bg-slate-900/90 flex items-center justify-between shrink-0 border-b border-[#d8e1e6] dark:border-slate-800">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-[#0d7480] dark:bg-teal-600 flex items-center justify-center text-white shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm font-display tracking-tight text-[#1f3038] dark:text-white">
              Asisten Guru AI
            </h2>
            <p className="text-[11px] text-[#51636c] dark:text-slate-400">
              Konsultasi pedagogi, penyusunan soal HOTS, dan komunikasi orang tua
            </p>
          </div>
        </div>

        {/* Live Status & Reset Control */}
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-[#d8e1e6] dark:border-slate-700 text-[11px] font-medium text-[#51636c] dark:text-slate-300">
            <span className={`w-2 h-2 rounded-full ${loading ? "bg-amber-500" : "bg-emerald-500"}`} />
            <span>{loading ? "Sedang menyusun..." : "Siap membantu"}</span>
          </div>
          {messages.length > 1 && (
            <button
              type="button"
              onClick={handleResetChat}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#ecf0f2] dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#d8e1e6] dark:border-slate-700 text-[11px] font-semibold text-[#51636c] dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
              title="Mulai percakapan baru"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset Chat</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Prompts Bar */}
      <div className="p-3 bg-white dark:bg-[#131824] border-b border-[#d8e1e6] dark:border-slate-800 flex items-center gap-2 overflow-x-auto custom-scrollbar shrink-0">
        <div className="flex items-center gap-1 text-[11px] font-semibold text-[#0d7480] dark:text-teal-400 shrink-0 ml-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Contoh cepat:</span>
        </div>
        {quickPrompts.map((p, idx) => (
          <button
            type="button"
            key={idx}
            onClick={() => handleSend(p.text)}
            disabled={loading}
            className="px-3 py-1.5 bg-[#f7f9fa] hover:bg-teal-50 dark:bg-slate-800/70 dark:hover:bg-teal-950/50 border border-[#d8e1e6] dark:border-slate-700 hover:border-[#0d7480]/40 text-[#1f3038] dark:text-slate-200 rounded-xl text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50 flex items-center gap-1.5 shrink-0"
          >
            <Zap className="w-3 h-3 text-[#0d7480] dark:text-teal-400" />
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      {/* Chat Messages Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar bg-[#f7f9fa] dark:bg-[#0a0d14]">
        {messages.map((m) => {
          const isAsst = m.sender === "assistant";
          return (
            <div
              key={m.id}
              className={`flex items-start space-x-3 max-w-3xl ${
                isAsst ? "mr-auto" : "ml-auto flex-row-reverse space-x-reverse"
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                  isAsst
                    ? "bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-400 border border-teal-200 dark:border-teal-800"
                    : "bg-[#0d7480] dark:bg-teal-600 text-white"
                }`}
              >
                {isAsst ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
              </div>

              <div
                className={`p-4 rounded-2xl text-xs leading-relaxed space-y-2 relative group shadow-xs transition-colors ${
                  isAsst
                    ? "bg-white dark:bg-[#131824] text-[#1f3038] dark:text-slate-100 border border-[#d8e1e6] dark:border-slate-800"
                    : "bg-[#0d7480] dark:bg-teal-600 text-white font-medium"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.text}</p>
                <div className={`flex items-center justify-between pt-1.5 border-t text-[10px] font-mono ${
                  isAsst 
                    ? "border-slate-200/60 dark:border-white/5 text-slate-400 dark:text-slate-400" 
                    : "border-white/20 text-teal-50"
                }`}>
                  <span>{m.timestamp}</span>
                  {isAsst && (
                    <button
                      onClick={() => handleCopy(m.text, m.id)}
                      className="p-1 text-slate-400 hover:text-[#0d7480] dark:hover:text-teal-400 rounded transition-colors cursor-pointer"
                      title="Salin Teks Jawaban"
                    >
                      {copiedId === m.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center space-x-2.5 p-3.5 rounded-2xl bg-white dark:bg-[#131824] border border-[#d8e1e6] dark:border-slate-800 text-[#0d7480] dark:text-teal-300 text-xs w-fit font-medium shadow-xs">
            <Loader2 className="w-4 h-4 animate-spin text-[#0d7480] dark:text-teal-400 shrink-0" />
            <span>Sedang menyusun jawaban...</span>
          </div>
        )}
      </div>

      {/* Input Footer */}
      <div className="p-3.5 bg-white/95 dark:bg-[#131824]/95 border-t border-[#d8e1e6] dark:border-slate-800 shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center space-x-2"
        >
          <input
            type="text"
            placeholder="Tanyakan analisis capaian siswa, rancangan modul, atau pesan orang tua..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="flex-1 px-4 py-2.5 text-xs border rounded-xl bg-[#f7f9fa] dark:bg-slate-950 border-[#d8e1e6] dark:border-slate-700/80 text-[#1f3038] dark:text-white outline-none focus:border-[#0d7480] focus:ring-2 focus:ring-[#0d7480]/20 transition-colors placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-40 text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer transition-colors shrink-0 min-h-[40px]"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </form>
      </div>
    </div>
  );
};

