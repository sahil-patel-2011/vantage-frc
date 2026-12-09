import type { ReactNode } from "react";
import { VantageLogo } from "../brand";
import styles from "./entry-frame.module.css";

type Props = {
  label: string;
  heading: string;
  description: string;
  home?: string;
  progress?: ReactNode;
  className?: string;
  children: ReactNode;
};

/** Navigation and instructions stay separate from the single task in the form. */
export function EntryFrame({ label, heading, description, home = "/", progress, className = "", children }: Props) {
  return <main className={`${styles.page} ${className}`}>
    <div className={styles.layout}>
      <div className={styles.rail}>
        <div className={styles.brand}><VantageLogo href={home}/><span>{label}</span></div>
        <div className={styles.intro}><p>{heading}</p><div>{description}</div></div>
        {progress ? <div className={styles.progress}>{progress}</div> : <div className={styles.track} aria-hidden="true"><i/><i/><i/></div>}
      </div>
      <div className={styles.content}>{children}</div>
    </div>
  </main>;
}
