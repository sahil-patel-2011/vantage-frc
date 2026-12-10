"use client";

import { useEffect, useState } from "react";
import { orgNameAddsDetail } from "../../components/app-shell-model";
import { Icon } from "../../components/icon";
import { withOrgHref } from "../../lib/nav/product-nav";
import type { Me } from "./dashboard-board-types";

export function DashboardHomeHeader({
  me,
  orgId,
  editing,
  detail,
  eventName,
}: {
  me: Me;
  orgId: string;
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
  const event = typeof eventName === "string" ? eventName.trim() : "";
  return (
    <header className="dash-home-header" {...dim}>
      <div className="dash-home-intro">
        <p className="dash-home-date">
          {event && <span>Active event</span>}{event && today && <span aria-hidden="true"> · </span>}{today}
        </p>
        <h1 className="dash-hero-greeting">{event ? (
          <a className="dash-event-title" data-tour="event" href={withOrgHref("/command", orgId || null)}>
            {event}<Icon name="chevron" />
          </a>
        ) : "Team dashboard"}</h1>
        {me.teamNumber && orgNameAddsDetail(me.teamNumber, me.orgName) ? <p className="dash-hero-org">{me.orgName}</p> : null}
        {detail ? <p>{detail}</p> : null}
      </div>
    </header>
  );
}
