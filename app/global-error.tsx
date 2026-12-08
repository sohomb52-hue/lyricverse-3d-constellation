'use client'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html>
      <body className="bg-slate-950 text-white flex items-center justify-center min-h-screen p-6">
        <div className="max-w-md text-center space-y-4">
          <h2 className="text-xl font-semibold">Something went wrong in the cosmos</h2>
          <p className="text-sm text-slate-400">{error.message || 'An unexpected error occurred.'}</p>
          <button
            onClick={() => reset()}
            className="px-4 py-2 bg-white text-black text-sm font-medium rounded-full hover:bg-slate-200 transition"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  )
}
