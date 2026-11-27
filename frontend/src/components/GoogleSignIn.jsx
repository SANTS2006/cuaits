import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { useTheme } from "../lib/theme";

let scriptPromise;

function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector("script[data-google-gsi]");
    if (existing) {
      if (window.google?.accounts?.id) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Google sign-in failed to load.")));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client?hl=en";
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Google sign-in failed to load."));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" />
      <path fill="#FBBC05" d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.347 6.175 0 7.55 0 9s.348 2.825.957 4.039l3.007-2.332z" />
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z" />
    </svg>
  );
}

export function GoogleSignIn({ onCredential, disabled, divider = "or continue with Google" }) {
  const boxRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const [ready, setReady] = useState(false);
  const { theme } = useTheme();
  onCredentialRef.current = onCredential;

  useEffect(() => {
    let active = true;
    const paint = () => {
      const host = boxRef.current;
      if (!host || !window.google?.accounts?.id) return;
      host.innerHTML = "";
      window.google.accounts.id.renderButton(host, {
        theme: theme === "dark" ? "filled_black" : "outline",
        size: "large",
        type: "standard",
        text: "continue_with",
        shape: "pill",
        logo_alignment: "left",
        locale: "en_US",
        width: Math.min(400, Math.max(240, Math.floor(host.getBoundingClientRect().width) || 320)),
      });
    };
    (async () => {
      try {
        const cfg = await api("/auth/config");
        if (!active || !cfg.googleClientId) return;
        await loadGoogleScript();
        if (!active || !window.google?.accounts?.id || !boxRef.current) return;
        window.google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          callback: (response) => onCredentialRef.current?.(response.credential),
          ux_mode: "popup",
          auto_select: false,
          cancel_on_tap_outside: true,
          itp_support: true,
        });
        paint();
        requestAnimationFrame(paint);
        if (active) setReady(true);
      } catch {
        if (active) setReady(false);
      }
    })();
    window.addEventListener("resize", paint);
    return () => {
      active = false;
      window.removeEventListener("resize", paint);
    };
  }, [theme]);

  return (
    <div className={`login-google-wrap ${ready ? "is-ready" : ""} ${disabled ? "is-disabled" : ""}`}>
      {ready ? <p className="login-divider"><span>{divider}</span></p> : null}
      <div className="login-google">
        <div className="login-google-stack">
          <span className="login-google-native" aria-hidden="true">
            <GoogleMark />
            Continue with Google
          </span>
          <div
            ref={boxRef}
            className="login-google-btn"
            role="button"
            aria-label="Continue with Google"
            title="Continue with Google"
          />
        </div>
      </div>
    </div>
  );
}
