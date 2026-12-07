/**
 * CloudShell: the one page frame shared by the six Connect cloud pages (/connect/cloud/*). This comment is the contract
 * for packages P1–P3.
 *
 * Props
 * - route: CloudRoute ('hub' | 'quests' | 'sharing' | 'publisher' | 'talent' | 'review', ./access)
 *     Which page this is. Its nav link gets aria-current="page". When the identity may not use this route
 *     (./access mayUse), the shell shows "Your account cannot use this page." and a link to /connect/cloud instead of children.
 * - heading: CloudMessageKey
 *     The page's h1 text (a key from the page's own messages file). The shell renders the only h1; page bodies start at h2.
 * - identity: IdentityState (./use-identity)
 *     useIdentity().identity, passed from the container through the view as a plain prop.
 * - onRetry: () => void
 *     useIdentity().retry. Used by the "Try again" button of the error state; afterwards focus moves to the result.
 * - intro?: ReactNode
 *     Optional, under the h1 in every state except closed (one short paragraph saying what the page is for).
 * - footer?: ReactNode
 *     Optional, after the body in every state except closed (the hub uses it for its safety notes).
 * - children: (me: ReadyIdentity) => ReactNode
 *     The page body. Called only when identity.kind === 'ready' and mayUse(me, route). `me` is the signed-in identity
 *     with an account (age band, roles, own publisher row or null, reviewer, activePublisher).
 *
 * What it renders
 * - Gate closed (connectCloudOpen() false, lib/connect/cloud/gate) or identity.kind === 'closed': exactly <ConnectUnavailable />,
 *   whatever the other props are (the same as production mode shows for Connect today). Nothing else is rendered.
 * - Otherwise: <div class="space-y-6"> with a header (h1, intro, and when ready: the "who you are" line(s) from
 *   ./access whoLines and the nav between the routes this identity may use, in ./access CLOUD_ROUTES order), then the body:
 *   - loading: one sentence in role="status";
 *   - signed_out: a sentence and a link to /account ("Sign in or create an account");
 *   - no_account: a sentence and a link to /account ("Finish setting up your account");
 *   - error: "Problem:" + the sentence for the code (./errors) in role="alert", and a "Try again" button;
 *   - ready: children(me), or the "cannot use this page" sentence and a link to the hub;
 *   then the footer.
 * - No local-demo notice and no demo nav: app/connect/ConnectFrame leaves them out under /connect/cloud.
 *
 * Usage (P1 as an example)
 *   // publisher/page.tsx (server): metadata + gate only.
 *   export const metadata: Metadata = connectCloudOpen()
 *     ? { title: cloudText("connect.cloud.publisher.meta_title"), description: cloudText("connect.cloud.publisher.meta_description") }
 *     : CONNECT_UNAVAILABLE_METADATA;
 *   export default function Page() {
 *     if (!connectCloudOpen()) return <ConnectUnavailable />;
 *     return <PublisherPage />;
 *   }
 *   // publisher/publisher-page.tsx ("use client" container): identity + the page's data, loaded in effects after mount.
 *   export default function PublisherPage() {
 *     const { identity, retry, refresh } = useIdentity();
 *     // ...load data in a setTimeout inside useEffect, only when identity.kind === "ready"; cloudToday() only there...
 *     return <PublisherView identity={identity} onRetry={retry} data={data} actions={actions} />;
 *   }
 *   // publisher/publisher-view.tsx (pure view, what render tests exercise):
 *   export function PublisherView({ identity, onRetry, data, actions }: PublisherViewProps) {
 *     return (
 *       <CloudShell route="publisher" heading="connect.cloud.publisher.heading" identity={identity} onRetry={onRetry}>
 *         {(me) => <PublisherBody me={me} data={data} actions={actions} />}
 *       </CloudShell>
 *     );
 *   }
 *
 * This file has no "use client": it is rendered by client containers (it uses hooks) and by render tests directly.
 */
import Link from "next/link";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { connectCloudOpen } from "@/lib/connect/cloud/gate";
import { ConnectUnavailable } from "../unavailable";
import { allowedRoutes, CLOUD_NAV_KEYS, CLOUD_PATHS, mayUse, whoLines, type CloudRoute, type ReadyIdentity } from "./access";
import { CloudLineT, CloudT } from "./cloud-t";
import { cloudErrorKey } from "./errors";
import type { CloudMessageKey } from "./messages";
import { useCloudLang, useCloudText } from "./use-cloud-text";
import type { IdentityState } from "./use-identity";

export const ACCOUNT_PATH = "/account";

export interface CloudShellProps {
  route: CloudRoute;
  heading: CloudMessageKey;
  identity: IdentityState;
  onRetry: () => void;
  intro?: ReactNode;
  footer?: ReactNode;
  children: (me: ReadyIdentity) => ReactNode;
}

const BOX = "space-y-2 rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900";
const LINK = "inline-flex min-h-11 items-center font-semibold underline";

export function CloudShell(props: CloudShellProps) {
  // 开关关着：和正式模式今天的 Connect 一模一样，别的什么都不渲染（不管传进来的是什么状态）。
  if (!connectCloudOpen() || props.identity.kind === "closed") return <ConnectUnavailable />;
  return <OpenShell {...props} />;
}

function OpenShell({ route, heading, identity, onRetry, intro, footer, children }: CloudShellProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const focusAfterRetry = useRef(false);

  // 「再试一次」之后，读完（不再是 loading）时把焦点移到结果上。
  useEffect(() => {
    if (focusAfterRetry.current && identity.kind !== "loading") {
      focusAfterRetry.current = false;
      bodyRef.current?.focus();
    }
  }, [identity.kind]);

  const retry = () => {
    focusAfterRetry.current = true;
    onRetry();
  };

  const me = identity.kind === "ready" ? identity.identity : null;
  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <h1 className="text-2xl font-bold">
          <CloudT id={heading} />
        </h1>
        {intro}
        {me !== null && <WhoLine me={me} />}
        {me !== null && <CloudNav me={me} route={route} />}
      </header>
      <div ref={bodyRef} tabIndex={-1} className="space-y-6">
        <Body identity={identity} route={route} retry={retry}>
          {children}
        </Body>
      </div>
      {footer}
    </div>
  );
}

function WhoLine({ me }: { me: ReadyIdentity }) {
  return (
    <p>
      {whoLines(me).map((line, i) => (
        <Fragment key={line.key}>
          {i > 0 && " "}
          <CloudLineT line={line} />
        </Fragment>
      ))}
    </p>
  );
}

function CloudNav({ me, route }: { me: ReadyIdentity; route: CloudRoute }) {
  const t = useCloudText();
  const langOf = useCloudLang();
  return (
    <nav aria-label={t("connect.cloud.common.nav_label")} lang={langOf("connect.cloud.common.nav_label")} className="text-sm">
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {allowedRoutes(me).map((r) => {
          const current = r === route;
          return (
            <li key={r}>
              {/* 当前页面：加粗、不加下划线，并且 aria-current（不只靠颜色）。 */}
              <Link
                href={CLOUD_PATHS[r]}
                aria-current={current ? "page" : undefined}
                className={current ? "inline-flex min-h-11 items-center font-bold" : "inline-flex min-h-11 items-center underline"}
              >
                <CloudT id={CLOUD_NAV_KEYS[r]} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Body({
  identity,
  route,
  retry,
  children,
}: {
  identity: IdentityState;
  route: CloudRoute;
  retry: () => void;
  children: (me: ReadyIdentity) => ReactNode;
}) {
  switch (identity.kind) {
    case "closed":
      // CloudShell 已经处理；这里不会到。
      return null;
    case "loading":
      return (
        <p role="status" className="rounded border border-gray-400 p-3">
          <CloudT id="connect.cloud.common.loading" />
        </p>
      );
    case "signed_out":
      return (
        <div className={BOX}>
          <p>
            <CloudT id="connect.cloud.common.signed_out" />
          </p>
          <p>
            <Link href={ACCOUNT_PATH} className={LINK}>
              <CloudT id="connect.cloud.common.sign_in_link" />
            </Link>
          </p>
        </div>
      );
    case "no_account":
      return (
        <div className={BOX}>
          <p>
            <CloudT id="connect.cloud.common.no_account" />
          </p>
          <p>
            <Link href={ACCOUNT_PATH} className={LINK}>
              <CloudT id="connect.cloud.common.finish_account_link" />
            </Link>
          </p>
        </div>
      );
    case "error":
      return (
        <div className="space-y-2 rounded border-2 border-red-700 p-3">
          <p role="alert">
            <span className="font-semibold">
              <CloudT id="connect.cloud.common.problem" />
            </span>{" "}
            <CloudT id={cloudErrorKey(identity.code)} />
          </p>
          <button type="button" className="rpg-button rpg-button--secondary min-h-11" onClick={retry}>
            <CloudT id="connect.cloud.common.retry" />
          </button>
        </div>
      );
    case "ready": {
      const me = identity.identity;
      if (!mayUse(me, route)) {
        return (
          <div className={BOX}>
            <p>
              <CloudT id="connect.cloud.common.not_for_you" />
            </p>
            <p>
              <Link href={CLOUD_PATHS.hub} className={LINK}>
                <CloudT id="connect.cloud.common.hub_link" />
              </Link>
            </p>
          </div>
        );
      }
      return <>{children(me)}</>;
    }
  }
}
