/* Re-mounts on every page change, so each page fades in softly (see .page-enter in site.css). */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
