# OpenClaw Studio - Technical Specification

**Version:** 0.1.0
**Branch:** ralph/clawbuilder-harmony
**Stack:** Next.js 16.1.4 / React 19 / TypeScript 5 / XYFlow / Tailwind CSS 4

---

## 1. System Overview

OpenClaw Studio is a canvas-based web application for visually managing fleets of AI agents. Users create workspaces, add agent tiles to an infinite-pan graph canvas, send messages, monitor execution, and organize agents into hierarchies, pods, and task boards. Communication with agents happens over a JSON-RPC WebSocket protocol via one or more gateway servers.

### Core Capabilities

- **Agent Canvas** - Infinite-pan, zoomable graph canvas (XYFlow) with drag-and-drop agent tiles
- **Multi-Agent Chat** - Send messages to agents, receive streamed responses with thinking traces
- **Hierarchy Management** - Parent/child relationships between agents (overseer -> worker)
- **Task Board** - Kanban board node on the canvas for tracking work across agents
- **Pods** - Named, color-coded containers for grouping related agents
- **Sub-Projects** - Folder nodes representing logical project boundaries
- **Multi-Gateway** - Each agent can connect to its own gateway (per-agent ports)
- **Undo/Redo** - 30-entry history stack for canvas mutations
- **Auto-Import** - Discovers and imports agents from ClawBuilder deployments
- **Integrations** - n8n workflows, Discord channels, SCRUM-MCP task sync

---

## 2. Architecture

```
+--------------------------------------------------+
|                  Browser (React 19)               |
|                                                   |
|   page.tsx (AgentCanvasPage)                      |
|     |                                             |
|     +-- HeaderBar          (toolbar, undo/redo)   |
|     +-- CanvasFlow         (XYFlow graph)         |
|     |     +-- AgentTileNode  (per agent)          |
|     |     +-- TaskBoardNode  (kanban)             |
|     |     +-- PodNode        (grouping)           |
|     |     +-- ProjectFolderNode (sub-projects)    |
|     |                                             |
|     +-- store.tsx          (state + history)       |
|     +-- useGatewayConnection (default WS)         |
|     +-- useGatewayPool       (per-agent WS)       |
+--------------------------------------------------+
          |  fetch()            |  WebSocket
          v                     v
+------------------+   +------------------+
| Next.js API      |   | Gateway Server   |
| Routes (Node.js) |   | (moltbot, :18789)|
|                  |   |                  |
| /api/projects    |   | JSON-RPC:        |
| /api/gateway     |   |  chat.send       |
| /api/models      |   |  chat.history    |
| /api/n8n/*       |   |  sessions.patch  |
| /api/scrum       |   |  models.list     |
| /api/clawbuilder |   |  config.get      |
+------------------+   +------------------+
          |                     |
          v                     v
+------------------+   +------------------+
| File System      |   | AI Providers     |
| ~/.openclaw/     |   | (Anthropic,      |
| ~/.clawdbot-*/   |   |  OpenAI, etc.)   |
+------------------+   +------------------+
```

### Request Lifecycle

1. **UI Action** - User interacts with a tile (send message, move, resize, delete)
2. **Dispatch** - Action dispatched to `historyReducer` in `store.tsx`
3. **State Update** - Reducer produces new `CanvasState`, React re-renders
4. **Persistence** - Debounced auto-save (250ms) writes `ProjectsStore` to `/api/projects` (PUT)
5. **Gateway Call** - For chat operations, `GatewayClient` sends JSON-RPC over WebSocket
6. **Event Stream** - Gateway pushes `chat` and `agent` events back; UI updates tiles in real-time

---

## 3. Data Model

### 3.1 ProjectsStore (Root)

```typescript
{
  version: 2,
  activeProjectId: string | null,
  projects: Project[]
}
```

Persisted at `~/.openclaw/projects.json`.

### 3.2 Project

```typescript
{
  id: string,                    // UUID
  name: string,                  // Display name
  repoPath: string,              // Absolute path to git repository
  createdAt: number,             // Epoch ms
  updatedAt: number,             // Epoch ms
  tiles: ProjectTile[],          // Agent tiles
  taskBoard: TaskBoard | null,   // Optional kanban board
  subProjects: SubProject[],     // Folder groupings
  pods: Pod[]                    // Agent containers
}
```

### 3.3 ProjectTile

```typescript
{
  id: string,                    // UUID
  name: string,                  // Agent display name
  agentId: string,               // Derived: slugify(projectName) + "-" + slugify(name)
  role: "coding" | "research" | "marketing" | "overseer",
  sessionKey: string,            // Gateway session identifier
  model: string | null,          // e.g. "anthropic/claude-sonnet-4-20250514"
  thinkingLevel: string | null,  // e.g. "low", "medium", "high"
  avatarSeed: string | null,     // Seed for multiavatar generation
  avatarImageUrl: string | null, // Custom avatar URL
  telegramBotToken: string | null,
  locked: boolean,               // Prevents edits when true
  position: { x: number, y: number },
  size: { width: number, height: number },
  parentId: string | null,       // Parent tile ID (hierarchy)
  source: "studio" | "clawbuilder" | null,
  clawMeta: ProjectTileClawMeta | null,
  n8nWorkflowIds: string[],
  instanceStats: AgentInstanceStats | null,
  personaSlug: string | null
}
```

### 3.4 ProjectTileClawMeta

Present on tiles imported from ClawBuilder. Enables per-agent gateway connections.

```typescript
{
  profileSlug: string,           // e.g. "my-agent"
  stateDir: string,              // e.g. "/home/user/.clawdbot-my-agent"
  gatewayPort: number,           // e.g. 18801
  gatewayToken: string | null,   // Auth token for this gateway
  serviceName: string | null,    // systemd service name
  dmPolicy: string | null,
  groupPolicy: string | null,
  streamMode: string | null,
  hooksEnabled: boolean | null,
  compactionMode: string | null,
  maxConcurrent: number | null
}
```

### 3.5 AgentTile (Runtime Extension)

Extends `ProjectTile` with ephemeral runtime state (not persisted):

```typescript
{
  ...ProjectTile,
  status: "idle" | "running" | "error",
  outputLines: string[],         // Chat history lines
  lastResult: string | null,     // Most recent assistant message
  lastDiff: string | null,
  runId: string | null,          // Active run UUID
  streamText: string | null,     // Live streaming text
  thinkingTrace: string | null,  // Extended thinking content
  draft: string,                 // Unsent message draft
  sessionSettingsSynced: boolean // Model/thinking synced to gateway
}
```

### 3.6 TaskBoard

```typescript
{
  id: string,
  teamName: string,
  position: { x: number, y: number },
  size: { width: number, height: number },
  tasks: BoardTask[]
}
```

### 3.7 BoardTask

```typescript
{
  id: string,
  title: string,
  description?: string,
  status: "backlog" | "todo" | "in_progress" | "review" | "done" | "cancelled",
  priority: "critical" | "high" | "medium" | "low",
  assignedTileIds: string[],
  labels: string[],
  storyPoints?: number,
  scrumTaskId?: string,          // Synced SCRUM-MCP task ID
  createdAt: number,
  startedAt?: number,
  completedAt?: number
}
```

### 3.8 SubProject

```typescript
{
  id: string,
  name: string,
  folderPath: string,            // Created on disk
  position: { x: number, y: number },
  connectedTileIds: string[],
  connectedTaskBoardId?: string,
  createdAt: number
}
```

### 3.9 Pod

```typescript
{
  id: string,
  name: string,
  color: string,                 // Hex color (e.g. "#6366f1")
  tileIds: string[],             // Member tile IDs
  assignedSubProjectId: string | null,
  position: { x: number, y: number },
  createdAt: number
}
```

---

## 4. State Management

### 4.1 Architecture

State is managed via `useReducer` wrapped in a history layer for undo/redo support.

```
useReducer(historyReducer, initialHistory)
    |
    v
historyReducer(history: HistoryState, action: Action)
    |
    +-- action.type === "undo"  -> pop past, push present to future
    +-- action.type === "redo"  -> pop future, push present to past
    +-- NON_UNDOABLE action     -> delegate to reducer(), no history push
    +-- undoable action         -> delegate to reducer(), push to past
```

### 4.2 HistoryState

```typescript
{
  past: CanvasState[],    // Max 30 entries (HISTORY_LIMIT)
  present: CanvasState,   // Current state
  future: CanvasState[]   // Redo stack
}
```

### 4.3 Action Classification

**Undoable** (pushed to history stack):
- `addTile`, `removeTile`, `updateTile`
- `addPod`, `removePod`, `updatePod`, `addTileToPod`
- `addSubProject`, `removeSubProject`, `updateSubProject`
- `setTaskBoard`, `addTask`, `removeTask`, `updateTask`
- `addProject`, `removeProject`
- `setActiveProject`, `updateProject`

**Non-Undoable** (passthrough, no history push):
- `setStream` - Live stream text (high frequency)
- `appendOutput` - Chat output lines (high frequency)
- `setCanvas` - Viewport pan/zoom (continuous)
- `selectTile` - Selection state
- `loadStore` - Full state reload from server
- `setError` - Error state
- `updateTaskBoard` - Board position/size changes

### 4.4 Context Interface

```typescript
{
  state: CanvasState,
  dispatch: React.Dispatch<Action>,
  canUndo: boolean,
  canRedo: boolean,
  createTile(projectId, name, role): Promise<result>,
  refreshStore(): Promise<void>,
  createOrOpenProject(payload): Promise<result>,
  deleteProject(projectId): Promise<result>,
  deleteTile(projectId, tileId): Promise<result>,
  renameTile(projectId, tileId, name): Promise<result>,
  updateTile(projectId, tileId, payload): Promise<result>
}
```

### 4.5 Persistence

The auto-save effect watches `state` and debounces writes:

1. Serialize `dehydrateStore(state)` to JSON
2. Compare with last saved string (skip if unchanged)
3. After 250ms debounce, `PUT /api/projects` with the full store
4. On success, cache serialized string to avoid redundant saves

---

## 5. Gateway Communication

### 5.1 Protocol

JSON-RPC over WebSocket. Three frame types:

**Request (client -> server):**
```json
{
  "type": "req",
  "id": "uuid",
  "method": "chat.send",
  "params": { "sessionKey": "...", "message": "...", "deliver": false }
}
```

**Response (server -> client):**
```json
{
  "type": "res",
  "id": "uuid",
  "ok": true,
  "payload": { ... }
}
```

**Event (server -> client, unsolicited):**
```json
{
  "type": "event",
  "event": "chat",
  "payload": { "sessionKey": "...", "state": "delta", "message": { ... } }
}
```

### 5.2 Key RPC Methods

| Method | Purpose | Params |
|--------|---------|--------|
| `chat.send` | Send message to agent | `{sessionKey, message, deliver, idempotencyKey}` |
| `chat.history` | Fetch conversation history | `{sessionKey, limit}` |
| `sessions.patch` | Update session settings | `{key, model?, thinkingLevel?}` |
| `models.list` | List available models | `{}` |
| `config.get` | Get gateway configuration | `{}` |

### 5.3 Event Types

**`chat` events** - Message lifecycle:
- `delta` - Streaming text/thinking chunk
- `final` - Complete message
- `aborted` - Run cancelled
- `error` - Run failed

**`agent` events** - Agent lifecycle:
- `stream: "lifecycle"`, `phase: "start"` - Agent started processing
- `stream: "lifecycle"`, `phase: "end"` - Agent finished
- `stream: "lifecycle"`, `phase: "error"` - Agent errored

### 5.4 Connection Management

**Default Gateway** (`useGatewayConnection`):
- URL from `/api/gateway` or env `NEXT_PUBLIC_GATEWAY_URL` (default `ws://127.0.0.1:18789`)
- Auto-connect on config load
- Reconnect: exponential backoff (1s base, 30s max, 20 attempts max)
- Status: `disconnected` | `connecting` | `connected`

**Per-Agent Gateways** (`useGatewayPool` + `GatewayPool`):
- ClawBuilder agents have `clawMeta.gatewayPort`
- Pool lazily creates `GatewayClient` per unique `ws://127.0.0.1:{port}`
- Events from all pool clients aggregated
- `getClientForTile(tile, fallbackClient)` resolves the correct client

### 5.5 Message Flow

```
User types message
       |
       v
handleSend(tileId, sessionKey, message)
       |
       +-- dispatch(updateTile: status=running, runId=uuid)
       +-- dispatch(appendOutput: "> user message")
       +-- tileClient.call("chat.send", {sessionKey, message, idempotencyKey: runId})
       +-- startHistoryPolling(projectId, tileId)
       |
       v
Gateway sends event frames:
       |
       +-- chat delta  -> dispatch(setStream: partial text)
       +-- chat final  -> dispatch(appendOutput: full text), status=idle
       +-- agent start -> dispatch(updateTile: status=running)
       +-- agent end   -> dispatch(updateTile: status=idle)
       +-- agent error -> dispatch(updateTile: status=error)
```

---

## 6. API Routes

### 6.1 Project Management

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/projects` | Load all projects |
| POST | `/api/projects` | Create or open project (by name or path) |
| PUT | `/api/projects` | Save full projects store |
| GET | `/api/projects/[id]` | Get single project |
| DELETE | `/api/projects/[id]` | Delete project and artifacts |

### 6.2 Tile Management

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/projects/[id]/tiles` | List tiles |
| POST | `/api/projects/[id]/tiles` | Create tile (generates agent ID, workspace) |
| DELETE | `/api/projects/[id]/tiles/[tid]` | Delete tile (enforces lock check) |
| PATCH | `/api/projects/[id]/tiles/[tid]` | Update tile (name, avatar, parent, token, etc.) |
| GET | `/api/projects/[id]/tiles/[tid]/avatar` | Serve avatar PNG |
| GET/PATCH | `/api/projects/[id]/tiles/[tid]/heartbeat` | Get/set heartbeat config |
| GET/PATCH | `/api/projects/[id]/tiles/[tid]/workspace-files` | Get/set workspace files |

### 6.3 Canvas Objects

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/projects/[id]/subprojects` | Create sub-project folder on disk |
| POST | `/api/projects/[id]/discord` | Create Discord channel for an agent |

### 6.4 External Services

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/gateway` | Gateway URL + auth token from clawdbot config |
| GET | `/api/models` | Static model catalog from config |
| GET | `/api/clawbuilder` | Discover deployed agents + presets |
| GET | `/api/n8n/status` | n8n health check |
| GET | `/api/n8n/workflows` | List n8n workflows |
| GET | `/api/n8n/workflows/[wid]` | Workflow details |
| POST | `/api/n8n/workflows/[wid]/trigger` | Trigger workflow |
| GET/POST/PATCH | `/api/scrum` | Proxy to SCRUM-MCP server |

---

## 7. Canvas Rendering (CanvasFlow)

### 7.1 Node Types

| Type | Component | Purpose |
|------|-----------|---------|
| `agentTile` | `AgentTileNode` | Agent card with chat, controls, avatar |
| `taskBoard` | `TaskBoardNode` | Kanban board with task columns |
| `projectFolder` | `ProjectFolderNode` | Sub-project folder indicator |
| `pod` | `PodNode` | Container for grouping agents |

### 7.2 Edge Types

| Edge | Style | Source -> Target |
|------|-------|------------------|
| Hierarchy | Gray solid | Child tile -> Parent tile |
| Task Assignment | Purple dashed | Agent tile -> Task board |
| SubProject Link | Green dashed | Agent tile -> Project folder |
| Pod -> SubProject | Teal dashed | Pod node -> Project folder |
| Pod Membership | Pod color, 30% opacity | Agent tile -> Pod node |

### 7.3 Node Sizing

| Property | Value |
|----------|-------|
| Min tile width | 320px |
| Min tile height | 360px |
| Max tile height | 1200px |
| Task board default | 560 x 400px |
| Pod default | 280 x 120px |
| Project folder | 220 x 80px |

### 7.4 Tile Placement

New tiles are placed using a spiral search algorithm:
1. Compute viewport center in world coordinates
2. Search outward in rings (step = 80px, max 12 rings)
3. For each candidate position, check:
   - Fits within viewport (respecting safe zones: top 140px, edge 24px)
   - No overlap with existing tiles (24px padding)
4. First valid position wins; fallback to center if none found

### 7.5 Trading Card Styling

All agent tiles have a card frame:
- `rounded-3xl border-2` - Rounded corners with visible border
- `border-slate-200/80` - Light border (default)
- `border-emerald-400 shadow-lg shadow-emerald-400/20` - Selection highlight
- `bg-white/90 backdrop-blur-sm shadow-md` - Glass card background

Overseer tiles additionally show `ring-2 ring-amber-400/60` (from AgentTile component).

---

## 8. Agent Tile Component (AgentTile)

The largest component (~78KB). Provides the full agent interaction interface.

### 8.1 Sections

| Section | Description |
|---------|-------------|
| **Header** | Avatar, name (editable), role badge, lock indicator |
| **Controls** | Model selector, thinking level, parent selector, resize handle |
| **Chat Output** | Scrollable markdown output with thinking traces |
| **Stream Area** | Live streaming text during agent execution |
| **Input Area** | Draft textarea with send button |
| **Settings** | Telegram token, n8n workflows, avatar shuffle |

### 8.2 Tile Roles

| Role | Badge Color | Description |
|------|-------------|-------------|
| `coding` | Blue | Software development agent |
| `research` | Emerald | Research and analysis agent |
| `marketing` | Amber | Marketing and content agent |
| `overseer` | Amber ring | Supervisory agent (manages children) |

### 8.3 Status Indicators

| Status | Visual | Meaning |
|--------|--------|---------|
| `idle` | No indicator | Agent ready for input |
| `running` | Pulsing dot | Agent processing a message |
| `error` | Red indicator | Last operation failed |

---

## 9. Header Bar

### 9.1 Layout

```
[+] [Workspace Selector v]   [Undo] [Redo] [Status] [Reconnect] [SCRUM]   [New Agent] [Import Agent] [Canvas v] [Agent Builder] [Workspaces v]
```

### 9.2 Sections

**Left** - Workspace management:
- New workspace button (+)
- Workspace selector dropdown (shows tile count)

**Center** - Status + history:
- Undo / Redo buttons (disabled when stack empty)
- Gateway status pill (Connected / Connecting / Disconnected / Reconnecting)
  - Tooltip shows gateway URL
- Reconnect button (shown when disconnected)
- SCRUM-MCP status indicator

**Right** - Actions:
- New Agent button
- Import Agent button
- Canvas dropdown (Task Board, New Project, New Pod)
- Agent Builder link (external, port 3779)
- Workspaces dropdown (Open, Delete, Create Discord Channel)

---

## 10. External Integrations

### 10.1 ClawBuilder

Agents deployed via ClawBuilder (`~/.clawdbot-*` directories) are discoverable:

1. **Discovery** - Scan home directory for `~/.clawdbot-*` state directories
2. **Detection** - Read `moltbot.json` (or `openclaw.json`, `clawdbot.json`) for agent config
3. **SOUL Check** - Agents with `SOUL.md` in workspace are auto-importable
4. **Import** - Copies persona files, sets `clawMeta`, creates workspace files
5. **Per-Agent Gateway** - Each ClawBuilder agent runs its own gateway on `clawMeta.gatewayPort`

### 10.2 n8n Workflow Automation

- Agents can be assigned n8n workflow IDs
- Workflows can be triggered from the UI
- Health check polling to detect n8n availability

### 10.3 Discord

- Create dedicated Discord channels per agent
- Channel names derived from agent name
- Requires Discord bot token in clawdbot config

### 10.4 SCRUM-MCP

- Health polling every 15 seconds
- Task board tasks synced to SCRUM-MCP on status change
- New tasks auto-created in SCRUM on first status transition
- Status indicator in header bar

---

## 11. File System Layout

```
~/.openclaw/
  projects.json                    # ProjectsStore (all projects + tiles)
  projects/
    [projectId]/
      agents/
        [agentId]/
          workspace/
            SOUL.md                # Agent personality
            IDENTITY.md            # Agent background
            MEMORY.md              # Persistent memory
            AGENTS.md              # Known agents/team
            USER.md                # User context
            avatar.png             # Custom avatar
            HEARTBEAT.md           # Auto-heartbeat config

~/.clawdbot-[profile]/             # ClawBuilder agent state
  moltbot.json                     # Agent + gateway config
  workspace/
    skills/soul-engine/persona.json
    ...
```

---

## 12. Environment Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_GATEWAY_URL` | `ws://127.0.0.1:18789` | Default gateway WebSocket URL |
| `SCRUM_MCP_URL` | `http://127.0.0.1:4177` | SCRUM-MCP server URL |
| `CLAWDBOT_DEFAULT_AGENT_ID` | `main` | Default profile for auth copy |

---

## 13. Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| `next` | 16.1.4 | Framework (App Router, Turbopack) |
| `react` / `react-dom` | 19.2.3 | UI rendering |
| `@xyflow/react` | ^12.10.0 | Graph canvas (nodes, edges, pan/zoom) |
| `lucide-react` | ^0.563.0 | Icon library |
| `react-markdown` | ^10.1.0 | Markdown rendering in chat output |
| `remark-gfm` | ^4.0.1 | GitHub Flavored Markdown support |
| `@multiavatar/multiavatar` | latest | Deterministic avatar generation |
| `zod` | ^4.3.6 | Schema validation |
| `class-variance-authority` | ^0.7.1 | Component variant styles |
| `clsx` / `tailwind-merge` | latest | Conditional className composition |
| `@vercel/otel` | ^2.1.0 | OpenTelemetry tracing |
| `@radix-ui/react-slot` | ^1.2.4 | Composable component slots |

---

## 14. Build & Development

```bash
npm run dev        # Start development server (Turbopack)
npm run build      # Production build
npm run start      # Start production server
npm run lint       # ESLint
npm run typecheck  # TypeScript type checking
npm run test       # Vitest unit tests
npm run e2e        # Playwright end-to-end tests
```

---

## 15. Security Considerations

| Area | Approach |
|------|----------|
| **Tile Locking** | `locked: true` prevents all edits except unlock toggle |
| **Secret Masking** | Telegram tokens masked in API responses (last 4 chars shown) |
| **Parent Validation** | Circular hierarchy chains detected and rejected (HTTP 409) |
| **Workspace Isolation** | Agent workspaces confined to `~/.openclaw/projects/` |
| **Gateway Auth** | Token-based authentication per gateway connection |
| **Optimistic Rollback** | UI reverts to previous state on API failures |

---

## 16. Performance

| Optimization | Detail |
|--------------|--------|
| **Debounced Persistence** | 250ms debounce on state -> disk saves |
| **Memoized Rendering** | `useMemo` for node/edge arrays, `useCallback` for all handlers |
| **Ref-Based State** | `stateRef` avoids stale closures in event handlers |
| **History Limit** | 30-entry cap on undo stack prevents memory growth |
| **Lazy History Load** | Chat history fetched only when tiles have empty output |
| **Model Merging** | Gateway models merged with static catalog (no redundant fetches) |
| **Non-Undoable Fast Path** | Streaming/output actions skip history allocation |
| **Serialization Guard** | `dehydrateStore` JSON compared to skip no-op saves |
