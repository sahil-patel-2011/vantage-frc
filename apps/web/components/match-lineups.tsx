import styles from "./match-lineups.module.css";

/** Team numbers on a score sheet are data, not controls. Both Home and Event Day
 * use the same reading order; an unposted lineup is not an empty alliance. */
export function MatchLineups({ partners, opponents }: { partners: string[]; opponents: string[] }) {
  const sides = [{ label: "With us", teams: partners }, { label: "Against", teams: opponents }];
  return <dl className={styles.sides} aria-label="Match lineup">
    {sides.map(({ label, teams }) => <div key={label}>
      <dt>{label}</dt>
      <dd>{teams.length ? teams.join(", ") : "Not posted"}</dd>
    </div>)}
  </dl>;
}
