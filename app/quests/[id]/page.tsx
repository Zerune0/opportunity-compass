import { QuestDetails } from "./quest-details";

export default async function Page({ params, searchParams }: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ board?: string | string[] }>;
}) {
    const [{ id }, { board }] = await Promise.all([params, searchParams]);
    const query = typeof board === "string" ? new URLSearchParams(board).toString() : "";
    return <QuestDetails id={id} backHref={query ? `/quests?${query}` : "/quests"} />;
}
