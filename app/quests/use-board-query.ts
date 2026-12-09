import { useSyncExternalStore } from "react";

function subscribeBoardQuery(onChange: () => void) {
    window.addEventListener("popstate", onChange);
    window.addEventListener("quest-board-query", onChange);
    return () => {
        window.removeEventListener("popstate", onChange);
        window.removeEventListener("quest-board-query", onChange);
    };
}
function currentBoardQuery() { return window.location.search; }
function serverBoardQuery() { return ""; }
export function replaceBoardQuery(query: string) {
    window.history.replaceState(window.history.state, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
    window.dispatchEvent(new Event("quest-board-query"));
}

export function useBoardQuery() {
    return useSyncExternalStore(subscribeBoardQuery, currentBoardQuery, serverBoardQuery);
}
