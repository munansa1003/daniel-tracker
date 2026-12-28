import "./memory-storage.js";
import { createRoot } from "react-dom/client";
import { seedDemo } from "./sample.js";
import App from "../../../src/App.jsx";
seedDemo();
createRoot(document.getElementById("root")).render(<App />);
