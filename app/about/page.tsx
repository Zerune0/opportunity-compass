import type { Metadata } from "next";
import { InfoPage } from "./info-page";

export const metadata: Metadata = { title: "About | Opportunity Compass", description: "What Opportunity Compass does, how to review its evidence, and the limits of its planning tools." };

export default function AboutPage() { return <InfoPage page="about" />; }
