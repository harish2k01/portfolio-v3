// What the contact form knows, without the page around it: see contact/ for
// the program on the other end.
export interface Letter {
  name: string;
  email: string;
  message: string;
  website: string;
}
export type Outcome =
  | "sent"
  | "name"
  | "email"
  | "message"
  | "busy"
  | "closed"
  | "failed";

const URL = "/api/contact";
type Fetch = typeof fetch;
const ask = async (get: Fetch, init?: RequestInit, seconds = 8) => {
  const response = await get(URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(seconds * 1000),
    ...init,
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body: body ?? {} };
};

/** A ticket if messages can be sent right now, otherwise null. */
export async function openForm(get: Fetch = fetch): Promise<string | null> {
  try {
    const { status, body } = await ask(get);
    return status === 200 && body.ready === true && body.ticket
      ? String(body.ticket)
      : null;
  } catch {
    return null;
  }
}

/** Sends once. A ticket that ran out is renewed first, without asking. */
export async function sendLetter(
  letter: Letter,
  ticket: string,
  get: Fetch = fetch,
  wait = (ms: number) => new Promise((done) => setTimeout(done, ms)),
): Promise<Outcome> {
  const post = (pass: string) =>
    ask(
      get,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...letter, ticket: pass }),
      },
      45,
    );
  try {
    let answer = await post(ticket);
    if (answer.status === 409) {
      // Nothing was sent. The page was open for a day, or the sender restarted.
      const fresh =
        answer.body.error === "early" ? ticket : await openForm(get);
      if (!fresh) return "closed";
      await wait(3500);
      answer = await post(fresh);
    }
    const { status, body } = answer;
    if (status === 200 && body.sent === true) return "sent";
    if (status === 429) return "busy";
    if (status === 503) return "closed";
    if (status === 422 && ["name", "email", "message"].includes(body.error))
      return body.error;
    return "failed";
  } catch {
    return "failed";
  }
}
