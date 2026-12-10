// Seconds, source captures and spoken lines for three different edits.
import guide from "../../apps/web/lib/help/navigation-film.json" with { type: "json" };

export const films = {
  promo: {
    seconds: 74, dir: "", title: "Vantage Desktop — a pit handoff",
    shots: [
      [0, "Before queue", "Field crew", "field", "Imagine you're at the cart with one match to spare. Home puts your partners, opponents, and projected scores on the same board."],
      [8, "Change the view", "Shop night", "switch", "Now it's the pit crew's turn. Switching boards brings tasks to the front without changing your team or event."],
      [15, "Open the checklist", "Team tasks", "open", "Home shows a short list. Open All tasks when you need the rest of the crew's work."],
      [21, "Read the handoff", "Task details", "scroll", "Scroll to the gripper check. Its note says what to test. Open Details to see who owns the job and when it's due."],
      [30, "Leave the next job", "Add a task", "create", "Say the drive team needs a spare encoder. Type the handoff while it's fresh, then add it. The next person can find it in the same list."],
      [42, "Close the loop", "Mark done", "complete", "Once it's packed, mark the job done. It moves to completed work. Reopen is there if the crew needs it again."],
      [50, "Cover the field", "Scout a station", "seat", "Out in the stands, Scout shows all six stations. The grey one already has an observer. Choose an open robot and its station follows into the match form."],
      [60, "Find the briefing", "Team calendar", "calendar", "Search for Calendar rather than hunting through tabs. Its list puts the drive-team briefing and the pit handoff next to their times."],
      [69, "Back to the crew", "Home", "home", "Back on Home, the completed job is no longer waiting for the next crew."],
    ],
  },
  tutorial: {
    seconds: guide.seconds, dir: "tutorial", title: guide.title,
    shots: guide.steps.map(({start, heading, spoken}, i) => [
      start, heading, ["Workspaces","Task details","Search and Calendar","Home"][i],
      ["places","inspect","calendar","home"][i], spoken,
    ]),
  },
  marketing: {
    seconds: 25, dir: "marketing", title: "From Field crew to the task list",
    shots: [
      [0, "Field crew", "The next matchup", "field"],
      [6, "Shop night", "Switch boards", "switch"],
      [12, "All tasks", "Open the checklist", "open"],
      [17, "The handoff", "Scroll and inspect", "scroll"],
    ],
  },
};
