"use client";

/**
 * Connect 云端页面的身份（客户端 hook，六个页面的容器都用它）：开关 → 登录 → fetchIdentity。
 *
 * 状态（IdentityState）：
 * - closed：开关关着（lib/connect/cloud/gate 的 connectCloudOpen() 为 false，构建时就定了）。不读任何东西、
 *   不加载 Supabase 客户端（./supabase-client 的 loadSupabase 不调用，@supabase/supabase-js 不下载）、不发任何请求。
 * - loading：还在查（挂载之后才查；服务器渲染与首次客户端渲染都是 loading）。
 * - signed_out：没登录（只读本机的会话，不发请求）。
 * - no_account：登录了，但账号还没建好（没有同意条款、没有年龄段）。
 * - error：读身份失败（code 是 lib/connect/cloud/client 的错误代码，页面用 ./errors 的句子 + 「再试一次」），或者 Supabase
 *   客户端没加载成（code 'error'；「再试一次」重新加载并重新读会话）。
 * - ready：identity 是有账号的身份（./access 的 ReadyIdentity：年龄段、角色、自己的发布者资料、是不是审核人、是不是
 *   已核实的发布者）。
 *
 * 和 app/organizer/cloud/cloud-page.tsx 一样：挂载之后（setTimeout）先 getSession，再订阅 onAuthStateChange；
 * 登录的人变了（登录、退出、换账号）就重新读身份，同一个人的 token 刷新不会重读。只有最新一次读取的结果会用上。
 *
 * 返回：
 * - identity：上面的状态；
 * - retry()：出错后「再试一次」——回到 loading 再读；
 * - refresh()：页面做了会改变身份的操作之后（例如注册成发布者）安静地重读：读到之前继续显示现在的身份，
 *   读到之后换成新的（失败时变成 error）。
 */
import { useCallback, useEffect, useState } from "react";
import { loadSupabase } from "./supabase-client";
import { fetchIdentity, type ConnectClientError, type ConnectIdentity, type ConnectResult } from "@/lib/connect/cloud/client";
import { connectCloudOpen } from "@/lib/connect/cloud/gate";
import type { ReadyIdentity } from "./access";

export type IdentityState =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "no_account" }
  | { kind: "error"; code: ConnectClientError }
  | { kind: "ready"; identity: ReadyIdentity };

export interface UseIdentity {
  identity: IdentityState;
  retry: () => void;
  refresh: () => void;
}

/** 为哪个登录的人读到的 fetchIdentity 结果。 */
export interface LoadedIdentity {
  user: string;
  result: ConnectResult<ConnectIdentity>;
}

const CLOSED: IdentityState = { kind: "closed" };
const LOADING: IdentityState = { kind: "loading" };
const SIGNED_OUT: IdentityState = { kind: "signed_out" };
const NO_ACCOUNT: IdentityState = { kind: "no_account" };
const CLIENT_FAILED: IdentityState = { kind: "error", code: "error" };

/**
 * 纯函数：开关、登录的人（undefined = 还没查到，null = 没登录）、读到的结果和 Supabase 客户端有没有加载失败 → 状态。
 * 结果不是为现在这个人读的时（刚换了人）仍是 loading。
 */
export function identityStateOf(
  open: boolean,
  user: string | null | undefined,
  loaded: LoadedIdentity | null,
  clientFailed = false,
): IdentityState {
  if (!open) return CLOSED;
  // Supabase 客户端没加载成（例如断网时下载不到那块 JS）：和读失败一样，说出了问题，给「再试一次」。
  if (clientFailed) return CLIENT_FAILED;
  if (user === null) return SIGNED_OUT;
  if (user === undefined || loaded === null || loaded.user !== user) return LOADING;
  const r = loaded.result;
  if (!r.ok) return { kind: "error", code: r.code };
  const id = r.value;
  if (!id.signedIn) return SIGNED_OUT;
  if (id.account === null) return NO_ACCOUNT;
  return { kind: "ready", identity: id };
}

export function useIdentity(): UseIdentity {
  const open = connectCloudOpen();
  const [user, setUser] = useState<string | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<LoadedIdentity | null>(null);
  const [request, setRequest] = useState(0);
  /** loadSupabase() 给了 null（客户端没加载成）：显示 error；「再试一次」清掉它，并让读会话的 effect 重新跑（sessionRequest 加一）。 */
  const [clientFailed, setClientFailed] = useState(false);
  const [sessionRequest, setSessionRequest] = useState(0);

  // 登录的人：挂载之后（按需加载 Supabase 客户端之后）读一次会话，之后跟着登录状态变。开关关着时什么都不做。
  useEffect(() => {
    if (!open) return;
    let alive = true;
    let unsubscribe = () => {};
    const apply = (id: string | null) => {
      if (!alive) return;
      setUser(id);
      if (id === null) setLoaded(null);
    };
    const timer = window.setTimeout(() => {
      void loadSupabase().then((sb) => {
        if (!alive) return;
        if (sb === null) {
          setClientFailed(true);
          return;
        }
        sb.auth.getSession().then(
          ({ data }) => apply(data.session?.user.id ?? null),
          () => apply(null),
        );
        const { data } = sb.auth.onAuthStateChange((_event, session) => apply(session?.user.id ?? null));
        unsubscribe = () => data.subscription.unsubscribe();
      });
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [open, sessionRequest]);

  // 这个人在 Connect 里是谁：登录的人变了、retry、refresh 时读。没登录时不读（没有请求）。
  useEffect(() => {
    if (!open || typeof user !== "string") return;
    let alive = true;
    const timer = window.setTimeout(() => {
      void loadSupabase().then((sb) => {
        if (!alive) return;
        if (sb === null) {
          setClientFailed(true);
          return;
        }
        fetchIdentity(sb).then(
          (result) => {
            if (alive) setLoaded({ user, result });
          },
          () => {
            // fetchIdentity 不会抛出；万一抛出，当作网络错误。
            if (alive) setLoaded({ user, result: { ok: false, code: "error" } });
          },
        );
      });
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, user, request]);

  const retry = useCallback(() => {
    setLoaded(null);
    setRequest((n) => n + 1);
    // 也重新加载客户端、重新读会话（客户端没加载成时必须如此；./supabase-client 失败后不缓存，会再下载一次）。
    setClientFailed(false);
    setSessionRequest((n) => n + 1);
  }, []);
  const refresh = useCallback(() => setRequest((n) => n + 1), []);

  return { identity: identityStateOf(open, user, loaded, clientFailed), retry, refresh };
}
