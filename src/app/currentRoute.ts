export function getCurrentRoute() {
  const fragment = window.location.hash
    .replace(/^#/, "")
    .split(/[?&]/, 1)[0]
    .replace(/\/+$/, "");

  if (!fragment) return "/";
  return fragment.startsWith("/") ? fragment : `/${fragment}`;
}
