/** The switch for receiving CUAITS notifications on this phone or computer. */
import { useEffect, useState } from "react";
import { BellRing, BellOff, Smartphone } from "lucide-react";
import { currentSubscription, disablePush, enablePush, needsInstall, pushSupported } from "../lib/push";
import { Button, useToast } from "./UI";

export default function PushToggle({ compact = false }) {
  const toast = useToast();
  const [on, setOn] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { currentSubscription().then((s) => setOn(Boolean(s) && Notification.permission === "granted")).catch(() => setOn(false)); }, []);

  const toggle = async () => {
    setBusy(true);
    try {
      if (on) { await disablePush(); setOn(false); toast.info("Phone notifications are off on this device"); }
      else { await enablePush(); setOn(true); toast.success("You will now get CUAITS notifications on this device"); }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const unavailable = needsInstall()
    ? "On iPhone or iPad, first add CUAITS to your home screen (Share, then Add to Home Screen), open it from there and turn notifications on."
    : !pushSupported() ? "This browser cannot receive notifications when CUAITS is closed." : "";
  if (compact && (unavailable || on !== false)) return null;

  return (
    <div className={`push-toggle ${compact ? "is-compact" : ""}`}>
      <Smartphone size={20} aria-hidden="true" />
      <div>
        <strong>Notifications on this device</strong>
        {!compact && <p>{unavailable || (on ? "On. You are notified even when CUAITS is closed." : "Get CUAITS notifications on your phone or computer, even when the app is closed.")}</p>}
      </div>
      {!unavailable && on !== null && <Button size="sm" variant={on ? "outline" : "primary"} icon={on ? <BellOff size={15} /> : <BellRing size={15} />} loading={busy} onClick={toggle}>{on ? "Turn off" : "Turn on"}</Button>}
    </div>
  );
}
