import { Link } from '../navigation';
import { useOffers } from '../model/hooks';
import SearchIndexStatus from './SearchIndexStatus';

const Footer = () => {
  const hasIndex = useOffers('search.status');
  const currentYear = new Date().getFullYear();
  
  return (
    <footer className="footer footer-center px-4 py-0.5 bg-base-200 text-base-content border-t border-base-300">
      <div className="flex items-center justify-between gap-3 w-full">
        <div className="flex items-center gap-3 text-xs">
          <p className="max-md:hidden">Copyright © {currentYear} - Data Dictionary Management System</p>
          <span className="max-md:hidden text-base-content/30" aria-hidden="true">•</span>
          {hasIndex && <SearchIndexStatus />}
        </div>
        <div className="flex items-center gap-4 text-xs [&>a]:inline-flex [&>a]:items-center [&>a]:min-h-6">
          <Link to="/about">About</Link>
          <Link to="/help">Help</Link>
          <Link to="/privacy">Privacy</Link>
          <a href="https://github.com/amah/smart-data-dico" target="_blank" rel="noopener noreferrer" aria-label="Source code on GitHub">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>
            </svg>
          </a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
