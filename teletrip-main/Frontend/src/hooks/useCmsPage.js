import { useEffect, useState } from 'react';
import { getApiBaseUrl } from '../utils/apiConfig';
import { cachedFetchJson } from '../utils/publicFetchCache';

export function useCmsPage(slug) {
  const [cmsPage, setCmsPage] = useState(null);
  const [loading, setLoading] = useState(Boolean(slug));

  useEffect(() => {
    if (!slug) {
      setLoading(false);
      return undefined;
    }
    let mounted = true;
    setLoading(true);
    cachedFetchJson(`${getApiBaseUrl()}/api/pages/${encodeURIComponent(slug)}`, 60000)
      .then((json) => {
        if (mounted && json?.success && json?.data) {
          setCmsPage(json.data);
        } else if (mounted) {
          setCmsPage(null);
        }
      })
      .catch(() => {
        if (mounted) setCmsPage(null);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [slug]);

  const hasCustomContent = Boolean(
    cmsPage &&
      ((cmsPage.contentHtml && cmsPage.contentHtml.trim().length > 0) ||
        (Array.isArray(cmsPage.faqItems) && cmsPage.faqItems.length > 0))
  );

  return { cmsPage, hasCustomContent, loading };
}
