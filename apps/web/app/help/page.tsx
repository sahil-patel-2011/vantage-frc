import HelpCenter from "./help-center";
import { isHelpTopicId } from "../../lib/help";

export const metadata = {
  title: "Help center",
};

export const dynamic = "force-dynamic";

export default async function HelpPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const {q, topic, orgId} = await searchParams;
  return <HelpCenter key={JSON.stringify([q,topic,orgId])} initialQuery={typeof q === "string" ? q : ""} initialTopic={isHelpTopicId(topic) ? topic : null}
    orgId={typeof orgId === "string" ? orgId : null} />;
}
