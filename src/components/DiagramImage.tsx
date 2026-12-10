import React, { useEffect, useState } from "react";
import { ImageOff, Loader2 } from "lucide-react";
import { fetchDiagramDataUrl, getCachedDiagramDataUrl } from "../services/db";

interface DiagramImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export const DiagramImage: React.FC<DiagramImageProps> = ({ src, alt, className }) => {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    getCachedDiagramDataUrl(src)
  );
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(src && src.startsWith("firestore-diagram://") && !getCachedDiagramDataUrl(src))
  );
  const [loadError, setLoadError] = useState<boolean>(false);

  useEffect(() => {
    if (!src) {
      setResolvedSrc(null);
      setLoading(false);
      setLoadError(false);
      return;
    }

    const immediate = getCachedDiagramDataUrl(src);
    if (immediate) {
      setResolvedSrc(immediate);
      setLoading(false);
      setLoadError(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    fetchDiagramDataUrl(src)
      .then((dataUrl) => {
        if (!cancelled) {
          setResolvedSrc(dataUrl);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [src]);

  if (!src) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 px-4 text-xs text-slate-500 dark:text-[#9cb4cb]">
        <Loader2 className="w-4 h-4 animate-spin text-[#25afd2]" />
        <span>Loading diagram...</span>
      </div>
    );
  }

  if (loadError || !resolvedSrc) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 px-4 text-xs text-slate-500 dark:text-[#9cb4cb]">
        <ImageOff className="w-4 h-4" />
        <span>Diagram unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setLoadError(true)}
    />
  );
};
