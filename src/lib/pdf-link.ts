/**
 * The stored link of an article's PDF leads to Drive, except for a private one:
 * that is a path of this app, which checks who is asking.
 */
export const pdfLinkLabel = (link: string) => link.startsWith("/") ? "PDF'i aç" : "Drive'da aç"

/** The link in a form that also works outside the app. Browser only. */
export const absoluteLink = (link: string) => new URL(link, window.location.origin).href
