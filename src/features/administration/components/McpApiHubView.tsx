import React, { useState, useEffect, useRef } from 'react';
import {
  Bot,
  Sparkles,
  Send,
  RefreshCw,
  Trash2,
  History,
  Plus,
  MessageSquare,
  ChevronRight,
  Pencil,
  Check,
  X,
  Clock
} from 'lucide-react';
import { api } from '../../../lib/api';
import { useAutoHideScrollbar } from '../../../lib/useAutoHideScrollbar';
import { ChatSession, AdminRole, AdminAccount } from '../../../types';
import { getCurrentUserName } from '../../../lib/currentUser';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { useLanguage } from '../../../providers/LanguageProvider';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: any[];
}

interface McpApiHubViewProps {
  /** Vai trò hiện tại — dùng để gắn người tạo phiên trò chuyện (audit). */
  currentRole?: AdminRole;
  /** Danh sách tài khoản quản trị — dùng để suy ra tên người tạo theo vai trò. */
  accounts?: AdminAccount[];
  /** Tài khoản đang đăng nhập — ưu tiên dùng để gắn người tạo (audit). */
  loggedInAccount?: AdminAccount | null;
  sessionId?: string | null;
  onNavigateToSession?: (sessionId: string | null) => void;
  onInvalidSession?: () => void;
}

export const McpApiHubView: React.FC<McpApiHubViewProps> = ({
  currentRole = 'super_admin',
  accounts = [],
  loggedInAccount,
  sessionId,
  onNavigateToSession,
  onInvalidSession
}) => {
  const { t, language } = useLanguage();
  const welcomeMessage: Message = {
    role: 'assistant',
    content: t('mcp.welcome')
  };
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';
  // Người tạo phiên (audit): ưu tiên tài khoản đang đăng nhập.
  const currentUserName = getCurrentUserName(currentRole as AdminRole, accounts, loggedInAccount);
  const chatSessionStorageKey = `it_asset_ai_session:${loggedInAccount?.username || currentUserName}`;

  const [activeSubTab, setActiveSubTab] = useState<'chat' | 'history' | 'rest_api'>('chat');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<Message[]>([welcomeMessage]);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [externalApiStatus, setExternalApiStatus] = useState<{ enabled: boolean; keyConfigured: boolean } | null>(null);
  const [externalApiStatusError, setExternalApiStatusError] = useState('');
  const [externalApiSaving, setExternalApiSaving] = useState(false);
  const canManageExternalApi = currentRole === 'super_admin';

  // Chat session (audit) state
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [hasLoadedSessions, setHasLoadedSessions] = useState(false);

  // History management state
  const [viewingSession, setViewingSession] = useState<ChatSession | null>(null);
  const [viewingMessages, setViewingMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [sessionToDelete, setSessionToDelete] = useState<ChatSession | null>(null);

  // Refs: auto-scroll + auto-grow textarea + auto-hide scrollbar
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeSessionLoadRef = useRef(0);
  const messagesScrollRef = useAutoHideScrollbar<HTMLDivElement>();
  const historyScrollRef = useAutoHideScrollbar<HTMLDivElement>();

  useEffect(() => {
    if (!canManageExternalApi || activeSubTab !== 'rest_api') return;
    let cancelled = false;
    setExternalApiStatusError('');
    api.getExternalApiStatus()
      .then(status => { if (!cancelled) setExternalApiStatus(status); })
      .catch(error => { if (!cancelled) setExternalApiStatusError(error.message || t('mcp.rest.statusError')); });
    return () => { cancelled = true; };
  }, [activeSubTab, canManageExternalApi, t]);

  const handleToggleExternalApi = async () => {
    if (!externalApiStatus) return;
    setExternalApiSaving(true);
    setExternalApiStatusError('');
    try {
      const result = await api.setExternalApiEnabled(!externalApiStatus.enabled);
      setExternalApiStatus(status => status ? { ...status, enabled: result.enabled } : status);
    } catch (error) {
      setExternalApiStatusError(error instanceof Error ? error.message : t('mcp.rest.statusError'));
    } finally {
      setExternalApiSaving(false);
    }
  };

  // Tải danh sách phiên trò chuyện từ CSDL (audit)
  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const data = await api.getChatSessions();
      setSessions(data);
      return data;
    } catch {
      return [];
    } finally {
      setLoadingSessions(false);
      setHasLoadedSessions(true);
    }
  };

  // Khởi tạo: tải phiên gần nhất hoặc tạo phiên mới
  useEffect(() => {
    (async () => {
      const data = await loadSessions();
      const requestedSession = sessionId ? data.find(session => session.id === sessionId) : undefined;
      if (requestedSession) {
        await openSession(requestedSession, false);
        return;
      }
      const savedSessionId = localStorage.getItem(chatSessionStorageKey);
      const savedSession = savedSessionId ? data.find(session => session.id === savedSessionId) : undefined;
      if (savedSession) {
        await openSession(savedSession, false);
      } else if (data.length > 0) {
        await openSession(data[0], false);
      } else {
        await startNewSession();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSessionStorageKey]);

  // Tự động cuộn xuống cuối khi có tin nhắn mới hoặc đang chờ AI
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isAiLoading]);

  // Tự động giãn chiều cao textarea theo nội dung (tối đa ~120px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [prompt]);

  /** Mở một phiên trò chuyện đã lưu (nạp tin nhắn từ CSDL). */
  const openSession = async (session: ChatSession, updateUrl = true) => {
    const loadId = ++activeSessionLoadRef.current;
    setCurrentSessionId(session.id);
    localStorage.setItem(chatSessionStorageKey, session.id);
    setActiveSubTab('chat');
    if (updateUrl) onNavigateToSession?.(session.id);
    setLoadingMessages(true);
    try {
      const msgs = await api.getChatSessionMessages(session.id);
      if (loadId === activeSessionLoadRef.current) {
        setMessages(msgs.length > 0 ? msgs.map(m => ({ role: m.role, content: m.content, toolCalls: m.toolCalls })) : [welcomeMessage]);
      }
    } catch {
      if (loadId === activeSessionLoadRef.current) setMessages([welcomeMessage]);
    } finally {
      if (loadId === activeSessionLoadRef.current) setLoadingMessages(false);
    }
  };

  useEffect(() => {
    if (!sessionId || !hasLoadedSessions) return;
    if (sessionId === currentSessionId) return;
    const session = sessions.find(item => item.id === sessionId);
    if (!session) {
      onInvalidSession?.();
      return;
    }
    if (session.id !== currentSessionId) {
      void openSession(session, false);
    }
  }, [sessionId, hasLoadedSessions, sessions, currentSessionId]);

  /** Tạo phiên trò chuyện mới và lưu tin nhắn chào vào CSDL. */
  const startNewSession = async () => {
    try {
      const session = await api.createChatSession({ title: t('mcp.session.new'), createdBy: currentUserName });
      setCurrentSessionId(session.id);
      localStorage.setItem(chatSessionStorageKey, session.id);
      onNavigateToSession?.(session.id);
      setMessages([welcomeMessage]);
      await api.addChatMessage(session.id, { role: 'assistant', content: welcomeMessage.content });
      await loadSessions();
      setActiveSubTab('chat');
    } catch {
      setMessages([welcomeMessage]);
    }
  };

  const handleSendAiPrompt = async (textToSend?: string) => {
    const q = textToSend || prompt;
    if (!q.trim() || isAiLoading) return;

    const userMsg: Message = { role: 'user', content: q };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setPrompt('');
    setIsAiLoading(true);

    // Lưu tin nhắn người dùng vào CSDL (audit)
    if (currentSessionId) {
      api.addChatMessage(currentSessionId, { role: 'user', content: q }).catch(() => {});
    }

    try {
      const res = await api.askAiCopilot(q, updatedMessages);
      const assistantMsg: Message = {
        role: 'assistant',
        content: res.reply || res.answer || t('mcp.response.success'),
        toolCalls: res.toolCallsExecuted || res.toolCalls
      };
      setMessages(prev => [...prev, assistantMsg]);

      // Lưu phản hồi AI vào CSDL (audit)
      if (currentSessionId) {
        api.addChatMessage(currentSessionId, {
          role: 'assistant',
          content: assistantMsg.content,
          toolCalls: assistantMsg.toolCalls
        }).then(() => {
          // Đặt tiêu đề phiên theo câu hỏi đầu tiên nếu còn mặc định
          const current = sessions.find(s => s.id === currentSessionId);
          if (current && (current.title === t('mcp.session.new') || current.title === 'Cuộc trò chuyện mới')) {
            const newTitle = q.length > 60 ? q.slice(0, 60) + '…' : q;
            api.updateChatSessionTitle(currentSessionId, newTitle).then(() => loadSessions());
          } else {
            loadSessions();
          }
        }).catch(() => {});
      }
    } catch (err: any) {
      const errMsg = `${t('mcp.error.call')}: ${err.message}`;
      setMessages(prev => [...prev, { role: 'assistant', content: errMsg }]);
      if (currentSessionId) {
        api.addChatMessage(currentSessionId, { role: 'assistant', content: errMsg }).catch(() => {});
      }
    } finally {
      setIsAiLoading(false);
    }
  };

  /** Xem chi tiết một phiên trong tab quản lý lịch sử. */
  const handleViewSession = async (session: ChatSession) => {
    setViewingSession(session);
    setLoadingMessages(true);
    try {
      const msgs = await api.getChatSessionMessages(session.id);
      setViewingMessages(msgs.map(m => ({ role: m.role, content: m.content, toolCalls: m.toolCalls })));
    } catch {
      setViewingMessages([]);
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleDeleteSession = async (session: ChatSession) => {
    setSessionToDelete(session);
  };

  const confirmDeleteSession = async () => {
    if (!sessionToDelete) return;
    const session = sessionToDelete;
    setSessionToDelete(null);
    await api.deleteChatSession(session.id);
    if (viewingSession?.id === session.id) setViewingSession(null);
    const data = await loadSessions();
    if (currentSessionId === session.id) {
      if (data.length > 0) await openSession(data[0]);
      else await startNewSession();
    }
  };

  const handleSaveTitle = async (session: ChatSession) => {
    if (!titleDraft.trim()) { setEditingTitleId(null); return; }
    await api.updateChatSessionTitle(session.id, titleDraft.trim());
    setEditingTitleId(null);
    loadSessions();
  };

  const formatTime = (iso: string) => {
    try { return new Date(iso).toLocaleString(locale); } catch { return iso; }
  };

  return (
    <>
    <ConfirmModal isOpen={!!sessionToDelete} title={t('mcp.confirmDelete').replace('{title}', sessionToDelete?.title || '')} message={t('mcp.deleteIrreversible')} onClose={() => setSessionToDelete(null)} onConfirm={confirmDeleteSession} />
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white text-[#202124] p-5 rounded-xl border border-slate-200/90 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-[#FFF0E2] border border-[#F6821F]/25 rounded-xl text-[#F6821F]">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-[#202124]">{t('mcp.title')}</h2>
                <span className="px-2 py-0.5 bg-[#FFF7EF] text-[#B85B00] border border-[#F3C08E] text-[11px] font-mono font-semibold rounded">
                  Gemini + MCP 2.0
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {t('mcp.description')}
              </p>
            </div>
          </div>

          <div className="flex bg-[#F8FAFD] p-1 rounded-lg border border-slate-200">
            <button
              onClick={() => setActiveSubTab('chat')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                activeSubTab === 'chat' ? 'bg-[#F6821F] text-white shadow-2xs' : 'text-slate-600 hover:text-[#202124]'
              }`}
            >
              {t('mcp.tab.chat')}
            </button>
            <button
              onClick={() => { setActiveSubTab('history'); loadSessions(); }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                activeSubTab === 'history' ? 'bg-[#F6821F] text-white shadow-2xs' : 'text-slate-600 hover:text-[#202124]'
              }`}
            >
              {t('mcp.tab.history')}
            </button>
            <button
              onClick={() => setActiveSubTab('rest_api')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                activeSubTab === 'rest_api' ? 'bg-[#F6821F] text-white shadow-2xs' : 'text-slate-600 hover:text-[#202124]'
              }`}
            >
              {t('mcp.tab.api')}
            </button>
          </div>
        </div>
      </div>

      {/* SUBTAB 1: AI COPILOT CHAT */}
      {activeSubTab === 'chat' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col h-[650px] overflow-hidden">
          {/* Chat Session Bar */}
          <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between shrink-0 gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 min-w-0">
              <History className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="shrink-0">{t('mcp.session.current')}</span>
              <span className="truncate text-indigo-700 font-semibold">
                {sessions.find(s => s.id === currentSessionId)?.title || t('mcp.session.new')}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-mono shrink-0">{messages.length.toLocaleString(locale)} {t('mcp.session.messages')}</span>
            </div>
            <button
              onClick={startNewSession}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 border border-indigo-200 transition shrink-0"
              title={t('mcp.session.startNew')}
            >
              <Plus className="w-3.5 h-3.5" /> {t('mcp.session.new')}
            </button>
          </div>

          {/* Chat Messages List */}
          <div ref={messagesScrollRef} className="flex-1 p-5 overflow-y-auto space-y-4 bg-slate-50/50 scrollbar-auto-hide">
            {loadingMessages ? (
              <div className="flex items-center justify-center h-full text-xs text-slate-400 gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" /> {t('mcp.loading.history')}
              </div>
            ) : (
              <>
                {messages.map((msg, index) => (
              <div
                key={index}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Sparkles className="w-4 h-4 text-amber-300" />
                  </div>
                )}
                <div
                  className={`max-w-2xl p-4 rounded-xl text-xs leading-relaxed break-words ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white rounded-br-none shadow-sm'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none shadow-sm'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>

                  {/* If Tool Calls were made by AI */}
                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-slate-100 space-y-1 text-[11px] text-slate-500 font-mono">
                      <span className="font-bold text-indigo-600 block">{t('mcp.toolCalls')}</span>
                      {msg.toolCalls.map((tc, tcIdx) => (
                        <div key={tcIdx} className="bg-slate-50 p-1.5 rounded border border-slate-200">
                          <code>{tc.name || tc.toolName}({JSON.stringify(tc.args)})</code>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {isAiLoading && (
              <div className="flex gap-3 items-center text-xs text-indigo-600">
                <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 animate-pulse">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                </div>
                <div className="flex items-center gap-1.5 bg-white px-4 py-3 rounded-xl border border-slate-200 shadow-sm">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('mcp.loading.answer')}</span>
                </div>
              </div>
            )}

            {/* Anchor để tự động cuộn xuống cuối */}
            <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Quick Prompts */}
          <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center gap-2 overflow-x-auto text-[11px]">
            <span className="text-slate-500 font-semibold shrink-0">{t('mcp.quickPrompts')}</span>
            {[
              t('mcp.prompt.example1'),
              t('mcp.prompt.example2'),
              t('mcp.prompt.example3')
            ].map((q, idx) => (
              <button
                key={idx}
                onClick={() => handleSendAiPrompt(q)}
                className="whitespace-nowrap px-2.5 py-1 bg-white hover:bg-slate-200 text-slate-700 rounded-full border border-slate-300 transition"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input Box */}
          <div className="p-4 bg-white border-t border-slate-200 flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={1}
              placeholder={t('mcp.prompt.placeholder')}
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendAiPrompt();
                }
              }}
              className="flex-1 px-4 py-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white resize-none overflow-y-auto scrollbar-auto-hide leading-relaxed"
            />
            <button
              id="btn-send-ai-chat"
              onClick={() => handleSendAiPrompt()}
              disabled={isAiLoading || !prompt.trim()}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>{t('mcp.send')}</span>
            </button>
          </div>
        </div>
      )}

      {/* SUBTAB 2: CHAT HISTORY MANAGEMENT */}
      {activeSubTab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Sessions list */}
          <div className="lg:col-span-1 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col max-h-[650px]">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">{t('mcp.tab.history')}</h3>
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-mono">{sessions.length}</span>
              </div>
              <button
                onClick={startNewSession}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 border border-indigo-200 transition"
              >
                <Plus className="w-3.5 h-3.5" /> {t('mcp.history.new')}
              </button>
            </div>

            <div ref={historyScrollRef} className="flex-1 overflow-y-auto divide-y divide-slate-100 scrollbar-auto-hide">
              {loadingSessions ? (
                <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" /> {t('mcp.history.loading')}
                </div>
              ) : sessions.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">{t('mcp.history.empty')}</div>
              ) : (
                sessions.map(session => (
                  <div
                    key={session.id}
                    className={`p-3 cursor-pointer transition-colors ${
                      viewingSession?.id === session.id ? 'bg-indigo-50' : 'hover:bg-slate-50'
                    }`}
                    onClick={() => handleViewSession(session)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {editingTitleId === session.id ? (
                          <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                            <input
                              autoFocus
                              value={titleDraft}
                              onChange={e => setTitleDraft(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter') handleSaveTitle(session); if (e.key === 'Escape') setEditingTitleId(null); }}
                              className="flex-1 px-2 py-1 text-xs border border-indigo-300 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                            <button onClick={() => handleSaveTitle(session)} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded">
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => setEditingTitleId(null)} className="p-1 text-slate-400 hover:bg-slate-100 rounded">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-xs font-semibold text-slate-800 truncate">{session.title}</div>
                        )}
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400 font-mono">
                          <span>{session.sessionCode}</span>
                          <span>•</span>
                          <span>{session.messageCount.toLocaleString(locale)} {t('mcp.session.messages')}</span>
                        </div>
                        <div className="flex items-center gap-1 mt-0.5 text-[10px] text-slate-400">
                          <Clock className="w-3 h-3" /> {formatTime(session.updatedAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => { setEditingTitleId(session.id); setTitleDraft(session.title); }}
                          title={t('mcp.history.rename')}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteSession(session)}
                          title={t('mcp.history.delete')}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Session detail */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col max-h-[650px]">
            {viewingSession ? (
              <>
                <div className="px-4 py-3 border-b border-slate-200 shrink-0">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-900 truncate">{viewingSession.title}</h3>
                  </div>
                  <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-400 font-mono">
                    <span>{viewingSession.sessionCode}</span>
                    <span>•</span>
                    <span>{t('mcp.history.createdBy')} {viewingSession.createdBy}</span>
                    <span>•</span>
                    <span>{formatTime(viewingSession.createdAt)}</span>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50 scrollbar-auto-hide">
                  {loadingMessages ? (
                    <div className="flex items-center justify-center h-full text-xs text-slate-400 gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin" /> {t('mcp.history.loadingMessages')}
                    </div>
                  ) : viewingMessages.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-10">{t('mcp.history.emptyMessages')}</div>
                  ) : (
                    viewingMessages.map((msg, index) => (
                      <div key={index} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        {msg.role === 'assistant' && (
                          <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          </div>
                        )}
                        <div
                          className={`max-w-xl p-3 rounded-xl text-xs leading-relaxed break-words ${
                            msg.role === 'user'
                              ? 'bg-blue-600 text-white rounded-br-none'
                              : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                          {msg.toolCalls && msg.toolCalls.length > 0 && (
                            <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-[10px] text-slate-500 font-mono">
                              {msg.toolCalls.map((tc: any, tcIdx: number) => (
                                <div key={tcIdx} className="bg-slate-50 p-1.5 rounded border border-slate-200">
                                  <code>{tc.name || tc.toolName}({JSON.stringify(tc.args)})</code>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
                  <span className="text-[11px] text-slate-400 font-mono">{t('mcp.databaseTables')}: public.ai_chat_sessions / ai_chat_messages</span>
                  <button
                    onClick={() => { openSession(viewingSession); setActiveSubTab('chat'); }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold transition"
                  >
                    {t('mcp.continue')} <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2 py-20">
                <MessageSquare className="w-10 h-10 text-slate-300" />
                <p className="text-xs font-medium">{t('mcp.history.selectPrompt')}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: REST API DOCS */}
      {activeSubTab === 'rest_api' && (
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900">{t('mcp.rest.title')}</h3>
          <section className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="text-xs font-bold text-slate-800">{t('mcp.rest.externalAccess')}</h4>
                <p className="mt-1 text-xs text-slate-600">{t('mcp.rest.externalAccessDescription')}</p>
                {canManageExternalApi && externalApiStatus && (
                  <p className={`mt-2 text-[11px] font-semibold ${externalApiStatus.keyConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {externalApiStatus.keyConfigured ? t('mcp.rest.keyConfigured') : t('mcp.rest.keyMissing')}
                  </p>
                )}
                {externalApiStatusError && <p role="alert" className="mt-2 text-xs text-rose-700">{externalApiStatusError}</p>}
              </div>
              {canManageExternalApi ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={externalApiStatus?.enabled ?? false}
                  disabled={!externalApiStatus || externalApiSaving || (!externalApiStatus.enabled && !externalApiStatus.keyConfigured)}
                  onClick={handleToggleExternalApi}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    externalApiStatus?.enabled ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${externalApiStatus?.enabled ? 'bg-white' : 'bg-slate-500'}`} />
                  {externalApiSaving ? t('mcp.rest.saving') : externalApiStatus?.enabled ? t('mcp.rest.enabled') : t('mcp.rest.disabled')}
                </button>
              ) : (
                <span className="text-xs font-semibold text-slate-500">{t('mcp.rest.superAdminOnly')}</span>
              )}
            </div>
          </section>
          <p className="text-xs text-slate-500">{t('mcp.rest.authNotice')}</p>
          <div className="space-y-3 text-xs">
            {[
              { method: 'GET', path: '/api/stats', desc: t('mcp.rest.stats') },
              { method: 'GET', path: '/api/laptops', desc: t('mcp.rest.laptops.get') },
              { method: 'POST', path: '/api/laptops', desc: t('mcp.rest.laptops.post') },
              { method: 'GET', path: '/api/pcs', desc: t('mcp.rest.pcs') },
              { method: 'GET', path: '/api/monitors', desc: t('mcp.rest.monitors') },
              { method: 'GET', path: '/api/users', desc: t('mcp.rest.users') },
              { method: 'POST', path: '/api/assign', desc: t('mcp.rest.assign') },
              { method: 'POST', path: '/api/return', desc: t('mcp.rest.return') },
              { method: 'GET', path: '/api/export/excel', desc: t('mcp.rest.export') },
              { method: 'GET', path: '/api/mcp/tools', desc: t('mcp.rest.mcpTools') },
              { method: 'POST', path: '/api/mcp', desc: t('mcp.rest.mcp') },
              { method: 'POST', path: '/api/ai/copilot', desc: t('mcp.rest.aiCopilot') }
            ].map((apiItem, idx) => (
              <div key={idx} className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                    apiItem.method === 'GET' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {apiItem.method}
                  </span>
                  <code className="font-bold text-slate-800 text-xs">{apiItem.path}</code>
                </div>
                <span className="text-slate-600">{apiItem.desc}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
    </>
  );
};
