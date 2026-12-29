/**
 * A page's text for this installation: its Markdown (the legal pages', the public site's) keeps what applies only with billing on between
 * `<!-- if billing -->` and `<!-- end if -->`, and what applies only without it between `<!-- if no billing -->` and
 * `<!-- end if -->`, so an installation's pages change only when its billing turns on. Blocks don't nest.
 */
export function billingVariant(markdown: string, billing: boolean): string {
  const keep = (negated: string | undefined) => (negated ? !billing : billing);
  return markdown
    // A block of whole lines goes with its lines, so a list keeps no blank line where a block was.
    .replace(/^<!-- if (no )?billing -->\n([\s\S]*?)\n<!-- end if -->\n/gm, (_block, negated: string | undefined, content: string) => (keep(negated) ? `${content}\n` : ""))
    // Within a line.
    .replace(/<!-- if (no )?billing -->([\s\S]*?)<!-- end if -->/g, (_block, negated: string | undefined, content: string) => (keep(negated) ? content : ""))
    .replace(/\n[ \t]*(?:\n[ \t]*)+\n/g, "\n\n");
}
