// ---------- Task Board ----------

export type TaskStatus = "backlog" | "todo" | "in_progress" | "review" | "done" | "cancelled";
export type TaskPriority = "critical" | "high" | "medium" | "low";

export type TaskComment = {
  id: string;
  authorTileId: string | null; // null = user
  authorName: string;
  text: string;
  createdAt: number;
  read: boolean;
};

export type TaskLink = {
  id: string;
  url: string;
  title?: string;
  addedAt: number;
};

export type BoardTask = {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedTileIds: string[];
  labels: string[];
  storyPoints?: number;
  scrumTaskId?: string;
  convexTaskId?: string;
  comments?: TaskComment[];
  links?: TaskLink[];
  n8nWorkflowIds?: string[];
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  reviewedBy?: string;
  reviewNote?: string;
};

export type TaskBoard = {
  id: string;
  teamName: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  tasks: BoardTask[];
};

// ---------- Agent Pods ----------

export type Pod = {
  id: string;
  name: string;
  color: string;
  tileIds: string[];
  assignedSubProjectId?: string | null;
  linkedPodIds?: string[];
  position: { x: number; y: number };
  createdAt: number;
  tasks?: BoardTask[];
};

// ---------- Sub-Project Folders ----------

export type SubProject = {
  id: string;
  name: string;
  folderPath: string;
  position: { x: number; y: number };
  connectedTileIds: string[];
  connectedTaskBoardId?: string;
  createdAt: number;
};

// ---------- Agent Instance Stats ----------

export type AgentInstanceStats = {
  tasksCompleted: number;
  tasksInProgress: number;
  learnings: string[];
  lastActiveAt?: number;
  totalMessages: number;
};

// ---------- Tile & Project ----------

export type AgentLevel = "intern" | "specialist" | "lead";

export type ProjectTileRole = "coding" | "research" | "marketing" | "overseer" | "pm" | "analyst" | "content";

export type ProjectTileSource = "studio" | "clawbuilder" | "external";

export type ProjectTileClawMeta = {
  profileSlug: string;
  stateDir: string;
  gatewayPort: number;
  gatewayToken?: string | null;
  serviceName?: string | null;
  dmPolicy?: string | null;
  groupPolicy?: string | null;
  streamMode?: string | null;
  hooksEnabled?: boolean | null;
  compactionMode?: string | null;
  maxConcurrent?: number | null;
};

export type ProjectTile = {
  id: string;
  name: string;
  agentId: string;
  role: ProjectTileRole;
  sessionKey: string;
  model?: string | null;
  thinkingLevel?: string | null;
  avatarSeed?: string | null;
  avatarImageUrl?: string | null;
  telegramBotToken?: string | null;
  locked?: boolean;
  position: { x: number; y: number };
  size: { width: number; height: number };
  parentId?: string | null;
  source?: ProjectTileSource | null;
  clawMeta?: ProjectTileClawMeta | null;
  n8nWorkflowIds?: string[];
  instanceStats?: AgentInstanceStats | null;
  personaSlug?: string | null;
  level?: AgentLevel | null;
  sortOrder?: number | null;
  isRemote?: boolean;
  convexAgentId?: string | null;
  tasks?: BoardTask[];
};

export type ProjectEmailConfig = {
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  useTls: boolean;
  rootDomain: string;
  rootPrefix: string;
  notifyEmail: string;
  enabled: boolean;
};

export type Project = {
  id: string;
  name: string;
  repoPath: string;
  createdAt: number;
  updatedAt: number;
  tiles: ProjectTile[];
  taskBoard?: TaskBoard | null;
  subProjects?: SubProject[];
  pods?: Pod[];
  emailConfig?: ProjectEmailConfig | null;
};

export type ProjectsStore = {
  version: 2;
  activeProjectId: string | null;
  projects: Project[];
};

export type ProjectCreateOrOpenPayload =
  | { name: string; path?: never }
  | { path: string; name?: never };

export type ProjectCreateOrOpenResult = {
  store: ProjectsStore;
  warnings: string[];
};

export type ProjectDeleteResult = {
  store: ProjectsStore;
  warnings: string[];
};

export type ProjectDiscordChannelCreatePayload = {
  guildId?: string;
  agentId: string;
  agentName: string;
};

export type ProjectDiscordChannelCreateResult = {
  channelId: string;
  channelName: string;
  guildId: string;
  agentId: string;
  warnings: string[];
};

export type ProjectTileCreatePayload = {
  name: string;
  role: ProjectTileRole;
  parentId?: string | null;
  source?: ProjectTileSource | null;
  stateDir?: string | null;
  gatewayPort?: number | null;
  gatewayToken?: string | null;
  personaSlug?: string | null;
  personaSource?: string | null;
  model?: string | null;
  telegramBotToken?: string | null;
  serviceName?: string | null;
  dmPolicy?: string | null;
  groupPolicy?: string | null;
  streamMode?: string | null;
  hooksEnabled?: boolean | null;
  compactionMode?: string | null;
  maxConcurrent?: number | null;
};

export type ProjectTileCreateResult = {
  store: ProjectsStore;
  tile: ProjectTile;
  warnings: string[];
};

export type ProjectTileDeleteResult = {
  store: ProjectsStore;
  warnings: string[];
};

export type ProjectTileUpdatePayload = {
  name?: string;
  avatarSeed?: string | null;
  avatarImageUrl?: string | null;
  telegramBotToken?: string | null;
  locked?: boolean;
  parentId?: string | null;
  n8nWorkflowIds?: string[];
  instanceStats?: AgentInstanceStats | null;
  sortOrder?: number | null;
};

export type ProjectTileUpdateResult = {
  store: ProjectsStore;
  warnings: string[];
};

export type ProjectTileWorkspaceFile = {
  name: string;
  content: string;
  exists: boolean;
};

export type ProjectTileWorkspaceFilesResult = {
  files: ProjectTileWorkspaceFile[];
};

export type ProjectTileWorkspaceFilesUpdatePayload = {
  files: Array<{ name: string; content: string }>;
};

export type ProjectTileHeartbeatActiveHours = {
  start: string;
  end: string;
};

export type ProjectTileHeartbeat = {
  every: string;
  target: string;
  includeReasoning: boolean;
  ackMaxChars?: number | null;
  activeHours?: ProjectTileHeartbeatActiveHours | null;
};

export type ProjectTileHeartbeatResult = {
  heartbeat: ProjectTileHeartbeat;
  hasOverride: boolean;
};

export type ProjectTileHeartbeatUpdatePayload = {
  override: boolean;
  heartbeat: ProjectTileHeartbeat;
};
