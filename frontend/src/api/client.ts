import axios from "axios";

// Optional sub-path deployment (Vite `base`, set at build time with
// VITE_BASE_PATH, e.g. "/dev/excalidash/"). BASE_URL is "/" by default, which
// leaves every URL unchanged.
const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, "");

/** Prefixes a root-relative URL ("/login", "/api/…") with the base path. */
export const withBasePath = (path: string): string =>
  path.startsWith("/") && !path.startsWith("//") ? `${BASE_PATH}${path}` : path;

export const API_URL = withBasePath(import.meta.env.VITE_API_URL || "/api");

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

export { default as axios } from "axios";
export const isAxiosError = axios.isAxiosError;
