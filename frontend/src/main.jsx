import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.bundle.min.js";
import "./App.css";
import "./styles.css";
import "./home-about.css";
import "./design-system.css";
import App from "./App.jsx";
import { BrowserRouter } from "react-router-dom";
import { ToastProvider } from "./components/UI.jsx";
import { ThemeProvider } from "./lib/theme.jsx";
import { ConfirmProvider } from "./components/ConfirmDialog.jsx";
import InstallPrompt from "./components/InstallPrompt.jsx";
import NetworkStatus from "./components/NetworkStatus.jsx";
import { setupPwa } from "./lib/pwa.js";

setupPwa();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <ConfirmProvider>
            <App />
            <InstallPrompt />
            <NetworkStatus />
          </ConfirmProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
