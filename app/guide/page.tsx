import type { Metadata } from "next";
import { InfoPage } from "../about/info-page";

export const metadata: Metadata = { title: "Guide | Opportunity Compass", description: "A practical walkthrough for students, schools, clubs and nonprofits." };

export default function GuidePage() { return <InfoPage page="guide" />; }
