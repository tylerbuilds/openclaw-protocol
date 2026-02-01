"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface Agent {
  id: string;
  name: string;
}

interface MentionAutocompleteProps {
  agents: Agent[];
  query: string;
  onSelect: (agent: Agent) => void;
  visible: boolean;
  inputRef?: React.RefObject<HTMLElement | null>;
}

const ALL_AGENT: Agent = { id: "__all__", name: "all" };
const MAX_RESULTS = 5;

export function MentionAutocomplete({
  agents,
  query,
  onSelect,
  visible,
  inputRef,
}: MentionAutocompleteProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const filtered = useMemo(() => {
    const lowerQuery = query.toLowerCase();

    const matchingAgents = agents.filter((a) =>
      a.name.toLowerCase().includes(lowerQuery),
    );

    const showAll = "all".includes(lowerQuery);

    const results: Array<Agent & { isAll?: boolean }> = [];

    if (showAll) {
      results.push({ ...ALL_AGENT, isAll: true });
    }

    for (const agent of matchingAgents) {
      if (results.length >= MAX_RESULTS) break;
      results.push(agent);
    }

    return results.slice(0, MAX_RESULTS);
  }, [agents, query]);

  // Reset active index when the filtered list or visibility changes
  useEffect(() => {
    setActiveIndex(0);
  }, [filtered, visible]);

  // Scroll active item into view
  useEffect(() => {
    if (!listRef.current) return;
    const activeItem = listRef.current.children[activeIndex] as HTMLElement;
    activeItem?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!visible || filtered.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const selected = filtered[activeIndex];
        if (selected) {
          onSelect({ id: selected.id, name: selected.name });
        }
      }
    },
    [visible, filtered, activeIndex, onSelect],
  );

  useEffect(() => {
    const target = inputRef?.current ?? document;
    target.addEventListener("keydown", handleKeyDown as EventListener);
    return () => target.removeEventListener("keydown", handleKeyDown as EventListener);
  }, [handleKeyDown, inputRef]);

  if (!visible || filtered.length === 0) {
    return null;
  }

  return (
    <div className="absolute bottom-full left-0 z-50 mb-2 w-64">
      <ul
        ref={listRef}
        role="listbox"
        className="bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-lg shadow-2xl overflow-hidden py-1"
      >
        {filtered.map((item, index) => {
          const isAll = item.id === ALL_AGENT.id;
          const isActive = index === activeIndex;

          return (
            <li
              key={item.id}
              role="option"
              aria-selected={isActive}
              className={`flex items-center gap-2 px-3 py-2 cursor-pointer text-sm transition-colors ${
                isActive ? "bg-white/10" : "hover:bg-white/10"
              }`}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => onSelect({ id: item.id, name: item.name })}
            >
              {isAll ? (
                <span className="text-white/90">
                  <span className="font-medium text-white">@all</span>
                  <span className="ml-2 text-white/50">
                    &mdash; Notify all agents
                  </span>
                </span>
              ) : (
                <span className="font-medium text-white">@{item.name}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
