import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { ErrorScreen } from "./components/error-screen.tsx";
import "./styles/app.css";

const container = document.getElementById("root");

if (!container) {
  throw new Error("missing #root");
}

const root = createRoot(container, {
  onUncaughtError: (error) => {
    reportError(error);
    root.render(<ErrorScreen />);
  },
});

root.render(
  <StrictMode>
    <App />
  </StrictMode>,
);
