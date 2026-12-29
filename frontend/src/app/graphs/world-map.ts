import { Observable, from, map, switchMap } from 'rxjs';

/**
 * Hands the world map to the charting library, then passes it on. The library
 * is fetched here, when a map is about to be drawn, and not with the page.
 */
export function registerWorldMap<T>(worldMap$: Observable<T>): Observable<T> {
  return worldMap$.pipe(
    switchMap(worldMap => from(import('@app/graphs/echarts')).pipe(
      map(({ echarts }) => {
        echarts.registerMap('world', worldMap as Parameters<typeof echarts.registerMap>[1]);
        return worldMap;
      }),
    )),
  );
}
