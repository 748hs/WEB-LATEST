import React, { useEffect, useState } from "react";
import { ExternalLink, FileText, ImageOff, Loader2 } from "lucide-react";
import { fetchDiagramDataUrl, getCachedDiagramDataUrl } from "../services/db";

interface DiagramImageProps {
  src?: string;
  alt: string;
  filename?: string;
  className?: string;
}

function isPdfSource(resolvedSrc: string | null, filename?: string): boolean {
  if (filename && /\.pdf$/i.test(filename.trim())) {
    return true;
  }
  if (!resolvedSrc) return false;
  if (/^data:application\/pdf/i.test(resolvedSrc)) {
    return true;
  }
  try {
    const decoded = decodeURIComponent(resolvedSrc);
    return /\.pdf(\?|#|$)/i.test(decoded);
  } catch {
    return /\.pdf(\?|#|$)/i.test(resolvedSrc);
  }
}

export const DiagramImage: React.FC<DiagramImageProps> = ({
  src,
  alt,
  filename,
  className,
}) => {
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

  if (isPdfSource(resolvedSrc, filename)) {
    return (
      <div className="w-full space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#0d1928] border border-slate-200 dark:border-[#2c394a]">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#25afd2] shrink-0" />
            <span className="text-xs font-medium text-slate-800 dark:text-[#e9f3fb] truncate">
              {filename || "PDF Lecture Diagram"}
            </span>
          </div>
          <a
            href={resolvedSrc}
            target="_blank"
            rel="noopener noreferrer"
            download={filename || "lecture-diagram.pdf"}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#25afd2] text-[#020d20] hover:bg-[#3cc0e1] shrink-0"
          >
            <ExternalLink className="w-3 h-3" />
            Open / Download PDF
          </a>
        </div>
        <iframe
          src={resolvedSrc}
          title={alt}
          className="w-full h-72 sm:h-80 rounded-lg border border-slate-200 dark:border-[#2c394a] bg-white"
        />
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
