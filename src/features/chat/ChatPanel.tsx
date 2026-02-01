"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex/client";
import { X, MessageSquare, Hash, Send, ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState, useMemo } from "react";

type ChatPanelProps = {
  projectId: string;
  onClose: () => void;
};

type Tab = "channel" | "dms";

function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function AvatarCircle({ seed, size = 28 }: { seed: string; size?: number }) {
  const hash = Array.from(seed).reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const hue = hash % 360;
  const initial = seed.charAt(0).toUpperCase();
  return (
    <div
      className="flex-shrink-0 flex items-center justify-center rounded-full text-white font-bold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `hsl(${hue}, 55%, 50%)`,
      }}
    >
      {initial}
    </div>
  );
}

function buildDMThreadId(a: string, b: string): string {
  const sorted = [a, b].sort();
  return `dm:${sorted[0]}:${sorted[1]}`;
}

// ─── Channel View ──────────────────────────────────────────────────────────

function ChannelView({ projectId }: { projectId: string }) {
  const messages = useQuery(api.messages.listChannel, { projectId, limit: 100 });
  const sendMessage = useMutation(api.messages.send);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages?.length]);

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await sendMessage({
        projectId,
        threadId: "channel",
        fromAgentId: "user",
        fromAgentName: "You",
        authorType: "user",
        content: trimmed,
      });
      setText("");
    } finally {
      setSending(false);
    }
  };

  const sorted = useMemo(
    () => (messages ? [...messages].reverse() : []),
    [messages]
  );

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-white/10 bg-white/5">
        <Hash className="w-4 h-4 text-emerald-400" />
        <span className="text-sm font-semibold text-white">workspace</span>
        <span className="text-[10px] text-slate-500 ml-auto">{sorted.length} messages</span>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {!messages ? (
          <div className="text-slate-500 text-sm text-center mt-8">Loading...</div>
        ) : sorted.length === 0 ? (
          <div className="text-slate-500 text-sm text-center mt-8">
            No messages yet. Start the conversation.
          </div>
        ) : (
          sorted.map((msg) => (
            <div key={msg._id} className="flex items-start gap-2 group">
              <AvatarCircle seed={msg.fromAgentName} />
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-white">
                    {msg.fromAgentName}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {formatTime(msg._creationTime)}
                  </span>
                </div>
                <p className="text-sm text-slate-300 break-words whitespace-pre-wrap">
                  {msg.content}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="px-3 pb-3 pt-1">
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2">
          <input
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 outline-none"
            placeholder="Message #workspace..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
          />
          <button
            className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30 transition"
            onClick={() => void handleSend()}
            disabled={!text.trim() || sending}
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── DM Thread List ────────────────────────────────────────────────────────

function DMThreadList({
  projectId,
  onOpenThread,
}: {
  projectId: string;
  onOpenThread: (threadId: string, otherName: string) => void;
}) {
  const agents = useQuery(api.agents.list, { projectId });
  const dmThreads = useQuery(api.messages.listDMThreads, {
    projectId,
    agentId: "user",
  });

  // Build a map of agentId → agent name from registered agents
  const agentNames = useMemo(() => {
    const m = new Map<string, string>();
    if (agents) {
      for (const a of agents) {
        m.set(a.agentId, a.name);
      }
    }
    return m;
  }, [agents]);

  // Merge: show existing threads + agents without threads yet
  const items = useMemo(() => {
    const existing = new Set<string>();
    const result: Array<{
      threadId: string;
      agentId: string;
      name: string;
      lastMessage?: string;
      lastAt?: number;
    }> = [];

    // Existing DM threads
    if (dmThreads) {
      for (const t of dmThreads) {
        existing.add(t.otherAgentId);
        result.push({
          threadId: t.threadId,
          agentId: t.otherAgentId,
          name: agentNames.get(t.otherAgentId) ?? t.otherAgentId,
          lastMessage: t.lastMessage,
          lastAt: t.lastAt,
        });
      }
    }

    // Agents without existing threads (available to DM)
    if (agents) {
      for (const a of agents) {
        if (!existing.has(a.agentId)) {
          result.push({
            threadId: buildDMThreadId("user", a.agentId),
            agentId: a.agentId,
            name: a.name,
          });
        }
      }
    }

    return result;
  }, [agents, dmThreads, agentNames]);

  return (
    <div className="overflow-y-auto h-full">
      {!agents ? (
        <div className="text-slate-500 text-sm text-center mt-8">Loading agents...</div>
      ) : items.length === 0 ? (
        <div className="text-slate-500 text-sm text-center mt-8">
          No agents registered. Add agents to start messaging.
        </div>
      ) : (
        <div className="divide-y divide-white/5">
          {items.map((item) => (
            <button
              key={item.agentId}
              className="flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-white/5 transition"
              onClick={() => onOpenThread(item.threadId, item.name)}
            >
              <AvatarCircle seed={item.name} size={32} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-white truncate">{item.name}</div>
                {item.lastMessage ? (
                  <div className="text-xs text-slate-500 truncate">{item.lastMessage}</div>
                ) : (
                  <div className="text-xs text-slate-600 italic">No messages yet</div>
                )}
              </div>
              {item.lastAt ? (
                <span className="text-[10px] text-slate-600 flex-shrink-0">
                  {formatTime(item.lastAt)}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── DM Conversation View ──────────────────────────────────────────────────

function DMConversation({
  projectId,
  threadId,
  otherName,
  onBack,
}: {
  projectId: string;
  threadId: string;
  otherName: string;
  onBack: () => void;
}) {
  const messages = useQuery(api.messages.listDM, { threadId, limit: 100 });
  const sendMessage = useMutation(api.messages.send);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages?.length]);

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await sendMessage({
        projectId,
        threadId,
        fromAgentId: "user",
        fromAgentName: "You",
        authorType: "user",
        content: trimmed,
      });
      setText("");
    } finally {
      setSending(false);
    }
  };

  const sorted = useMemo(
    () => (messages ? [...messages].reverse() : []),
    [messages]
  );

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-white/10 bg-white/5">
        <button
          onClick={onBack}
          className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <AvatarCircle seed={otherName} size={24} />
        <span className="text-sm font-semibold text-white">{otherName}</span>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {!messages ? (
          <div className="text-slate-500 text-sm text-center mt-8">Loading...</div>
        ) : sorted.length === 0 ? (
          <div className="text-slate-500 text-sm text-center mt-8">
            Start a conversation with {otherName}.
          </div>
        ) : (
          sorted.map((msg) => (
            <div key={msg._id} className="flex items-start gap-2">
              <AvatarCircle seed={msg.fromAgentName} />
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-white">
                    {msg.fromAgentName}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {formatTime(msg._creationTime)}
                  </span>
                </div>
                <p className="text-sm text-slate-300 break-words whitespace-pre-wrap">
                  {msg.content}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="px-3 pb-3 pt-1">
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2">
          <input
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 outline-none"
            placeholder={`Message ${otherName}...`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
          />
          <button
            className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30 transition"
            onClick={() => void handleSend()}
            disabled={!text.trim() || sending}
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main ChatPanel ────────────────────────────────────────────────────────

export function ChatPanel({ projectId, onClose }: ChatPanelProps) {
  const [tab, setTab] = useState<Tab>("channel");
  const [dmThreadId, setDmThreadId] = useState<string | null>(null);
  const [dmOtherName, setDmOtherName] = useState("");

  return (
    <div className="fixed right-0 top-0 h-full w-[380px] bg-slate-900/80 backdrop-blur-xl border-l border-white/10 z-50 animate-in slide-in-from-right duration-300 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-white/10 bg-white/5">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-sky-400" />
          <h2 className="text-lg font-semibold text-white">Chat</h2>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-white/10 transition-colors text-slate-400 hover:text-white"
          aria-label="Close chat"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10">
        <button
          className={`flex-1 px-4 py-2 text-xs font-semibold uppercase transition ${
            tab === "channel"
              ? "text-sky-400 border-b-2 border-sky-400"
              : "text-slate-500 hover:text-slate-300"
          }`}
          onClick={() => {
            setTab("channel");
            setDmThreadId(null);
          }}
        >
          Channel
        </button>
        <button
          className={`flex-1 px-4 py-2 text-xs font-semibold uppercase transition ${
            tab === "dms"
              ? "text-sky-400 border-b-2 border-sky-400"
              : "text-slate-500 hover:text-slate-300"
          }`}
          onClick={() => setTab("dms")}
        >
          Direct Messages
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0">
        {tab === "channel" ? (
          <ChannelView projectId={projectId} />
        ) : dmThreadId ? (
          <DMConversation
            projectId={projectId}
            threadId={dmThreadId}
            otherName={dmOtherName}
            onBack={() => setDmThreadId(null)}
          />
        ) : (
          <DMThreadList
            projectId={projectId}
            onOpenThread={(threadId, name) => {
              setDmThreadId(threadId);
              setDmOtherName(name);
            }}
          />
        )}
      </div>
    </div>
  );
}
