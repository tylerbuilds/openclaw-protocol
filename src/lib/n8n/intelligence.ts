export type WorkflowIntelligence = {
  workflow: string;
  keywords: string[];
};

export const N8N_WORKFLOW_INTELLIGENCE: Record<string, WorkflowIntelligence> = {
  // Email & Communication
  email: {
    workflow: "zeus-email-processor",
    keywords: ["email", "inbox", "mail", "message", "reply", "draft"],
  },
  notification: {
    workflow: "zeus-notification",
    keywords: ["notify", "alert", "send", "telegram", "slack"],
  },

  // Knowledge & Research
  rag_ingest: {
    workflow: "zeus-rag-ingest",
    keywords: [
      "ingest",
      "knowledge",
      "document",
      "pdf",
      "learn",
      "add to memory",
    ],
  },
  research: {
    workflow: "zeus-research-report",
    keywords: [
      "research",
      "investigate",
      "deep dive",
      "analysis",
      "report",
      "study",
    ],
  },

  // Productivity & Planning
  briefing: {
    workflow: "zeus-daily-briefing",
    keywords: ["briefing", "morning", "daily", "schedule", "agenda", "today"],
  },
  meeting: {
    workflow: "zeus-meeting-analyzer",
    keywords: ["meeting", "transcript", "action items", "notes", "minutes"],
  },
  content: {
    workflow: "zeus-content-generator",
    keywords: [
      "blog",
      "post",
      "article",
      "social media",
      "content",
      "write",
      "marketing",
    ],
  },
  code_review: {
    workflow: "zeus-code-review",
    keywords: ["code review", "pr", "pull request", "review code", "diff"],
  },

  // Smart Home
  smart_home: {
    workflow: "zeus-smart-home",
    keywords: ["lights", "hue", "bright", "dim", "scene", "home", "room"],
  },
  mood: {
    workflow: "zeus-mood-environment",
    keywords: [
      "mood",
      "relax",
      "focus",
      "energize",
      "calm",
      "vibe",
      "atmosphere",
    ],
  },

  // System & Monitoring
  gpu: {
    workflow: "zeus-gpu-guardian",
    keywords: ["gpu", "temperature", "graphics", "hot", "thermal", "overheat"],
  },
  docker: {
    workflow: "zeus-docker-health",
    keywords: ["docker", "container", "service", "health", "restart"],
  },
  presence: {
    workflow: "zeus-presence-detection",
    keywords: ["presence", "device", "network", "home", "away", "arrived"],
  },

  // Media & Entertainment
  media_discover: {
    workflow: "zeus-media-discovery",
    keywords: [
      "movie",
      "tv",
      "watch",
      "recommend",
      "suggestion",
      "what to watch",
    ],
  },
  portfolio: {
    workflow: "zeus-portfolio-monitor",
    keywords: [
      "crypto",
      "bitcoin",
      "stock",
      "price",
      "portfolio",
      "investment",
    ],
  },

  // Agents
  agent: {
    workflow: "zeus-agent-orchestrator",
    keywords: [
      "complex task",
      "multi-step",
      "agent",
      "orchestrate",
      "plan",
    ],
  },
};

const CONFIDENCE_DIVISOR = 3;

export type WorkflowMatch = {
  key: string;
  workflow: string;
  matchedKeywords: string[];
  confidence: number;
};

export const findWorkflowForTask = (
  description: string
): WorkflowMatch | null => {
  const lower = description.toLowerCase();
  let best: WorkflowMatch | null = null;

  for (const [key, entry] of Object.entries(N8N_WORKFLOW_INTELLIGENCE)) {
    const matched = entry.keywords.filter((kw) => lower.includes(kw));
    if (matched.length === 0) continue;
    const confidence = Math.min(1, matched.length / CONFIDENCE_DIVISOR);
    if (!best || confidence > best.confidence) {
      best = {
        key,
        workflow: entry.workflow,
        matchedKeywords: matched,
        confidence,
      };
    }
  }

  return best;
};
