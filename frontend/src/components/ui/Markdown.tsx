import ReactMarkdown, { type Components, type Options } from 'react-markdown';
import { isInHost } from '../../look';

/** In a host none: whoever wrote the text would choose what is asked of the host, with the sign-in of the reader. */
function mayAskFor(address: string): boolean {
  try {
    return !isInHost() && new URL(address, document.baseURI).origin === window.location.origin;
  } catch {
    return false;
  }
}

const img: Components['img'] = ({ src, alt, title }) => {
  if (src && mayAskFor(src)) return <img src={src} alt={alt ?? ''} title={title} />;
  return <span title="This picture is not loaded">{[alt, src && `(${src})`].filter(Boolean).join(' ')}</span>;
};

const table: Components['table'] = ({ children }) => <div className="sdd-wide"><table>{children}</table></div>;

/**
 * Text written in Markdown. A picture from another site, and in a host every picture, is shown as its description
 * and address: asking for it would tell that site who reads what. Raw HTML stays text; don't add a plugin that changes that.
 * It has no look of its own: put `sdd-document` (index.css) around a text that is shown in full.
 */
export default function Markdown({ components, ...options }: Options) {
  return <ReactMarkdown {...options} components={{ table, ...components, img }} />;
}
