import { test, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const dir = await mkdtemp(
  path.join(root, ".cache/go-print-staff-session-test-"),
);
after(() => rm(dir, { recursive: true, force: true }));
await build({
  stdin: {
    contents: 'export { createStaffRequestCoordinator } from "./src/staff";',
    resolveDir: path.join(root, "artifacts/go-print-web"),
    loader: "tsx",
  },
  outfile: path.join(dir, "session.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  external: ["react", "react/jsx-runtime", "qrcode"],
  alias: {
    "@workspace/api-zod/go-print": path.join(
      root,
      "lib/api-zod/src/go-print/index.ts",
    ),
  },
});
const { createStaffRequestCoordinator } = await import(
  pathToFileURL(path.join(dir, "session.mjs"))
);
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const jsonResponse = (value, status = 200) =>
  new Response(JSON.stringify(value), { status });
const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness(
  initial = { access_token: "old-access", refresh_token: "old-refresh" },
) {
  let current = initial,
    expirations = 0;
  const publications = [];
  const send = createStaffRequestCoordinator({
    current: () => current,
    publish: (value) => {
      current = value;
      publications.push(value);
    },
    expired: () => {
      expirations++;
    },
  });
  return {
    send,
    publications,
    get current() {
      return current;
    },
    set current(value) {
      current = value;
    },
    get expirations() {
      return expirations;
    },
  };
}
async function withFetch(replacement, work) {
  const original = globalThis.fetch;
  globalThis.fetch = replacement;
  try {
    await work();
  } finally {
    globalThis.fetch = original;
  }
}

test("simultaneous queue and configuration requests share one rotation and publish before retry", async () => {
  const state = harness(),
    renewal = deferred(),
    next = { access_token: "new-access", refresh_token: "new-refresh" };
  let refreshes = 0,
    retries = 0;
  await withFetch(
    async (url, options) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes++;
        assert.equal(JSON.parse(options.body).refresh_token, "old-refresh");
        return renewal.promise;
      }
      if (options.headers.Authorization === "Bearer old-access")
        return jsonResponse({ code: "PRINT_AUTH_REQUIRED" }, 401);
      retries++;
      assert.deepEqual(
        state.current,
        next,
        "Rotated credentials must be current before retries",
      );
      assert.equal(options.cache, "no-store");
      assert.equal(options.credentials, "omit");
      return jsonResponse({ path: url });
    },
    async () => {
      const queue = state.send("/api/go-print/queue"),
        config = state.send("/api/go-print/configuration");
      await tick();
      assert.equal(refreshes, 1);
      renewal.resolve(jsonResponse(next));
      assert.deepEqual(await Promise.all([queue, config]), [
        { path: "/api/go-print/queue" },
        { path: "/api/go-print/configuration" },
      ]);
      assert.equal(retries, 2);
      assert.equal(state.publications.length, 1);
      assert.equal(state.expirations, 0);
    },
  );
});

test("a late old-token 401 reuses the completed rotation rather than rotating the token twice", async () => {
  const state = harness(),
    slow = deferred();
  let refreshes = 0;
  await withFetch(
    async (url, options) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes++;
        return jsonResponse({
          access_token: "new-access",
          refresh_token: "new-refresh",
        });
      }
      if (options.headers.Authorization === "Bearer old-access")
        return url.endsWith("/slow") ? slow.promise : jsonResponse({}, 401);
      return jsonResponse({ ok: true });
    },
    async () => {
      const fast = state.send("/fast"),
        later = state.send("/slow");
      await fast;
      slow.resolve(jsonResponse({}, 401));
      await later;
      assert.equal(refreshes, 1);
      assert.equal(state.publications.length, 1);
      assert.equal(state.expirations, 0);
    },
  );
});

test("logout while rotation is pending cannot publish credentials or retry a protected request", async () => {
  const state = harness(),
    renewal = deferred();
  let protectedCalls = 0;
  await withFetch(
    async (url) => {
      if (url.endsWith("/auth/refresh")) return renewal.promise;
      protectedCalls++;
      return jsonResponse({}, 401);
    },
    async () => {
      const pending = state.send("/queue");
      const rejection = assert.rejects(
        pending,
        (error) => error.code === "PRINT_AUTH_REQUIRED",
      );
      await tick();
      state.current = null;
      renewal.resolve(
        jsonResponse({
          access_token: "late-access",
          refresh_token: "late-refresh",
        }),
      );
      await rejection;
      assert.equal(state.current, null);
      assert.deepEqual(state.publications, []);
      assert.equal(protectedCalls, 1);
      assert.equal(state.expirations, 0);
    },
  );
});

test("a protected response completing after logout is discarded before callers can repopulate the workspace", async () => {
  const state = harness(),
    result = deferred();
  await withFetch(
    () => result.promise,
    async () => {
      const pending = state.send("/queue"),
        rejection = assert.rejects(
          pending,
          (error) => error.code === "PRINT_AUTH_REQUIRED",
        );
      state.current = null;
      result.resolve(jsonResponse([{ id: "private-order" }]));
      await rejection;
      assert.equal(state.current, null);
      assert.deepEqual(state.publications, []);
    },
  );
});

test("a late rotation cannot overwrite or expire an independently established session", async () => {
  const state = harness(),
    renewal = deferred(),
    independent = {
      access_token: "other-access",
      refresh_token: "other-refresh",
    };
  await withFetch(
    (url) =>
      url.endsWith("/auth/refresh")
        ? renewal.promise
        : Promise.resolve(jsonResponse({}, 401)),
    async () => {
      const pending = state.send("/queue"),
        rejection = assert.rejects(
          pending,
          (error) => error.code === "PRINT_AUTH_REQUIRED",
        );
      await tick();
      state.current = independent;
      renewal.resolve(
        jsonResponse({
          access_token: "late-access",
          refresh_token: "late-refresh",
        }),
      );
      await rejection;
      assert.equal(state.current, independent);
      assert.deepEqual(state.publications, []);
      assert.equal(state.expirations, 0);
    },
  );
});

test("a version conflict on retry preserves the renewed session and the original command", async () => {
  const state = harness(),
    next = { access_token: "new-access", refresh_token: "new-refresh" },
    body = JSON.stringify({ expected_version: 2, price_minor: 425 });
  await withFetch(
    async (url, options) => {
      if (url.endsWith("/auth/refresh")) return jsonResponse(next);
      assert.equal(options.body, body);
      assert.equal(options.method, "POST");
      assert.equal(options.headers["Content-Type"], "application/json");
      return options.headers.Authorization === "Bearer old-access"
        ? jsonResponse({}, 401)
        : jsonResponse({ code: "PRINT_VERSION_CONFLICT" }, 409);
    },
    async () => {
      await assert.rejects(
        state.send("/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
        (error) =>
          error.code === "PRINT_VERSION_CONFLICT" && error.status === 409,
      );
      assert.deepEqual(state.current, next);
      assert.equal(state.publications.length, 1);
      assert.equal(state.expirations, 0);
    },
  );
});

test("a failed shared renewal expires the current session once and rejects both reads", async () => {
  const state = harness(),
    renewal = deferred();
  let refreshes = 0;
  await withFetch(
    async (url) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes++;
        return renewal.promise;
      }
      return jsonResponse({}, 401);
    },
    async () => {
      const queue = state.send("/queue"),
        config = state.send("/configuration");
      const settled = Promise.allSettled([queue, config]);
      await tick();
      renewal.resolve(jsonResponse({ code: "PRINT_AUTH_REQUIRED" }, 401));
      const results = await settled;
      assert.ok(results.every((value) => value.status === "rejected"));
      assert.equal(refreshes, 1);
      assert.equal(state.expirations, 1);
      assert.deepEqual(state.publications, [null]);
      assert.equal(state.current, null);
    },
  );
});

test("pre-authorisation login reads may share a rotation without exposing a private session early", async () => {
  const state = harness(null),
    supplied = { access_token: "old-access", refresh_token: "old-refresh" };
  let refreshes = 0;
  await withFetch(
    async (url, options) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes++;
        return jsonResponse({
          access_token: "new-access",
          refresh_token: "new-refresh",
        });
      }
      return options.headers.Authorization === "Bearer old-access"
        ? jsonResponse({}, 401)
        : jsonResponse({ ok: true });
    },
    async () => {
      await Promise.all([
        state.send("/queue", {}, supplied),
        state.send("/configuration", {}, supplied),
      ]);
      assert.equal(refreshes, 1);
      assert.equal(state.current, null);
      assert.deepEqual(state.publications, []);
      assert.deepEqual(supplied, {
        access_token: "new-access",
        refresh_token: "new-refresh",
      });
      assert.equal(state.expirations, 0);
    },
  );
});

test("credentials rotated during provisional login can rotate again after authorised publication", async () => {
  const state = harness(null),
    supplied = { access_token: "old-access", refresh_token: "old-refresh" };
  let refreshes = 0,
    expirePublishedToken = false;
  await withFetch(
    async (url, options) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes++;
        assert.equal(
          JSON.parse(options.body).refresh_token,
          refreshes === 1 ? "old-refresh" : "first-refresh",
        );
        return jsonResponse(
          refreshes === 1
            ? { access_token: "first-access", refresh_token: "first-refresh" }
            : {
                access_token: "second-access",
                refresh_token: "second-refresh",
              },
        );
      }
      const token = options.headers.Authorization;
      return token === "Bearer old-access" ||
        (expirePublishedToken && token === "Bearer first-access")
        ? jsonResponse({}, 401)
        : jsonResponse({ ok: true });
    },
    async () => {
      await Promise.all([
        state.send("/queue", {}, supplied),
        state.send("/configuration", {}, supplied),
      ]);
      assert.equal(refreshes, 1);
      assert.equal(state.current, null);
      state.current = supplied;
      expirePublishedToken = true;
      await Promise.all([state.send("/queue"), state.send("/configuration")]);
      assert.equal(refreshes, 2);
      assert.deepEqual(state.current, {
        access_token: "second-access",
        refresh_token: "second-refresh",
      });
      assert.equal(state.publications.length, 1);
      assert.equal(state.expirations, 0);
    },
  );
});
