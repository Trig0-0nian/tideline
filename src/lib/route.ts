import { useEffect, useState } from "react";

export type RouteName = "home" | "read" | "practice" | "result" | "method";

export interface Route {
  name: RouteName;
  param?: string;
  query: URLSearchParams;
  key: string;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, "") || "/";
  const [path, search = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const head = parts[0] ?? "";
  const name: RouteName =
    head === "read" ? "read" : head === "practice" ? "practice" : head === "result" ? "result" : head === "method" ? "method" : "home";
  const param = parts[1];
  return { name, param, query: new URLSearchParams(search), key: name === "method" ? "method" : `${name}/${param ?? ""}` };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const go = (to: string) => {
  window.location.hash = to;
};
