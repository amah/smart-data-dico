import ReactMarkdown, { type Components, type Options } from 'react-markdown';

/** Whether the browser would ask another site for it. */
function isOutside(address: string): boolean {
  try {
    return new URL(address, document.baseURI).origin !== window.location.origin;
  } catch {
    return true;
  }
}

const img: Components['img'] = ({ src, alt, title }) => {
  if (src && !isOutside(src)) return <img src={src} alt={alt ?? ''} title={title} />;
  return <span title="Pictures from other sites are not loaded">{[alt, src && `(${src})`].filter(Boolean).join(' ')}</span>;
};

/**
 * Text written in Markdown. A picture from another site is shown as its description and address: asking for it would
 * tell that site who reads what. Raw HTML stays text; don't add a plugin that changes that.
 */
export default function Markdown({ components, ...options }: Options) {
  return <ReactMarkdown {...options} components={{ ...components, img }} />;
}
