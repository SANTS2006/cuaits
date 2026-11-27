/** The active programs the executives have entered. */
import { useEffect, useState } from "react";
import { api } from "./api";

export function usePrograms() {
  const [programs, setPrograms] = useState([]);
  useEffect(() => { api("/programs").then((x) => setPrograms(x.data.filter((p) => p.active !== false))).catch(() => {}); }, []);
  return programs.map((p) => p.name);
}
