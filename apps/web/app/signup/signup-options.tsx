"use client";

import styles from "../../components/entry/entry-frame.module.css";
import { usePublicSignupOpen } from "../../components/marketing/launch-availability";

export function SignupOptions({ initialOpen, paused }: { initialOpen: boolean; paused: boolean }) {
  const open = usePublicSignupOpen(initialOpen) && !paused;
  return <section aria-labelledby="signup-title">
    <h1 id="signup-title">Get started with Vantage.</h1>
    <p className="signin-sub">{paused ? "Team sign-in is paused. New teams can still join the waitlist." : "Choose the path that fits your team. If you have an email invitation, open its link instead."}</p>
    {!paused && <a className={styles.choice} href="/join-team">
      <strong>Join an existing team</strong><span>Use the join code from your team lead.</span><i aria-hidden="true">→</i>
    </a>}
    <a className={styles.choice} href={open ? "/signin?intent=signup&next=%2Fclaim" : "/#waitlist"}>
      <strong>{open ? "Request a new team" : "Join the team waitlist"}</strong>
      <span>{open ? "Verify your email, then request your team's workspace." : "For teams not on Vantage yet. We'll email you when yours can get started."}</span><i aria-hidden="true">→</i>
    </a>
    <p className={styles.foot}>Already have an account? <a href="/signin">Sign in</a></p>
  </section>;
}
