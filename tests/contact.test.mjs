import assert from "node:assert/strict";
import test from "node:test";
import { openForm, sendLetter } from "../src/lib/contact.ts";

const letter = { name: "Ada", email: "a@b.co", message: "Hi", website: "" };
const reply = (status, body) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
  });
/** Answers in order, and remembers what was asked. */
function site(...answers) {
  const asked = [];
  const get = async (url, init = {}) => {
    asked.push([init.method ?? "GET", init.body && JSON.parse(init.body)]);
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { get, asked };
}
const now = async () => {};

test("the form opens only when messages can be sent", async () => {
  const open = (...answers) => openForm(site(...answers).get);
  assert.equal(await open(reply(200, { ready: true, ticket: "t" })), "t");
  assert.equal(await open(reply(200, { ready: false })), null);
  assert.equal(await open(reply(502, "<html>Bad gateway</html>")), null);
  assert.equal(await open(reply(200, "<html>A page</html>")), null);
  assert.equal(await open(new Error("offline")), null);
});

test("a message is sent once, with its ticket", async () => {
  const { get, asked } = site(reply(200, { sent: true }));
  assert.equal(await sendLetter(letter, "t", get, now), "sent");
  assert.deepEqual(asked, [["POST", { ...letter, ticket: "t" }]]);
});

test("a ticket that ran out is renewed without asking", async () => {
  const { get, asked } = site(
    reply(409, { error: "ticket" }),
    reply(200, { ready: true, ticket: "new" }),
    reply(200, { sent: true }),
  );
  assert.equal(await sendLetter(letter, "old", get, now), "sent");
  assert.deepEqual(
    asked.map(([method, body]) => [method, body?.ticket]),
    [
      ["POST", "old"],
      ["GET", undefined],
      ["POST", "new"],
    ],
  );
  const early = site(
    reply(409, { error: "early" }),
    reply(200, { sent: true }),
  );
  assert.equal(await sendLetter(letter, "t", early.get, now), "sent");
  assert.equal(early.asked[1][1].ticket, "t");
});

test("every other answer is told apart, and never sent again", async () => {
  for (const [answer, outcome] of [
    [reply(422, { error: "email" }), "email"],
    [reply(422, { error: "something" }), "failed"],
    [reply(429, { error: "busy" }), "busy"],
    [reply(503, { error: "closed" }), "closed"],
    [reply(502, { error: "failed" }), "failed"],
    [reply(504, "<html>Too slow</html>"), "failed"],
    [reply(200, "<html>A page</html>"), "failed"],
    [new Error("offline"), "failed"],
  ]) {
    const { get, asked } = site(answer);
    assert.equal(await sendLetter(letter, "t", get, now), outcome);
    assert.equal(asked.length, 1);
  }
});
