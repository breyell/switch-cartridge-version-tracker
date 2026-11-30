/** Plain GET form so search works without JavaScript and results are linkable. */
export function GameSearch({ defaultValue = "", autoFocus = false }: { defaultValue?: string; autoFocus?: boolean }) {
  return (
    <form action="/games" method="get" role="search" className="flex gap-2">
      <label className="sr-only" htmlFor="q">Search games</label>
      <input
        id="q"
        name="q"
        type="search"
        defaultValue={defaultValue}
        autoFocus={autoFocus}
        placeholder="Search by game name"
        className="input text-lg"
      />
      <button className="btn">Search</button>
    </form>
  );
}
