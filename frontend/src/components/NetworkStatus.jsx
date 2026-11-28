/** Tells people when they are offline, or when a slow connection is still working. */
import { useEffect, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";

export default function NetworkStatus() {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    const waiting = (event) => setSlow(Boolean(event.detail));
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    window.addEventListener("cuaits:slow", waiting);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.removeEventListener("cuaits:slow", waiting);
    };
  }, []);

  if (online && !slow) return null;
  return (
    <div className={`network-status ${online ? "" : "is-offline"}`} role="status">
      {online ? <Wifi size={16} aria-hidden="true" /> : <WifiOff size={16} aria-hidden="true" />}
      <span>{online ? "Slow connection. Still working, please wait…" : "You are offline. Reconnect to continue."}</span>
    </div>
  );
}
