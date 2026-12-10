import { DashboardHomeSkeleton } from "./dashboard-now-card";
import "./dashboard-home.css";

/**
 * Shown the instant Home is tapped, while the route streams in: the same grey shapes Home draws
 * before its board arrives. There is no temporary greeting or guessed event.
 */
export default function DashboardLoading() {
  return <DashboardHomeSkeleton />;
}
