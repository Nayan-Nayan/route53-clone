import { notFound } from "next/navigation";

const TITLES: Record<string, string> = {
  dashboard: "Dashboard",
  "health-checks": "Health checks",
  "traffic-policies": "Traffic policies",
  resolver: "Resolver",
  profiles: "Profiles",
};

export default function ComingSoon({ params }: { params: { section: string } }) {
  const title = TITLES[params.section];
  if (!title) notFound();
  return (
    <>
      <div className="breadcrumb">Route 53 <span>›</span> {title}</div>
      <h1>{title}</h1>
      <div className="panel">
        <strong>Coming soon</strong>
        <p>This section is not available in this clone yet.</p>
      </div>
    </>
  );
}
