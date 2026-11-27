/** Offers to install CUAITS as an app, with instructions for iPhone and iPad. */
import { Download, Share, SquarePlus, X } from "lucide-react";
import { dismissInstall, installApp, useInstallState } from "../lib/pwa";
import { Button } from "./UI";

export default function InstallPrompt() {
  const state = useInstallState();
  if (!state) return null;
  return (
    <aside className="install-prompt no-print" aria-label="Install the CUAITS app">
      <img src="/icons/icon-192.png" alt="" width={48} height={48} />
      <div>
        <strong>Install the CUAITS app</strong>
        {state === "ios"
          ? <p>In your browser, tap <Share size={14} aria-label="Share" /> Share, then <SquarePlus size={14} aria-hidden="true" /> “Add to Home Screen”.</p>
          : <p>Open it from your home screen or desktop, like any other app.</p>}
        <div className="install-actions">
          {state === "prompt" && <Button size="sm" icon={<Download size={15} />} onClick={installApp}>Install</Button>}
          <Button size="sm" variant="ghost" onClick={dismissInstall}>Not now</Button>
        </div>
      </div>
      <button type="button" className="install-close" onClick={dismissInstall} aria-label="Close"><X size={18} /></button>
    </aside>
  );
}
