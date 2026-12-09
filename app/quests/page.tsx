"use client";
import Link from "next/link";
import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import { ArcadeIcon, opportunityIcon } from "@/components/rpg/ArcadeIcon";
import { PixelLoader } from "@/components/rpg/pixel-loader";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { replaceBoardQuery, useBoardQuery } from "./use-board-query";
import { readBoardQuery, writeBoardQuery } from "./board-discovery";
import { saveSavedOpportunityIds } from "../../lib/store";
import { normalizeTag } from "../../lib/tags";
import { VerificationAge } from "./verification-age-badge";
import { verificationAge } from "./verification-age";
import { emptyFilters, filterCatalog, explainCatalog, orderPreparedCatalog, type BoardFilters } from "./board-model";
import { useQuestContext } from "./use-quest-context";
import { SavedComparison } from "./saved-comparison";
import { QuestTable } from "./QuestTable";
import { ClosingSoonTag } from "./closing-soon-tag";
import { CLOSING_SOON_DAYS } from "./deadline-notice";
import { opportunityStatus } from "./catalog-lifecycle";
import { categories, categoryText, deadlineText, durationText, feeText, formatAndLocationText, hoursText, localRecordText, showsOfficialLink, sourceText } from "./quest-labels";
import { Data, EngineText, useQuestT } from "./quest-i18n";
import type { MessageKey } from "../../messages/catalog";
import { boardPage, countLine, moreLabel, nextShowCount, readShowCount, resetShowCount, writeShowCount } from "./board-paging";
import { QuestDetailContent } from "./[id]/quest-details";
import { useViewPreference } from "@/components/rpg/view-preference";

/** Opening a preview adds a history entry, so the browser's (or the phone's) Back closes it instead of leaving the board.
    The entry is marked with the previewed id, so closing it from the dialog can step back over it instead of piling up. */
function pushPreviewQuery(query: string, id: string) {
    window.history.pushState({ ...window.history.state, questPreview: id }, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
    window.dispatchEvent(new Event("quest-board-query"));
}
/** New filters, search or sort start again at the first page of results. */
function saveBoardQuery(filters: BoardFilters, sort: string) {
    replaceBoardQuery(resetShowCount(writeBoardQuery(window.location.search, filters, sort)));
}

/** True for a pointer event on a modal dialog's backdrop: on the dialog element itself and outside its box (so its own
    scrollbar does not count). */
function onBackdrop(event: { target: EventTarget; currentTarget: HTMLElement; clientX: number; clientY: number }) {
    if (event.target !== event.currentTarget) return false;
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

export default function QuestBoard() {
    const context = useQuestContext();
    const { t, locale, dataLang } = useQuestT();
    const [view, , viewReady] = useViewPreference();
    // The board's existing look is the card list (what Adventure View shows). Until the stored preference has
    // been read, keep the cards and switch to the table only once Classic is known. This is the reverse of
    // renderedView(), whose "existing markup" fallback is "classic" because those pages started out classic.
    const showTable = viewReady && view === "classic";
    const query = useBoardQuery();
    const { filters, sort } = readBoardQuery(query, emptyFilters);
    function setFilters(next: BoardFilters | ((old: BoardFilters) => BoardFilters)) { saveBoardQuery(typeof next === "function" ? next(filters) : next, sort); }
    function setSort(next: string) { saveBoardQuery(filters, next); }
    const [filtersExpanded, setFiltersExpanded] = useState(false);
    const activeLabels = [
        filters.q.trim() && t("quests.board.active.search", { value: filters.q.trim() }),
        filters.category && t("quests.board.active.type", { value: categoryText(filters.category, t) }),
        filters.field && "field",
        filters.country && t("quests.board.active.country", { value: filters.country }),
        filters.state && t("quests.board.active.state", { value: filters.state }),
        filters.hours && t("quests.board.active.hours", { value: filters.hours }),
        filters.grade && t("quests.board.active.grade", { value: filters.grade }),
        filters.maxFee && t("quests.board.active.fee", { value: filters.maxFee }),
        filters.closingSoon && t("quests.board.closingSoon"),
        filters.remote && t("quests.board.remote"),
        filters.free && t("quests.board.free"),
        filters.savedOnly && t("quests.board.savedOnly"),
    ].filter((value): value is string => typeof value === "string" && value.length > 0);
    // The field is a catalog tag (data), so it is marked English inside the translated label.
    const activeNodes = activeLabels.map((label, index) => <Fragment key={index}>{index > 0 && " · "}{label === "field" ? <>{t("quests.board.active.field", { value: "" })}<Data>{filters.field.replaceAll("_", " ")}</Data></> : label}</Fragment>);
    const activeFilterCount = activeLabels.length;
    // A message key, so the notice follows a language switch.
    const [notice, setNotice] = useState<MessageKey | "">("");
    const saved = context.saved;
    function update<K extends keyof BoardFilters>(key: K, value: BoardFilters[K]) { setFilters(old => ({ ...old, [key]: value })); }
    const fields = [...new Set(context.catalog.flatMap(o => o.fields.map(normalizeTag)))].sort();
    const countries = [...new Set(context.catalog.map(o => o.location.country).filter((v): v is string => !!v))].sort();
    const states = [...new Set(context.catalog.filter(o => !filters.country || o.location.country === filters.country).map(o => o.location.state).filter((v): v is string => !!v))].sort();
    const explanations = useMemo(() => explainCatalog(context.catalog, context.profile, context.grants, context.today), [context.catalog, context.profile, context.grants, context.today]);
    const sampleView = new URLSearchParams(query).get("sample") === "1";
    const hasSamples = context.catalog.some(o => o.is_sample);
    const filtered = filterCatalog(context.catalog, filters, saved, context.today);
    const realCount = filtered.filter(o => !o.is_sample).length;
    const sampleCount = filtered.length - realCount;
    const browseItems = filters.savedOnly ? filtered : filtered.filter(o => Boolean(o.is_sample) === sampleView);
    const allItems = orderPreparedCatalog(browseItems, sort, !!context.profile, explanations);
    const page = boardPage(allItems.length, readShowCount(query));
    const items = allItems.slice(0, page.shown);
    const requestedPreview = new URLSearchParams(query).get("preview");
    const selected = showTable ? undefined : filtered.find(item => item.id === requestedPreview);
    const boardParams = new URLSearchParams(query);
    boardParams.delete("preview");
    const detailsHref = (id: string) => {
        const path = `/quests/${encodeURIComponent(id)}`;
        return boardParams.size ? `${path}?${new URLSearchParams({ board: boardParams.toString() })}` : path;
    };
    const previewDialog = useRef<HTMLDialogElement>(null);
    const previewTrigger = useRef<HTMLAnchorElement | null>(null);
    const boardHeading = useRef<HTMLHeadingElement>(null);
    // The id the dialog last showed, so focus can return to that card however the dialog was closed.
    const shownPreview = useRef<string | null>(null);
    // A backdrop click closes only when the press also started on the backdrop (not a text selection dragged out).
    const pressOnBackdrop = useRef(false);
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    function selectPreview(id: string, trigger: HTMLAnchorElement) {
        const next = new URLSearchParams(window.location.search);
        previewTrigger.current = trigger;
        if (next.get("preview") === id) return;
        next.set("preview", id);
        pushPreviewQuery(next.toString(), id);
    }
    function focusAfterPreview(id: string | null) {
        const trigger = previewTrigger.current;
        previewTrigger.current = null;
        if (trigger?.isConnected && trigger.closest<HTMLElement>("[data-quest-id]")?.dataset.questId === id) {
            trigger.focus({ preventScroll: true });
            return;
        }
        // Opened from a link or a reload (?preview=…): no trigger, so focus that card's title, or the board heading.
        const card = id ? document.querySelector<HTMLElement>(`[data-quest-id="${CSS.escape(id)}"] .quest-card__title a`) : null;
        if (card) {
            card.focus({ preventScroll: true });
            card.scrollIntoView({ block: "nearest" });
        } else boardHeading.current?.focus({ preventScroll: true });
    }
    function closePreview() {
        if (!mounted.current || previewDialog.current?.open) return;
        const id = shownPreview.current;
        shownPreview.current = null;
        const next = new URLSearchParams(window.location.search);
        if (next.has("preview")) {
            // Closed from the dialog (Close, Escape, backdrop): step back over the entry the preview added, or drop the
            // parameter when there is no such entry (a shared link or a reload). Back/Forward close it via the URL instead.
            const state = window.history.state as { questPreview?: string } | null;
            if (state?.questPreview && state.questPreview === next.get("preview")) window.history.back();
            else {
                next.delete("preview");
                replaceBoardQuery(next.toString());
            }
        }
        focusAfterPreview(id);
    }
    useEffect(() => {
        const dialog = previewDialog.current;
        if (!dialog) return;
        if (selected) {
            shownPreview.current = selected.id;
            if (!dialog.open) dialog.showModal();
            dialog.scrollTop = 0;
            dialog.querySelector<HTMLElement>("#quest-preview-title")?.focus({ preventScroll: true });
        } else if (dialog.open) dialog.close();
    }, [selected, context.loaded]);
    // Classic View has no preview, so a ?preview= left in the address (a link, or switching views) is dropped.
    useEffect(() => {
        if (!showTable || !requestedPreview) return;
        const next = new URLSearchParams(window.location.search);
        next.delete("preview");
        replaceBoardQuery(next.toString());
    }, [showTable, requestedPreview]);
    const more = moreLabel(page, t);
    // After "Show more", focus moves to the first newly shown opportunity (its title link), not back to the top.
    const pendingFocus = useRef<number | null>(null);
    useEffect(() => {
        const index = pendingFocus.current;
        if (index === null || index >= items.length) return;
        pendingFocus.current = null;
        const item = document.querySelector<HTMLElement>(`[data-board-index="${index}"]`);
        const link = item?.querySelector<HTMLElement>("a[href]");
        if (item && link) {
            item.scrollIntoView({ block: "start" });
            link.focus({ preventScroll: true });
        }
    }, [items.length]);
    function showMore() {
        pendingFocus.current = page.shown;
        replaceBoardQuery(writeShowCount(window.location.search, nextShowCount(page)));
    }
    // Saved opportunities whose recorded deadline has passed are not on the board (they are in the archive); say so,
    // so "Saved only" showing fewer items does not look like the saves were lost.
    const savedArchived = context.today ? context.catalog.filter(o => saved.includes(o.id) && opportunityStatus(o, context.today) === "archived").length : 0;
    const hiddenUnknownFees = filters.maxFee ? filterCatalog(context.catalog, { ...filters, maxFee: "" }, saved, context.today).filter(o => o.cost.fee_usd == null).length : 0;
    function toggle(id: string) { const next = saved.includes(id) ? saved.filter(v => v !== id) : [...saved, id]; if (saveSavedOpportunityIds(next)) {
        context.setSaved(next);
        setNotice("quests.board.savedUpdated");
    }
    else
        setNotice("quests.board.saveFailed"); }
    if (!context.loaded) return <PixelLoader label={t("quests.board.loading")} />;
    function switchSampleView(sample: boolean) {
        const next = new URLSearchParams(window.location.search);
        next.delete("sample");
        next.delete("savedOnly");
        if (sample) next.set("sample", "1");
        replaceBoardQuery(resetShowCount(next.toString()));
    }
    const archiveLink = <Link href="/quests/archive">{t("quests.board.archiveLink")}</Link>;
    return <div lang={locale} className="arcade-screen arcade-ground rpg-stack quest-board">
 <ArcadeHeading icon="trophy" headingRef={boardHeading} title={t("Quest Board")} description={t("quests.board.intro")} />
 <div className="quest-board-search"><label className="rpg-field arcade-search"><span className="sr-only">{t("quests.board.search")}</span><ArcadeIcon name="search" /><input type="search" value={filters.q} onChange={e => update("q", e.target.value)} placeholder={t("quests.board.searchPlaceholder")} /></label><button type="button" className="rpg-button rpg-button--neutral quest-filter-toggle" aria-expanded={filtersExpanded} aria-controls="quest-filters" onClick={() => setFiltersExpanded(expanded => !expanded)}><ArcadeIcon name="filter" />{filtersExpanded ? t("quests.board.hideFilters") : t("quests.board.showFilters")}{activeFilterCount > 0 && t("quests.board.activeSuffix", { count: activeFilterCount })}</button></div>
 <div className="rpg-row quest-category-shortcuts" role="group" aria-label={t("quests.board.categoryGroup")}>
 <button type="button" className="rpg-button rpg-button--neutral" aria-pressed={!filters.category} onClick={() => update("category", "")}>{t("quests.board.allTypes")}</button>
 {Object.keys(categories).map(value => <button key={value} type="button" className="rpg-button rpg-button--neutral" aria-pressed={filters.category === value} onClick={() => update("category", value)}>{categoryText(value, t)}</button>)}
 </div>
 <fieldset id="quest-filters" hidden={!filtersExpanded} className="rpg-toolbar quest-filters" style={{ minWidth: 0, flexWrap: "wrap" }}><legend>{t("quests.board.filtersLegend")}</legend>
 <label className="rpg-field">{t("quests.board.type")}<select value={filters.category} onChange={e => update("category", e.target.value)}><option value="">{t("quests.board.allTypes")}</option>{Object.keys(categories).map(v => <option key={v} value={v}>{categoryText(v, t)}</option>)}</select></label>
 <label className="rpg-field">{t("quests.board.field")}<select value={filters.field} onChange={e => update("field", e.target.value)}><option value="">{t("quests.board.allFields")}</option>{fields.map(f => <option key={f} value={f} lang={dataLang}>{f.replaceAll("_", " ")}</option>)}</select></label>
 <label className="rpg-field">{t("quests.board.country")}<select value={filters.country} onChange={e => setFilters(old => ({ ...old, country: e.target.value, state: "" }))}><option value="">{t("quests.board.allCountries")}</option>{countries.map(c => <option key={c}>{c}</option>)}</select></label>
 <label className="rpg-field">{t("quests.board.state")}<select value={filters.state} onChange={e => update("state", e.target.value)}><option value="">{t("quests.board.allStates")}</option>{states.map(s => <option key={s}>{s}</option>)}</select></label>
 <label className="rpg-field">{t("quests.board.maxHours")}<input type="number" min="0" step="0.5" value={filters.hours} onChange={e => update("hours", e.target.value)} placeholder={t("quests.board.noLimit")}/></label>
 <label className="rpg-field">{t("quests.board.maxFee")}<input type="number" min="0" step="0.01" value={filters.maxFee} onChange={e => update("maxFee", e.target.value)} placeholder={t("quests.board.noLimit")} /></label>
 <label className="rpg-check"><input type="checkbox" checked={filters.closingSoon} onChange={e => update("closingSoon", e.target.checked)} />{t("quests.board.closingSoon")}</label>
 <label className="rpg-field">{t("quests.board.grade")}<select value={filters.grade} onChange={e => update("grade", e.target.value)}><option value="">{t("quests.board.allGrades")}</option>{[9, 10, 11, 12, 13, 14, 15, 16, 17].map(g => <option key={g} value={g}>{g <= 12 ? t("quests.board.gradeOption", { grade: g }) : g === 17 ? t("quests.board.graduate") : t("quests.board.collegeYear", { year: g - 12 })}</option>)}</select></label>
 <label className="rpg-check"><input type="checkbox" checked={filters.remote} onChange={e => update("remote", e.target.checked)}/>{t("quests.board.remote")}</label>
 <label className="rpg-check"><input type="checkbox" checked={filters.free} onChange={e => update("free", e.target.checked)}/>{t("quests.board.free")}</label>
 <label className="rpg-check"><input type="checkbox" checked={filters.savedOnly} onChange={e => update("savedOnly", e.target.checked)}/>{t("quests.board.savedOnly")}</label>
 <button type="button" className="rpg-button rpg-button--secondary" onClick={() => saveBoardQuery(emptyFilters, "deadline")}>{t("quests.board.reset")}</button></fieldset>
 {activeLabels.length > 0 && <p className="rpg-muted">{t("quests.board.activeFilters", { list: "" })}{activeNodes}</p>}
 {filters.maxFee && <p className="rpg-muted">{t(hiddenUnknownFees === 1 ? "quests.board.hiddenFees.one" : "quests.board.hiddenFees.other", { count: hiddenUnknownFees })}</p>}
 {filters.savedOnly && savedArchived > 0 && <p className="rpg-muted">{t(savedArchived === 1 ? "quests.board.savedArchived.one" : "quests.board.savedArchived.other", { count: savedArchived })} {archiveLink}{t("quests.board.savedArchived.after")}</p>}
 {filters.closingSoon && <p className="rpg-muted">{t("quests.board.closingSoonNote")}</p>}
 {filters.hours && <p className="rpg-muted">{t("quests.board.hoursNote")}</p>}
 {sort === "match" && <p>{t("quests.board.matchNote")}{!context.profile && <> <Link href="/passport">{t("quests.board.matchProfileLink")}</Link>{t("quests.board.matchProfileAfter")}</>}</p>}
 {hasSamples && <div className="rpg-row quest-board-scopes" role="group" aria-label={t("v22.quests.scope")}>
   <button type="button" className="rpg-button rpg-button--neutral" aria-pressed={!sampleView && !filters.savedOnly}
     onClick={() => switchSampleView(false)}>{t("v22.quests.real")}</button>
   <button type="button" className="rpg-button rpg-button--neutral" aria-pressed={sampleView && !filters.savedOnly}
     onClick={() => switchSampleView(true)}>{t("v22.quests.samples")}</button>
   <span className="rpg-small rpg-muted">{t("v22.quests.count", { real: realCount, sample: sampleCount })}</span>
 </div>}
 <div className="quest-board-tools">
   <div className="rpg-row quest-list-sort"><p role="status">{countLine(page, t)} {notice && t(notice)}</p>
     <label className="rpg-field"><span className="sr-only">{t("quests.board.sort")}</span><select value={sort} onChange={e => setSort(e.target.value)}><option value="deadline">{t("quests.board.sortDeadline")}</option><option value="match">{t("quests.board.sortMatch")}</option></select></label>
   </div>
   <div className="rpg-row"><button type="button" className="rpg-button rpg-button--secondary" aria-pressed={filters.savedOnly} onClick={() => update("savedOnly", !filters.savedOnly)}>{t("quests.board.savedOnly")}</button>{archiveLink}</div>
 </div>
 {!allItems.length && <p>{t("quests.board.noResults")}</p>}
 <SavedComparison context={context} enabled={filters.savedOnly} />
 <div className="rpg-stack quest-board-results">

 {showTable ? <QuestTable items={items} explanations={explanations} hasProfile={!!context.profile} showReasons={sort === "match"} saved={saved} loaded={context.loaded} today={context.today} onToggleSaved={toggle} /> :
 <ul className="rpg-route-grid quest-card-list">
 {items.map((o, index) => { const isSaved = saved.includes(o.id); const saveText = isSaved ? t("quests.save.saved") : t("quests.save.saveOpportunity"); const localTag = localRecordText(o, t);
 return <li key={o.id} data-board-index={index} data-quest-id={o.id} data-selected={selected?.id === o.id} className="rpg-card rpg-stack quest-card" style={{ minWidth: 0 }}>
 <div className="quest-card__heading"><ArcadeIcon name={opportunityIcon(o.category)} /><div><h2 className="quest-card__title"><Link href={detailsHref(o.id)} lang={dataLang}
   aria-haspopup="dialog" aria-current={selected?.id === o.id ? "true" : undefined}
   onClick={(event) => {
     if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
     event.preventDefault();
     selectPreview(o.id, event.currentTarget);
   }}>{o.title}<ArcadeIcon name="arrow" /></Link></h2>
 <p className="rpg-small rpg-muted quest-card__organizer" lang={dataLang}>{o.organizer}</p>
 <p className="rpg-row quest-card__tags"><span className="rpg-tag">{categoryText(o.category, t)}</span><span className="rpg-tag">{formatAndLocationText(o, t)}</span><ClosingSoonTag deadline={o.deadline} today={context.today} /></p>
 {localTag ? <p className="rpg-tag rpg-tag--sample">{localTag}</p> : o.is_sample && <p className="rpg-tag rpg-tag--sample">{t("quests.tag.sampleOpportunity")}</p>}
 </div></div>
 {/* The full summary, fields and notes are on the details page; phones hide the summary, wider screens show two lines. */}
 <p className="quest-card__summary" lang={dataLang}>{o.summary}</p>
 {/* Records that are not official name their source next to the deadline, outside the folded facts. */}
 <dl className="quest-card__facts"><dt>{t("quests.label.deadline")}</dt><dd>{deadlineText(o, t)}</dd>
   {!showsOfficialLink(o) && <><dt>{t("quests.label.source")}</dt><dd>{sourceText(o, t)}</dd></>}</dl>
 <details className="quest-card__more-facts">
   <summary>{t("arcade.quest.facts")}</summary>
   <dl className="quest-card__facts">
     <dt>{t("quests.label.time")}</dt><dd>{hoursText(o, t)}; {durationText(o, t)}</dd>
     <dt>{t("quests.label.fee")}</dt><dd>{feeText(o, t)}</dd>
   </dl>
 </details>
 {/* Verified catalog entries keep source and verification date on the details page; records that are not
     official still name their source here. A stale verification still warns. */}
 {verificationAge(o.verified_on, context.today).stale && <VerificationAge opportunity={o} today={context.today} />}
 {sort === "match" && explanations.get(o.id)?.reasons.map(r => <p key={r.kind} className="quest-card__reason"><EngineText text={r.text} /></p>)}
 <p className="rpg-row quest-card__actions"><button type="button" className={`rpg-button rpg-button--${isSaved ? "success" : "neutral"}`} disabled={!context.loaded} aria-pressed={isSaved} aria-label={`${saveText}: ${o.title}`} onClick={() => toggle(o.id)}>{saveText}</button>
 {showsOfficialLink(o) ? <a href={o.official_url}>{t("quests.officialApplication")}</a> : <span className="rpg-muted">{t("quests.noOfficialPage")}</span>}</p>
 </li>; })}</ul>}
 {more && <button type="button" className="rpg-button rpg-button--secondary quest-show-more" onClick={showMore}>{more}</button>}
 </div>
 <dialog ref={previewDialog} className="rpg-dialog quest-board-detail" aria-labelledby="quest-preview-title"
   onClose={closePreview}
   onPointerDown={event => { pressOnBackdrop.current = onBackdrop(event); }}
   onClick={event => {
     const fromBackdrop = pressOnBackdrop.current;
     pressOnBackdrop.current = false;
     if (fromBackdrop && onBackdrop(event)) event.currentTarget.close();
   }}>
   {selected && <div className="quest-board-detail__panel">
     <div className="quest-board-detail__toolbar">
       <button type="button" className="rpg-button rpg-button--secondary" onClick={() => previewDialog.current?.close()}>{t("Close")}</button>
     </div>
     <QuestDetailContent key={selected.id} titleId="quest-preview-title" opportunity={selected} context={context} embedded fullHref={detailsHref(selected.id)} />
   </div>}
 </dialog>
 <p className="rpg-small rpg-muted">{t("quests.board.closingSoonInfo", { days: CLOSING_SOON_DAYS })} {archiveLink}{t("quests.board.closingSoonInfoAfter")}</p>
 <nav className="rpg-row" aria-label={t("quests.helpNav")}><Link href="/about">{t("quests.about")}</Link><Link href="/guide">{t("quests.guide")}</Link></nav></div>;
}
