/**
 * Work that happens once the answer has been decided, and must never change
 * it.
 *
 * Sending an email is the case this exists for. An SMTP conversation takes
 * anywhere from a hundred milliseconds to a timeout, and none of that belongs
 * in front of a person waiting for a page. Worse, a provider having a bad
 * afternoon would turn "we have sent you a link" into a 500 — after the token
 * was already written, so the link in their inbox would work and the screen
 * would say it had failed.
 *
 * It is also what makes `/forgot-password` answer in the same time for every
 * address. The request path is one indexed lookup whatever the answer is; the
 * token and the message are produced out here, where their cost cannot be
 * measured from outside.
 */

/** Tasks still running, so the test suite can wait for them. */
const running = new Set<Promise<void>>();

/**
 * Starts a task and returns at once.
 *
 * Failures are logged and go no further: the caller has already answered, and
 * there is nothing useful left to do with the error. `label` is what names it
 * in the log — never put a recipient, a token or a password in one.
 */
export function afterResponse(label: string, task: () => Promise<void>): void {
  const promise = (async () => {
    try {
      await task();
    } catch (error) {
      console.error(`Background task "${label}" failed:`, error);
    }
  })();

  running.add(promise);
  void promise.finally(() => running.delete(promise));
}

/**
 * Resolves once nothing is running. For tests: the endpoints deliberately
 * answer before this work finishes, so a test that asserts on its effects has
 * to wait for it.
 *
 * Loops, because a task can start another one.
 */
export async function afterResponseIdle(): Promise<void> {
  while (running.size > 0) {
    await Promise.all([...running]);
  }
}
