import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./style.css";

const tg = (window as Window & { Telegram?: { WebApp?: { ready?: () => void; expand?: () => void; setHeaderColor?: (color: string) => void; setBackgroundColor?: (color: string) => void; disableVerticalSwipes?: () => void } } }).Telegram?.WebApp;
tg?.ready?.();
tg?.expand?.();
tg?.setHeaderColor?.("#09080e");
tg?.setBackgroundColor?.("#09080e");
tg?.disableVerticalSwipes?.();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><App /></React.StrictMode>
);
