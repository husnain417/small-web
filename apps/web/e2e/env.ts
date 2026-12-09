/** Ports and the database of the end to end run. None of them is a development default. */
export const API_PORT = 3101;
export const WEB_PORT = 3100;
export const API_URL = `http://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
export const E2E_DATABASE = "smallweb_e2e";
export const MONGODB_URI = `mongodb://localhost:27017/${E2E_DATABASE}`;
