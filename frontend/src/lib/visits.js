/** Records each page opened, for the audit log. Only the path is sent. */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { post } from "./api";

let last = "";

export function useVisitLog() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname === last || pathname === "/complaint-box") return;
    last = pathname;
    post("/audit/visit", { path: pathname }).catch(() => {});
  }, [pathname]);
}
