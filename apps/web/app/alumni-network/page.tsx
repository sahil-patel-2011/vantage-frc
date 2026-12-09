import AlumniNetworkClient from "./alumni-network-client";

export const metadata = {
  title: "Alumni Network",
};

export default async function AlumniNetworkPage({searchParams}:{searchParams:Promise<{orgId?:string}>}) {
  const {orgId}=await searchParams;
  return <AlumniNetworkClient key={orgId ?? "_"} orgHint={orgId?.trim() ?? ""}/>;
}
