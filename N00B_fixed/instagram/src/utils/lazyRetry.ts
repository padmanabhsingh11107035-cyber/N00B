// A window that loads on demand (React.lazy) can fail once for a passing reason: a weak mobile connection, a saved old copy of the page that asks for a file that no longer exists.
// This asks again (twice, a moment apart) before giving up, so a single hiccup never shows an error. After that the error goes up to the nearest boundary, which offers Try again.
export function importWithRetry<T>(load: () => Promise<T>, tries = 3): Promise<T> {
  return load().catch((err) => {
    if (tries <= 1) throw err;
    return new Promise<T>((resolve, reject) => {
      window.setTimeout(() => { importWithRetry(load, tries - 1).then(resolve, reject); }, tries === 3 ? 700 : 1500);
    });
  });
}
