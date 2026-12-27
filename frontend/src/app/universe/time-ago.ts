/** "5 min ago" in the language of the page. The caller decides how to round. */
export type AgoUnit = 'min' | 'h' | 'days' | 'months' | 'years';

export function agoText(count: number, unit: AgoUnit): string {
  switch (unit) {
    case 'min': return $localize`:@@universe.ago.min:${count}:COUNT: min ago`;
    case 'h': return $localize`:@@universe.ago.hours:${count}:COUNT: h ago`;
    case 'days': return count === 1 ? $localize`:@@universe.ago.day:1 day ago` : $localize`:@@universe.ago.days:${count}:COUNT: days ago`;
    case 'months': return $localize`:@@universe.ago.months:${count}:COUNT: months ago`;
    case 'years': return $localize`:@@universe.ago.years:${count}:COUNT: years ago`;
  }
}

export function justNow(): string {
  return $localize`:@@universe.ago.now:just now`;
}
