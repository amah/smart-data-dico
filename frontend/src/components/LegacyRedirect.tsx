import { Navigate, useParams } from '../navigation';

export default function LegacyRedirect() {
  const params = useParams();
  const wildcard = params['*'] || '';

  // Redirect /services/* to /packages/*
  return <Navigate to={`/packages/${wildcard}`} replace />;
}
