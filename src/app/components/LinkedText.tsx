/** A text of the server's with the addresses it names as links, such as "contact us (https://…/contact)". */
import { Fragment } from "react";

const ADDRESS = /(https?:\/\/[^\s()<>"']*[^\s()<>"'.,;:!?])/g;

export function LinkedText({ text }: { text: string }) {
  return (
    <>
      {text.split(ADDRESS).map((part, index) =>
        // `split` puts what the group matched at the odd places.
        index % 2 ? (
          <a key={index} href={part} target="_blank" rel="noreferrer" className="underline underline-offset-2 [overflow-wrap:anywhere]">
            {part.replace(/^https?:\/\//, "")}
          </a>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}
