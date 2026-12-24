import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize } from "../scripts/activity.mjs";

const repo = (name, extra = {}) => ({
  name,
  html_url: `https://github.com/harish2k01/${name}`,
  pushed_at: "2026-11-05T10:00:00Z",
  topics: [],
  description: "Something useful",
  language: "Go",
  ...extra,
});

test("private repositories and forks are never published", () => {
  const { repos, tagged } = normalize([
    repo("open"),
    repo("secret", { private: true, topics: ["portfolio"] }),
    repo("copy", { fork: true, topics: ["portfolio"] }),
  ]);
  assert.deepEqual(Object.keys(repos), ["open"]);
  assert.deepEqual(tagged, []);
});

test("a tagged repository is listed only when it has a description", () => {
  const { tagged } = normalize([
    repo("ready", { topics: ["portfolio"] }),
    repo("blank", { topics: ["portfolio"], description: null }),
  ]);
  assert.deepEqual(
    tagged.map((item) => item.name),
    ["ready"],
  );
});

test("an empty answer is an error, so the saved copy is kept", () => {
  assert.throws(() => normalize([]));
  assert.throws(() => normalize({ message: "rate limited" }));
});
