export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading page"
      aria-busy="true"
      className="space-y-6"
    >
      <span className="sr-only">Loading page</span>

      <div aria-hidden="true" className="animate-pulse space-y-6">
        <div className="space-y-3">
          <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-8 w-56 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-4 w-full max-w-xl rounded bg-slate-100 dark:bg-slate-800" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div
              key={index}
              className="h-28 rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>

        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="h-5 w-40 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-10 rounded bg-slate-100 dark:bg-slate-800" />
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="h-12 rounded bg-slate-100 dark:bg-slate-800"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
