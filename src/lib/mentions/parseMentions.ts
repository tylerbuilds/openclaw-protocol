const MENTION_PATTERN = /@(\w[\w-]*)/g;

/**
 * Extracts unique @mention names from text.
 */
export function extractMentions(text: string): string[] {
  const regex = new RegExp(MENTION_PATTERN.source, MENTION_PATTERN.flags);
  const matches: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    matches.push(match[1]);
  }

  return [...new Set(matches)];
}

/**
 * Resolves @mention names to agent IDs by case-insensitive name match.
 * Handles the special "@all" mention which resolves to every agent.
 */
export function resolveMentions(
  text: string,
  agents: Array<{ id: string; name: string }>,
): { mentionedAgentIds: string[]; isAllMention: boolean } {
  const names = extractMentions(text);

  const isAllMention = names.some((n) => n.toLowerCase() === "all");

  if (isAllMention) {
    return {
      mentionedAgentIds: agents.map((a) => a.id),
      isAllMention: true,
    };
  }

  const mentionedAgentIds: string[] = [];

  for (const name of names) {
    const agent = agents.find(
      (a) => a.name.toLowerCase() === name.toLowerCase(),
    );
    if (agent && !mentionedAgentIds.includes(agent.id)) {
      mentionedAgentIds.push(agent.id);
    }
  }

  return { mentionedAgentIds, isAllMention: false };
}

/**
 * Wraps @mentions in the text with markdown bold formatting for display.
 * Resolved mentions use the canonical agent name casing.
 */
export function highlightMentions(
  text: string,
  agents: Array<{ id: string; name: string }>,
): string {
  const regex = new RegExp(MENTION_PATTERN.source, MENTION_PATTERN.flags);
  return text.replace(regex, (_match, name: string) => {
    if (name.toLowerCase() === "all") {
      return "**@all**";
    }

    const agent = agents.find(
      (a) => a.name.toLowerCase() === name.toLowerCase(),
    );

    if (agent) {
      return `**@${agent.name}**`;
    }

    return `**@${name}**`;
  });
}
