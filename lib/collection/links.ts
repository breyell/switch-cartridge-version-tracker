/** A game's page, scrolled to this version's section (the page shows every version of the game). */
export const versionHref = (gameId: number) => `/games/${gameId}#version-${gameId}`;

/** A Browse row's (or suggestion's) game page: opened on the edition and region the row describes. */
export const browseRowHref = (row: { primaryId: number; shownRegion: string }) =>
  `/games/${row.primaryId}${row.shownRegion ? `?region=${encodeURIComponent(row.shownRegion)}` : ""}`;
