import { useEffect, useRef, useState } from "react";
import { ConfirmNote } from "../../components/auth/ConfirmNote";
import { useI18n } from "../../i18n/useI18n";
import { copyText } from "../../lib/clipboard";
import { ArrowGlyph } from "../course/glyphs";
import { orderNumber } from "../course/order-number";
import type { PaySettings } from "../course/use-pay-settings";
import type { Transfer } from "./use-checkout";

/**
 * What is left to do for a transfer: send the money, then send its picture.
 *
 * The page cannot know whether either has been done — only the owner's bank
 * can say that — so it does not claim to. It lists both steps, and says what
 * happens for somebody who has already finished them.
 */
export function TransferSteps({
  transfer,
  amount,
  settings,
  fresh,
  onWrite,
  onOtherWay,
}: {
  transfer: Transfer;
  /** Already written out in the page's language. */
  amount: string;
  settings: PaySettings;
  /** He has just asked, so the page should bring him here. */
  fresh: boolean;
  onWrite: () => void;
  /** Given only when there is another way to pay. */
  onOtherWay: (() => void) | null;
}) {
  const words = useI18n().t.join.waiting;
  const [copied, setCopied] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const handle = settings.instapayHandle;

  // The button he pressed was at the foot of a form that is no longer there.
  useEffect(() => {
    if (fresh) heading.current?.focus();
  }, [fresh]);

  return (
    <section className="jn-sent">
      <h2 ref={heading} tabIndex={-1}>
        {words.heading}
      </h2>
      <ol className="jn-steps">
        <li>
          {handle === null ? (
            words.transferNoHandle(amount)
          ) : (
            <>
              {words.transfer(amount)}
              <span className="jn-handle">
                <bdi dir="ltr">{handle}</bdi>
                <button
                  type="button"
                  onClick={() => {
                    void copyText(handle).then((done) => setCopied(done !== false));
                  }}
                >
                  {copied ? words.copied : words.copy}
                </button>
              </span>
            </>
          )}
        </li>
        <li>{words.send}</li>
      </ol>
      <button type="button" className="cp-join" onClick={onWrite}>
        <span>{words.open}</span>
        <i aria-hidden="true">
          <ArrowGlyph />
        </i>
      </button>
      <p>{words.after(orderNumber(transfer.orderNumber))}</p>
      {onOtherWay === null ? null : (
        <button type="button" className="jn-more" onClick={onOtherWay}>
          {words.otherWay}
        </button>
      )}
      <ConfirmNote />
    </section>
  );
}
