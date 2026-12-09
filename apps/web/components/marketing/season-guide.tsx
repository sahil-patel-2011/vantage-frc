import { MIcon, type MIconName } from "./marketing-icons";

const chapters: { id: string; icon: MIconName; label: string; title: string; body: string; href: string; link: string }[] = [
  { id: "plan", icon: "calendar", label: "Plan", title: "Before the shop opens.", body: "Put build nights, jobs and who's on duty on one calendar. Everyone knows what to bring and where to start.", href: "/features#team", link: "Team tools" },
  { id: "build", icon: "wrench", label: "Build", title: "From sketch to robot.", body: "Keep CAD, robot code and inspection notes together, so the next person working on a mechanism can pick up where you left off.", href: "/features/cad", link: "CAD and build" },
  { id: "scout", icon: "clipboard", label: "Scout", title: "When the field goes live.", body: "Pick an open robot on the match schedule. Reports save on the phone without signal and feed your team's match plan once they sync.", href: "/features/strategy", link: "Scouting and strategy" },
  { id: "learn", icon: "cap", label: "Learn", title: "For the next rookie.", body: "Give new members a first Onshape part or pull request to try. Keep your team's own lessons for the class that comes after them.", href: "/features#learn", link: "Team learning" },
];

export function SeasonGuide() {
  return <section className="season-guide mx-section" id="season" aria-labelledby="season-title">
    <div className="mx-wrap">
      <p className="field-kicker">The season guide</p>
      <h2 className="mx-h2" id="season-title">One workspace, four ways in.</h2>
      <div className="season-chapters">{chapters.map((part, i) => <article id={part.id} key={part.id}>
        <div className="season-chapter-label"><MIcon name={part.icon} size={19}/><span>{part.label}</span><small aria-hidden="true">0{i+1}</small></div>
        <h3>{part.title}</h3><p>{part.body}</p><a className="mx-link" href={part.href}>{part.link}</a>
      </article>)}</div>
    </div>
  </section>;
}
