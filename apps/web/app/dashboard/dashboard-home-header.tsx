"use client";

import { useEffect, useState } from "react";
import { orgNameAddsDetail } from "../../components/app-shell-model";
import { Icon } from "../../components/icon";
import { withOrgHref } from "../../lib/nav/product-nav";
import type { Me } from "./dashboard-board-types";

export function DashboardHomeHeader({
  me,
  orgId,
  greetingText,
  editing,
  detail,
  eventName,
}: {
  me: Me;
  orgId: string;
  greetingText: string;
  editing: boolean;
  detail: string;
  eventName: unknown;
}) {
  const [today, setToday] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      if (document.hidden) return;
      const now = new Date();
      setToday(now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(update, midnight.getTime() - now.getTime());
    }
    update();
    document.addEventListener("visibilitychange", update);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  const dim = editing ? ({ inert: true, "data-edit-dim": "true" } as const) : {};
  return (
    <header className="dash-home-header" {...dim}>
      <div className="dash-home-intro">
        <p className="dash-home-date">{today || "Your workspace"}</p>
        {/* The greeting is what is specific to opening the page; the team number is in the
            top bar on every page, so it is not repeated here. */}
        <h1 className="dash-hero-greeting">{greetingText}</h1>
        {me.teamNumber && orgNameAddsDetail(me.teamNumber, me.orgName) ? <p className="dash-hero-org">{me.orgName}</p> : null}
        {detail ? <p>{detail}</p> : null}
      </div>
      {typeof eventName === "string" && eventName.trim() ? (
        <a className="dash-hero-event" data-tour="event" href={withOrgHref("/command", orgId || null)}>
          <Icon name="pin" /><span><small>Active event</small><strong>{eventName}</strong></span><Icon name="chevron" />
        </a>
      ) : null}
    </header>
  );
}
