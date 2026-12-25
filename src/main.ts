import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/courier-prime";
import { mount } from "svelte";
import App from "./App.svelte";
import "./app.css";

mount(App, { target: document.getElementById("app")! });
