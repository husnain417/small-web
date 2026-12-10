/** Ports and the database of the end to end run. None of them is a development default. */
export const API_PORT = 3101;
export const WEB_PORT = 3100;
export const GATE_PORT = 3102;
/** The real API. The tests talk to it directly. */
export const API_URL = `http://localhost:${API_PORT}`;
/** The API as the web app reaches it: through the gate (`api-gate.mjs`), which a test can slow down or close. */
export const GATE_URL = `http://localhost:${GATE_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
export const E2E_DATABASE = "smallweb_e2e";
export const MONGODB_URI = `mongodb://localhost:27017/${E2E_DATABASE}`;
/** The Playwright project that runs with the Navigation API taken away. */
export const NO_NAVIGATION_API = "chromium-without-navigation-api";
