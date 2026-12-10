/**
 * In-app Help / Docs — static tutorials for Vantage surfaces.
 * Short, scannable, accurate to real UI. Empty until you add real numbers.
 *
 * Accuracy rules:
 * - Every article maps to something a member can actually reach (deep-link
 *   checked against the app tree in help.test.ts).
 * - Vantage is free with the team's own AI key; no article lists paid plans
 *   (guarded by help.test.ts).
 * - Setup-required integrations are described as setup-required, never as
 *   already working.
 */

import { PIN_LIMIT, defaultPinLabelList } from "../nav/pins";

export type HelpCategoryId =
  | "getting-started"
  | "competition"
  | "team"
  | "build"
  | "business"
  | "media"
  | "ai-models"
  | "billing-plans"
  | "account-access"
  | "integrations"
  | "admin-owner";

export type HelpCategory = {
  id: HelpCategoryId;
  label: string;
  /** One line under the group heading on /help. */
  blurb: string;
};

/** Ordered — mirrors the six product hubs plus the cross-cutting topics. */
export const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: "getting-started",
    label: "Getting started",
    blurb: "From a fresh workspace to your first event — navigation, Home, and imports.",
  },
  {
    id: "competition",
    label: "Competition",
    blurb: "Scouting, event day, strategy, and alliance selection.",
  },
  {
    id: "team",
    label: "Team",
    blurb: "The shared library, your personal kit, and everyday team surfaces.",
  },
  {
    id: "build",
    label: "Build",
    blurb: "Code review, coding-agent setup, and robot tooling.",
  },
  {
    id: "business",
    label: "Business",
    blurb: "Season money, reimbursements, sponsors, and funding.",
  },
  {
    id: "media",
    label: "Media",
    blurb: "Content workspace and the photo / video library.",
  },
  {
    id: "ai-models",
    label: "AI & models",
    blurb: "Keys, Automode, local models, and the subscription bridge.",
  },
  {
    id: "billing-plans",
    label: "Billing & plans",
    blurb: "The plan ladder, hosted credits, and spend controls.",
  },
  {
    id: "account-access",
    label: "Account & access",
    blurb: "Invites, roles, and what each member can see.",
  },
  {
    id: "integrations",
    label: "Integrations & connectors",
    blurb: "TBA, Onshape, GitHub, chat bridges, and self-hosted storage.",
  },
  {
    id: "admin-owner",
    label: "Admin & owner",
    blurb: "Running the team: provisioning, roles, and team configuration.",
  },
];

const CATEGORY_LABELS = new Map(HELP_CATEGORIES.map((c) => [c.id, c.label]));

export function helpCategoryLabel(id: HelpCategoryId): string {
  return CATEGORY_LABELS.get(id) ?? id;
}

export type HelpSection = {
  heading: string;
  /** Short paragraphs or bullets (plain text). */
  body: string[];
};

export type HelpArticle = {
  id: string;
  slug: string;
  title: string;
  /** One-line blurb for the hub list and search subtitle. */
  summary: string;
  /** Category on the hub — one of HELP_CATEGORIES. */
  category: HelpCategoryId;
  /** Extra terms for Cmd+K / /api/search (title + summary are always indexed). */
  keywords: string[];
  /** Deep link into the live product surface this article is about. */
  relatedHref: string;
  videoGuide?: "navigation";
  sections: HelpSection[];
};

export const HELP_ARTICLES: HelpArticle[] = [
  // ----------------------------------------------------------- Getting started
  {
    id: "getting-started",
    slug: "getting-started",
    title: "Set up a new team, start to first event",
    summary:
      "Your team → invite members → pick how AI is powered → import your old data → connect TBA for your first event.",
    category: "getting-started",
    keywords: [
      "getting started",
      "new team",
      "setup",
      "first event",
      "onboarding",
      "checklist",
      "rookie",
      "start here",
      "provision",
    ],
    relatedHref: "/team/getting-started",
    sections: [
      {
        heading: "1 · Get a team",
        body: [
          "Access is closed: a platform admin provisions each team and its owner, or — when your FRC team number is not claimed yet — an owner can self-serve it at /claim with a verified email.",
          "Everyone else joins by invite. There is no open sign-up; unknown emails land on the waitlist.",
        ],
      },
      {
        heading: "2 · Invite your people",
        body: [
          "Owners and admins invite exact emails from Team admin (/team/admin) with a role per person.",
          "The live Getting started checklist (/team/getting-started) tracks members, calendar, knowledge, and setup signals as you go.",
        ],
      },
      {
        heading: "3 · Decide how AI is powered",
        body: [
          "Every feature works on every plan — the choice is only where model calls run.",
          "Bring your own key or a local model at /team/ai-keys (free, unlimited by Vantage; you pay your provider).",
          "Use the hosted allowance included with your plan — no keys needed.",
          "Or pair one member's Claude Pro/Max or ChatGPT subscription as a bridge at /team/ai-bridge for $0 API cost.",
        ],
      },
      {
        heading: "4 · Bring your old data",
        body: [
          "Import calendars, scouting data, hours, tasks, notes, and your roster at /migrate — preview first, commit second.",
          "Dual-run your old tool for a week before switching off.",
        ],
      },
      {
        heading: "5 · First event",
        body: [
          "Sync Team Data under Team → Data (/team/data) and pick your active event — schedules, rankings, and match cards stay empty until then.",
          "Publish a scouting form (Competition → Scouting → Forms) before day one so scouts have something to fill.",
        ],
      },
    ],
  },
  {
    id: "team-basics",
    slug: "team-basics",
    title: "Calendar, Chat, People, Work, and Playbook",
    summary:
      "The Team hub's five workbenches: where meetings, messages, attendance, tasks, and the team wiki live.",
    category: "getting-started",
    keywords: [
      "team hub",
      "calendar",
      "chat",
      "messages",
      "attendance",
      "todos",
      "tasks",
      "playbook",
      "wiki",
      "subteams",
    ],
    relatedHref: "/team",
    sections: [
      {
        heading: "Calendar and Chat",
        body: [
          "Calendar holds practices, build sessions, and deadlines, scoped by subteam, with repeat rules for recurring meetings.",
          "Chat is the team's channel plus private messages — people appear once they accept an invite.",
        ],
      },
      {
        heading: "People and Work",
        body: [
          "People is one-tap attendance against the real roster; the Hours kiosk (/hours) lets students scan themselves in.",
          "Work is the shared action-item list — task board, standup, season plan, and shop tools nest under it.",
        ],
      },
      {
        heading: "Playbook",
        body: [
          "Playbook is the team wiki with page history. The Season roadmap, Bring your season importer, and the Team Library are pinned at its front.",
          "Playbook pages belong to one team. Choose your team, then write the pages.",
        ],
      },
    ],
  },
  {
    id: "bottom-island",
    slug: "bottom-island",
    title: "The five places, and your pins",
    videoGuide: "navigation",
    summary:
      `Home, Competition, Team, Build and Business are the sidebar on a computer and the bottom bar on a phone. Pin up to ${PIN_LIMIT} tools as shortcuts.`,
    category: "getting-started",
    keywords: [
      "island",
      "bottom island",
      "bottom bar",
      "bottom nav",
      "tabs",
      "your apps",
      "pinned apps",
      "pins",
      "shortcuts",
      "customize island",
      "personal navigation",
      "navigation tutorial",
      "navigation video",
      "find your way around",
      "search for calendar",
    ],
    relatedHref: "/dashboard?island=1",
    sections: [
      {
        heading: "Five places, everywhere the same",
        body: [
          "Home, Competition, Team, Build and Business are the places in the sidebar and the default phone bar.",
          "To put a widget’s shortcut in the phone bar, drag it from Edit Home onto a slot, or tap Arrange → Put shortcut in bottom bar. Appearance → Edit bottom bar also works. Home stays first; the other four positions can be shortcuts or empty. Save bar changes only your bar on this device and team.",
          "On a computer, the place you are in opens in the sidebar to its sections, with More tools for the rest. On a phone the same sections are the row under the page title.",
          "On a phone, open the menu at the top to browse every place your team can use, even if it is not on your bar. Type in the same menu to find a tool or ask AI. ⌘K or Ctrl+K goes straight to typing.",
          "On a keyboard, press / to search, or G and then a number to jump to a place: G 1 is Home, G 2 is the next place in your sidebar, and so on.",
          `Your pins are separate from the bar: find them in Pinned in the sidebar or Pinned tools in the phone menu. Out of the box they are ${defaultPinLabelList()}.`,
        ],
      },
      {
        heading: "Change them",
        body: [
          "Click the pencil next to Pinned in the sidebar, or open Pinned tools → Edit in the phone menu. Account → Appearance has the same button.",
          `Tap the red minus to remove a place, or the plus next to any place below to add it (up to ${PIN_LIMIT}). Drag the handle on the right to change the order, or focus it and use the arrow keys.`,
          "Tap Done to keep your changes, or Cancel to leave everything as it was.",
        ],
      },
      {
        heading: "Nothing gets lost",
        body: [
          "Every tool is still in its place (Competition, Team, Build or Business) and in search (⌘K or Ctrl+K), pinned or not.",
          "Reset to default puts the original pins back.",
        ],
      },
    ],
  },
  {
    id: "edit-home",
    slug: "edit-home",
    title: "Edit Home — drag, remove, add widgets",
    summary:
      "Your Home layout is personal. Live widgets show on the board; empty cards stay hidden until Edit Home.",
    category: "getting-started",
    keywords: [
      "dashboard",
      "edit home",
      "widgets",
      "customize",
      "drag",
      "remove widget",
      "home screen",
      "personal dashboard",
      "team board",
      "customize=1",
    ],
    relatedHref: "/dashboard?customize=1",
    sections: [
      {
        heading: "What you see",
        body: [
          "Home shows widgets that have real data — next match stays as the hero even when nothing is scheduled yet.",
          "Empty Setup cards stay off the board so Home is not a wall of placeholders. Tap Edit Home to add widgets or see every card.",
        ],
      },
      {
        heading: "Enter edit mode",
        body: [
          "On Home (/dashboard), tap Edit Home.",
          "You can also open /dashboard?customize=1 — it enters edit mode and cleans the query from the URL.",
        ],
      },
      {
        heading: "Rearrange and remove",
        body: [
          "Drag a card by its Arrange handle. Drop near a neighboring card to snap into place.",
          "Without dragging, tap Arrange to move a widget earlier or later, change its size, or remove it. A small Calendar shows the next item; larger sizes show more of the agenda.",
        ],
      },
      {
        heading: "Student vs mentor Home",
        body: [
          "A new student sees next match, My day, Learn, tasks, recent files, chat, and Ask AI.",
          "A mentor sees next match, duties that need a person, budget and part requests, attendance tonight, outreach hours, and announcements waiting on a read.",
        ],
      },
      {
        heading: "Add widgets",
        body: [
          "Choose Add widget, then tap the widget you want. It joins the board ready to arrange.",
          "Tap Done to save your personal Home. Owners and admins can also Save for team — that does not overwrite anyone else's personal layout.",
          "Reset (under More / board tools) restores default home widgets for the active board.",
        ],
      },
      {
        heading: "Your layout vs the team",
        body: [
          "Each member has their own Home. Teammates do not see your widget arrangement unless you open a team board on purpose.",
          "Match scores, scouting coverage, and TBA data stay team-scoped. Only the layout is personal.",
        ],
      },
    ],
  },
  {
    id: "migrate",
    slug: "migrate",
    title: "Import from other tools (Bring your season)",
    summary:
      "One source at a time: calendars, scouting exports, hours, Trello, Notion, and your STIMS roster — preview real rows, then commit.",
    category: "getting-started",
    keywords: [
      "import",
      "migrate",
      "bring your season",
      "ics",
      "csv",
      "qrscout",
      "purple standard",
      "scoutradioz",
      "trello",
      "notion",
      "stims",
      "roster",
      "switch tools",
      "lovat",
      "export csv",
    ],
    relatedHref: "/migrate",
    sections: [
      {
        heading: "What can come in",
        body: [
          "Calendar: an .ics URL or pasted .ics text from Google / Outlook / Apple Calendar.",
          "Scouting: The Purple Standard JSON, a QRScout config.json plus scanned payloads, a Scoutradioz raw export, or any scouting CSV with a header row (save the column mapping as a preset).",
          "People and tasks: an hours CSV (Lookout, GrizzlyTime, sign-in sheets), a Trello board JSON, Notion database JSON, and the STIMS roster CSV — which becomes a reviewed invite list, never auto-sent invites.",
        ],
      },
      {
        heading: "Preview, then commit",
        body: [
          "Every source shows the real rows it parsed before anything is written. An empty preview means the file had nothing readable.",
          "Rows the parser declined are always listed with the reason; a silent drop is treated as a bug.",
          "Notion OAuth pull stays setup-required until the server env is configured — the page says so instead of failing.",
        ],
      },
      {
        heading: "What cannot come in",
        body: [
          "Lovat exports CSV (raw reports + notes, or team averages). Bring those in here with Scouting CSV and map columns. Vantage’s miss is not “Lovat has no export” — it is wide answers on the Scouting hub (hub Export today is identity/timestamps; payload lives as JSON in takeout). A separate change owns hub-wide columns; this page only imports.",
          "After committing, dual-run both tools for a week before turning the old one off.",
        ],
      },
    ],
  },

  // --------------------------------------------------------------- Competition
  {
    id: "saturday-scouting",
    slug: "saturday-scouting",
    title: "Saturday scouting",
    summary:
      "Assign scouts, collect match and pit reports, review disagreements, then save your pick list — one loop for the event.",
    category: "competition",
    keywords: [
      "saturday scouting",
      "assign quals",
      "save this match",
      "save this pit",
      "conflicts",
      "lock this list",
      "lineup",
      "pick desk",
      "pit scouting",
    ],
    relatedHref: "/scouting",
    sections: [
      {
        heading: "Assign quals",
        body: [
          "Open Lineup (/scouting/lineup) once the schedule is posted.",
          "Assign first through last official match so every qual has a named scout.",
          "Do not start at Training, Coverage, or Ask AI — the board is Lineup.",
        ],
      },
      {
        heading: "Save this match",
        body: [
          "Open your assignment on Scouting. Fill the published match form for that team and match.",
          "Press Save this match. The row queues on this phone if the venue link is down.",
        ],
      },
      {
        heading: "Save this pit",
        body: [
          "Choose Visit a pit under Scouting task. Fill the published pit form; photo uploads are currently paused.",
          "Press Save this pit. Pit is not claimed scoring — do not treat it as a match sheet.",
        ],
      },
      {
        heading: "Conflicts",
        body: [
          "Choose Disagreements under Scouting task. Lead-only tools appear when your role allows them.",
          "Conflicts are entry-backed: pick the winning field when two scouts disagree.",
          "Stay on this hub. /scout-disagreements is a satellite, not the Saturday door.",
        ],
      },
      {
        heading: "Rank your picks, then save the list",
        body: [
          "After quals are in, choose Pick list in Competition. Select an existing list or New pick list.",
          "Under Event pool, press Add on a team: it goes to the column we suggest (First, Second, Third or Watch).",
          "Drag a team by its handle (the two rows of dots) to change its place or move it to another column. With the keyboard, focus the handle and press the up or down arrow keys. Under More you can move it to a column, see where it plays, or remove it.",
          "When the list is right, press Save pick list. Your saved order is available after reload and remains editable.",
          "Use Teams → Our scouting to compare robots and adjust pick weights before setting your order. Alliance selection opens from the link below Pick list.",
        ],
      },
      {
        heading: "If signal dies",
        body: [
          "Save anyway. Matches saved without signal stay on the phone and send by themselves when it has signal again.",
          "Hand off by QR only when a phone cannot get signal at all: a teammate whose phone has signal scans it. Details are in Scouting and offline.",
        ],
      },
    ],
  },
  {
    id: "scouting-offline",
    slug: "scouting-offline",
    title: "Scouting and offline",
    summary:
      "Match and pit forms work without signal. Saved entries send when the phone is back online; coverage fills in from real entries only.",
    category: "competition",
    keywords: [
      "scouting",
      "offline",
      "outbox",
      "indexeddb",
      "sync",
      "form builder",
      "coverage",
      "offline shell",
      "venue",
    ],
    relatedHref: "/competition?tab=scouting",
    sections: [
      {
        heading: "Where to scout",
        body: [
          "The Saturday loop is assign scouts → save match and pit reports → review disagreements → save your pick list. Open Saturday scouting in Help for that path; this page covers venue Wi-Fi.",
          "Open Competition → Scouting, or the Scouting Hub route under Competition.",
          "Build or edit forms under Competition → Scouting → Forms before expecting match/pit sheets.",
        ],
      },
      {
        heading: "Offline and sync",
        body: [
          "When the signal drops, entries and photos are saved on the phone, kept apart for each team.",
          "The Online / Offline pill at the top says how many are waiting; Sync now sends them as soon as there is signal.",
          "Before the event, open Scouting on each phone once and press Get this phone ready, so it opens with no signal at all.",
        ],
      },
      {
        heading: "Coverage and handoff",
        body: [
          "Coverage shows which robots still need a scout; it stays empty until real entries exist. One entry per robot per match counts as covered.",
          "No signal for a long time? Scouting → Tools → QR handoff shows a code. With reports waiting offline, QR handoff also appears next to the sync status. A teammate whose phone has signal scans it and sends your matches.",
        ],
      },
    ],
  },
  {
    id: "event-day-command",
    slug: "event-day-command",
    title: "Event Day and Command",
    summary:
      "Field-side command for the active event. Surfaces stay empty until schedule and ops data are real.",
    category: "competition",
    keywords: [
      "event day",
      "command",
      "my day",
      "field",
      "pit",
      "match schedule",
      "competition hub",
      "ops",
    ],
    relatedHref: "/competition?tab=command",
    sections: [
      {
        heading: "Open Command",
        body: [
          "Competition → Event day, or /command (Vantage Event Day).",
          "Choose your team and active event first. Command stays blank until the schedule is saved.",
        ],
      },
      {
        heading: "What you get",
        body: [
          "Field-side ops for the current event: next actions, travel/lodging clarity when logged, and cross-links to My Day, Schedule, Strategy, and Logistics.",
          "My Day (/competition?tab=my-day) focuses on now/next match for you — also empty until real match rows exist.",
        ],
      },
      {
        heading: "Related tools",
        body: [
          "Match checklist, pit displays, and the pre-match briefing hang off the same event context.",
          "If TBA is not connected, connect it under Team → Data before expecting live ranks or match times.",
        ],
      },
    ],
  },
  {
    id: "alliance-season",
    slug: "alliance-season",
    title: "Alliance Selection Desk and Season Planning",
    summary:
      "Live pick board with scout evidence; season goals and milestones from real attendance and build tasks.",
    category: "competition",
    keywords: [
      "alliance selection",
      "pick list",
      "pick desk",
      "alliance desk",
      "season planning",
      "milestones",
      "goals",
      "ics",
    ],
    relatedHref: "/alliance-selection-desk",
    sections: [
      {
        heading: "Alliance Selection Desk",
        body: [
          "Open Alliance Selection Desk from Competition → Strategy → Alliance desk (/competition?tab=alliance-selection-desk).",
          "Use the live 8-alliance pick board, attach scout evidence, and watch TBA conflict flags against real team_event_metrics.",
          "Drive-team export/print is available when you have a real board — ranks come from that board.",
        ],
      },
      {
        heading: "Season Planning Workspace",
        body: [
          "Open Season Planning from Team → Work → Season plan (/team?tab=season-planning-workspace).",
          "Map goals → milestones → owners, with optional ICS calendar hooks.",
          "Progress comes from real attendance and build_tasks only — completion % stays blank without those rows.",
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------- Team
  {
    id: "files",
    slug: "files",
    title: "Files — the team drive and your own space",
    summary:
      "Every member gets a private space; the team gets a shared one. Store supported documents, make folders, and share permitted records. Photo/video uploads and storage setup are retired.",
    category: "team",
    keywords: ["files", "drive", "upload", "share", "link", "video", "flyer", "pdf", "personal", "my files", "shared with me"],
    relatedHref: "/files",
    sections: [
      {
        heading: "Two spaces",
        body: [
          "My files is yours. Mentors and owners cannot open it — that is enforced in the database, not just hidden in the page.",
          "Team files is everyone's. Any member can add to it; the uploader or an owner/admin can remove a file.",
          "Media Library, CAD Vault and the older Team Library show inside Team files as their own folders, so there is one place to look.",
        ],
      },
      {
        heading: "Sharing",
        body: [
          "Share creates a link anyone can open, or sends the file to specific email addresses with a note. Set an expiry, choose view or download, and revoke any share later.",
          "A share of a personal file is a deliberate act by its owner; nobody else can create one.",
          "Shared with me lists what others have sent to your address.",
        ],
      },
      {
        heading: "Where the bytes go",
        body: [
          "Supported documents use the configured document workflow. New photo/video uploads and storage-node setup are unavailable; previously stored records are retained. Use Match Video Index for external video links.",
        ],
      },
    ],
  },
  {
    id: "team-profile",
    slug: "team-profile",
    title: "Team profile — what the public record says about your team",
    summary:
      "Built the first time an owner or admin opens it: where you are from, rookie year, seasons competed, awards, recent events, EPA and ranks — from Team Data.",
    category: "team",
    keywords: ["team profile", "dossier", "rookie year", "awards", "epa", "rank", "statbotics", "blue alliance", "history"],
    relatedHref: "/team/profile",
    sections: [
      {
        heading: "What it knows, and from where",
        body: [
          "Profile, seasons and awards come from Team Data. Career and per-season EPA and world / country / state ranks come from Statbotics.",
          "Anything a source does not have reads 'not on record'. If one source did not answer, the page says which.",
          "Nobody scrapes your roster: no public source knows who is on your team. The people counts are your own memberships.",
        ],
      },
      {
        heading: "Why it matters",
        body: [
          "Every Ask AI answer starts from these facts, so 'how did our season go' is answered from the record rather than guessed.",
          "It refreshes weekly on its own. Rebuild now is on the page for owners and admins.",
        ],
      },
    ],
  },
  {
    id: "calendar-tasks-and-find-a-time",
    slug: "calendar-tasks",
    title: "Calendar — tasks on the calendar and Find a time",
    summary:
      "Tasks with a due date sit on the calendar and can be ticked off there. Find a time suggests meeting slots from when your team actually turns up.",
    category: "team",
    keywords: ["calendar", "tasks", "todo", "due", "find a time", "schedule", "meeting", "build night", "attendance"],
    relatedHref: "/team?tab=calendar",
    sections: [
      {
        heading: "Tasks on the calendar",
        body: [
          "Open tasks with a due date appear in the all-day row, in month cells, and in the list. Tick the box to mark one done; it goes through the same task list as Work.",
          "Quick add switches between Event and Task, so a deadline can be written down where you noticed it.",
          "If venue Wi-Fi dies, the last calendar stays on screen. Ticking a date or adding one saves on this phone and uploads when you are back online. Seeding a whole season template still needs a connection. For kickoff-relative milestones, see Season calendar.",
        ],
      },
      {
        heading: "Find a time",
        body: [
          "Describe what you need in a sentence — 'a two hour build session next week for mechanical'. The suggestions come from your own past sessions, RSVPs and attendance, and are checked against the calendar for clashes; each one shows why it was suggested.",
          "It needs at least three past sessions before it will call something a pattern. With no history it says so instead of guessing.",
          "Nothing is added to the calendar until you pick a slot and press Add.",
        ],
      },
    ],
  },
  {
    id: "season-calendar",
    slug: "season-calendar",
    title: "Season calendar",
    summary:
      "Kickoff-relative dates for the build season. The last list stays on this phone; ticking or adding a date uploads when you reconnect. Seeding a whole template needs a connection.",
    category: "team",
    keywords: [
      "season calendar",
      "kickoff",
      "milestones",
      "build season",
      "offline calendar",
      "season board",
    ],
    relatedHref: "/calendar",
    sections: [
      {
        heading: "What you see",
        body: [
          "Dates counted from kickoff: bag day, first event, stop-build, and the other season markers your team added.",
          "If venue Wi-Fi dies, a quiet bar says you are looking at the copy saved on this phone. The same list stays up.",
        ],
      },
      {
        heading: "What to do",
        body: [
          "Open Season calendar once on venue Wi-Fi so it caches. Tick a date done or add one — those changes wait on this phone and send when you reconnect.",
          "Adding a whole season template still needs a connection — wait until you are back online.",
        ],
      },
    ],
  },
  {
    id: "outreach-by-person",
    slug: "outreach-by-person",
    title: "Outreach hours by person",
    summary:
      "Log an outreach event once and name everyone who helped, each with their own minutes. The By-person table adds it up for awards, grants and the students themselves.",
    category: "business",
    keywords: ["outreach", "impact", "hours", "volunteer", "who helped", "community", "award evidence"],
    relatedHref: "/impact",
    sections: [
      {
        heading: "Logging",
        body: [
          "Anyone on the team can log an activity and tick the people who were there. Minutes prefill from the event's length and can be changed per person.",
          "Leave minutes blank if you do not know — it shows as 'not recorded' rather than counting as zero or as the whole event.",
          "Team members (count) is the headline number and may be larger than the named list; a parent volunteer without an account still counts.",
        ],
      },
      {
        heading: "Per-person totals",
        body: [
          "Hours are each person's own recorded minutes across the season. Add people to an activity later with Add people on its row.",
        ],
      },
    ],
  },
  {
    id: "parts-catalog",
    slug: "parts-catalog",
    title: "Parts catalog — what to order and what it is called",
    summary:
      "A curated list of the COTS parts FRC teams buy — motors, control, pneumatics, hardware, stock, drive, bearings, batteries, tools — with the spec that picks one over its neighbour.",
    category: "business",
    keywords: ["parts", "catalog", "order", "cots", "neo", "spark max", "bearing", "hex shaft", "box tube", "nyloc", "vendor"],
    relatedHref: "/parts-catalog",
    sections: [
      {
        heading: "Using it",
        body: [
          "Search by the words you would say — 'nyloc', '1x1 tube', 'hex bearing'. Parts already in your inventory are marked.",
          "Add to inventory creates the stock row with name, vendor, part number, unit and a suggested reorder point, at 0 on hand — set the real count on Inventory.",
          "Request it opens Part requests with the item and the vendor link filled in; a mentor approves it against the season budget.",
        ],
      },
      {
        heading: "What it deliberately does not do",
        body: [
          "No prices: they change monthly and a stale price looks authoritative. The vendor link is the price.",
          "Part numbers only where they are certain; otherwise the vendor link searches by name.",
        ],
      },
    ],
  },
  {
    id: "assembly-manual",
    slug: "assembly-manual",
    title: "Assembly manual — a build book from your CAD",
    summary:
      "Point it at your Onshape assembly and it produces a step-by-step build book: parts per step, cut and drill and tap lines, pictures, a materials list, and a PDF.",
    category: "build",
    keywords: ["assembly", "manual", "build book", "instructions", "lego", "onshape", "pdf", "cut list", "bom"],
    relatedHref: "/assembly-manual",
    sections: [
      {
        heading: "How a run works",
        body: [
          "An owner or admin starts a run from a CAD vault document with an Onshape link, or by pasting one. The job runs on your team's relay and checkpoints as it goes, so a long robot can take hours and survive a restart.",
          "Two different ordering strategies are run and reconciled; every step is checked for feasibility (a part must be reachable, fasteners follow the parts they join). Disagreements are listed in the run report.",
        ],
      },
      {
        heading: "What it will and will not say",
        body: [
          "Every cut, drill and tap line traces to a feature in the CAD. Where the CAD does not specify something — a tube drawn at nominal length, a hole with no thread — the line says 'confirm — not specified in CAD' instead of guessing.",
          "Per-step pictures come from Onshape renders. If a partial-assembly render is not possible the step shows a per-part picture and says so under it.",
          "Model with named parts, hole features with callouts, and stock at cut length to get the most complete book. See docs/ASSEMBLY_MANUAL.md for the modelling guide.",
        ],
      },
    ],
  },
  {
    id: "learn-cad-naming",
    slug: "cad-naming",
    title: "Naming CAD parts so the next person can find them",
    summary:
      "Subsystem · What it is · Which one. 'New Part 1' costs a team hours in March; a name is the cheapest documentation there is.",
    category: "build",
    keywords: ["cad", "naming", "onshape", "part names", "new part 1", "learn cad", "convention"],
    relatedHref: "/cad-learn",
    sections: [
      {
        heading: "The pattern",
        body: [
          "DT — Swerve module plate — FL. Intake — Side plate — L. Elevator — Carriage bearing block. Climber — Hook — Rev B.",
          "Name the part the moment you make it, name Part Studios for the group of parts they hold, and name the sketches that drive other features.",
          "Never a date, a person's name, or 'new' / 'final'. The version history already knows who and when.",
        ],
      },
      {
        heading: "Why it matters beyond tidiness",
        body: [
          "The assembly manual, the bill of materials and CAD review read names straight from the document. 'Part 1' becomes a manual step that says 'attach Part 1 to Part 2'.",
          "The full lesson, with practice and a check, is in Learn CAD.",
        ],
      },
    ],
  },
  {
    id: "team-6925-lab",
    slug: "team-6925-lab",
    title: "Team 6925 lab — programming and mechanical tracks",
    summary:
      "Two paced tracks with official docs only: programming (WPILib, command-based, swerve, PathPlanner, Limelight, AdvantageScope) and mechanical (shop safety, Onshape, fasteners, gearing, drawings, mechanisms, weight and inspection). Every week ends in something you can check.",
    category: "build",
    keywords: ["6925", "limelight", "wpilib", "pathplanner", "github", "cad video tutor", "learn cad"],
    relatedHref: "/learn/6925",
    sections: [
      {
        heading: "What is on the page",
        body: [
          "Vision, robot code, GitHub, and vendor docs — each group has one link to open first.",
          "Weeks 1–4 are laptop, GitHub, Limelight, and PathPlanner. Week 5 is Learn CAD: CAD Video Tutor on cast iron, then the grader.",
        ],
      },
      {
        heading: "What stays blank",
        body: [
          "Detection percentages, typed mass, and lesson scores stay blank. Explore Onshape shows document names and last-edited times from the connected account.",
        ],
      },
    ],
  },
  {
    id: "checked-step-by-step",
    slug: "checked-step-by-step",
    title: "Guided tracks — every step is checked",
    summary:
      "Your first Onshape part, and Team 6925's programming and mechanical weeks, one step at a time. A step counts only when Vantage has checked it: your Part Studio in Onshape, your build output, your pull request on GitHub, or a lead's check.",
    category: "build",
    keywords: ["tutorial", "step by step", "check my work", "onshape", "wpilib", "6925", "learn", "verify"],
    relatedHref: "/learn/guided",
    sections: [
      {
        heading: "How a step is checked",
        body: [
          "Onshape steps: paste your Part Studio's address. Vantage reads it through your connected Onshape account and looks for what the step asks for (a sketch, an extrude, a Hole, a fillet, a Variable, a material). It only reads; it never edits your document.",
          "Code steps: paste what your build or the Driver Station printed, or your motor and vision code. Vantage looks for the lines a working setup prints, like BUILD SUCCESSFUL and Robot program starting.",
          "GitHub steps: paste your pull request or tag link. Vantage asks GitHub that it exists (public repositories only).",
          "Shop steps no software can see, like tool sign-offs, say so: you mark them done after a lead has checked them with you, and they are labelled that way.",
        ],
      },
      {
        heading: "Progress",
        body: [
          "Your progress is saved to your team, on any device. The first step not yet checked opens when you come back. Do it again reopens a step.",
        ],
      },
    ],
  },
  {
    id: "rank-projection",
    slug: "rank-projection",
    title: "Rank projection and chance to captain",
    summary:
      "Where the qualification rounds are likely to leave us: the rest of the schedule played out 10,000 times from each match's win chance, with our chance of finishing in the top eight and the seed range we usually land in.",
    category: "competition",
    keywords: ["rank", "seed", "captain", "alliance selection", "projection", "monte carlo", "what if"],
    relatedHref: "/ranking-projection",
    sections: [
      {
        heading: "What the numbers are",
        body: [
          "Chance to captain counts how often we finish in the top eight across 10,000 simulated finishes. 'Usually seed 4–9' is the middle 80% of those finishes.",
          "Every input is real: ranking points already banked, the remaining schedule, and each match's win chance. A match nobody could predict counts as a coin flip, and the page says how many there are.",
          "Force a result in What-if the rest of quals to see how one match changes the projection.",
        ],
      },
    ],
  },
  {
    id: "ask-ai",
    slug: "ask-ai",
    title: "Ask AI — what it can answer, and from what",
    summary:
      "One button on every page. It answers from your team's data and the public record, cites what it used, and says when it does not know.",
    category: "ai-models",
    keywords: ["ask ai", "assistant", "chat", "prediction", "strategy", "design help", "writer"],
    relatedHref: "/ai?tab=chat",
    sections: [
      {
        heading: "What it is for",
        body: [
          "Strategy questions and match predictions from your scouting plus Team Data; design questions against your CAD and the parts catalog; writing for grants, sponsors and updates; and finding a meeting time from your attendance history.",
          "It starts from the team profile, so it already knows where you are from, how long you have competed and how your seasons went.",
        ],
      },
      {
        heading: "What it will not do",
        body: [
          "Invent a number. If the data is not there it says so.",
          "Change CAD or push code on its own. Those always wait for a person.",
          "Keys, budgets, memory and governance are under Settings — that is where the controls live now, not a separate AI area.",
        ],
      },
    ],
  },
  {
    id: "team-library",
    slug: "team-library",
    title: "Team Library — links and older uploads (now inside Files)",
    summary:
      "The older shared shelf. Files (/files) is where the team's files live now; the Library still holds links and earlier uploads and appears inside Files as its own folder.",
    category: "team",
    keywords: [
      "library",
      "files",
      "upload",
      "step",
      "dxf",
      "cad files",
      "pdf",
      "manuals",
      "folders",
      "links",
      "share",
      "restricted",
      "resources",
    ],
    relatedHref: "/files",
    sections: [
      {
        heading: "Any file, plus links",
        body: [
          "STEP, DXF, F3D CAD, PDFs, vendor manuals, images, zips, and code all upload — up to 100 MB per file in team Drive. Bigger files belong on a paired storage computer.",
          "Links are first-class resources too: save an external URL on its own, or attach links to a file (a vendor page next to its STEP, a video next to a manual).",
          "Files get a title from their name, plus optional notes and tags; duplicates are detected by content hash instead of stored twice.",
        ],
      },
      {
        heading: "Folders that nest",
        body: [
          "Create folders inside folders to mirror how your team thinks — CAD by subsystem, manuals by vendor, season by season.",
          "Moving a folder into its own subtree is blocked, so the tree cannot knot itself.",
          "Filter by type (CAD, documents, images, links, archives, code) or search across titles, notes, and tags.",
        ],
      },
      {
        heading: "Who can see what",
        body: [
          "Everything defaults to team-wide. Switch a file or folder to “Only specific members” and pick people to restrict it.",
          "Restricted items stay visible to the creator, the chosen members, and team owners/admins — the sharing panel states the audience exactly.",
          "Anyone on the team can add resources; renaming, moving, re-sharing, and deleting is limited to the creator and owners/admins.",
        ],
      },
      {
        heading: "Where the bytes live",
        body: [
          "Uploads within the cap are stored in the team database. Images preview inline; everything else is a download card that keeps its original filename.",
          "Large photos and videos live in the team's own Google Drive folder, linked from Connectors.",
        ],
      },
    ],
  },
  {
    id: "my-kit",
    slug: "my-kit",
    title: "My Kit — your personal to-do view",
    summary:
      "One page answering “what do I need right now”: your tasks, events, duties, scout shifts, hours, tools, and money — all linking back to the owning surface.",
    category: "team",
    keywords: [
      "my kit",
      "personal",
      "my tasks",
      "my assignments",
      "my hours",
      "my stuff",
      "what do i do",
      "rsvp",
      "duties",
    ],
    relatedHref: "/my-kit",
    sections: [
      {
        heading: "What it collects",
        body: [
          "Tasks and todos assigned to you, upcoming calendar events with your RSVP, event-day duties, scouting shift assignments, media items you owe, tool loans in your name, and your purchase requests and reimbursements.",
          "Your logged shop hours show with streak and open-session state; learning predictions, skills, and your onboarding track appear when those exist.",
        ],
      },
      {
        heading: "How it behaves",
        body: [
          "My Kit owns no data and writes nothing — every row links to the surface that owns the record, so acting on an item happens in the right place.",
          "Sections are ordered by your subteam focus (a scout sees scouting first, a programmer sees code-adjacent work first).",
          "Empty sections say so honestly, and a section whose backing feature is not in this deployment says that too — those are different states, not the same zero.",
        ],
      },
    ],
  },
  {
    id: "team-invites",
    slug: "team-invites",
    title: "Invite teammates by email",
    summary:
      "Owners and admins send an exact-email invite, copy the link if needed, and the recipient signs in with that address to join.",
    category: "account-access",
    keywords: [
      "invite",
      "invitation",
      "members",
      "team admin",
      "add teammate",
      "resend invite",
      "copy invite link",
    ],
    relatedHref: "/team/admin",
    sections: [
      {
        heading: "Send an invite",
        body: [
          "Open Team admin and use Add a teammate. Enter the person's email and role (Scout, Admin, or Viewer).",
          "Send invite creates the row first. If email is configured, they also get a message. You always get a copyable link for that send.",
          "Local development does not send email — copy the link and share it. Re-inviting the same pending email rotates the link instead of stacking duplicates.",
        ],
      },
      {
        heading: "Accepting",
        body: [
          "The recipient opens /invite?token=…, signs in with the invited email, and taps Accept invitation.",
          "Wrong account? Sign out and switch to the invited address. Team numbers never join a team by themselves.",
        ],
      },
    ],
  },
  {
    id: "hub-access",
    slug: "hub-access",
    title: "Limit hub access for scouts and viewers",
    summary:
      "Owners and admins restrict Vantage pillars and tabs per member from Team security — unrestricted by default.",
    category: "account-access",
    keywords: [
      "hub access",
      "section access",
      "acl",
      "section access",
      "restrict tabs",
      "scout access",
      "viewer access",
      "team security",
    ],
    relatedHref: "/team/security",
    sections: [
      {
        heading: "Where to configure",
        body: [
          "Open Team → Team security (or search “hub access”).",
          "Scroll to Hub access under authentication policy and capabilities.",
          "Only scouts and viewers can be restricted. Owners and admins stay unrestricted.",
        ],
      },
      {
        heading: "How section access works",
        body: [
          "With no hubs checked, the member is unrestricted (sees every pillar).",
          "Check a hub to allow it. Leave its tabs unchecked for full access inside that hub.",
          "Checking any tab limits the member to those tabs only — empty tab selection means every tab.",
          "Clear all hubs and save to restore unrestricted navigation.",
        ],
      },
      {
        heading: "What members see",
        body: [
          "Hidden hubs disappear from the island, drawer, and Cmd+K for that member.",
          "Always-available paths like Home, Account, Help, and notifications stay reachable.",
        ],
      },
    ],
  },

  // --------------------------------------------------------------------- Build
  {
    id: "bugbot-ultra",
    slug: "bugbot-ultra",
    title: "Scan GitHub with Bugbot",
    summary:
      "Connect a robot-code repo, then scan on your subscription or pay Bugbot Ultra ($1 scan, $2 fix, $1 recheck). Findings must quote the source.",
    category: "build",
    keywords: [
      "bugbot",
      "github",
      "code review",
      "ultra",
      "scan repo",
      "fix diff",
      "recheck",
      "robot code",
    ],
    relatedHref: "/bugbot",
    sections: [
      {
        heading: "Connect GitHub first",
        body: [
          "Owners and admins link a PAT or OAuth app under Team admin. Bugbot never requests workflow scope and never pushes.",
          "On Bugbot, pick the robot-code repo and optionally load one file, or scan the connected tree (.java, .cpp, .py, vendordeps).",
        ],
      },
      {
        heading: "Subscription vs Ultra",
        body: [
          "Subscription Bugbot uses your team's AI key or plan allowance — including keys you paste and models that run in the shop.",
          "Bugbot Ultra is a hosted API priced at $1.00 to scan, $2.00 to propose a fix, and $1.00 to recheck. It does not use your team's keys — it is the one deliberately hosted-only AI feature.",
        ],
      },
      {
        heading: "Fixes stay human-approved",
        body: [
          "A proposed fix is a unified diff you copy. Vantage does not open a pull request or deploy to a robot.",
          "Recheck quotes remaining issues in the current source. Empty findings are not a competition-legal stamp.",
        ],
      },
    ],
  },
  {
    id: "agent-config",
    slug: "agent-config",
    title: "Team agent config — shared rules for coding agents",
    summary:
      "Author rules, subagents, MCP servers, permissions, and skills once; sync them into every member's Claude Code and Cursor.",
    category: "build",
    keywords: [
      "agent config",
      "claude code",
      "cursor",
      "claude.md",
      "mcp",
      "subagent",
      "skills",
      "permissions",
      "team rules",
      "coding agent",
      "sync",
    ],
    relatedHref: "/team/agent-config",
    sections: [
      {
        heading: "Five item kinds",
        body: [
          "Rules (plain markdown appended to agent context), subagent definitions, MCP server entries, permission snippets, and SKILL.md skills.",
          "Invalid content still saves — never lose a draft — but is badged invalid and excluded from every sync and bundle until fixed.",
          "MCP entries are not secret storage: values that look like real credentials are refused. Use ${PLACEHOLDER} values that each member sets locally.",
        ],
      },
      {
        heading: "Sync into Claude Code and Cursor",
        body: [
          "Run `vantage-cad agent sync` in your repo. For Claude Code it writes .claude/agents, .claude/skills, a team-rules import inside marked lines of CLAUDE.md, and vantage-prefixed .mcp.json entries — idempotent, never touching your own files.",
          "The same sync writes Cursor's native formats: .cursor/rules/vantage/*.mdc, .cursor/skills/vantage/, and vantage-prefixed .cursor/mcp.json entries. Subagents and permissions have no Cursor equivalent, so they are reported as skipped.",
          "Permissions are a security change, so they land as a suggested file plus an instruction — never merged into settings automatically.",
        ],
      },
      {
        heading: "Who sees and edits what",
        body: [
          "Members can read; writing needs owner/admin unless the org enables member edits.",
          "Each item can be visible to the entire team or only to specific people you pick.",
          "Every save is versioned with restorable history, and the Vantage in-app agent automatically injects the org's valid rules into its runs — recorded in run provenance.",
          "Custom agents can pull everything as typed JSON from GET /api/agent-config/bundle.",
        ],
      },
    ],
  },

  // ------------------------------------------------------------------ Business
  {
    id: "season-finance",
    slug: "season-finance",
    title: "Season finance desk",
    summary:
      "Plan school funds, fees, grants, sponsors, and fundraisers, then log receipts — totals stay blank until real rows exist.",
    category: "business",
    keywords: [
      "season finance",
      "purchase log",
      "funding sources",
      "school funds",
      "student fees",
      "ledger",
    ],
    relatedHref: "/business?tab=finance",
    sections: [
      {
        heading: "One season money plan",
        body: [
          "Business → Money rolls planned vs received income against planned vs actual spend for the selected season.",
          "Under Other money in, add school or district funds, student fees and other income. Sponsor money, grants and fundraisers are counted from their own pages.",
        ],
      },
      {
        heading: "Purchase log vs Orders vs Reimbursements",
        body: [
          "Log receipts and cash buys on the purchase log. Amazon / buy-link approvals stay under Orders.",
          "Money a member fronted personally goes through Reimbursements (/reimbursements) — only a claim marked paid counts in the ledger.",
          "Paid Season Costs and awarded grants still count in the rollup so you do not need a second ledger.",
        ],
      },
      {
        heading: "What stays empty",
        body: [
          "KPIs stay at $0 or — until someone records a real source or receipt.",
          "Card and bank numbers are stripped from finance writes. Link a receipt URL instead of pasting account details.",
        ],
      },
      {
        heading: "Who can manage money",
        body: [
          "The team owner always manages money, and chooses anyone else who does: open Team admin, pick a person, then Access → Money → Manage money. Admins don't get it automatically.",
          "People who manage money set budgets and categories, record spending, sponsor money and fundraiser proceeds, approve purchase and part requests, pay reimbursements, and link grant spend.",
          "Everyone else can see the team's money and still ask: submit a purchase or part request, or file their own reimbursement. A parent or guest can look but not change anything — the owner switches them to Student first if they should manage money.",
          "Team admin and the Money tab both show who manages money right now.",
        ],
      },
    ],
  },
  {
    id: "reimbursements",
    slug: "reimbursements",
    title: "Reimbursements — pay members back",
    summary:
      "File a claim with a PDF receipt, the treasurer works the approve/deny/paid queue, and only paid claims touch the team ledger.",
    category: "business",
    keywords: [
      "reimburse",
      "reimbursement",
      "pay me back",
      "receipt",
      "expense claim",
      "treasurer",
      "approve",
      "paid",
    ],
    relatedHref: "/reimbursements",
    sections: [
      {
        heading: "Filing a claim",
        body: [
          "Enter the amount, what it was for, and attach a PDF receipt. Export or scan the receipt as a PDF before attaching it. Existing image receipts remain readable.",
          "A draft is visible only to you. Submit it when the receipt is attached; withdrawing a submitted claim returns it to draft.",
        ],
      },
      {
        heading: "The treasurer queue",
        body: [
          "Only the people who manage money — the team owner and the people they chose — see Approve, Deny, and Mark paid. A denied claim shows the note so the filer can fix and resubmit.",
          "Statuses read plainly: Waiting on treasurer → Approved — not paid yet → Paid.",
        ],
      },
      {
        heading: "Honest money math",
        body: [
          "Only a PAID claim mirrors into the team's finance ledger — an approved-but-unpaid claim is a promise, not cash.",
          "Undoing a payment removes the ledger row in the same transaction, so the balance can never keep money the claim no longer represents.",
          "Budget-vs-actual by category and the one-file season financial report sit on the same page; a category with no budget says so instead of showing a fake percentage.",
        ],
      },
    ],
  },
  {
    id: "funding-profile",
    slug: "funding-profile",
    title: "Team funding profile and sponsor tools",
    summary:
      "Affiliation and funding paths shape Business Vantage — teams that disallow sponsors hide sponsor destinations.",
    category: "business",
    keywords: [
      "funding",
      "affiliation",
      "school funded",
      "outside grants",
      "sponsors allowed",
      "private school",
      "funding profile",
      "hide sponsors",
    ],
    relatedHref: "/team/background",
    sections: [
      {
        heading: "Set during onboarding",
        body: [
          "Owners and admins choose affiliation (private school, public school, or community) and at least one funding path: school funds, outside grants, or sponsors allowed.",
          "Many private schools self-fund and disallow outside sponsors — uncheck Sponsors allowed when that matches your team.",
        ],
      },
      {
        heading: "What changes in Vantage",
        body: [
          "When Sponsors allowed is off, Business hub tabs and drawer links for Sponsor wall, Suite, Matching Gift Finder, and related tools stay hidden.",
          "Grants, budget, awards, and Media stay available when those funding paths apply.",
        ],
      },
      {
        heading: "Update later",
        body: [
          "Owners and admins can change affiliation and funding paths under Team → Background after onboarding.",
          "Changes apply to navigation immediately for the team. Sponsor tools stay hidden until you pick a funding model that includes them.",
        ],
      },
    ],
  },

  // --------------------------------------------------------------------- Media
  {
    id: "media-workspace",
    slug: "media-workspace",
    title: "Media team for press and business",
    summary:
      "Top-level Vantage Media pillar for calendar, drafts, kit, and impact — empty until real rows exist.",
    category: "media",
    keywords: [
      "media",
      "press kit",
      "social",
      "media kit",
      "outreach",
      "content calendar",
      "business media",
      "photos",
      "captions",
      "media pillar",
    ],
    relatedHref: "/media",
    sections: [
      {
        heading: "Open Media",
        body: [
          "Open the Media pillar from the Vantage island, drawer, or Cmd+K — search “Media”.",
          "You can also pin Media as one of your four island apps.",
          "Choose your team. Media belongs to this team like the other tools.",
        ],
      },
      {
        heading: "What the tiles mean",
        body: [
          "Kit readiness and asset counts come from Media Kit profile fields and uploaded URLs.",
          "Upcoming outreach and “tagged media” come from calendar events you scheduled.",
          "Media impact and people reached come only from Community Impact rows with category media.",
          "Content items are drafts and posts you created here. Reach stays empty until you log it.",
        ],
      },
      {
        heading: "Where to edit",
        body: [
          "Use Calendar for press days and demos; Drafts for captions and AI-assisted posts (metered).",
          "Use Kit for bios, logos, and one-pagers; Impact to review logged media outreach.",
          "Your actual photos and videos live in the Media library (/media-library), nested under Kit.",
          "Empty states stay empty until you add real data — Vantage does not fill in made-up media metrics.",
        ],
      },
    ],
  },
  {
    id: "media-library",
    slug: "media-library",
    title: "Media library — previous records",
    summary:
      "Photo/video uploads and storage setup are retired. Previously stored records are retained; external match-video links remain supported.",
    category: "media",
    keywords: [
      "media library",
      "photos",
      "videos",
      "album",
      "gallery",
      "pictures",
      "upload photo",
      "clips",
    ],
    relatedHref: "/media-library",
    sections: [
      {
        heading: "Existing records",
        body: [
          "New photo/video uploads, capture and recording are unavailable. This change does not delete existing files or metadata.",
          "Existing files can be read only where their original storage remains available and your account is authorized.",
          "Use Match Video Index to save a supported external video link, timestamps and notes.",
        ],
      },
      {
        heading: "Organizing and finding",
        body: [
          "Use the event, team and timestamps on external match-video records to find relevant footage.",
          "Supported documents and CAD artifacts remain separate from retired media storage.",
        ],
      },
    ],
  },

  // --------------------------------------------------------------- AI & models
  {
    id: "byok-automode",
    slug: "byok-automode",
    title: "Your AI keys and Automode",
    summary:
      "Anyone can paste personal OpenAI or Anthropic keys. Admins can set team-wide keys. Ollama and LM Studio use an OpenAI-compatible base URL.",
    category: "ai-models",
    keywords: [
      "byok",
      "ai keys",
      "api keys",
      "automode",
      "openai",
      "anthropic",
      "google",
      "openrouter",
      "groq",
      "mistral",
      "ollama",
      "lm studio",
      "local model",
      "routing",
      "bring your own key",
    ],
    relatedHref: "/team/ai-keys",
    sections: [
      {
        heading: "Add keys",
        body: [
          "Go to AI keys (/team/ai-keys). Anyone on the team can save personal keys. Team-wide keys need Manage API keys (owner/admin). Your keys override the team's for your own requests.",
          "OpenAI and Anthropic are on the main page; Google AI Studio and OpenRouter are under More. The optional OpenAI base URL points the OpenAI slot at anything OpenAI-compatible — Groq, Mistral, Cerebras, or Ollama (http://127.0.0.1:11434/v1) and LM Studio (http://127.0.0.1:1234/v1) in your shop.",
          "Cloud Vantage cannot reach localhost on your laptop unless you expose a reachable URL (tunnel or self-hosted gateway).",
        ],
      },
      {
        heading: "Which models to use",
        body: [
          "Under Team AI keys, type model names separated by a comma, such as claude-haiku-5-5, gpt-4.1-mini, gemini-3.8-flash.",
          "One model uses the first name for every AI feature. Pick for each job chooses among the names: a stronger model for CAD and code, a faster one for chat.",
          "Saving a key asks the provider whether it works before it is stored. Edit on a saved key changes its name and models, and a new secret is checked the same way.",
        ],
      },
      {
        heading: "Usage and hosting",
        body: [
          "Calls on your own keys are listed under AI keys (/team/ai-keys). Those calls and local models are counted so you can see them, but Vantage does not bill them.",
          "With no key of your own, calls use your plan's hosted allowance or purchased credits — see Billing & plans.",
          "A teammate's Claude Pro/Max or ChatGPT subscription can also serve the team at $0 API cost — see the subscription bridge article.",
        ],
      },
    ],
  },
  {
    id: "ai-bridge",
    slug: "ai-bridge",
    title: "Claude Code — run Ask AI from a signed-in computer",
    summary:
      "Pair Claude Code on one computer so Ask AI runs on that plan. No API key. The subscription bridge is this pairing.",
    category: "ai-models",
    keywords: [
      "subscription bridge",
      "ai bridge",
      "claude pro",
      "claude max",
      "claude code",
      "chatgpt",
      "codex",
      "free ai",
      "pairing",
      "coverage",
      "rate limit",
    ],
    relatedHref: "/team/ai-bridge",
    sections: [
      {
        heading: "How it works",
        body: [
          "A member (typically a mentor) who already pays for Claude Pro/Max — which includes the Claude Code CLI — or ChatGPT runs a tiny bridge service on an always-on computer where that CLI is signed in.",
          "The bridge asks for an 8-character pairing code, approved at /team/ai-bridge — pairing is the subscriber's own consent to give, and theirs to revoke. Bridged turns are metered at $0 API cost because they run under the CLI's subscription auth.",
          "Claude Code is the verified path; the ChatGPT/Codex path is experimental and only used when the Codex CLI is actually detected on the machine.",
        ],
      },
      {
        heading: "Chat only, or everything",
        body: [
          "Coverage is chosen per device by the person who paired it. The default, “Interactive chat only”, routes chat, writer, and troubleshooting-coach turns through the bridge; long batch jobs stay on the team's own keys.",
          "Flipping a device to “Everything” routes every AI feature platform-wide — including long jobs like season reports and CAD plans — through the subscription while the device is online. That burns the plan's usage window fastest.",
        ],
      },
      {
        heading: "The honest limits",
        body: [
          "It is that person's subscription on that person's machine — there is no team pool and nothing is unlimited. The provider's consumer terms govern this use; check they fit before pairing.",
          "When the plan rate-limits, Vantage shows the provider's message verbatim and the turn automatically falls back to the team's configured AI keys. Offline or timed-out devices fall back the same way.",
          "A device counts as online while its heartbeat is under 3 minutes old; the team page shows exactly what the machine reported. Revoking a device stops routing to it immediately.",
        ],
      },
    ],
  },
  {
    id: "local-ai",
    slug: "local-ai",
    title: "Run Vantage on local or free AI",
    summary:
      "Point Vantage at Ollama, LM Studio, a LAN box, or a $0 key and every feature still works — with an honest quality notice on smaller models.",
    category: "ai-models",
    keywords: [
      "local ai",
      "ollama",
      "lm studio",
      "free ai",
      "self hosted",
      "lan",
      "openai compatible",
      "base url",
      "quality notice",
      "offline ai",
    ],
    relatedHref: "/team/ai-keys",
    sections: [
      {
        heading: "A supported configuration, not a degraded account",
        body: [
          "A team on a local endpoint gets the same features as a team on a frontier key. What changes is only which endpoint answers, and a one-line quality notice on smaller models.",
          "Configure it under AI → API keys: fill the base URL on an OpenAI-compatible entry — Ollama (http://127.0.0.1:11434/v1), LM Studio (http://127.0.0.1:1234/v1), or a LAN inference box. Local servers ignore the key value.",
          "Personal keys overlay team keys for the same provider, so one member can run their laptop's Ollama while the rest of the team stays on the team key.",
        ],
      },
      {
        heading: "What answers, in order",
        body: [
          "Every request tries, in order: your personal key → team keys or the shop model address (Automode or a pinned model) → the plan's hosted path → the free-tier pool. If nothing resolves, the page says what is missing.",
          "Each surface can show what answered (provider, model, and endpoint origin). Localhost/LAN models carry a plain notice that they are smaller than frontier defaults; unrecognized custom models are described as custom, never assumed bad.",
          "Voice scouting transcription also follows your OpenAI-compatible endpoint when it supports audio; when it does not, the UI says so and degrades to browser speech recognition.",
        ],
      },
      {
        heading: "The exceptions, stated",
        body: [
          "Many features are deterministic on-server compute (metered at $0) and run with no AI key at all.",
          "Bugbot Ultra is the one hosted-only AI feature — its flat fees run on Vantage's hosted keys. Subscription Bugbot still uses your own key or a shop model.",
        ],
      },
    ],
  },

  // ------------------------------------------------------------ Billing & plans
  {
    id: "plans-and-pricing",
    slug: "plans-and-pricing",
    title: "What Vantage costs: free, with your own AI key",
    summary:
      "Vantage is free for every team with every feature included. AI runs on your team's own key; a free Google Gemini key works.",
    category: "billing-plans",
    keywords: ["pricing", "plans", "free", "cost", "upgrade", "trial", "own key", "byok", "api key"],
    relatedHref: "/pricing",
    sections: [
      {
        heading: "Free, with nothing held back",
        body: [
          "Every team gets every feature: scouting, strategy, pit, the build, the budget, chat and the calendar. There are no plans and no card.",
          "Every feature is free today and there is nothing to buy. If a paid extra is ever added, owners hear it by email first, and nothing is charged unless an owner chooses it.",
        ],
      },
      {
        heading: "AI runs on your key",
        body: [
          "An owner or admin adds a key under AI keys (/team/ai-keys): OpenAI, Anthropic, Google AI Studio, OpenRouter, or anything OpenAI-compatible such as Groq. The provider bills your team directly.",
          "No budget? Google AI Studio, OpenRouter and Groq have free tiers. Or point Vantage at Ollama or LM Studio on a shop computer.",
          "Members can add a personal key that only their own requests use. Without any key, everything except the AI assistants keeps working.",
        ],
      },
    ],
  },
  {
    id: "credits-vs-free",
    slug: "credits-vs-free",
    title: "AI spend limits on your own key",
    summary:
      "Your provider bills your key directly. Set a cap there, and per-member limits in Vantage so one person can't use it all.",
    category: "billing-plans",
    keywords: ["credits", "budgets", "spend cap", "limits", "usage", "hard stop", "own key"],
    relatedHref: "/team/budgets",
    sections: [
      {
        heading: "Two limits",
        body: [
          "Set a monthly cap with your AI provider; that is the real ceiling on what your key can spend.",
          "In Vantage, Ask AI → Limits (/team/budgets) sets how much each member and each feature may use. Limits are checked before a request runs, so a request over the limit is refused with a clear message instead of billed.",
        ],
      },
      {
        heading: "Seeing what was used",
        body: [
          "AI usage (/team/ai-usage) shows an estimate of what your key has been used for, by person and feature.",
        ],
      },
    ],
  },

  // ------------------------------------------------- Integrations & connectors
  {
    id: "integrations",
    slug: "integrations",
    title: "Connect Team Data, Onshape, GitHub, and chat",
    summary:
      "Settings → Connectors lists every integration. Connect stays available until a real credential is saved. Connected only appears when that save worked.",
    category: "integrations",
    keywords: [
      "integrations",
      "connections",
      "tba",
      "blue alliance",
      "onshape",
      "github",
      "google",
      "discord",
      "slack",
      "setup required",
      "connect",
    ],
    relatedHref: "/connectors",
    sections: [
      {
        heading: "Where connections live",
        body: [
          "Settings → Connectors lists Google, GitHub, Team Data, Onshape, Discord, Slack, email, Stripe, storage, Fusion, and Claude Code. “Connected” appears only when a working credential row exists.",
          "Team Data is configured under Team → Data (/team/data); schedules, rankings, and match cards stay empty until it is connected and an active event is picked.",
        ],
      },
      {
        heading: "What each unlocks",
        body: [
          "Team Data: match schedules, rankings, EPA-based strategy — read from a shared, rate-limited reference cache.",
          "Onshape: the CAD workbench and CAD agent. Fusion stays on this computer.",
          "GitHub: Bugbot repo scans (read-only; never pushes) and code-linked calendar due dates.",
          "Slack (/team/slack) and Discord: optional bridges for team chat and notifications.",
        ],
      },
      {
        heading: "Setup-required is a feature",
        body: [
          "A missing key degrades to a clear “configure X” state rather than a hard failure — that is deliberate across the product.",
          "Nothing pre-fills demo data while unconnected, so a blank surface always means “not connected or nothing real yet”, never “broken”.",
        ],
      },
    ],
  },

  // ------------------------------------------------------------- Admin & owner
  {
    id: "admin-owner",
    slug: "admin-owner",
    title: "Owner & admin guide",
    summary:
      "Roles, the last-admin safeguard, who can open which sections, and the team settings only owners and admins touch.",
    category: "admin-owner",
    keywords: [
      "owner",
      "admin",
      "roles",
      "claim team",
      "team admin",
      "security",
      "permissions",
      "demote",
      "workspace",
      "audit",
    ],
    relatedHref: "/team/admin",
    sections: [
      {
        heading: "Getting and running a team",
        body: [
          "Teams are provisioned by a platform admin, or self-served at /claim when the FRC team number is unclaimed and the claimant's email is verified. Membership is closed: exact-email invites only.",
          "A workspace always keeps at least one owner/admin — demoting the last one is blocked. Until a second admin exists (or for the first 14 days), the UI nudges you to invite a co-admin.",
        ],
      },
      {
        heading: "What only owners/admins can do",
        body: [
          "Invite and role-change members (/team/admin), restrict hubs and tabs per scout/viewer (/team/security), set team-wide AI keys, budgets, and governance, and edit the funding profile (/team/background).",
          "Restricted Library and agent-config items always stay visible to owners/admins, and finance approvals (orders, reimbursements) are owner/admin actions.",
        ],
      },
      {
        heading: "Housekeeping",
        body: [
          "Exports (/exports) produce audited CSV/ZIP takeout for this team. Keys are never included.",
          "Billing belongs to the team's billing owner; plans and hosted credits are managed from /pricing and AI → Controls.",
        ],
      },
    ],
  },
  {
    id: "analyze-video",
    slug: "analyze-video",
    category: "competition",
    title: "Paste a match or pit video",
    summary: "Paste a video for the video Pi. You get a timeline with timestamps. Confirming saves it on Match notes as from-video evidence. Scouted cycle counts stay as the scouts entered them.",
    keywords: ["video", "match video", "pit camera", "youtube"],
    relatedHref: "/video-analysis",
    sections: [
      {
        heading: "What you see",
        body: [
          "Paste a YouTube, Blue Alliance, file, or pit camera link. Videos show Waiting, Watching, or Ready to confirm, and how many minutes behind live they are.",
          "Each event is labelled from video. Confirming it puts those events on Match notes as From video. Scouted numbers stay as the scouts entered them.",
        ],
      },
      {
        heading: "What to do",
        body: [
          "Pair a Pi with the video role first (Team → AI relays). Then paste a video from Competition → Video. After it is ready, confirm it so Match notes can show the events.",
          "If no Pi is paired, the video stays Waiting and the page says so.",
        ],
      },
    ],
  },
  {
    id: "funding-model",
    slug: "funding-model",
    category: "business",
    title: "How the team is funded",
    summary: "Pick one: you pay, the school pays with no sponsors, you have sponsors, or the school plus sponsors. Business tools match that choice.",
    keywords: ["funding", "sponsors", "school funded", "dues"],
    relatedHref: "/team/background",
    sections: [
      {
        heading: "What you see",
        body: [
          "Onboarding and Team background ask four radios, in plain words.",
          "A school that cannot have sponsors will not see sponsor packages, the sponsor wall, or matching-gift tools. They are gone, not locked.",
        ],
      },
      {
        heading: "What to do",
        body: [
          "Owners and admins pick the funding model during onboarding or later under Team background.",
          "Budgets, part requests, orders, grants, awards, and outreach stay for every team.",
        ],
      },
    ],
  },
  {
    id: "packing-lists",
    slug: "packing-lists",
    category: "competition",
    title: "Packing lists at the event",
    summary:
      "Check off the load-out on your phone. The last list stays on this device if venue Wi-Fi drops; packed ticks upload when you are back online.",
    keywords: ["packing", "load-out", "load out", "trailer", "what to bring", "cart", "offline packing"],
    relatedHref: "/packing",
    sections: [
      {
        heading: "What you see",
        body: [
          "A list seeded with the usual FRC kit: batteries, bumpers, tools, drive station. Teammates request extras; the packing lead owns the master list.",
          "If the signal dies, a quiet bar says you are looking at the copy saved on this phone.",
        ],
      },
      {
        heading: "What to do",
        body: [
          "Open Packing once on venue Wi-Fi so it caches. Tick items as you pack. Those ticks wait on the device and send when you reconnect.",
          "Need something that is not on the list? Submit a request — do not wait for a laptop.",
        ],
      },
    ],
  },
  {
    id: "batteries-at-events",
    slug: "batteries-at-events",
    category: "team",
    title: "Battery logs in the pit",
    summary:
      "Charge cycles and assignments come from logs your team enters. The last snapshot stays on this device; a new log queues if the Wi-Fi drops.",
    keywords: ["batteries", "charge log", "pack rotation", "internal resistance", "offline batteries"],
    relatedHref: "/batteries",
    sections: [
      {
        heading: "What you see",
        body: [
          "Each pack shows assignment, last charge, and health from measurements you logged. Unknown means nobody has measured it yet.",
          "When you are offline, the same page stays up from the last visit.",
        ],
      },
      {
        heading: "What to do",
        body: [
          "Log a charge or a Beak reading after each cycle. If the network is gone, the log sits on this device until it can upload.",
        ],
      },
    ],
  },
  {
    id: "offline-at-events",
    slug: "offline-at-events",
    category: "competition",
    title: "Using the shop without signal",
    summary:
      "Competition, Hours, Chat, Files, Packing, Batteries, Pit, Calendar, and Match notes keep working on this device. Your last snapshot stays on screen. Ticks, dates, RSVPs, clock-ins, packing checks, battery logs, checklist taps, notes, and chat queue and send when you are back online.",
    keywords: ["offline", "venue wifi", "outbox", "keep on this device", "hours", "chat"],
    relatedHref: "/competition",
    sections: [
      {
        heading: "What you see",
        body: [
          "A quiet bar says offline and shows the time of the last snapshot. The same screens stay up — there is no dead Retry wall.",
          "Writes you make (task ticks, calendar dates, RSVPs, clock in/out, packing checks, battery logs, match notes, pit checks, chat) sit on this device until the network returns.",
        ],
      },
      {
        heading: "What to do",
        body: [
          "Open the pages you will need before you lose signal so they cache. On Files, tap Keep on this device for anything you must open in the stands.",
          "Assembly manuals download their PDF onto this device once a run finishes.",
        ],
      },
    ],
  },
];

export function getHelpArticle(slug: string): HelpArticle | undefined {
  return HELP_ARTICLES.find((article) => article.slug === slug);
}

/** Canonical article URL. /docs/<slug> stays as an alias so old links keep working. */
export function helpArticleHref(slug: string): string {
  return `/help/${slug}`;
}

/** Articles grouped in HELP_CATEGORIES order (categories with no articles are dropped). */
export function helpArticlesByCategory(
  articles: HelpArticle[] = HELP_ARTICLES,
): Array<{ category: HelpCategory; articles: HelpArticle[] }> {
  return HELP_CATEGORIES.map((category) => ({
    category,
    articles: articles.filter((article) => article.category === category.id),
  })).filter((group) => group.articles.length > 0);
}
