import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export interface TexProps {
  /** LaTeX source, e.g. `z = a\,e^{-x^2}`. Use a String.raw template or escape backslashes. */
  children: string;
  /** Display mode on its own line (default: inline). */
  block?: boolean;
}

/** A formula rendered by KaTeX in the DOM. Never throws: bad LaTeX is shown in red. */
export function Tex({ children, block = false }: TexProps) {
  const html = useMemo(
    () =>
      katex.renderToString(children, {
        displayMode: block,
        throwOnError: false,
        output: 'htmlAndMathml',
      }),
    [children, block],
  );
  const Tag = block ? 'div' : 'span';
  return <Tag className={block ? 'kit-tex kit-tex-block' : 'kit-tex'} dangerouslySetInnerHTML={{ __html: html }} />;
}
