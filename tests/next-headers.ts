/**
 * Stands in for `next/headers`. As in Next.js, a cookie set during a request is
 * visible to `cookies()` afterwards, but `headers()` keeps what the browser sent.
 */
export function nextHeaders(current: () => Headers) {
  const written = new WeakMap<Headers, Map<string, string>>();

  return {
    headers: async () => current(),
    cookies: async () => {
      const requestHeaders = current();
      return {
        get(name: string) {
          const value =
            written.get(requestHeaders)?.get(name) ??
            (requestHeaders.get("cookie") ?? "")
              .split(";")
              .map((part) => part.trim())
              .find((part) => part.startsWith(`${name}=`))
              ?.slice(name.length + 1);
          return value === undefined ? undefined : { name, value };
        },
        set(cookie: { name: string; value: string }) {
          const values = written.get(requestHeaders) ?? new Map<string, string>();
          values.set(cookie.name, cookie.value);
          written.set(requestHeaders, values);
        },
      };
    },
  };
}
