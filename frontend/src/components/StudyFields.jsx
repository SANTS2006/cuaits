/** The Program and Level fields used when completing a profile and in settings. */
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { findName } from "../lib/names";
import { SelectMenu } from "./SelectMenu";
import { Input } from "./UI";

const NOT_LISTED = "Program not seen";
const LEVELS = ["1", "2", "3", "4"];
export const levelName = (value) => (value ? `Year ${String(value).replace(/^year\s*/i, "")}` : "Not set");

export function LevelField({ value, onChange, required = true, disabled = false }) {
  return (
    <SelectMenu label="Level" required={required} disabled={disabled} value={value ? levelName(value) : ""} placeholder="Choose your level"
      options={LEVELS.map(levelName)} onChange={(name) => onChange(name.replace(/\D/g, ""))} />
  );
}

/**
 * A dropdown of the listed programs with "Program not seen" for typing another. With no programs yet,
 * it is a text box. A typed program is added to the list when the form is saved.
 */
export function ProgramField({ value, onChange, required = true }) {
  const [programs, setPrograms] = useState(null);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    api("/programs").then((x) => setPrograms(x.data.filter((p) => p.active !== false).map((p) => p.name))).catch(() => setPrograms([]));
  }, []);
  // A typed name that is already listed is refused: the person should choose it instead.
  const other = Boolean(programs) && (!programs.length || typing || Boolean(value && !programs.includes(value)));
  const match = other ? findName(programs, value) : "";
  const problem = match ? `“${match}” already exists in the system. Choose it from the dropdown.` : "";
  useEffect(() => { document.getElementById("study-program-name")?.setCustomValidity(problem); });
  if (!programs) return <Input id="study-program-loading" label="Program" disabled value={value} placeholder="Loading programs…" />;

  const input = (label) => (
    <Input id="study-program-name" label={label} required={required || typing} maxLength={150} value={value} onChange={(e) => onChange(e.target.value, true)}
      placeholder="Enter the full name of your program" hint="It will be added to the list of programs." />
  );
  if (!programs.length) return input("Program");

  return (
    <>
      <SelectMenu label="Program" required={required} value={other ? NOT_LISTED : value} placeholder="Choose your program" options={[...programs, NOT_LISTED]}
        onChange={(choice) => {
          setTyping(choice === NOT_LISTED);
          onChange(choice === NOT_LISTED ? "" : choice, choice === NOT_LISTED);
        }} />
      {other && input("Your program’s name")}
    </>
  );
}
