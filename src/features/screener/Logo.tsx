// A logo from screener results. The webview can't load remote images (CSP `img-src 'self'
// data:`), so Rust fetches the URL and returns a `data:` image (`fetch_logo`). While it
// loads, or when there's no usable logo, a neutral square keeps the column aligned.
import { useQuery } from "@tanstack/react-query";
import { fetchLogo } from "../../lib/ipc";

export const logoKey = (url: string) => ["logo", url] as const;

const SIZE = 20;

export function Logo({ url }: { url: string | null | undefined }) {
  const usable = typeof url === "string" && /^https?:\/\//i.test(url);
  const logo = useQuery({
    queryKey: logoKey(url ?? ""),
    queryFn: () => fetchLogo(url ?? ""),
    enabled: usable,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    // Rust caches failures for a while; asking again at once wouldn't help.
    retry: false,
  });
  const src = logo.data?.startsWith("data:image/") ? logo.data : null;
  return src ? (
    <img
      src={src}
      alt=""
      width={SIZE}
      height={SIZE}
      className="inline-block h-5 w-5 rounded-sm object-contain align-middle"
      data-testid="screener-logo"
    />
  ) : (
    <span
      aria-hidden="true"
      className="inline-block h-5 w-5 rounded-sm bg-s3 align-middle"
      data-testid="screener-logo-placeholder"
    />
  );
}
