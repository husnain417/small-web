/**
 * A gate in front of the API, for the end to end run only. The web app (its
 * server and the browser alike) is pointed at this port, and every request is
 * passed on to the real API untouched, unless a test has told the gate to hold
 * requests back for a while ("slow") or to drop them ("down"). That is how the
 * tests see what the app does while the API is slow or out of reach, for
 * requests made on the web server too, which the browser cannot intercept.
 *
 *   POST /__gate  { "mode": "pass" | "slow" | "down", "ms": 1500, "only": "/visits" }
 *
 * `only` narrows the mode to paths that start with it. The tests themselves
 * talk to the real API directly, so the gate never gets in their way.
 */
import http from "node:http";

const port = Number(process.env.GATE_PORT);
const target = new URL(process.env.GATE_TARGET);
let rule = { mode: "pass", ms: 0, only: "" };

const server = http.createServer((request, response) => {
  if (request.url === "/__gate") {
    if (request.method === "GET") {
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(rule));
      return;
    }
    let text = "";
    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => {
      const asked = JSON.parse(text || "{}");
      rule = { mode: asked.mode ?? "pass", ms: asked.ms ?? 0, only: asked.only ?? "" };
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(rule));
    });
    return;
  }

  const applies = rule.mode !== "pass" && (request.url ?? "").startsWith(rule.only);
  if (applies && rule.mode === "down") {
    // As if nothing were listening: the connection is cut without an answer.
    request.socket.destroy();
    return;
  }

  const forward = () => {
    const upstream = http.request(
      { host: target.hostname, port: target.port, path: request.url, method: request.method, headers: request.headers },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
      },
    );
    upstream.on("error", () => {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    });
    request.pipe(upstream);
  };
  if (applies && rule.mode === "slow") setTimeout(forward, rule.ms);
  else forward();
});

server.listen(port, () => console.log(`API gate on ${port}, passing to ${target.href}`));
