"use client";

import styles from "../../components/entry/entry-frame.module.css";
import { EARLY_ACCESS_HREF, usePublicSignupOpen } from "../../components/marketing/launch-availability";

export function SignupOptions({ initialOpen, paused, waitlistReady }: { initialOpen: boolean; paused: boolean; waitlistReady: boolean }) {
  const open = usePublicSignupOpen(initialOpen) && !paused;
  return <section aria-labelledby="signup-title">
    <h1 id="signup-title">Get started with Vantage.</h1>
    <p className="signin-sub">{paused ? waitlistReady ? "Team sign-in is paused. New teams can still join the waitlist." : "Sign-in and the waitlist form are paused. You can contact Vantage directly." : "Choose the path that fits your team. If you have an email invitation, open its link instead."}</p>
    {!paused && <a className={styles.choice} href="/join-team">
      <strong>Join an existing team</strong><span>Use the join code from your team lead.</span><i aria-hidden="true">→</i>
    </a>}
    <a className={styles.choice} href={open ? "/signin?intent=signup&next=%2Fclaim" : waitlistReady ? "/#waitlist" : EARLY_ACCESS_HREF}>
      <strong>{open ? "Request a new team" : waitlistReady ? "Join the team waitlist" : "Email Vantage about access"}</strong>
      <span>{open ? "Verify your email, then request your team's workspace." : waitlistReady ? "For teams not on Vantage yet. We'll email you when yours can get started." : "Send your team number to vantagefrc@gmail.com."}</span><i aria-hidden="true">→</i>
    </a>
    {!paused && <p className={styles.foot}>Already have an account? <a href="/signin">Sign in</a></p>}
  </section>;
}
