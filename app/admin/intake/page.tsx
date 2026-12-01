import { notFound } from "next/navigation";
import IntakeForm from "./IntakeForm";
import catalog from "@/data/opportunities.json";
export default function IntakePage() {
  // Deliberately local-only until a server-verified admin boundary is available.
  if (process.env.NODE_ENV !== "development") notFound();
  return <IntakeForm existingIds={catalog.map(item => item.id)} />;
}

