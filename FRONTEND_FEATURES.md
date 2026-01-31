# OpenClaw Studio - Frontend Features Reference

Complete reference of every user-facing feature, interaction, and UI asset. Written for agents that need to understand what users can do and which source files control each behavior.

---

## Asset Map

| Asset | File | Purpose |
|-------|------|---------|
| `AgentTile` | `src/features/canvas/components/AgentTile.tsx` | Primary agent card (chat, settings, workspace files) |
| `AgentTileNode` | `src/features/canvas/components/AgentTileNode.tsx` | XYFlow wrapper, card frame, selection highlight |
| `AgentAvatar` | `src/features/canvas/components/AgentAvatar.tsx` | Avatar display (generated or custom image) |
| `CanvasFlow` | `src/features/canvas/components/CanvasFlow.tsx` | Graph canvas (nodes, edges, pan, zoom) |
| `HeaderBar` | `src/features/canvas/components/HeaderBar.tsx` | Top toolbar (workspace, status, actions) |
| `TaskBoardNode` | `src/features/canvas/components/TaskBoardNode.tsx` | Kanban board node |
| `PodNode` | `src/features/canvas/components/PodNode.tsx` | Agent grouping container |
| `ProjectFolderNode` | `src/features/canvas/components/ProjectFolderNode.tsx` | Sub-project folder node |
| `ConnectionPanel` | `src/features/canvas/components/ConnectionPanel.tsx` | Legacy connection management panel |
| `AgentCanvasPage` | `src/app/page.tsx` | Top-level page, dialogs, all event handlers |
| `store` | `src/features/canvas/state/store.tsx` | State, reducer, history (undo/redo), context |
| `layout` | `src/app/layout.tsx` | Root HTML, fonts, metadata |
| `globals.css` | `src/app/globals.css` | CSS variables, glass-panel, canvas-surface, animations |
| `markdown.css` | `src/app/styles/markdown.css` | Chat output markdown styles |
| `transform` | `src/features/canvas/lib/transform.ts` | Screen-to-world coordinate math |

---

## 1. Canvas (`CanvasFlow`)

The infinite graph canvas where all nodes live. Built on `@xyflow/react`.

### 1.1 Viewport Controls

| Action | Input | Description |
|--------|-------|-------------|
| Pan | Click + drag on empty space | Move the viewport around the canvas |
| Zoom | Scroll wheel | Zoom in/out (range: 0.1x to 2x) |
| Zoom buttons | Bottom-right `<Controls>` widget | +/- buttons, fit-to-view |
| Minimap | Bottom-right `<MiniMap>` | Small overview map showing all nodes |

### 1.2 Node Interactions

| Action | Input | Description |
|--------|-------|-------------|
| Select tile | Click on tile | Sets `selectedTileId`, shows emerald border + avatar pulse |
| Deselect | Click on empty canvas | Clears selection |
| Move tile | Drag handle (avatar or name area) | Repositions tile, dispatches `updateTile` with new position |
| Resize tile | Drag bottom or right resize handle | Changes tile size within min/max bounds |

### 1.3 Drop Behaviors

| Action | Trigger | Description |
|--------|---------|-------------|
| Add tile to pod | Drag tile over a pod node | Calls `onAddTileToPod(tileId, podId)` |
| Swap agents | Drag tile over another tile | Prompts "Replace X with Y instance?", swaps name + persona |

### 1.4 Edge Types (Automatic)

| Edge | Source | Target | Style | Description |
|------|--------|--------|-------|-------------|
| Hierarchy | Child tile | Parent tile | Gray, solid, animated | Shows parent/child relationship |
| Task assignment | Agent tile | Task board | Purple, dashed | Agent assigned to task |
| SubProject link | Agent tile | Project folder | Green, dashed | Agent connected to sub-project |
| Pod -> SubProject | Pod node | Project folder | Teal, dashed | Pod assigned to sub-project |
| Pod membership | Agent tile | Pod node | Pod color, 30% opacity | Agent is member of pod |

### 1.5 Canvas Background

- Dot grid pattern: 32px spacing, rgba dots
- Translucent white overlay (`rgba(255,255,255,0.6)`)
- `canvas-surface` CSS class: rounded-[28px], shadow, backdrop blur

### 1.6 New Tile Placement

When creating a new tile, placement uses a spiral search algorithm:
1. Start at viewport center (world coordinates)
2. Search outward in 80px rings (max 12 rings)
3. Skip positions outside viewport safe zone (140px top, 24px edges)
4. Skip positions overlapping existing tiles (24px padding)
5. First valid position wins

---

## 2. Agent Tile (`AgentTile` + `AgentTileNode`)

The primary interaction surface. Each agent tile is a card on the canvas containing identity, chat, and settings.

### 2.1 Card Frame (`AgentTileNode`)

| State | Style |
|-------|-------|
| Default | `rounded-3xl border-2 border-slate-200/80 bg-white/90 backdrop-blur-sm shadow-md` |
| Selected | `border-emerald-400 shadow-lg shadow-emerald-400/20` |
| Overseer role | Additional `ring-2 ring-amber-400/60` (from AgentTile) |

### 2.2 Top Section - Agent Identity

#### Avatar (`AgentAvatar`)

| Element | Interaction | Description |
|---------|-------------|-------------|
| Avatar circle (112px) | Click | Opens file picker for custom avatar (PNG, JPEG, WebP) |
| Camera overlay icon | Hover (non-locked) | Shows camera icon indicating upload is available |
| Shuffle button (h-8 w-8) | Click | Randomizes avatar seed for new generated avatar |
| Remove button (rose border) | Click | Deletes custom avatar, reverts to generated |
| Upload indicator | During upload | Shows "Uploading..." text |

Avatar displays:
- Custom image (from `avatarImageUrl`) if set
- Generated avatar (from `@multiavatar/multiavatar` using `avatarSeed`) otherwise
- Pulsing green glow animation (`agent-avatar-selected`) when tile is selected

#### Badges on Avatar

| Badge | Condition | Style |
|-------|-----------|-------|
| "Locked" | `tile.locked === true` | `bg-amber-100 border-amber-300 text-amber-800` |
| "Overseer" | `tile.role === "overseer"` | `text-amber-800` |
| "CB" | `tile.source === "clawbuilder"` | `bg-violet-100 border-violet-300 text-violet-700` |
| Gateway dot | Always (if gatewayStatus prop) | Green/amber/red dot for connected/connecting/disconnected |

#### Agent Name

| Element | Interaction | Description |
|---------|-------------|-------------|
| Name input | Type | Editable inline text field |
| Name input | Enter | Saves name change (calls `onNameChange`) |
| Name input | Escape | Cancels, reverts to original |
| Name input | Blur | Saves if changed |
| Shuffle button | Click | Randomizes agent name (`onNameShuffle`) |

Name styling: uppercase, `tracking-[0.2em]`, `font-display`. Selected state adds green border glow (`agent-name-selected`).

#### Status Badge

| Status | Color | Text |
|--------|-------|------|
| `idle` | `bg-amber-200 text-amber-900` | "idle" |
| `running` | `bg-emerald-200 text-emerald-900` | "running" |
| `error` | `bg-rose-200 text-rose-900` | "error" |

#### Instance Stats (Optional)

Shows when `tile.instanceStats` exists:
- "Tasks: X/Y" (completed / in-progress + completed)
- "Learned: Z" (learnings count)

### 2.3 Message Input Section

| Element | Interaction | Description |
|---------|-------------|-------------|
| Settings button (gear icon) | Click | Opens settings modal |
| Message textarea | Type | Edits draft message |
| Message textarea | Enter | Sends message |
| Message textarea | Shift+Enter | Inserts newline |
| Message textarea | Scroll | Scrolls within textarea (prevented from bubbling to canvas) |
| Send button | Click | Sends message to agent via gateway |

Send button disabled when:
- `canSend` is false
- `tile.status === "running"` (agent is busy)
- Draft is empty

On send:
1. Dispatches `updateTile` with `status: "running"`, `runId: uuid`, `streamText: ""`
2. Appends `> user message` to output
3. Calls `tileClient.call("chat.send", ...)` on the gateway
4. Starts history polling (1s interval, max 40 polls)

### 2.4 Transcript / Output Section

Shows when `outputLines.length > 0` OR streaming OR thinking.

| Element | Description |
|---------|-------------|
| Output container | Scrollable area, auto-scrolls to bottom on new content |
| User messages | Lines starting with `>` rendered as blockquotes |
| Assistant messages | Rendered as markdown (GFM via react-markdown + remark-gfm) |
| Thinking trace | Collapsible `<details>` with "Thinking" summary, amber background |
| Stream text | Live partial response at bottom, slate-500 color |

Container styling for overseers: `border-amber-300` (vs `border-slate-200` for normal tiles).

Markdown class: `agent-markdown` (see `markdown.css` for typography rules: code blocks, tables, blockquotes, lists, links).

### 2.5 Resize Handles

| Handle | Position | Cursor | Constraint |
|--------|----------|--------|------------|
| Height | Bottom center (-bottom-2) | `row-resize` | min 360px, max 1200px |
| Width | Right side (-right-2) | `col-resize` | min 320px, no max |

Handles appear on hover when transcript is visible. Visual: rounded-full gray bar (h-1.5 w-16 or h-16 w-1.5).

---

## 3. Settings Modal

Opened by the gear button on any agent tile. Rendered as a portal overlay (`z-[60]`).

### 3.1 Modal Header

| Element | Interaction | Description |
|---------|-------------|-------------|
| Agent name input | Type / Enter / Escape | Same as top-section name editing |
| Shuffle name button | Click | Randomize agent name |
| Lock/Unlock toggle | Click | Toggle `tile.locked` (amber lock icon if locked) |
| Close button | Click | Closes modal |

### 3.2 Model Selection

| Element | Interaction | Description |
|---------|-------------|-------------|
| Model dropdown | Select | Changes model for this agent (calls `onModelChange`) |

Options show `provider/id` format. Disabled when tile is locked. Triggers `sessions.patch` on gateway to sync model.

### 3.3 Thinking Level

Only visible when `allowThinking` is true (determined by model capabilities).

| Option | Value |
|--------|-------|
| Default | `null` |
| Off | `"off"` |
| Minimal | `"minimal"` |
| Low | `"low"` |
| Medium | `"medium"` |
| High | `"high"` |
| XHigh | `"xhigh"` |

### 3.4 ClawBuilder Info Section

Shown when `tile.clawMeta` exists. Read-only display:

| Field | Description |
|-------|-------------|
| Gateway port | Monospace, e.g. "18801" |
| Profile slug | e.g. "my-agent" |
| Service name | systemd service name (if present) |

Styled: `rounded-2xl border-violet-200 bg-violet-50`.

### 3.5 Telegram Bot Token

| Element | Interaction | Description |
|---------|-------------|-------------|
| Token input | Type | Edit token (password field, masked) |
| Eye toggle | Click | Show/hide token text |
| Save button | Click | Persists token (calls `onTelegramTokenSave`) |
| Stored indicator | Read-only | Shows "Stored token: ••••XXXX" (last 4 chars) |

Disabled when locked. Shows "Saving..." during save operation.

### 3.6 N8N Workflows Section

#### Status Indicator

| State | Dot Color | Text |
|-------|-----------|------|
| Connected | Green | "N8N Connected" |
| Offline | Red | "N8N Offline" |
| Checking | Gray | "N8N Checking..." |

#### Assigned Workflows List

For each assigned workflow:

| Element | Interaction | Description |
|---------|-------------|-------------|
| Workflow name | Read-only | Name with Zap icon |
| Active badge | Read-only | Emerald (active) or gray (inactive) |
| Trigger button | Click | Triggers workflow execution |
| Remove button (x) | Click | Unassigns workflow from tile |

Trigger disabled when: locked, trigger in flight, or n8n unavailable.

#### Browse Workflows Button

| Element | Interaction | Description |
|---------|-------------|-------------|
| "+ Browse Workflows" | Click | Opens workflows browse modal |

Disabled when locked or n8n unavailable.

### 3.7 Workflows Browse Modal

Nested modal (portal, `z-[60]`) for assigning n8n workflows.

| Element | Interaction | Description |
|---------|-------------|-------------|
| Search input | Type | Filters workflows by name (case-insensitive) |
| Filter dropdown | Select | "All" / "Active" / "Inactive" |
| Assign button | Click | Assigns workflow to tile |
| Unassign button | Click | Removes workflow from tile |
| Close button | Click | Closes browse modal |

### 3.8 Parent Agent Selection

| Element | Interaction | Description |
|---------|-------------|-------------|
| Parent dropdown | Select | Sets parent tile (hierarchy) |

Options: "None" + all other tiles in the project. Calls `onParentChange(id | null)`. Server validates no circular chains.

### 3.9 Workspace Files Editor

Tabbed editor for the agent's workspace markdown files.

#### File Tabs

| Tab | File | Description |
|-----|------|-------------|
| IDENTITY.md | Agent background and role | |
| USER.md | User context and preferences | |
| HEARTBEAT.md | Auto-heartbeat configuration | |
| TOOLS.md | Available tools and capabilities | |
| MEMORY.md | Persistent memory and learnings | |

| Element | Interaction | Description |
|---------|-------------|-------------|
| Tab button | Click | Switches tab, auto-saves current if dirty |
| File textarea | Type | Edits file content |
| "new" badge | Read-only | Shows if file doesn't exist yet |

Textarea: `min-h-[220px]`, resize-y, disabled during loading/saving.

Auto-save behavior: content saved to server on tab switch if dirty. Status text shows "Saving on tab change" or "All changes saved".

#### Heartbeat Config (HEARTBEAT.md tab only)

| Element | Interaction | Description |
|---------|-------------|-------------|
| Override defaults checkbox | Toggle | Enable custom heartbeat config |
| Enabled checkbox | Toggle | Enable/disable heartbeat |
| Interval dropdown | Select | Preset intervals (15m to 24h) or "Custom" |
| Custom interval input | Type number | Minutes (min: 1), shown when "Custom" selected |
| Target dropdown | Select | "Last channel" / "No delivery" / "Custom" |
| Custom target input | Type | Channel ID (shown when "Custom" selected) |
| Include reasoning checkbox | Toggle | Include reasoning in heartbeat |
| Active hours checkbox | Toggle | Enable time-of-day restriction |
| Start time input | Select time | Active hours start (shown when active hours enabled) |
| End time input | Select time | Active hours end |
| ACK max chars input | Type number | Max characters for acknowledgment (min: 0, default: 300) |
| Save heartbeat button | Click | Persists heartbeat configuration |

### 3.10 Delete Agent

| Element | Interaction | Description |
|---------|-------------|-------------|
| Delete button | Click | Deletes the agent tile |

Styled: `rounded-full border-rose-200 bg-rose-50 text-rose-700`. Disabled when locked (shows "Unlock to delete").

---

## 4. Header Bar (`HeaderBar`)

Top toolbar, rendered as a `glass-panel` with three-column grid layout.

### 4.1 Left Section - Workspace Management

| Element | Interaction | Description |
|---------|-------------|-------------|
| New Workspace button (+) | Click | Opens create workspace form |
| Workspace selector dropdown | Select | Switches active project |

Dropdown shows project name + tile count in parentheses, e.g. "My Project (5)". Shows "No workspaces" text if empty.

### 4.2 Center Section - Status & History

| Element | Interaction | Description |
|---------|-------------|-------------|
| Undo button | Click | Reverts last undoable action |
| Redo button | Click | Re-applies last undone action |
| Gateway status pill | Hover | Tooltip shows gateway URL |
| Reconnect button | Click | Manually reconnects to gateway |

Undo/Redo: `rounded-full`, 10px uppercase text. Disabled (40% opacity) when stack is empty.

Status pill states:

| State | Dot | Text |
|-------|-----|------|
| Connected | `bg-emerald-400` | "Connected" |
| Connecting | `bg-amber-400` | "Connecting" |
| Disconnected | `bg-slate-400` | "Disconnected" |
| Reconnecting | `bg-amber-400 animate-pulse` | "Reconnecting" |

SCRUM indicator (shown when scrumConnected is defined):
- Violet dot if connected, gray if disconnected
- Text: "SCRUM"

### 4.3 Right Section - Actions

| Element | Interaction | Description |
|---------|-------------|-------------|
| New Agent button | Click | Creates new agent tile with random name |
| Import Agent button | Click | Opens import dialog |
| Canvas dropdown | Click | Expands menu |
| Agent Builder link | Click | Opens ClawBuilder UI in new tab (port 3779) |
| Workspaces dropdown | Click | Expands menu |

#### Canvas Dropdown Items

| Item | Condition | Description |
|------|-----------|-------------|
| Task Board | No board exists yet | Creates kanban board node |
| New Project | Always | Opens sub-project creation form |
| New Pod | Always | Creates pod container node |

All disabled when no active project.

#### Workspaces Dropdown Items

| Item | Condition | Description |
|------|-----------|-------------|
| Open Workspace | Always | Opens path input form |
| Delete Workspace | Active project exists | Prompts confirmation, deletes project |
| Create Discord Channel | Project has tiles | Creates Discord channel for selected agent |

---

## 5. Page-Level Dialogs (`page.tsx`)

### 5.1 Create Workspace Form

| Element | Interaction | Description |
|---------|-------------|-------------|
| Name input | Type | Workspace name (required) |
| Create Workspace button | Click | Creates project, adds to store |
| Cancel button | Click | Closes form |

Validation: shows amber warning if name is empty.

### 5.2 Open Workspace Form

| Element | Interaction | Description |
|---------|-------------|-------------|
| Path input | Type | Absolute filesystem path |
| Open Workspace button | Click | Opens existing git repo as workspace |
| Cancel button | Click | Closes form |

Placeholder: "/Users/you/repos/my-workspace".

### 5.3 Import Agent Dialog

Two sections: deployed agents and templates.

#### Deployed Agents Section

| Element | Interaction | Description |
|---------|-------------|-------------|
| Agent row | Read-only | Shows profile name, port, slug, service name |
| Import button | Click | Imports agent into current project |

#### Templates Section

| Element | Interaction | Description |
|---------|-------------|-------------|
| Preset row | Read-only | Shows name, archetype, description |
| Deploy button | Click | Deploys preset then imports into project |

Empty state shows link to Agent Builder.

Loading state: "Discovering agents..." text.

### 5.4 Create Sub-Project Form

| Element | Interaction | Description |
|---------|-------------|-------------|
| Name input | Type | Sub-project name |
| Create Sub-Project button | Click | Creates folder on disk + node on canvas |
| Cancel button | Click | Closes form |

Placeholder: "e.g. backend-api".

### 5.5 Error Banner

Shows when `state.error` or `gatewayModelsError` is set. Rose-colored alert box at top of page.

### 5.6 Loading State

Shows "Loading workspaces..." during initial store load.

### 5.7 Empty State

Shows "Create a workspace to begin." when no project exists.

---

## 6. Task Board Node (`TaskBoardNode`)

Kanban-style board rendered as a canvas node.

### 6.1 Board Header

| Element | Interaction | Description |
|---------|-------------|-------------|
| Team name | Click to edit | Inline editable text, saves on blur/Enter |
| Add task button (+) | Click | Creates task with defaults: status="todo", priority="medium" |
| Delete board button (x) | Click | Prompts confirmation, removes board |

### 6.2 Kanban Columns

| Column | Statuses Shown |
|--------|----------------|
| To Do | `backlog`, `todo` |
| Doing | `in_progress`, `review` |
| Done | `done`, `cancelled` |

### 6.3 Task Cards

| Element | Interaction | Description |
|---------|-------------|-------------|
| Task title | Double-click to edit | Saves on Enter, cancels on Escape |
| Priority badge | Read-only | Color-coded: critical (rose), high (amber), medium (sky), low (slate) |
| Status dropdown | Select | Changes task status, syncs to SCRUM-MCP if connected |
| Agent assignment | Multi-select checkboxes | Assign/unassign agents to task |
| Delete button (x) | Click | Removes task |
| Connection handle | Left side | Target for agent-to-task assignment edges |

SCRUM sync: when status changes and SCRUM is connected, task is created/updated in SCRUM-MCP. New tasks get `scrumTaskId` stored for future updates.

---

## 7. Pod Node (`PodNode`)

Color-coded container for grouping related agents.

### 7.1 Pod Header (Draggable)

| Element | Interaction | Description |
|---------|-------------|-------------|
| Color circle (h-4 w-4) | Click | Toggles color picker palette |
| Pod name | Click to edit | Inline editable, Enter to save, Escape to cancel |
| Member count badge | Read-only | Shows number of tiles in pod |

### 7.2 Color Picker

8 preset colors:

| Color | Hex |
|-------|-----|
| Violet | `#6366f1` |
| Blue | `#3b82f6` |
| Emerald | `#10b981` |
| Amber | `#f59e0b` |
| Red | `#ef4444` |
| Pink | `#ec4899` |
| Cyan | `#06b6d4` |
| Lime | `#84cc16` |

### 7.3 Pod Body

| Element | Interaction | Description |
|---------|-------------|-------------|
| Status summary | Read-only | "X idle, Y running, Z error" |
| SubProject dropdown | Select | Assign pod to a sub-project folder |
| Delete button (x) | Click | Removes pod (tiles remain, just ungrouped) |

### 7.4 Connection Handles

- Source handle (right): outgoing connections
- Target handle (left): incoming connections (tiles dropped onto pod)

---

## 8. Project Folder Node (`ProjectFolderNode`)

Sub-project folder indicator on the canvas.

### 8.1 Folder Header (Draggable)

| Element | Interaction | Description |
|---------|-------------|-------------|
| Folder name input | Type + Enter/Blur | Editable name |
| Delete button (x) | Click | Removes sub-project node |

### 8.2 Folder Body

| Element | Description |
|---------|-------------|
| Folder path | Truncated text, full path in hover tooltip |
| Agent count | "Agents: X" badge showing connected tile count |

Styled: `rounded-2xl border-emerald-200 bg-emerald-50`.

---

## 9. Undo / Redo System

### 9.1 How It Works

Every undoable action pushes the current state onto a past stack (max 30). Undo pops the most recent past state. Redo re-applies from the future stack.

### 9.2 Undoable Actions

These push to the history stack:
- `addTile`, `removeTile`, `updateTile` (position, size, name, model, etc.)
- `addPod`, `removePod`, `updatePod`, `addTileToPod`
- `addSubProject`, `removeSubProject`, `updateSubProject`
- `setTaskBoard`, `addTask`, `removeTask`, `updateTask`
- `addProject`, `removeProject`
- `setActiveProject`, `updateProject`

### 9.3 Non-Undoable Actions

These update state without pushing history:
- `setStream` - Live streaming text (high frequency)
- `appendOutput` - Chat output lines (high frequency)
- `setCanvas` - Pan/zoom changes (continuous)
- `selectTile` - Selection changes
- `loadStore` - Full state reload
- `setError` - Error state
- `updateTaskBoard` - Board position/size drag

### 9.4 History Behavior

- Any undoable action clears the future stack (no branching)
- If the reducer returns the same state reference (no-op), history is unchanged
- Past stack capped at 30 entries; oldest entries dropped when full

---

## 10. Visual Design System

### 10.1 Typography

| Font | Variable | Usage |
|------|----------|-------|
| Space Grotesk | `--font-display` | All body text, headings, buttons |
| IBM Plex Mono | `--font-code` | Code blocks, monospace values |

Weights: 400 (regular), 500 (medium), 600 (semibold), 700 (bold).

### 10.2 Color Palette

**Background:** Warm radial gradient:
- Top-left: `#f7dac1` (peach)
- Top-right: `#cfe2f5` (sky blue)
- Base: `#f4efe7` (warm cream)

**CSS Variables:**

| Variable | Light Value | Usage |
|----------|-------------|-------|
| `--panel` | `rgba(255,255,255,0.82)` | Glass panel background |
| `--panel-border` | `rgba(25,20,16,0.12)` | Glass panel border |
| `--accent-strong` | `#2563eb` | Primary action blue |
| `--background` | `oklch(1 0 0)` (white) | Page background |
| `--foreground` | `oklch(0.141 ...)` (near-black) | Text color |
| `--destructive` | `oklch(0.577 0.245 27.325)` | Error/delete red |

**Semantic Colors:**

| Purpose | Tailwind Classes |
|---------|-----------------|
| Selected | `border-emerald-400`, `shadow-emerald-400/20` |
| Overseer | `ring-amber-400/60`, `border-amber-300`, `text-amber-700` |
| ClawBuilder | `bg-violet-100`, `border-violet-300`, `text-violet-700` |
| Error | `bg-rose-50`, `border-rose-200`, `text-rose-700` |
| Warning | `bg-amber-50`, `border-amber-200`, `text-amber-700` |
| Gateway connected | `bg-emerald-400` |
| Gateway connecting | `bg-amber-400` |
| Gateway disconnected | `bg-slate-400` |
| SCRUM connected | `bg-violet-400` |

### 10.3 Glass Panel Effect

CSS class `glass-panel`:
```css
background: var(--panel);           /* white @ 82% opacity */
border: 1px solid var(--panel-border);
border-radius: 24px;
box-shadow: 0 24px 60px rgba(31,26,21,0.15);
backdrop-filter: blur(18px);
```

Used by: HeaderBar, forms, dialogs, import panel.

### 10.4 Canvas Surface

CSS class `canvas-surface`:
```css
background: dot-grid + rgba(255,255,255,0.6);
border-radius: 28px;
box-shadow: 0 30px 80px rgba(31,26,21,0.18);
overscroll-behavior: none;
touch-action: none;
```

### 10.5 Animations

| Animation | CSS Class | Description |
|-----------|-----------|-------------|
| Fade up | `fade-up` | 600ms ease-out translateY(12px -> 0) |
| Fade up delayed | `fade-up-delay` | Same + 120ms delay |
| Avatar pulse | `agent-avatar-selected` | 2.6s green glow pulse on selected avatar |
| Reconnect pulse | `animate-pulse` (Tailwind) | Amber dot pulsing during reconnect |

### 10.6 Border Radius Scale

| Tailwind Class | Use Case |
|----------------|----------|
| `rounded-full` | Buttons, pills, badges, avatars |
| `rounded-3xl` | Tile card frame, output container |
| `rounded-2xl` | Panels, dialogs, pods, folders |
| `rounded-xl` | Inner sections, thinking trace |

### 10.7 Z-Index Layers

| z-index | Element |
|---------|---------|
| `z-10` | Header bar overlay |
| `z-20` | Dropdown menus |
| `z-50` | Settings modal backdrop |
| `z-[60]` | Settings modal content, workflow browse modal |

### 10.8 Dark Mode

CSS variables defined under `.dark` class but not currently toggled in the UI. All variables have dark-mode equivalents.

---

## 11. Keyboard Shortcuts

| Context | Key | Action |
|---------|-----|--------|
| Agent name input | Enter | Save name |
| Agent name input | Escape | Cancel edit |
| Message textarea | Enter | Send message |
| Message textarea | Shift+Enter | Insert newline |
| Task title | Enter | Save title |
| Task title | Escape | Cancel edit |
| Workspace textarea | (Auto-save on tab switch) | No explicit shortcut |

---

## 12. Conditional UI States

### 12.1 Tile-Level Conditions

| Condition | UI Effect |
|-----------|-----------|
| `tile.locked === true` | Settings inputs disabled, delete shows "Unlock to delete", avatar upload hidden |
| `tile.role === "overseer"` | Amber ring border, "Overseer" badge on avatar |
| `tile.source === "clawbuilder"` | "CB" badge on avatar, ClawBuilder info section in settings |
| `tile.status === "running"` | Send button disabled, streaming text shown, thinking trace shown |
| `tile.instanceStats` exists | Stats badge shown below avatar |
| `tile.clawMeta` exists | ClawBuilder info section visible in settings |
| `tile.telegramBotToken` set | "Stored token: ••••" indicator in settings |
| `tile.n8nWorkflowIds.length > 0` | Assigned workflows list visible |
| `tile.parentId` set | Hierarchy edge drawn to parent |
| `tile.outputLines.length > 0` | Transcript section visible, resize handles available |

### 12.2 Page-Level Conditions

| Condition | UI Effect |
|-----------|-----------|
| `state.loading === true` | "Loading workspaces..." message |
| `state.error` set | Rose error banner at top |
| No projects | "Create a workspace to begin." message |
| No active project | Most buttons disabled |
| `status === "disconnected"` | Reconnect button appears |
| `reconnecting === true` | Pulsing amber "Reconnecting" status |
| `scrumConnected === true` | Violet SCRUM indicator |
| `canUndo === false` | Undo button disabled (40% opacity) |
| `canRedo === false` | Redo button disabled (40% opacity) |
| `showProjectForm` | Create workspace form visible |
| `showOpenProjectForm` | Open workspace form visible |
| `showImportDialog` | Import agent dialog visible |
| `showSubProjectForm` | Create sub-project form visible |
| `project.taskBoard` exists | "Task Board" option hidden from Canvas dropdown |

---

## 13. Data Flow Summary

### 13.1 User Creates Agent
```
[New Agent button] -> handleNewAgent()
  -> createRandomAgentName()
  -> createTile(projectId, name, "coding")  // POST /api/projects/{id}/tiles
  -> computeNewTilePosition(tile.size)
  -> dispatch(updateTile: position)
  -> dispatch(selectTile: tileId)
```

### 13.2 User Sends Message
```
[Send button / Enter] -> handleSend(tileId, sessionKey, message)
  -> dispatch(updateTile: status=running)
  -> dispatch(appendOutput: "> message")
  -> tileClient.call("chat.send", ...)   // WebSocket JSON-RPC
  -> startHistoryPolling(projectId, tileId)  // poll every 1s

[Gateway events arrive]:
  -> chat delta  -> dispatch(setStream: partial)
  -> chat final  -> dispatch(appendOutput: full)
  -> agent end   -> dispatch(updateTile: status=idle)
```

### 13.3 User Imports Agent
```
[Import Agent button] -> handleImportAgent()
  -> discoverClawBuilderAgents()  // GET /api/clawbuilder
  -> shows dialog

[Import button on row] -> handleImportAgentSelect(agent)
  -> importClawBuilderAgent(projectId, agent, parentTileId)
  -> dispatch(loadStore: result.store)
```

### 13.4 User Undoes Action
```
[Undo button] -> dispatch({ type: "undo" })
  -> historyReducer pops past, pushes present to future
  -> React re-renders with previous state
  -> Debounced auto-save persists reverted state
```
